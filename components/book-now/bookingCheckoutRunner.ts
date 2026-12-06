import {
  ApiError,
  createBubbleStayBooking,
  createDayUseBooking,
  createObservatoryBooking,
  initiatePayment,
  type ApiBooking,
  type PaymentGateway,
} from "@/lib/api";
import type {
  AccommodationTypeMeta,
  BookingState,
  BookingValidationIssue,
} from "./types";
import {
  createInitialCheckoutState,
  isBusyCheckoutPhase,
  type CheckoutError,
  type CheckoutPhase,
  type CheckoutState,
} from "./checkoutTypes";
import { isEventRestrictionError, restrictionMessage } from "@/lib/api/booking-restrictions";
import { OBSERVATORY_LOCK, OBSERVATORY_MARKER, readObservatoryMarker } from "./observatoryRecovery";
import { guardBookingCreate } from "./guardBookingCreate";
import { prepareBookingPayload } from "./prepareBookingPayload";
import { resolvePaymentGateway } from "./paymentGateway";
import {
  isSafePaymentUrl,
  navigateAfterPaymentInitiation,
} from "./paymentUrl";
import { loadPendingPaymentBooking, savePendingPaymentBooking } from "./paymentHandoffStorage";
import { pickExpiryTimestamp } from "./useHoldCountdown";
import { selectEstimatedTotal } from "./bookingSelectors";
import {
  translateValidationIssue,
  validateFullBookingReadiness,
} from "./bookingValidation";

/** Localized checkout strings — keys mirror `bookNow.checkout.*`. */
export type CheckoutCopy = {
  conflict: string;
  validation: string;
  rateLimit: string;
  createFailed: string;
  createNetwork: string;
  observatoryCreateNetwork: string;
  createRetry: string;
  incomplete: string;
  securing: string;
  reserved: string;
  holdExpired: string;
  preparingPayment: string;
  redirecting: string;
  invalidPaymentLink: string;
  bookingNotFound: string;
  alreadyPaid: string;
  paymentExpired: string;
  paymentRateLimit: string;
  paymentFailed: string;
  /** Template: `{message}` `{requestId}` */
  paymentRetrySupport: string;
  /** Template: `{message}` */
  paymentRetry: string;
  paymentNetwork: string;
  paymentRetryNoNew: string;
  productsLoadFailed: string;
};

export const DEFAULT_CHECKOUT_COPY: CheckoutCopy = {
  conflict:
    "This bubble was just booked by another guest. We've refreshed the available bubbles.",
  validation: "Please check your booking details.",
  rateLimit: "Too many requests. Please wait a moment before trying again.",
  createFailed: "Unable to create your reservation.",
  createNetwork:
    "We could not confirm whether your reservation was created. Do not retry; contact support to check the previous attempt.",
  observatoryCreateNetwork: "We could not confirm whether your reservation was created. Please contact support to check before making another reservation.",
  createRetry: "Unable to create your reservation. Please try again.",
  incomplete: "Please complete all booking details before continuing.",
  securing: "Securing your reservation…",
  reserved: "Your booking is temporarily reserved while you complete payment.",
  holdExpired:
    "Your reservation hold has expired. Please check availability again.",
  preparingPayment: "Preparing secure payment…",
  redirecting: "Redirecting to secure payment…",
  invalidPaymentLink:
    "Payment could not be started — invalid payment link from server.",
  bookingNotFound: "Booking not found.",
  alreadyPaid:
    "This booking appears to be already paid. Your reference has been saved for lookup.",
  paymentExpired:
    "This reservation hold has expired. Please check availability again.",
  paymentRateLimit:
    "Too many payment attempts. Please wait a moment before retrying.",
  paymentFailed: "Unable to start payment.",
  paymentRetrySupport:
    "{message} You can retry payment without creating a new booking. Support ref: {requestId}",
  paymentRetry:
    "{message} You can retry payment without creating a new booking.",
  paymentNetwork:
    "Payment could not be started due to a network issue. Your reservation hold is unchanged — you can retry payment.",
  paymentRetryNoNew:
    "Unable to start payment. You can retry without creating a new booking.",
  productsLoadFailed: "Could not load Day Use products.",
};

