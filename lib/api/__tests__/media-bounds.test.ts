import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMediaRequestCache, listMediaForModel } from "../media";

const response = () => new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });

describe("bounded public media reads", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
  });
  afterEach(() => {
    clearMediaRequestCache();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("aborts stalled headers and releases the key for a later request", async () => {
    let signal: AbortSignal | undefined;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      signal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    });
    const first = listMediaForModel("zone", 1);
    expect(listMediaForModel("zones", 1)).toBe(first);
    await vi.advanceTimersByTimeAsync(5000);
    expect(signal?.aborted).toBe(true);
    await expect(first).resolves.toEqual([]);
    fetch.mockResolvedValue(response());
    await expect(listMediaForModel("zone", 1)).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("aborts a stalled response body", async () => {
    let signal: AbortSignal;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return { ok: true, status: 200, headers: new Headers(), json: () => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))) } as Response;
    });
    const result = listMediaForModel("zone", 2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(signal!.aborted).toBe(true);
    await expect(result).resolves.toEqual([]);
  });

  it("isolates owners, locales and delimiter-containing IDs", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => response());
    await Promise.all([listMediaForModel("zone", "a:en", "ar"), listMediaForModel("zone", "a", "en"), listMediaForModel("experience", "a:en", "ar"), listMediaForModel("zone", "a:en", "en")]);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("retains public revalidation and retries a failed read only on a later call", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("offline")).mockImplementation(async () => response());
    await expect(listMediaForModel("zone", "uuid-123", "ar")).resolves.toEqual([]);
    await expect(listMediaForModel("zone", "uuid-123", "ar")).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1]).toMatchObject({ next: { revalidate: 60 } });
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get("Accept-Language")).toBe("ar");
  });

  it("releases a key if normalization rejects", async () => {
    const malformed = { length: 1, forEach: () => { throw new Error("normalization failed"); } };
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true, status: 200, headers: new Headers(), json: async () => ({ success: true, data: malformed }),
    } as Response).mockImplementation(async () => response());
    await expect(listMediaForModel("zone", 42)).rejects.toThrow("normalization failed");
    await expect(listMediaForModel("zone", 42)).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("bounds distinct requests without blocking duplicates and recovers after settlement", async () => {
    const pending: Array<(value: Response) => void> = [];
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const requests = Array.from({ length: 12 }, (_, id) => listMediaForModel("zone", id));
    expect(listMediaForModel("zone", 0)).toBe(requests[0]);
    await expect(listMediaForModel("zone", 99)).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(12);
    pending.forEach(resolve => resolve(response()));
    await Promise.all(requests);
    fetch.mockResolvedValue(response());
    await listMediaForModel("zone", 99);
    expect(fetch).toHaveBeenCalledTimes(13);
  });
});
