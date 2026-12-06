import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiBooking } from "@/lib/api";
import {
  BookingCheckoutRunner,
  buildPaymentInitBody,
  isHoldExpired,
  mapCreateError,
  mapPaymentError,
} from "../bookingCheckoutRunner";
import { prepareBookingPayload } from "../prepareBookingPayload";
import {
  isSafePaymentUrl,
  navigateAfterPaymentInitiation,
} from "../paymentUrl";
import { resolvePaymentGateway } from "../paymentGateway";
import {
  clearPendingPaymentBooking,
  loadPendingPaymentBooking,
  parsePendingPaymentHandoff,
  savePendingPaymentBooking,
} from "../paymentHandoffStorage";
import {
  formatRemaining,
  pickExpiryTimestamp,
} from "../useHoldCountdown";
import { createInitialBookingState } from "../bookingStateFactory";
import type { AccommodationTypeMeta, BookingState } from "../types";
import { PAYMENT_HANDOFF_SCHEMA_VERSION } from "../checkoutTypes";

const TYPES: AccommodationTypeMeta[] = [
  {
    id: 2,
    slug: "two-bed-bubble",
    name_en: "Two Bed Bubble",
    name_ar: "فقاعة سريرين",
    max_guests: 4,
    price_per_night: "750.00",
    is_active: true,
    bubbles_count: 2,
    bubbles: [
      { id: 4, name_en: "Horus", name_ar: "حورس", status: "available" },
      { id: 5, name_en: "Hathor", name_ar: "حتحور", status: "available" },
    ],
  },
];

function dayUseReady(): BookingState {
  return {
    ...createInitialBookingState(),
    productType: "day_use",
    dayUse: { productId: 7, visitDate: "2026-12-15", guests: 2 },
    guest: {
      name: "Guest One",
      email: "guest@example.com",
      phone: "+201000000000",
    },
  };
}

function bubbleManualReady(): BookingState {
  return {
    ...createInitialBookingState(),
    productType: "bubble_stay",
    bubbleStay: {
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      totalGuests: 3,
      selections: [
        {
          key: "a",
          accommodationTypeId: 2,
          accommodationSlug: "two-bed-bubble",
          guests: 2,
          assignmentMode: "manual",
          bubbleId: 4,
        },
        {
          key: "b",
          accommodationTypeId: 2,
          accommodationSlug: "two-bed-bubble",
          guests: 1,
          assignmentMode: "manual",
          bubbleId: 5,
        },
      ],
    },
    guest: {
      name: "Guest Two",
      email: "two@example.com",
      phone: "+201111111111",
    },
  };
}

function bubbleRandomReady(): BookingState {
  const state = bubbleManualReady();
  return {
    ...state,
    bubbleStay: {
      ...state.bubbleStay,
      totalGuests: 2,
      selections: [
        {
          key: "r1",
          accommodationTypeId: 2,
          accommodationSlug: "two-bed-bubble",
          guests: 2,
          assignmentMode: "random",
        },
      ],
    },
  };
}

function sampleBooking(overrides: Partial<ApiBooking> = {}): ApiBooking {
  return {
    booking_reference: "ZLN-REF-1",
    booking_code: "ZLN-CODE-1",
    product_type: "day_use",
    status: "pending_payment",
    total: "500.00",
    currency: "EGP",
    guests: 2,
    hold_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    payment_expires_at: new Date(Date.now() + 8 * 60_000).toISOString(),
    valid_from: "2026-12-15",
    valid_to: "2026-12-15",
    checked_in_at: null,
    checked_out_at: null,
    created_at: new Date().toISOString(),
    bubbles: [],
    ...overrides,
  };
}

