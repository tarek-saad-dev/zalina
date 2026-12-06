import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EventBooking, EventEdition, EventAvailability, EventStatusOnly } from "@/lib/api/events";

const mocks = vi.hoisted(() => ({ availability: vi.fn(), createBooking: vi.fn(), push: vi.fn(), refresh: vi.fn(async () => undefined), pay: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ children, href }: any) => React.createElement("a", { href }, children) }));
vi.mock("@/lib/api/events", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/api/events")>(), getEventAvailability: mocks.availability, createEventBooking: mocks.createBooking }));
vi.mock("@/lib/api/payments", () => ({ initiatePayment: mocks.pay }));
import { EventAnnouncementView } from "../EventAnnouncement";
import { EventLanding } from "../EventLanding";
import { EventBookingStatus } from "../EventBookingStatus";
import { ApiError } from "@/lib/api/types";

const pkg = (id: number, price: string) => ({ id, name_en: `Package ${id}`, name_ar: `باقة ${id}`, description_en: null, description_ar: null, guests_per_package: 2, website_price: price, image_url: null, is_purchasable: true, remaining_units: null, max_purchasable_units: null, is_active: true });
const event: EventEdition = { availability_state: "booking_open", slug: "sample", event_edition_id: 5, name_en: "Event", name_ar: "فعالية", description_en: null, description_ar: null, cover_url: null, gallery: [], event_starts_at: null, event_ends_at: null, admission_opens_at: null, admission_closes_at: null, sales_opens_at: null, sales_closes_at: null, currency: "EGP", packages: [pkg(1, "0.00"), pkg(2, "12.50")], remaining_guest_capacity: 10, public_sales_enabled: true, purchase_enabled: true };
const available: EventAvailability = { availability_state: "booking_open", remaining_guest_capacity: 10, sales_enabled: true, packages: event.packages.map(({ id, remaining_units, max_purchasable_units, is_purchasable }) => ({ id, remaining_units, max_purchasable_units, is_purchasable })) };
const booking: EventBooking = { booking_reference: "EV-TEST-1", booking_code: "CODE", product_type: "event", status: "confirmed", operational_status: null, total: "0.00", currency: "EGP", guests: 2, hold_expires_at: null, payment_expires_at: null, valid_from: null, valid_to: null, requires_payment: false };
const announcement = { type: "card" as const, title_en: "First", title_ar: "أول", description_en: null, description_ar: null, image_url: null, event_edition_id: 5, edition_slug: "sample", landing_path: "/events/sample" };
let rendered: ReactTestRenderer | undefined;
const text = () => JSON.stringify(rendered!.toJSON());
afterEach(() => { if (rendered) act(() => rendered!.unmount()); rendered = undefined; vi.clearAllMocks(); vi.unstubAllGlobals(); });
function storage() { const data = new Map<string, string>(); vi.stubGlobal("sessionStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) }); return data; }

describe("Event screen acceptance", () => {
  it("renders card and banner replacements and clears invalid announcements", () => {
    act(() => { rendered = create(React.createElement(EventAnnouncementView, { announcement, locale: "en" })); });
    expect(text()).toContain("First"); expect(text()).toContain("/events/sample");
    expect(rendered!.root.findAllByProps({className:"event-card-atmosphere__cover"})).toHaveLength(1);
    expect(rendered!.root.findAllByProps({className:"event-banner-atmosphere__cover"})).toHaveLength(0);
    act(() => rendered!.update(React.createElement(EventAnnouncementView, { announcement: { ...announcement, type: "banner", title_en: "Replacement" }, locale: "en" })));
    expect(text()).toContain("Replacement"); expect(text()).not.toContain("First");
    expect(rendered!.root.findAllByProps({className:"event-banner-atmosphere__cover"})).toHaveLength(1);
    expect(rendered!.root.findAllByProps({className:"event-card-atmosphere__cover"})).toHaveLength(0);
    act(() => rendered!.update(React.createElement(EventAnnouncementView, { announcement: { ...announcement, landing_path: "//evil.invalid" }, locale: "en" })));
    expect(rendered!.toJSON()).toBeNull();
  });
  it.each(["en", "ar"] as const)("uses locale-prefixed document links for event navigation (%s)", locale => {
    act(() => { rendered = create(React.createElement(EventAnnouncementView, { announcement, locale, edition: event })); });
    const links = rendered!.root.findAllByType("a");
    expect(links.map(link => link.props.href)).toEqual([`/${locale}/events/sample#event-packages`, `/${locale}/events/sample`]);
    expect(links.every(link => link.props.onClick === undefined)).toBe(true);
  });
  it("uses authoritative edition details and hides booking CTA in preview or closed sales", () => {
    const dated = { ...event, event_starts_at: "2027-01-01T18:00:00Z" };
    act(() => { rendered = create(React.createElement(EventAnnouncementView, { announcement, locale: "en", edition: dated })); });
    expect(text()).toContain("Booking open"); expect(text()).toContain("/events/sample#event-packages"); expect(text()).toContain("2027");
    act(() => rendered!.update(React.createElement(EventAnnouncementView, { announcement, locale: "en", edition: { ...dated, purchase_enabled: false } })));
    expect(text()).not.toContain("#event-packages");
    act(() => rendered!.update(React.createElement(EventAnnouncementView, { announcement, locale: "en", edition: dated, preview: true })));
    expect(text()).toContain("Preview"); expect(rendered!.root.findAllByType("a")).toHaveLength(0); expect(text()).not.toContain("2027");
  });
  it.each(["sales_not_open", "booking_open", "sold_out", "sales_closed", "archived", "cancelled"] as const)("renders %s without commercial content for status-only editions", async state => {
    storage(); mocks.availability.mockResolvedValue(available);
    const value: EventEdition | EventStatusOnly = state === "archived" || state === "cancelled" ? { availability_state: state, slug: event.slug, event_edition_id: event.event_edition_id, name_en: event.name_en, name_ar: event.name_ar, is_cancelled: state === "cancelled", public_sales_enabled: false, purchase_enabled: false as const } : { ...event, availability_state: state };
    await act(async () => { rendered = create(React.createElement(EventLanding, { event: value, locale: "en", preview: false })); });
    expect(text()).toContain(state === "archived" ? "Event archived" : state === "cancelled" ? "Event cancelled" : state === "sold_out" ? "Sold out" : state === "sales_closed" ? "Sales closed" : state === "sales_not_open" ? "Sales have not opened" : "Booking open");
    if (state === "archived" || state === "cancelled") expect(text()).not.toContain("Package 1");
  });
  it.each(["en","ar"] as const)("renders unlimited single-day packages and enables quantity selection (%s)", async locale => {
    storage(); mocks.availability.mockResolvedValue({...available,remaining_guest_capacity:null,unlimited:true});
    const edition = {...event,remaining_guest_capacity:null,unlimited:true,currency:"USD",packages:[pkg(1,"300.00"),pkg(2,"500.00")],schedule_meta:{resolved_visit_date:"2026-12-31",is_single_day:true,visit_date_required:false},date_availability:[]};
    await act(async()=>{rendered=create(React.createElement(EventLanding,{event:edition,locale,preview:false}));});
    expect(text()).toContain("300.00");expect(text()).toContain("500.00");
    const inputs=rendered!.root.findAllByType("input").filter(i=>i.props.type==="number");
    expect(inputs).toHaveLength(2);
    act(()=>inputs[0].props.onChange({target:{value:"50"}}));
    expect(text()).toContain("15000.00");
    expect(mocks.createBooking).not.toHaveBeenCalled();
  });
  it.each(["en","ar"] as const)("keeps event browsing open but closes new bookings (%s)", async locale => {
    storage();
    await act(async()=>{rendered=create(React.createElement(EventLanding,{event,locale,preview:false,bookingsEnabled:false}));});
    expect(text()).toContain(locale==="ar"?"الحجز قريبًا":"Booking coming soon");
    expect(text()).toContain(locale==="ar"?"باقة 1":"Package 1");
    expect(rendered!.root.findAllByType("form")).toHaveLength(0);
    const packages = rendered!.root.findAllByType("section").find(node=>node.props.id==="event-packages");
    expect(packages).toBeDefined();
    expect(packages?.props.onSubmit).toBeUndefined();
    expect(text()).toContain(locale==="ar"?"استكشف الباقات":"Explore the packages");
    expect(rendered!.root.findAllByType("input")).toHaveLength(0);
    expect(mocks.availability).not.toHaveBeenCalled();
    expect(mocks.createBooking).not.toHaveBeenCalled();
    act(()=>{rendered!.update(React.createElement(EventAnnouncementView,{announcement,locale,edition:event,bookingsEnabled:false}));});
    expect(text()).toContain(locale==="ar"?"الحجز قريبًا":"Booking coming soon");
    expect(rendered!.root.findAllByType("a").map(a=>a.props.href)).toEqual([`/${locale}/events/sample`]);
  });
  it.each(["en","ar"] as const)("renders dates only in event hero and details, without the timeline (%s)", async locale => {
    // This acceptance suite uses Node + react-test-renderer, not a DOM.
    // Supply only the visibility event API used by the real countdown.
    const visibilityEvents = new EventTarget();
    const addVisibilityListener = vi.spyOn(visibilityEvents, "addEventListener");
    const removeVisibilityListener = vi.spyOn(visibilityEvents, "removeEventListener");
    vi.stubGlobal("document", visibilityEvents);
    const ar = locale === "ar";
    const start = "2026-12-30T22:00:00Z"; // 31 December midnight in Cairo.
    const end = "2026-12-31T21:00:00Z";
    const close = "2026-12-31T22:00:00Z"; // 1 January in Cairo.
    const edition = { ...event, event_starts_at: start, event_ends_at: end, admission_opens_at: start, admission_closes_at: close };
    await act(async()=>{rendered=create(React.createElement(EventLanding,{event:edition,locale,preview:true}));});
    const hero=rendered!.root.findByProps({className:"event-landing-hero__details"});
    expect(hero.findAllByType("small").map(n=>n.props.children)).toEqual(ar?["التاريخ","المكان"]:["THE DATE","THE VENUE"]);
    expect(rendered!.root.findAllByProps({className:"event-schedule-section"})).toHaveLength(0);
    expect(rendered!.root.findAllByProps({className:"event-schedule-card"})).toHaveLength(0);
    const rows=rendered!.root.findAllByProps({className:"event-info-row"});
    expect(rows[0].findByType("p").findAllByType("br")).toHaveLength(0);
    expect(rows[1].findByType("p").findAllByType("br")).toHaveLength(1);
    const long=new Intl.DateTimeFormat(ar?"ar-EG":"en-GB",{dateStyle:"long",timeZone:"Africa/Cairo"});
    // React fragments carry Fiber owner references; inspect rendered host text, not element props.
    const paragraphText = (index: number) => rows[index].findByType("p").children
      .filter((child): child is string => typeof child === "string").join("");
    expect(paragraphText(0)).toBe(long.format(new Date(start)));
    expect(paragraphText(1)).toBe(long.format(new Date(start)) + (ar ? "حتى " : "Until ") + long.format(new Date(close)));
    expect(paragraphText(1)).not.toMatch(/[0-9٠-٩۰-۹]{1,2}:[0-9٠-٩۰-۹]{2}/);
    act(()=>rendered!.update(React.createElement(EventLanding,{event:edition,locale,preview:false,bookingsEnabled:false})));
    expect(rendered!.root.findAllByProps({className:"event-schedule-section"})).toHaveLength(0);
    const nav=rendered!.root.findByProps({className:"event-journey-nav"});
    expect(nav.findAllByType("a").map(a=>a.props.href)).toContain("#event-overview-title");
    expect(nav.findAllByType("a").map(a=>a.props.href)).toContain("#event-packages");
    expect(nav.findAllByType("a").map(a=>a.props.href)).not.toContain("#event-schedule-title");
    expect(rendered!.root.findAllByType("form")).toHaveLength(0);
    expect(mocks.availability).not.toHaveBeenCalled();
    expect(mocks.createBooking).not.toHaveBeenCalled();
    expect(addVisibilityListener).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    // Explicitly verify cleanup before afterEach restores the stubbed document.
    act(()=>rendered!.unmount());
    rendered = undefined;
    expect(removeVisibilityListener).toHaveBeenCalledWith("visibilitychange", addVisibilityListener.mock.calls[0][1]);
  });
  it("allows only one availability refresh while a request is pending", async () => {
    storage();
    let finish!: (value: EventAvailability) => void;
    const pending = new Promise<EventAvailability>(resolve => { finish = resolve; });
    mocks.availability.mockReturnValue(pending);
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    const button = rendered!.root.findAllByType("button").find(b => b.props.children === "Refresh availability")!;
    expect(button.props.disabled).toBe(true);
    await act(async () => { button.props.onClick(); button.props.onClick(); });
    expect(mocks.availability).toHaveBeenCalledTimes(1);
    await act(async () => { finish(available); });
    expect(rendered!.root.findAllByType("input").filter(i => i.props.type === "number")).toHaveLength(2);
  });
  it("blocks preview purchases and does not fetch availability", async () => {
    storage(); await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "ar", preview: true })); });
    expect(text()).toContain("معاينة"); expect(rendered!.root.findAllByType("button")).toHaveLength(0); expect(mocks.availability).not.toHaveBeenCalled();
  });
  it("fails closed when browser storage is blocked", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); } });
    mocks.availability.mockResolvedValue(available);
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    expect(text()).toContain("Booking is unavailable when browser storage is disabled.");
    expect(mocks.createBooking).not.toHaveBeenCalled();
    expect(rendered!.root.findAllByType("button").some(b => b.props.children === "Book now")).toBe(false);
  });
  it("creates exactly one mixed-package booking despite duplicate submit", async () => {
    storage(); mocks.availability.mockResolvedValue(available); mocks.createBooking.mockResolvedValue(booking);
    vi.stubGlobal("FormData", class { get(k: string) { return ({ name: "Guest", email: "guest@example.invalid", phone: "000" } as Record<string, string>)[k]; } });
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    const inputs = rendered!.root.findAllByType("input").filter(i => i.props.type === "number");
    act(() => { inputs[0].props.onChange({ target: { value: "1" } }); });
    act(() => { inputs[1].props.onChange({ target: { value: "2" } }); });
    expect(text()).toContain("25.00");
    const form = rendered!.root.findByType("form");
    await act(async () => { const e = { preventDefault() {}, currentTarget: {} }; await Promise.all([form.props.onSubmit(e), form.props.onSubmit(e)]); });
    expect(mocks.createBooking).toHaveBeenCalledTimes(1);
    expect(mocks.createBooking).toHaveBeenCalledWith({ event_edition_id: 5, packages: [{ package_id: 1, quantity: 1 }, { package_id: 2, quantity: 2 }], guest_name: "Guest", guest_email: "guest@example.invalid", guest_phone: "000" }, "en");
    expect(mocks.push).toHaveBeenCalledWith("/en/events/booking/EV-TEST-1");
  });
  it("clears a definitive closed refusal so a customer can book after reopening", async () => {
    const saved = storage(); mocks.availability.mockResolvedValue(available);
    mocks.createBooking.mockRejectedValueOnce(new ApiError("Closed", 403, undefined, undefined, undefined, "WEBSITE_BOOKING_CLOSED")).mockResolvedValueOnce(booking);
    vi.stubGlobal("FormData", class { get(k: string) { return ({ name: "Guest", email: "guest@example.invalid", phone: "000" } as Record<string, string>)[k]; } });
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    act(() => rendered!.root.findAllByType("input").find(i => i.props.type === "number")!.props.onChange({ target: { value: "1" } }));
    await act(async () => { await rendered!.root.findByType("form").props.onSubmit({ preventDefault() {}, currentTarget: {} }); });
    expect(saved.has("event-create-uncertain:sample")).toBe(false);
    await act(async () => { await rendered!.root.findByType("form").props.onSubmit({ preventDefault() {}, currentTarget: {} }); });
    expect(mocks.createBooking).toHaveBeenCalledTimes(2);
    expect(mocks.push).toHaveBeenCalledWith("/en/events/booking/EV-TEST-1");
  });
  it("blocks repeat submission after an ambiguous create, including after remount", async () => {
    const saved = storage(); mocks.availability.mockResolvedValue(available); mocks.createBooking.mockRejectedValue(new Error("connection lost"));
    vi.stubGlobal("FormData", class { get(k: string) { return ({ name: "Guest", email: "guest@example.invalid", phone: "000" } as Record<string, string>)[k]; } });
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    act(() => rendered!.root.findAllByType("input").find(i => i.props.type === "number")!.props.onChange({ target: { value: "1" } }));
    await act(async () => { await rendered!.root.findByType("form").props.onSubmit({ preventDefault() {}, currentTarget: {} }); });
    expect(mocks.createBooking).toHaveBeenCalledTimes(1); expect(saved.get("event-create-uncertain:sample")).toBe("1"); expect(text()).toContain("may have been created");
    act(() => rendered!.unmount());
    await act(async () => { rendered = create(React.createElement(EventLanding, { event, locale: "en", preview: false })); });
    expect(text()).toContain("may have been created"); expect(rendered!.root.findAllByType("button").every(b => b.props.children !== "Book now")).toBe(true);
  });
  it("renders pending checkout with a server deadline without claiming confirmation", () => {
    const pending = { ...booking, status:"pending_payment", total:"12.50", requires_payment:true, hold_expires_at:"2099-01-01T00:00:00Z" };
    act(() => { rendered = create(React.createElement(EventBookingStatus,{reference:pending.booking_reference,locale:"en",booking:pending,refresh:vi.fn(async()=>undefined),fresh:true,inFlight:{current:false}})); });
    expect(text()).toContain("Payment window remaining"); expect(text()).toContain("Continue to payment"); expect(text()).not.toContain("Your reservation is confirmed"); expect(mocks.pay).not.toHaveBeenCalled();
  });
  it("does not offer payment after the hold expires", () => {
    const expired = { ...booking, status: "pending_payment", total: "12.50", requires_payment: true, hold_expires_at: "2000-01-01T00:00:00Z" };
    act(() => { rendered = create(React.createElement(EventBookingStatus, { reference: "EV-TEST-1", locale: "en", booking: expired, refresh: vi.fn(async () => undefined), fresh: true, inFlight: { current: false } })); });
    expect(text()).not.toContain("Continue to payment"); expect(mocks.pay).not.toHaveBeenCalled();
    expect(rendered!.root.findAllByProps({"data-event-checkout-state":"blocked"})).toHaveLength(1);
    expect(text()).toContain("The payment window has ended."); expect(text()).not.toContain("Payment window remaining");
  });
  it("refreshes on a payment conflict and does not automatically retry", async () => {
    const pending = { ...booking, status: "pending_payment", total: "12.50", requires_payment: true, hold_expires_at: "2099-01-01T00:00:00Z" };
    const refresh = vi.fn().mockResolvedValue(undefined); mocks.pay.mockRejectedValue(new ApiError("Conflict", 409));
    act(() => { rendered = create(React.createElement(EventBookingStatus, { reference: "EV-TEST-1", locale: "en", booking: pending, refresh, fresh: true, inFlight: { current: false } })); });
    const button = rendered!.root.findAllByType("button").find(b => b.props.children === "Continue to payment")!;
    await act(async () => { await button.props.onClick(); });
    expect(mocks.pay).toHaveBeenCalledTimes(1); expect(refresh).toHaveBeenCalledTimes(1); expect(text()).not.toContain("Continue to payment");
  });
  it("requires a new authoritative status snapshot before allowing a manual payment retry", async () => {
    const pending = { ...booking, status: "pending_payment", total: "12.50", requires_payment: true, hold_expires_at: "2099-01-01T00:00:00Z" };
    const refresh = vi.fn(async () => undefined);
    const props = { reference: pending.booking_reference, locale: "en", booking: pending, refresh, fresh: true, inFlight: { current: false } };
    mocks.pay.mockRejectedValue(new Error("connection lost"));
    await act(async () => { rendered = create(React.createElement(EventBookingStatus, props)); });
    const pay = () => rendered!.root.findAllByType("button").find(b => b.props.children === "Continue to payment");
    await act(async () => { await pay()!.props.onClick(); });
    expect(pay()).toBeUndefined();
    await act(async () => { rendered!.root.findAllByType("button").find(b => b.props.children === "Refresh")!.props.onClick(); });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(pay()).toBeUndefined();
    await act(async () => { rendered!.update(React.createElement(EventBookingStatus, { ...props, fresh: false })); });
    expect(pay()).toBeUndefined();
    await act(async () => { rendered!.update(React.createElement(EventBookingStatus, { ...props, booking: { ...pending }, fresh: true })); });
    expect(pay()).toBeDefined();
    expect(mocks.pay).toHaveBeenCalledTimes(1);
    await act(async () => { await pay()!.props.onClick(); });
    expect(mocks.pay).toHaveBeenCalledTimes(2);
    expect(pay()).toBeUndefined();
  });
  it("shows pending and failed fulfillment and distinguishes invalidated tickets without offering payment", () => {
    const tickets = [{ ticket_code: "T-1", package_name_en: "Table", package_name_ar: null, guests_per_package: 2, status: "valid" as const }, { ticket_code: "T-2", package_name_en: null, package_name_ar: null, guests_per_package: null, status: "invalidated" as const }];
    const props: React.ComponentProps<typeof EventBookingStatus> = { reference: "EV-TEST-1", locale: "en", booking: { ...booking, status: "paid", ticket_fulfillment_status: "processing" as const, tickets }, refresh: vi.fn(async () => undefined), fresh: true, inFlight: { current: false } };
    act(() => { rendered = create(React.createElement(EventBookingStatus, props)); });
    expect(rendered!.root.findAllByProps({"data-ticket-state":"valid"})).toHaveLength(1);
    expect(rendered!.root.findAllByProps({"data-ticket-state":"invalidated"})).toHaveLength(1);
    expect(text()).toContain("being prepared"); expect(text()).toContain("Valid for admission"); expect(text()).toContain("Invalidated"); expect(text()).not.toContain("Continue to payment");
    act(() => rendered!.update(React.createElement(EventBookingStatus, { ...props, booking: { ...props.booking, ticket_fulfillment_status: "failed" as const } })));
    expect(text()).toContain("contact support"); expect(text()).not.toContain("Continue to payment");
  });
});
