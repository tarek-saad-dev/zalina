import { afterEach, expect, it, vi } from "vitest";
import { guardBookingCreate } from "../guardBookingCreate";
import { ApiError } from "@/lib/api";

afterEach(() => vi.unstubAllGlobals());

function browser() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  } });
  vi.stubGlobal("navigator", { locks: { request: async (_key: string, _options: unknown, callback: (lock: object) => unknown) => callback({}) } });
}

it.each(["day_use", "bubble_stay", "wedding"])("blocks another %s create after a network failure", async (product) => {
  browser();
  const create = vi.fn().mockRejectedValue(new TypeError("network"));
  await expect(guardBookingCreate(product, create, () => {})).rejects.toThrow();
  await expect(guardBookingCreate(product, create, () => {})).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(1);
});

it("allows another attempt after a definitive validation rejection", async () => {
  browser();
  const create = vi.fn().mockRejectedValueOnce(new ApiError("Invalid", 422)).mockResolvedValueOnce("created");
  await expect(guardBookingCreate("wedding", create, () => {})).rejects.toThrow();
  await expect(guardBookingCreate("wedding", create, () => {})).resolves.toBe("created");
});


it.each(["day_use", "bubble_stay", "wedding"])("keeps the %s marker when persistence fails", async (product) => {
  browser();
  const create = vi.fn().mockResolvedValue("created");
  await expect(guardBookingCreate(product, create, () => { throw new Error("storage"); })).rejects.toThrow();
  await expect(guardBookingCreate(product, create, () => {})).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(1);
});

it("allows retry after the proxy refuses a closed product, but not an unrelated 403", async () => {
  browser();
  const create = vi.fn().mockRejectedValueOnce(new ApiError("Closed", 403, undefined, undefined, undefined, "WEBSITE_BOOKING_CLOSED")).mockRejectedValueOnce(new ApiError("Forbidden", 403));
  await expect(guardBookingCreate("wedding", create, () => {})).rejects.toMatchObject({ code: "WEBSITE_BOOKING_CLOSED" });
  await expect(guardBookingCreate("wedding", create, () => {})).rejects.toThrow();
  await expect(guardBookingCreate("wedding", create, () => {})).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(2);
});


it("retains the marker until persistence finishes, then permits a later attempt", async () => {
  browser();
  const create = vi.fn().mockResolvedValue("created");
  await guardBookingCreate("wedding", create, () => {
    expect(window.localStorage.getItem("zalina.wedding.create.pending")).toBe("pending");
  });
  expect(window.localStorage.getItem("zalina.wedding.create.pending")).toBeNull();
});