describe("prepareBookingPayload V2", () => {
  it("Day Use state creates correct V2 payload", () => {
    const prepared = prepareBookingPayload(dayUseReady(), TYPES);
    expect(prepared?.product).toBe("day_use");
    expect(prepared?.payload).toEqual({
      product_type: "day_use",
      day_use_product_id: 7,
      visit_date: "2026-12-15",
      guests: 2,
      guest_name: "Guest One",
      guest_email: "guest@example.com",
      guest_phone: "+201000000000",
    });
  });

  it("Bubble manual selection creates correct V2 payload", () => {
    const prepared = prepareBookingPayload(bubbleManualReady(), TYPES);
    expect(prepared?.product).toBe("bubble_stay");
    expect(prepared?.payload).toMatchObject({
      product_type: "bubble_stay",
      check_in: "2026-12-10",
      check_out: "2026-12-12",
      guests: 3,
      bubbles: [
        { accommodation_type_id: 2, bubble_id: 4, guests: 2 },
        { accommodation_type_id: 2, bubble_id: 5, guests: 1 },
      ],
    });
    expect(prepared?.payload).not.toHaveProperty("random_assignment");
  });

  it("Bubble random assignment omits bubble_id", () => {
    const prepared = prepareBookingPayload(bubbleRandomReady(), TYPES);
    expect(prepared?.payload).toMatchObject({
      product_type: "bubble_stay",
      random_assignment: true,
      bubbles: [{ accommodation_type_id: 2, guests: 2 }],
    });
    const bubbles = (
      prepared?.payload as unknown as { bubbles: Record<string, unknown>[] }
    ).bubbles;
    expect(bubbles[0]).not.toHaveProperty("bubble_id");
  });

  it("Multiple bubbles submit correctly", () => {
    const prepared = prepareBookingPayload(bubbleManualReady(), TYPES);
    expect(
      (prepared?.payload as { bubbles: unknown[] }).bubbles
    ).toHaveLength(2);
  });

  it("emits no V1 booking fields", () => {
    for (const state of [
      dayUseReady(),
      bubbleManualReady(),
      bubbleRandomReady(),
    ]) {
      const prepared = prepareBookingPayload(state, TYPES);
      expect(prepared?.payload).not.toHaveProperty("accommodation_id");
      expect(prepared?.payload).not.toHaveProperty("check_in_date");
      expect(prepared?.payload).not.toHaveProperty("check_out_date");
      expect(prepared?.payload).not.toHaveProperty("add_ons");
      expect(prepared?.payload).not.toHaveProperty("experiences");
      expect(prepared?.payload).not.toHaveProperty("return_url");
      expect(prepared?.payload).not.toHaveProperty("callback_url");
    }
  });
});

