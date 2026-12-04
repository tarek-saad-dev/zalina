import { describe, expect, it, vi } from "vitest";
import { isObservatoryCreateBlocked } from "../observatory-sales";
import { normalizeBooking } from "../adapters";
import { canShowBookingQr } from "@/components/booking-status/bookingStatusModel";

describe("Observatory safety and recovery", () => {
  it("fails closed for new Observatory bookings, without blocking recovery or other products", () => {
    expect(isObservatoryCreateBlocked("POST", ["bookings"], '{"product_type":"observatory"}', undefined)).toBe(true);
    expect(isObservatoryCreateBlocked("POST", ["bookings"], '{"product_type":"observatory"}', "true")).toBe(false);
    expect(isObservatoryCreateBlocked("POST", ["bookings", "ref", "pay"], '{}', undefined)).toBe(false);
    expect(isObservatoryCreateBlocked("POST", ["bookings"], '{"product_type":"day_use"}', undefined)).toBe(false);
    expect(isObservatoryCreateBlocked("POST", ["bookings"], 'invalid', undefined)).toBe(true);
  });
  it("retains public product and booking credential and requires it for a confirmed QR", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test");
    const booking = normalizeBooking({ booking_reference: "ref", booking_code: "code", product_type: "observatory", status: "confirmed", total: "2100.00", currency: "USD", guests: 3, valid_from: "2026-12-15", valid_to: "2026-12-15", created_at: "", tickets_count: 1, observatory_product: { id: 1, slug: "zalina-observatory", name_en: "Observatory", name_ar: "المرصد" }, credential: { type: "booking", booking_code: "code", lookup_path: "/api/v1/tickets/code", qr_payload_url: "https://api.example.test/api/v1/tickets/code" } });
    expect(booking.observatory_product?.name_ar).toBe("المرصد");
    expect(booking.credential?.qr_payload_url).toBe("https://api.example.test/api/v1/tickets/code");
    expect(canShowBookingQr(booking)).toBe(true);
    expect(canShowBookingQr({ ...booking, credential: null })).toBe(false);
    expect(canShowBookingQr({ ...booking, status: "pending_payment" })).toBe(false);
    expect(canShowBookingQr({ ...booking, status: "unknown" })).toBe(false);
    for (const url of [
      "https://attacker.example/api/v1/tickets/code",
      "//api.example.test/api/v1/tickets/code",
      "https://api.example.test/api/v1/tickets/other",
      "https://api.example.test/api/v1/tickets/code?x=1",
      "https://api.example.test/api/v1/tickets/code#x",
      "https://api.example.test@attacker.example/api/v1/tickets/code",
    ]) {
      expect(canShowBookingQr({ ...booking, credential: { ...booking.credential!, qr_payload_url: url } })).toBe(false);
    }
    expect(canShowBookingQr({ ...booking, credential: { ...booking.credential!, qr_payload_url: "" } })).toBe(true);
    expect(canShowBookingQr({ ...booking, credential: { ...booking.credential!, booking_code: "other" } })).toBe(false);
    vi.unstubAllEnvs();
  });
});
