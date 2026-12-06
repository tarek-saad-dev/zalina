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
  await expect(guardBookingCreate(product, create)).rejects.toThrow();
  await expect(guardBookingCreate(product, create)).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(1);
});

it("allows another attempt after a definitive validation rejection", async () => {
  browser();
  const create = vi.fn().mockRejectedValueOnce(new ApiError("Invalid", 422)).mockResolvedValueOnce("created");
  await expect(guardBookingCreate("wedding", create)).rejects.toThrow();
  await expect(guardBookingCreate("wedding", create)).resolves.toBe("created");
});