describe("payment helpers", () => {
  it("pay body is { gateway } only", () => {
    expect(buildPaymentInitBody("paymob")).toEqual({ gateway: "paymob" });
    expect(buildPaymentInitBody("mock")).toEqual({ gateway: "mock" });
    expect(buildPaymentInitBody("paymob")).not.toHaveProperty("return_url");
    expect(buildPaymentInitBody("paymob")).not.toHaveProperty("callback_url");
  });

  it("validates payment_url before navigation", () => {
    expect(isSafePaymentUrl("https://accept.paymob.com/pay")).toBe(true);
    expect(isSafePaymentUrl("http://localhost:3000/mock-pay")).toBe(true);
    expect(isSafePaymentUrl("javascript:alert(1)")).toBe(false);
    expect(isSafePaymentUrl("not-a-url")).toBe(false);
    expect(isSafePaymentUrl("")).toBe(false);
  });

  it("navigates to returned payment_url as-is (mock or paymob)", () => {
    const assign = vi.fn();
    navigateAfterPaymentInitiation({
      paymentUrl: "https://api.example/mock-pay?txn=1",
      bookingReference: "BK-REF-123456",
      assign,
    });
    expect(assign).toHaveBeenCalledWith("https://api.example/mock-pay?txn=1");
    expect(assign).not.toHaveBeenCalledWith("/booking/BK-REF-123456");
  });

  it("env mock/paymob/missing/invalid resolve correctly", () => {
    const prev = process.env.NEXT_PUBLIC_PAYMENT_GATEWAY;
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = "mock";
    expect(resolvePaymentGateway()).toBe("mock");
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = "paymob";
    expect(resolvePaymentGateway()).toBe("paymob");
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = "MOCK";
    expect(resolvePaymentGateway()).toBe("mock");
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = "stripe";
    expect(resolvePaymentGateway()).toBe("paymob");
    delete process.env.NEXT_PUBLIC_PAYMENT_GATEWAY;
    expect(resolvePaymentGateway()).toBe("paymob");
    // NODE_ENV production must NOT override explicit mock
    const prevNode = process.env.NODE_ENV;
    // @ts-expect-error test override
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = "mock";
    expect(resolvePaymentGateway()).toBe("mock");
    // @ts-expect-error restore
    process.env.NODE_ENV = prevNode;
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY = prev;
  });

  it("mock payment initiation sends { gateway: mock } and uses payment_url", async () => {
    const persist = vi.fn();
    const navigate = vi.fn();
    const pay = vi.fn(async (ref: string, gateway: "paymob" | "mock") => {
      expect(ref).toBe("BK-MOCK-REF");
      expect(gateway).toBe("mock");
      return {
        payment_url: "https://api.zalinaarabianvillage.com/mock-pay?txn=MOCK-X",
      };
    });
    const runner = new BookingCheckoutRunner({
      pay,
      persist,
      navigate,
      resolveGateway: () => "mock",
    });
    const booking = sampleBooking({
      booking_reference: "BK-MOCK-REF",
    });
    runner.seedBooking(booking);
    await runner.pay(booking);
    expect(pay).toHaveBeenCalledTimes(1);
    expect(runner.lastPaymentBody).toEqual({ gateway: "mock" });
    expect(persist).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(
      "https://api.zalinaarabianvillage.com/mock-pay?txn=MOCK-X",
      "BK-MOCK-REF"
    );
    expect(runner.payCallCount).toBe(1);
    expect(runner.createCallCount).toBe(0);
  });

  it("payment retry uses same booking_reference without second create", async () => {
    const booking = sampleBooking({ booking_reference: "BK-RETRY-1" });
    const createDayUse = vi.fn();
    const pay = vi.fn(async (ref: string, gateway: "paymob" | "mock") => {
      expect(ref).toBe("BK-RETRY-1");
      expect(gateway).toBe("mock");
      return { payment_url: "https://api.example/mock-pay?txn=2" };
    });
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({
      createDayUse,
      pay,
      navigate,
      resolveGateway: () => "mock",
    });
    runner.seedBooking(booking);
    await runner.retryPayment();
    await runner.retryPayment();
    expect(createDayUse).not.toHaveBeenCalled();
    expect(pay).toHaveBeenCalledTimes(2);
    expect(pay.mock.calls.every((c) => c[0] === "BK-RETRY-1")).toBe(true);
    expect(runner.createCallCount).toBe(0);
  });

  it("hold/payment expiry derived from API timestamps", () => {
    const payment = "2026-09-01T12:10:00.000Z";
    const hold = "2026-09-01T12:15:00.000Z";
    expect(
      pickExpiryTimestamp({
        payment_expires_at: payment,
        hold_expires_at: hold,
      })
    ).toBe(Date.parse(payment));
    expect(
      pickExpiryTimestamp({
        payment_expires_at: null,
        hold_expires_at: hold,
      })
    ).toBe(Date.parse(hold));
    expect(formatRemaining(65_000)).toBe("1:05");
    expect(
      isHoldExpired(
        sampleBooking({
          payment_expires_at: new Date(Date.now() - 1000).toISOString(),
        })
      )
    ).toBe(true);
  });
});

