import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ dayUse: vi.fn(), addOns: vi.fn() }));
vi.mock("next-intl", () => ({ useTranslations: () => translate }));
const translate = (key: string) => key;
vi.mock("@/lib/api", () => ({
  getDayUseProducts: api.dayUse,
  getBookableTicketAddOns: api.addOns,
  ApiError: class ApiError extends Error {},
}));
import { useDayUseSettings } from "../useDayUseSettings";
import { useTicketAddOns } from "../useTicketAddOns";

function deferred() {
  let resolve!: (value: any[]) => void;
  const promise = new Promise<any[]>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("policy-gated booking reads", () => {
  beforeEach(() => { api.dayUse.mockReset(); api.addOns.mockReset(); });
  it("skips disabled reads, cancels stale locale responses and reloads after re-enable", async () => {
    const enDay = deferred(), arDay = deferred(), enAdd = deferred(), arAdd = deferred();
    api.dayUse.mockReturnValueOnce(enDay.promise).mockReturnValueOnce(arDay.promise).mockResolvedValueOnce([]);
    api.addOns.mockReturnValueOnce(enAdd.promise).mockReturnValueOnce(arAdd.promise).mockResolvedValueOnce([]);
    let result: any;
    function Probe({ enabled, locale }: { enabled: boolean; locale: "en" | "ar" }) {
      result = { day: useDayUseSettings({ enabled, locale }), add: useTicketAddOns(locale, enabled) };
      return null;
    }
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(React.createElement(Probe, { enabled: false, locale: "en" })); });
    expect(api.dayUse).toHaveBeenCalledTimes(0);
    expect(api.addOns).toHaveBeenCalledTimes(0);
    expect(result.day.status).toBe("idle");
    expect(result.add.status).toBe("idle");
    await act(async () => { renderer.update(React.createElement(Probe, { enabled: true, locale: "en" })); });
    const staleReload = result.day.reload;
    const daySignal = api.dayUse.mock.calls[0][1] as AbortSignal;
    const addSignal = api.addOns.mock.calls[0][1] as AbortSignal;
    await act(async () => { renderer.update(React.createElement(Probe, { enabled: true, locale: "ar" })); });
    const currentSignal = api.dayUse.mock.calls[1][1] as AbortSignal;
    await act(async () => { await staleReload(); });
    expect(api.dayUse).toHaveBeenCalledTimes(2);
    expect(currentSignal.aborted).toBe(false);
    expect(daySignal.aborted).toBe(true);
    expect(addSignal.aborted).toBe(true);
    await act(async () => { enDay.resolve([{ id: 1 }]); enAdd.resolve([{ id: 1 }]); await Promise.resolve(); });
    expect(result.day.products).toEqual([]);
    expect(result.add.items).toEqual([]);
    await act(async () => { arDay.resolve([{ id: 2 }]); arAdd.resolve([{ id: 2 }]); await Promise.resolve(); });
    expect(result.day.products).toEqual([{ id: 2 }]);
    expect(result.add.items).toEqual([{ id: 2 }]);
    await act(async () => { renderer.update(React.createElement(Probe, { enabled: false, locale: "ar" })); });
    await act(async () => { await staleReload(); });
    expect(api.dayUse).toHaveBeenCalledTimes(2);
    expect(result.day.status).toBe("idle");
    expect(result.add.items).toEqual([]);
    await act(async () => { renderer.update(React.createElement(Probe, { enabled: true, locale: "ar" })); });
    expect(api.dayUse).toHaveBeenCalledTimes(3);
    expect(api.addOns).toHaveBeenCalledTimes(3);
    await act(async () => { await staleReload(); });
    expect(api.dayUse).toHaveBeenCalledTimes(3);
    const finalReload = result.day.reload;
    const finalSignal = api.dayUse.mock.calls[2][1] as AbortSignal;
    await act(async () => { renderer.unmount(); });
    expect(finalSignal.aborted).toBe(true);
    await act(async () => { await finalReload(); });
    expect(api.dayUse).toHaveBeenCalledTimes(3);
  });
});