function fillTemplate(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function mapCreateError(
  err: unknown,
  copy: CheckoutCopy = DEFAULT_CHECKOUT_COPY
): CheckoutError {
  if (err instanceof ApiError) {
    if (isEventRestrictionError(err)) return {message:err.message, status:409, fieldErrors:err.errors, kind:"event_restriction"};
    if (err.status === 409) {
      return {
        message: err.message || copy.conflict,
        status: 409,
        fieldErrors: err.errors,
        kind: "conflict",
      };
    }
    if (err.status === 422) {
      return {
        message: err.message || copy.validation,
        status: 422,
        fieldErrors: err.errors,
        kind: "validation",
      };
    }
    if (err.status === 429) {
      return {
        message: err.message || copy.rateLimit,
        status: 429,
        fieldErrors: err.errors,
        kind: "rate_limit",
      };
    }
    return {
      message: err.message || copy.createFailed,
      status: err.status,
      fieldErrors: err.errors,
      kind: "generic",
    };
  }

  if (err instanceof TypeError) {
    return {
      message: copy.createNetwork,
      status: null,
      kind: "network",
    };
  }

  return {
    message: copy.createRetry,
    status: null,
    kind: "generic",
  };
}

export function mapPaymentError(
  err: unknown,
  copy: CheckoutCopy = DEFAULT_CHECKOUT_COPY
): CheckoutError {
  if (err instanceof ApiError) {
    if (err.status === 404) {
      return {
        message: err.message || copy.bookingNotFound,
        status: 404,
        kind: "payment",
        requestId: err.requestId,
      };
    }
    if (err.status === 409) {
      return {
        message: err.message || copy.alreadyPaid,
        status: 409,
        kind: "payment",
        requestId: err.requestId,
      };
    }
    if (err.status === 422) {
      return {
        message: err.message || copy.paymentExpired,
        status: 422,
        kind: "payment",
        requestId: err.requestId,
      };
    }
    if (err.status === 429) {
      return {
        message: err.message || copy.paymentRateLimit,
        status: 429,
        kind: "rate_limit",
        requestId: err.requestId,
      };
    }
    const base = err.message?.trim() || copy.paymentFailed;
    const withRef =
      err.status != null && err.status >= 500 && err.requestId
        ? fillTemplate(copy.paymentRetrySupport, {
            message: base,
            requestId: err.requestId,
          })
        : err.status != null && err.status >= 500
          ? fillTemplate(copy.paymentRetry, { message: base })
          : base;
    return {
      message: withRef,
      status: err.status,
      kind: "payment",
      requestId: err.requestId,
    };
  }

  if (err instanceof TypeError) {
    return {
      message: copy.paymentNetwork,
      status: null,
      kind: "network",
    };
  }

  return {
    message: copy.paymentRetryNoNew,
    status: null,
    kind: "payment",
  };
}

/** Documented production pay body — no return_url / callback_url. */
export function buildPaymentInitBody(gateway: PaymentGateway): {
  gateway: PaymentGateway;
} {
  return { gateway };
}

export function isHoldExpired(booking: ApiBooking, nowMs = Date.now()): boolean {
  const expiry = pickExpiryTimestamp({
    payment_expires_at: booking.payment_expires_at,
    hold_expires_at: booking.hold_expires_at,
  });
  if (expiry == null) return false;
  return nowMs >= expiry;
}

export type ValidationIssueTranslator = (
  issue: BookingValidationIssue
) => string;

export interface CheckoutRunnerDeps {
  onStateChange?: (state: CheckoutState) => void;
  createDayUse?: typeof createDayUseBooking;
  createObservatory?: typeof createObservatoryBooking;
  createBubbleStay?: typeof createBubbleStayBooking;
  pay?: typeof initiatePayment;
  resolveGateway?: () => PaymentGateway;
  persist?: (booking: ApiBooking) => void;
  navigate?: (url: string, bookingReference?: string) => void;
  onBubbleConflict?: (message: string) => void;
  onEventRestriction?: (message: string) => void;
  copy?: CheckoutCopy;
  translateValidation?: ValidationIssueTranslator;
}

/**
 * Testable checkout orchestrator — single create pipeline + idempotent pay.
 * Booking creation is NOT client-idempotent; payment initiation is.
 */
export class BookingCheckoutRunner {
  private currentState: CheckoutState = createInitialCheckoutState();
  get state() { return this.currentState; }
  set state(value: CheckoutState) { this.currentState = value; this.deps.onStateChange?.(value); }
  private inFlight = false;
  private createCount = 0;
  private payCount = 0;
  private lastPayReference: string | null = null;
  private lastPayBody: { gateway: PaymentGateway } | null = null;
  private copy: CheckoutCopy;
  private translateValidation?: ValidationIssueTranslator;

  constructor(private deps: CheckoutRunnerDeps = {}) {
    this.copy = deps.copy ?? DEFAULT_CHECKOUT_COPY;
    this.translateValidation = deps.translateValidation;
  }

  get createCallCount() {
    return this.createCount;
  }

  get payCallCount() {
    return this.payCount;
  }

  get lastPaymentReference() {
    return this.lastPayReference;
  }

  get lastPaymentBody() {
    return this.lastPayBody;
  }

  setCopy(copy: CheckoutCopy) {
    this.copy = copy;
  }

  setTranslateValidation(fn: ValidationIssueTranslator | undefined) {
    this.translateValidation = fn;
  }

  reset() {
    if (this.inFlight || isBusyCheckoutPhase(this.state.phase)) return false;
    this.state = createInitialCheckoutState();
    this.inFlight = false;
    this.createCount = 0;
    this.payCount = 0;
    this.lastPayReference = null;
    this.lastPayBody = null;
    return true;
  }

  setPhase(phase: CheckoutPhase) {
    this.state = { ...this.state, phase };
  }

  seedBooking(booking: ApiBooking, estimate: number | null = null) {
    this.state = {
      phase: "created",
      booking,
      error: null,
      estimateAtCreate: estimate,
      statusMessage: this.copy.reserved,
    };
  }

  async create(
    wizard: BookingState,
    accommodationTypes: AccommodationTypeMeta[],
    dayUsePricePerGuest?: number | null,
    locale?: string,
    lockHeld = false
  ): Promise<ApiBooking | null> {
    if (wizard.productType === "observatory" && !lockHeld) {
      if (typeof navigator === "undefined" || !navigator.locks?.request) {
        this.state = { ...this.state, phase: "error", error: { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" }, statusMessage: null };
        return null;
      }
      try {
      return await navigator.locks.request(OBSERVATORY_LOCK, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          this.state = { ...this.state, phase: "error", error: { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" }, statusMessage: null };
          return null;
        }
        return this.create(wizard, accommodationTypes, dayUsePricePerGuest, locale, true);
      });
      } catch {
        this.state = { ...this.state, phase: "error", error: { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" }, statusMessage: null };
        return null;
      }
    }
    if (this.inFlight || isBusyCheckoutPhase(this.state.phase)) return null;
    if (this.state.booking) return this.state.booking;


    const prepared = prepareBookingPayload(wizard, accommodationTypes);
    if (!prepared) {
      const readiness = validateFullBookingReadiness(
        wizard,
        accommodationTypes
      );
      const first = readiness[0];
      const message = first
        ? this.translateValidation
          ? this.translateValidation(first)
          : translateValidationIssue(first)
        : this.copy.incomplete;
      this.state = {
        ...this.state,
        phase: "error",
        error: {
          message,
          status: null,
          kind: "validation",
        },
        statusMessage: null,
      };
      return null;
    }

    // Persist before sending: a reload or interrupted response must not permit a second POST.
    const observatory = prepared.product === "observatory";
    const key = OBSERVATORY_MARKER;
    let attemptMarker: string | null = null;
    if (observatory) {
      try {
        const storage = window.localStorage;
        if (storage.getItem(key)) throw new Error("Unresolved create");
        // A fresh durable identity prevents stale support confirmations from clearing a later attempt.
        attemptMarker = JSON.stringify({ version: 2, attemptId: crypto.randomUUID() });
        storage.setItem(key, attemptMarker);
        if (storage.getItem(key) !== attemptMarker) throw new Error("Observatory marker was not saved");
      } catch {
        this.state = { ...this.state, phase: "error", error: { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" }, statusMessage: null };
        return null;
      }
    }
    this.inFlight = true;
    const estimate = selectEstimatedTotal(
      wizard,
      accommodationTypes,
      dayUsePricePerGuest
    );
    this.state = {
      ...this.state,
      phase: "creating",
      error: null,
      estimateAtCreate: estimate,
      statusMessage: this.copy.securing,
    };

    const createDayUse = this.deps.createDayUse ?? createDayUseBooking;
    const createBubbleStay = this.deps.createBubbleStay ?? createBubbleStayBooking;
    const persist = this.deps.persist ?? savePendingPaymentBooking;

    const persistRecovery = (booking: ApiBooking) => {
      persist(booking);
      const saved = loadPendingPaymentBooking();
      if (typeof window !== "undefined" && (saved?.booking_reference !== booking.booking_reference || saved.booking_code !== booking.booking_code)) throw new Error("Booking recovery details were not saved");
    };

    try {
      this.createCount += 1;
      const booking =
        prepared.product === "day_use"
          ? await guardBookingCreate("day_use", () => createDayUse(prepared.payload, locale), persistRecovery)
          : prepared.product === "observatory"
            ? await (this.deps.createObservatory ?? createObservatoryBooking)(prepared.payload, locale)
            : await guardBookingCreate("bubble_stay", () => createBubbleStay(prepared.payload, locale), persistRecovery);

      if (observatory && (booking?.product_type !== "observatory" || typeof booking?.booking_reference !== "string" || !booking.booking_reference.trim() || typeof booking.booking_code !== "string" || !booking.booking_code.trim())) {
        throw new Error("Invalid Observatory booking response");
      }
      if (observatory) {
        // Retain the successful response even if durable storage fails.
        this.state = { phase: "created", booking, error: null, estimateAtCreate: estimate, statusMessage: this.copy.reserved };
      }
      if (observatory) {
        // Record the known identity even if session storage is unavailable.
        if (!attemptMarker || window.localStorage.getItem(key) !== attemptMarker) throw new Error("Observatory marker changed");
        window.localStorage.setItem(key, JSON.stringify({ version: 1, reference: booking.booking_reference, code: booking.booking_code }));
        const known = readObservatoryMarker();
        if (known?.reference !== booking.booking_reference || known.code !== booking.booking_code) throw new Error("Observatory marker promotion was not saved");
      }
      if (observatory) persist(booking);
      if (observatory) {
        const saved = loadPendingPaymentBooking();
        if (saved?.booking_reference !== booking.booking_reference || saved.booking_code !== booking.booking_code) {
          throw new Error("Observatory recovery details were not saved");
        }
      }
      this.state = {
        phase: "created",
        booking,
        error: null,
        estimateAtCreate: estimate,
        statusMessage: this.copy.reserved,
      };
      // Keep inFlight locked across create → pay so a second click cannot
      // start a duplicate /pay before pay() sets its own lock.
      return booking;
    } catch (err) {
      this.inFlight = false;
      const restricted = isEventRestrictionError(err) && this.state.booking == null;
      const closed = err instanceof ApiError && err.status === 403 && err.code === "WEBSITE_BOOKING_CLOSED" && this.state.booking == null;
      let safelyRejected = restricted || closed;
      if (safelyRejected && observatory) {
        // Only release our exact marker while the original Web Lock is held.
        try {
          if (!attemptMarker || window.localStorage.getItem(key)!==attemptMarker) throw new Error("Marker changed");
          window.localStorage.removeItem(key);
          if (window.localStorage.getItem(key)!==null) throw new Error("Marker not cleared");
        } catch { safelyRejected=false; }
      }
      const mapped: CheckoutError = safelyRejected && restricted
        ? {message:err.message.trim() || restrictionMessage(locale??"en",wizard.productType==="bubble_stay"),status:409,fieldErrors:err.errors,kind:"event_restriction"}
        : observatory && !(safelyRejected && closed)
        ? { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" as const }
        : mapCreateError(err, this.copy);
      this.state = {
        ...this.state,
        phase: "error",
        booking: mapped.kind === "conflict" ? null : this.state.booking,
        error: mapped,
        statusMessage: null,
      };
      if (mapped.kind === "event_restriction") this.deps.onEventRestriction?.(mapped.message);
      if (mapped.kind === "conflict" && wizard.productType === "bubble_stay") {
        this.deps.onBubbleConflict?.(mapped.message);
      }
      return null;
    }
  }

  /** Never initiate or redirect Observatory payment without matching recovery in both stores. */
  private verifyObservatoryPaymentRecovery(booking: ApiBooking, persist: (booking: ApiBooking) => void): boolean {
    if (booking.product_type !== "observatory") return true;
    try {
      const known = readObservatoryMarker();
      if (known?.reference !== booking.booking_reference || known.code !== booking.booking_code) return false;
      persist(booking);
      const saved = loadPendingPaymentBooking();
      return saved?.product_type === "observatory" && saved.booking_reference === booking.booking_reference && saved.booking_code === booking.booking_code;
    } catch { return false; }
  }

  private blockObservatoryPayment(booking: ApiBooking): false {
    this.inFlight = false;
    this.state = {
      ...this.state,
      phase: "error",
      booking,
      error: { message: this.copy.observatoryCreateNetwork, status: null, kind: "network" },
      statusMessage: null,
    };
    return false;
  }

  async pay(booking: ApiBooking, locale?: string): Promise<boolean> {
    // Allow create→pay handoff while inFlight is still held from create().
    if (this.inFlight && this.state.phase !== "created") return false;
    if (isHoldExpired(booking)) {
      this.inFlight = false;
      this.state = {
        ...this.state,
        phase: "expired",
        booking,
        statusMessage: this.copy.holdExpired,
        error: {
          message: this.copy.holdExpired,
          status: null,
          kind: "payment",
        },
      };
      return false;
    }

    this.inFlight = true;
    this.state = {
      ...this.state,
      phase: "initiating_payment",
      error: null,
      booking,
      statusMessage: this.copy.preparingPayment,
    };

    const pay = this.deps.pay ?? initiatePayment;
    const resolveGateway = this.deps.resolveGateway ?? resolvePaymentGateway;
    const persist = this.deps.persist ?? savePendingPaymentBooking;
    const navigate =
      this.deps.navigate ??
      ((url: string, bookingRef?: string) => {
        if (bookingRef) {
          navigateAfterPaymentInitiation({
            paymentUrl: url,
            bookingReference: bookingRef,
          });
          return;
        }
        window.location.assign(url);
      });

    try {
      if (!this.verifyObservatoryPaymentRecovery(booking, persist)) return this.blockObservatoryPayment(booking);
      const gateway = resolveGateway();
      const body = buildPaymentInitBody(gateway);
      this.lastPayBody = body;
      this.lastPayReference = booking.booking_reference;
      this.payCount += 1;

      const session = await pay(booking.booking_reference, gateway, locale);

      if (!isSafePaymentUrl(session.payment_url)) {
        this.inFlight = false;
        this.state = {
          ...this.state,
          phase: "error",
          error: {
            message: this.copy.invalidPaymentLink,
            status: null,
            kind: "payment",
          },
          statusMessage: null,
        };
        return false;
      }

      if (!this.verifyObservatoryPaymentRecovery(booking, persist)) return this.blockObservatoryPayment(booking);
      if (booking.product_type !== "observatory") persist(booking);
      this.state = {
        ...this.state,
        phase: "redirecting",
        statusMessage: this.copy.redirecting,
      };
      navigate(session.payment_url, booking.booking_reference);
      // Page unload expected; clear lock so retry paths remain usable if navigation is blocked.
      this.inFlight = false;
      return true;
    } catch (err) {
      this.inFlight = false;
      const mapped = mapPaymentError(err, this.copy);
      if (mapped.status === 409) {
        if (!this.verifyObservatoryPaymentRecovery(booking, persist)) return this.blockObservatoryPayment(booking);
        if (booking.product_type !== "observatory") persist(booking);
        this.state = {
          ...this.state,
          phase: "already_paid",
          booking,
          error: mapped,
          statusMessage: mapped.message,
        };
        return false;
      }
      if (mapped.status === 422) {
        this.state = {
          ...this.state,
          phase: "expired",
          booking,
          error: mapped,
          statusMessage: mapped.message,
        };
        return false;
      }
      this.state = {
        ...this.state,
        phase: "error",
        booking,
        error: mapped,
        statusMessage: null,
      };
      return false;
    }
  }

  async reserveAndPay(
    wizard: BookingState,
    accommodationTypes: AccommodationTypeMeta[],
    dayUsePricePerGuest?: number | null,
    locale?: string
  ): Promise<void> {
    if (this.inFlight || isBusyCheckoutPhase(this.state.phase)) return;

    let booking = this.state.booking;
    if (!booking) {
      booking = await this.create(
        wizard,
        accommodationTypes,
        dayUsePricePerGuest,
        locale
      );
      if (!booking) return;
    }
    await this.pay(booking, locale);
  }

  async retryPayment(locale?: string): Promise<void> {
    const booking = this.state.booking;
    if (!booking || this.inFlight) return;
    await this.pay(booking, locale);
  }
}
