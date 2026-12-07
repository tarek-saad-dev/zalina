import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMediaRequestCache, listMediaForModel, listMediaForModelResult } from "../media";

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

  it("uses no-store and retries a failed read only on a later call", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("offline")).mockImplementation(async () => response());
    await expect(listMediaForModel("zone", "uuid-123", "ar")).resolves.toEqual([]);
    await expect(listMediaForModel("zone", "uuid-123", "ar")).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get("Accept-Language")).toBe("ar");
  });

  it("rejects normalization exceptions for compatibility and returns strict error", async () => {
    const bad: unknown[] = [{}];
    bad.forEach = () => { throw new Error("normalization failed"); };
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: async () => ({ success: true, data: bad }) } as Response);
    const strict = listMediaForModelResult("zone", 42);
    const compat = listMediaForModel("zone", 42);
    const rejection = expect(compat).rejects.toThrow("normalization failed");
    await expect(strict).resolves.toMatchObject({ status: "error" });
    await rejection;
  });

  it.each([undefined, null, {}])("rejects malformed data %s on strict path", async (data) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: async () => ({ success: true, data }) } as Response);
    await expect(listMediaForModelResult("zone", 42)).resolves.toMatchObject({ status: "error" });
  });

  it.each(["headers", "body"])("settles deadline with abort-ignoring %s while retaining the slot and key", async (stage) => {
    let release!: (value: any) => void;
    const stalled = new Promise<any>(resolve => { release = resolve; });
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => stage === "headers" ? stalled : Promise.resolve({ ok: true, status: 200, headers: new Headers(), json: () => stalled } as Response));
    const first = listMediaForModelResult("zone", 1);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(first).resolves.toMatchObject({ status: "timeout" });
    expect(listMediaForModelResult("zone", 1)).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
    release(stage === "headers" ? response() : { success: true, data: [] });
    await vi.advanceTimersByTimeAsync(0);
    fetch.mockResolvedValue(response());
    const next = listMediaForModelResult("zone", 1);
    expect(next).not.toBe(first);
    await expect(next).resolves.toMatchObject({ status: "ok" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds distinct requests without blocking duplicates and recovers after settlement", async () => {
    const pending: Array<(value: Response) => void> = [];
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const requests = Array.from({ length: 12 }, (_, id) => listMediaForModel("zone", id));
    expect(listMediaForModel("zone", 0)).toBe(requests[0]);
    const queued = listMediaForModel("zone", 99);
    expect(fetch).toHaveBeenCalledTimes(12);
    pending.splice(0).forEach(resolve => resolve(response()));
    await Promise.all(requests);
    pending.splice(0).forEach(resolve => resolve(response()));
    await queued;
    expect(fetch).toHaveBeenCalledTimes(13);
  });
});
