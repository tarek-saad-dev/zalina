import { describe, expect, it } from "vitest";
import { modalLoadReducer } from "../modal-load-state";

describe("wedding modal loading", () => {
  it("ignores completion from a cancelled request and permits retry", () => {
    const loading = modalLoadReducer({ status: "idle", request: 0 }, { type: "open" });
    const cancelled = modalLoadReducer(loading, { type: "cancel" });
    expect(modalLoadReducer(cancelled, { type: "success", request: loading.request })).toEqual(cancelled);
    const retry = modalLoadReducer(cancelled, { type: "open" });
    const failed = modalLoadReducer(retry, { type: "failure", request: retry.request });
    expect(failed.status).toBe("error");
    expect(modalLoadReducer(failed, { type: "open" }).status).toBe("loading");
  });
});