describe("payment handoff persistence", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    const sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    vi.stubGlobal("window", { sessionStorage });
    vi.stubGlobal("sessionStorage", sessionStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stores booking_reference/code after create and rejects PII/payment_url", () => {
    const booking = sampleBooking();
    savePendingPaymentBooking(booking);
    const loaded = loadPendingPaymentBooking();
    expect(loaded?.booking_reference).toBe("ZLN-REF-1");
    expect(loaded?.booking_code).toBe("ZLN-CODE-1");
    expect(loaded?.schemaVersion).toBe(PAYMENT_HANDOFF_SCHEMA_VERSION);
    expect(loaded).not.toHaveProperty("guest_email");
    expect(loaded).not.toHaveProperty("payment_url");

    expect(
      parsePendingPaymentHandoff({
        schemaVersion: 2,
        booking_reference: "x",
        booking_code: "y",
        product_type: "day_use",
        guest_email: "nope@example.com",
      })
    ).toBeNull();

    clearPendingPaymentBooking();
    expect(loadPendingPaymentBooking()).toBeNull();
  });
});

describe("BookingCheckoutRunner", () => {
  it("CTA cannot double-create booking", async () => {
    let resolveCreate: (b: ApiBooking) => void = () => undefined;
    const createDayUse = vi.fn(
      () =>
        new Promise<ApiBooking>((resolve) => {
          resolveCreate = resolve;
        })
    );
    const pay = vi.fn(async () => ({
      payment_url: "https://pay.example/ok",
    }));
    const runner = new BookingCheckoutRunner({
      createDayUse,
      pay,
      navigate: vi.fn(),
      persist: vi.fn(),
      resolveGateway: () => "paymob",
    });

    const p1 = runner.reserveAndPay(dayUseReady(), TYPES, 250);
    const p2 = runner.reserveAndPay(dayUseReady(), TYPES, 250);
    await Promise.resolve();
    expect(createDayUse).toHaveBeenCalledTimes(1);
    resolveCreate(sampleBooking({ total: "500.00" }));
    await Promise.all([p1, p2]);
    expect(createDayUse).toHaveBeenCalledTimes(1);
    expect(pay).toHaveBeenCalledTimes(1);
  });

  it("server total replaces estimate and stores references", async () => {
    const booking = sampleBooking({
      total: "520.00",
      booking_reference: "REF-A",
      booking_code: "CODE-A",
    });
    const persist = vi.fn();
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({
      createDayUse: async () => booking,
      pay: async () => ({ payment_url: "https://pay.example/ok" }),
      persist,
      navigate,
      resolveGateway: () => "paymob",
    });

    await runner.reserveAndPay(dayUseReady(), TYPES, 250);
    expect(runner.state.estimateAtCreate).toBe(500);
    expect(runner.state.booking?.total).toBe("520.00");
    expect(runner.state.booking?.booking_reference).toBe("REF-A");
    expect(runner.state.booking?.booking_code).toBe("CODE-A");
    expect(persist).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("https://pay.example/ok", "REF-A");
  });

  it("expired payment disables pay", async () => {
    const booking = sampleBooking({
      payment_expires_at: new Date(Date.now() - 5_000).toISOString(),
    });
    const pay = vi.fn();
    const runner = new BookingCheckoutRunner({ pay });
    runner.seedBooking(booking);
    await runner.retryPayment();
    expect(pay).not.toHaveBeenCalled();
    expect(runner.state.phase).toBe("expired");
  });

  it("pay request uses existing booking reference and paymob body", async () => {
    const booking = sampleBooking();
    const pay = vi.fn(async (ref: string, gateway: "paymob" | "mock") => {
      expect(ref).toBe(booking.booking_reference);
      expect(gateway).toBe("paymob");
      return { payment_url: "https://pay.example/x" };
    });
    const runner = new BookingCheckoutRunner({
      pay,
      resolveGateway: () => "paymob",
      navigate: vi.fn(),
      persist: vi.fn(),
    });
    runner.seedBooking(booking);
    await runner.retryPayment();
    expect(runner.lastPaymentReference).toBe(booking.booking_reference);
    expect(runner.lastPaymentBody).toEqual({ gateway: "paymob" });
  });

  it("rejects malformed payment_url (no navigation)", async () => {
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({
      pay: async () => ({ payment_url: "javascript:evil" }),
      navigate,
      persist: vi.fn(),
      resolveGateway: () => "paymob",
    });
    runner.seedBooking(sampleBooking());
    await runner.retryPayment();
    expect(navigate).not.toHaveBeenCalled();
    expect(runner.state.phase).toBe("error");
  });

  it("persists handoff before redirect", async () => {
    const order: string[] = [];
    const runner = new BookingCheckoutRunner({
      pay: async () => {
        order.push("pay");
        return { payment_url: "https://pay.example/ok" };
      },
      persist: () => {
        order.push("persist");
      },
      navigate: () => {
        order.push("navigate");
      },
      resolveGateway: () => "paymob",
    });
    runner.seedBooking(sampleBooking());
    await runner.retryPayment();
    expect(order).toEqual(["pay", "persist", "navigate"]);
  });

  it("retry payment does NOT create a new booking", async () => {
    const createDayUse = vi.fn();
    let payCalls = 0;
    const pay = vi.fn(async () => {
      payCalls += 1;
      if (payCalls === 1) {
        throw new ApiError("temporary failure", 500);
      }
      return { payment_url: "https://pay.example/ok" };
    });
    const runner = new BookingCheckoutRunner({
      createDayUse,
      pay,
      navigate: vi.fn(),
      persist: vi.fn(),
      resolveGateway: () => "paymob",
    });
    runner.seedBooking(sampleBooking());
    await runner.retryPayment();
    await runner.retryPayment();
    expect(createDayUse).not.toHaveBeenCalled();
    expect(pay).toHaveBeenCalledTimes(2);
    expect(runner.createCallCount).toBe(0);
  });

  it("409 bubble conflict returns conflict kind and clears booking", async () => {
    const onBubbleConflict = vi.fn();
    const runner = new BookingCheckoutRunner({
      createBubbleStay: async () => {
        throw new ApiError("Bubble unavailable", 409);
      },
      onBubbleConflict,
    });
    await runner.reserveAndPay(bubbleManualReady(), TYPES);
    expect(runner.state.error?.kind).toBe("conflict");
    expect(runner.state.booking).toBeNull();
    expect(onBubbleConflict).toHaveBeenCalled();
  });

  it("422 validation errors are preserved", async () => {
    const runner = new BookingCheckoutRunner({
      createDayUse: async () => {
        throw new ApiError("Day Use is currently disabled", 422, {
          visit_date: ["Day Use is currently disabled"],
        });
      },
    });
    await runner.reserveAndPay(dayUseReady(), TYPES, 250);
    expect(runner.state.error?.status).toBe(422);
    expect(runner.state.error?.fieldErrors?.visit_date?.[0]).toContain(
      "disabled"
    );
    expect(mapCreateError(new ApiError("x", 422)).kind).toBe("validation");
  });

  it("429 handled without automatic request storm", async () => {
    const createDayUse = vi.fn(async () => {
      throw new ApiError("Too many requests", 429);
    });
    const runner = new BookingCheckoutRunner({ createDayUse });
    await runner.reserveAndPay(dayUseReady(), TYPES, 250);
    await runner.reserveAndPay(dayUseReady(), TYPES, 250);
    // Second call allowed only after first finished (error phase), still one attempt each — no auto storm
    expect(createDayUse).toHaveBeenCalledTimes(2);
    expect(runner.state.error?.kind).toBe("rate_limit");
  });

  it("random assignment uses server-returned Bubble after create", async () => {
    const booking = sampleBooking({
      product_type: "bubble_stay",
      bubbles: [
        {
          id: 4,
          name_en: "Horus",
          name_ar: "حورس",
          guests: 2,
        },
      ],
    });
    const runner = new BookingCheckoutRunner({
      createBubbleStay: async () => booking,
      pay: async () => ({ payment_url: "https://pay.example/ok" }),
      navigate: vi.fn(),
      persist: vi.fn(),
      resolveGateway: () => "paymob",
    });
    await runner.create(bubbleRandomReady(), TYPES);
    expect(runner.state.booking?.bubbles[0]?.name_en).toBe("Horus");
  });

  it("maps payment already-paid and expired", () => {
    expect(mapPaymentError(new ApiError("paid", 409)).status).toBe(409);
    expect(mapPaymentError(new ApiError("expired", 422)).status).toBe(422);
  });
});

describe("cleanup safeguards", () => {
  it("no frontend webhook path in payment initiation body helpers", () => {
    const body = buildPaymentInitBody("paymob") as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["gateway"]);
  });
});

describe("Observatory create safeguards", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fails closed when cross-tab locks are unavailable", async () => {
    vi.stubGlobal("navigator", {});
    const create = vi.fn();
    const runner = new BookingCheckoutRunner({ createObservatory: create });
    await runner.create({ ...dayUseReady(), productType: "observatory" }, TYPES);
    expect(create).not.toHaveBeenCalled();
    expect(runner.state.phase).toBe("error");
  });

  it.each([409, 422, 429])("retains the marker after an undocumented %i rejection", async (status) => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } });
    vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, callback: (lock: object) => unknown) => callback({}) } });
    const runner = new BookingCheckoutRunner({ createObservatory: async () => { throw new ApiError("rejected", status); } });
    await runner.create({ ...dayUseReady(), productType: "observatory" }, TYPES);
    expect(JSON.parse(values.get("zalina.observatory.create.pending")!)).toEqual({ version: 2, attemptId: expect.any(String) });
  });
});

describe('in-flight checkout safeguards', () => {
  it('does not reset while payment is unresolved', async () => {
    let finish!: (value: any) => void;
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({ pay: () => new Promise(resolve => { finish = resolve; }), resolveGateway: () => 'paymob', persist: () => {}, navigate });
    const booking = sampleBooking();
    const pending = runner.pay(booking);
    expect(runner.reset()).toBe(false);
    expect(runner.state.phase).toBe('initiating_payment');
    finish({ payment_url: 'https://accept.paymob.com/pay' });
    await pending;
    expect(runner.state.phase).toBe('redirecting');
    expect(navigate).toHaveBeenCalledTimes(1);
  });
  it.each(['reject', 'throw', 'busy'])('handles %s lock acquisition without posting', async mode => {
    const createObservatory = vi.fn();
    const request = mode === 'throw' ? () => { throw Error('lock'); } : mode === 'reject' ? () => Promise.reject(Error('lock')) : async (_: any, __: any, cb: any) => cb(null);
    vi.stubGlobal('navigator', { locks: { request } });
    const runner = new BookingCheckoutRunner({ createObservatory });
    await expect(runner.create({ ...dayUseReady(), productType: 'observatory' }, TYPES)).resolves.toBeNull();
    expect(runner.state.phase).toBe('error');
    expect(createObservatory).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});


it("keeps a deferred payment locked across expiry and permits reset after an authoritative rejection", async () => {
  vi.useFakeTimers();
  try {
    const booking = sampleBooking({ hold_expires_at: new Date(Date.now() + 1000).toISOString(), payment_expires_at: new Date(Date.now() + 1000).toISOString() });
    let fail!: (error: Error) => void;
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({ pay: () => new Promise((_, reject) => { fail = reject; }), resolveGateway: () => "paymob", persist: () => {}, navigate });
    const pending = runner.pay(booking);
    vi.advanceTimersByTime(2000);
    expect(isHoldExpired(booking)).toBe(true);
    expect(runner.reset()).toBe(false);
    expect(runner.state.phase).toBe("initiating_payment");
    fail(new ApiError("expired", 422));
    await expect(pending).resolves.toBe(false);
    expect(runner.state.phase).toBe("expired");
    expect(navigate).not.toHaveBeenCalled();
    expect(runner.reset()).toBe(true);
  } finally { vi.useRealTimers(); }
});


describe("Observatory payment recovery gate", () => {
  afterEach(() => vi.unstubAllGlobals());

  function recoveryFixture(promotion: "throw" | "ignore" | "ok", sessionAvailable = false) {
    const markerKey = "zalina.observatory.create.pending";
    const local = new Map<string, string>();
    const session = new Map<string, string>();
    let available = sessionAvailable;
    const makeStore = (data: Map<string, string>) => ({
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
      removeItem: (key: string) => { data.delete(key); },
    });
    const store = makeStore(local);
    vi.stubGlobal("window", {
      localStorage: { ...store, setItem: (key: string, value: string) => {
        if (key === markerKey && JSON.parse(value).version === 1) {
          if (promotion === "throw") throw new Error("promotion failed");
          if (promotion === "ignore") return;
        }
        store.setItem(key, value);
      } },
      get sessionStorage() { if (!available) throw new Error("session unavailable"); return makeStore(session); },
    });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, __: unknown, cb: (lock: object) => unknown) => cb({}) } });
    const booking = sampleBooking({ product_type: "observatory" });
    const state = { ...dayUseReady(), productType: "observatory" as const };
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 2 };
    const create = vi.fn().mockResolvedValue(booking);
    const pay = vi.fn().mockResolvedValue({ payment_url: "https://accept.paymob.com/pay" });
    const navigate = vi.fn();
    const runner = new BookingCheckoutRunner({ createObservatory: create, pay, navigate, resolveGateway: () => "paymob" });
    return { runner, state, booking, create, pay, navigate, local, markerKey, enableSession: () => { available = true; } };
  }

  it.each(["throw", "ignore"] as const)("blocks retry after %s marker promotion and unavailable session", async promotion => {
    const f = recoveryFixture(promotion);
    await f.runner.reserveAndPay(f.state, TYPES);
    expect(f.runner.state.booking).toEqual(f.booking);
    expect(f.runner.state.phase).toBe("error");
    expect(JSON.parse(f.local.get(f.markerKey)!).version).toBe(2);
    await f.runner.retryPayment();
    f.enableSession();
    await f.runner.retryPayment();
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.pay).not.toHaveBeenCalled();
    expect(f.navigate).not.toHaveBeenCalled();
    expect(JSON.parse(f.local.get(f.markerKey)!).version).toBe(2);
  });

  it("retries the same booking when matching marker exists and session storage becomes available", async () => {
    const f = recoveryFixture("ok");
    await f.runner.reserveAndPay(f.state, TYPES);
    expect(f.runner.state.phase).toBe("error");
    await f.runner.retryPayment();
    expect(f.pay).not.toHaveBeenCalled();
    f.enableSession();
    await f.runner.retryPayment();
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.pay).toHaveBeenCalledTimes(1);
    expect(f.navigate).toHaveBeenCalledTimes(1);
    expect(loadPendingPaymentBooking()?.booking_reference).toBe(f.booking.booking_reference);
  });

  it("blocks redirect if the known marker changes while payment is in flight", async () => {
    const f = recoveryFixture("ok", true);
    f.pay.mockImplementationOnce(async () => {
      f.local.set(f.markerKey, JSON.stringify({ version: 2, attemptId: "different" }));
      return { payment_url: "https://accept.paymob.com/pay" };
    });
    await f.runner.reserveAndPay(f.state, TYPES);
    expect(f.pay).toHaveBeenCalledTimes(1);
    expect(f.navigate).not.toHaveBeenCalled();
    expect(f.runner.state.phase).toBe("error");
    expect(JSON.parse(f.local.get(f.markerKey)!).attemptId).toBe("different");
  });
});

describe("event restriction checkout rejection",()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it.each([false,true])("releases only the matching Observatory attempt after definite rejection (changed=%s)",async changed=>{
    const values=new Map<string,string>();
    const key="zalina.observatory.create.pending";
    const replacement=JSON.stringify({version:2,attemptId:"another-attempt"});
    vi.stubGlobal("window",{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)}});
    vi.stubGlobal("navigator",{locks:{request:async (_:string,__:unknown,callback:(lock:object)=>unknown)=>callback({})}});
    const create=vi.fn(async()=>{
      expect(JSON.parse(values.get(key)!).version).toBe(2);
      if(changed)values.set(key,replacement);
      throw new ApiError("Choose another date",409,{date:["2099-12-15"]},undefined,undefined,"EVENT_BOOKING_RESTRICTED");
    });
    const pay=vi.fn(),onEventRestriction=vi.fn();
    const runner=new BookingCheckoutRunner({createObservatory:create,pay,onEventRestriction});
    const state={...dayUseReady(),productType:"observatory" as const,dayUse:{productId:null,visitDate:"2099-12-15",guests:2}};
    await runner.reserveAndPay(state,TYPES);
    expect(create).toHaveBeenCalledTimes(1);
    expect(pay).not.toHaveBeenCalled();
    expect(runner.state.booking).toBeNull();
    if(changed){
      expect(values.get(key)).toBe(replacement);
      expect(runner.state.error?.kind).toBe("network");
      expect(onEventRestriction).not.toHaveBeenCalled();
    }else{
      expect(values.has(key)).toBe(false);
      expect(runner.state.error?.kind).toBe("event_restriction");
      expect(onEventRestriction).toHaveBeenCalledWith("Choose another date");
    }
  });
  it("clears the Observatory marker after a closed refusal and allows a later attempt", async()=>{
    const values=new Map<string,string>();
    const key="zalina.observatory.create.pending";
    vi.stubGlobal("window",{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)}});
    vi.stubGlobal("navigator",{locks:{request:async (_:string,__:unknown,callback:(lock:object)=>unknown)=>callback({})}});
    const create=vi.fn().mockRejectedValueOnce(new ApiError("Closed",403,undefined,undefined,undefined,"WEBSITE_BOOKING_CLOSED")).mockRejectedValueOnce(new Error("network"));
    const runner=new BookingCheckoutRunner({createObservatory:create});
    const state={...dayUseReady(),productType:"observatory" as const,dayUse:{productId:null,visitDate:"2099-12-15",guests:2}};
    await runner.create(state,TYPES);
    expect(values.has(key)).toBe(false);
    await runner.create(state,TYPES);
    expect(create).toHaveBeenCalledTimes(2);
    expect(values.has(key)).toBe(true);
  });
  it.each(["day_use","bubble_stay"] as const)("does not pay or treat a restricted %s date as inventory conflict",async product=>{
    const rejected=vi.fn(async()=>{throw new ApiError("Choose another date",409,{date:["2026-12-10"]},undefined,undefined,"EVENT_BOOKING_RESTRICTED");});
    const pay=vi.fn(),onEventRestriction=vi.fn(),onBubbleConflict=vi.fn();
    const runner=new BookingCheckoutRunner({createDayUse:rejected,createBubbleStay:rejected,pay,onEventRestriction,onBubbleConflict,persist:vi.fn()});
    await runner.reserveAndPay(product==="day_use"?dayUseReady():bubbleManualReady(),TYPES,100,"en");
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(pay).not.toHaveBeenCalled();
    expect(runner.state.booking).toBeNull();
    expect(runner.state.error?.kind).toBe("event_restriction");
    expect(onEventRestriction).toHaveBeenCalledWith("Choose another date");
    expect(onBubbleConflict).not.toHaveBeenCalled();
  });
});
