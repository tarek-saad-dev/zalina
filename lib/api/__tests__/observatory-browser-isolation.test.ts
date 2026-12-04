import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const guard = resolve(process.cwd(), "scripts/observatory-loopback-only.cjs");
const smoke = resolve(process.cwd(), "scripts/observatory-browser-smoke.cjs");
const safeEnv = {
  ...process.env,
  NODE_OPTIONS: "",
  NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:4188",
  NEXT_PUBLIC_PAYMENT_GATEWAY: "mock",
  OBSERVATORY_QA_NONCE: "a".repeat(64),
};
const run = (source: string, env = safeEnv) =>
  spawnSync(process.execPath, ["--require", guard, "-e", source], {
    env, encoding: "utf8", timeout: 5000,
  });

describe("isolated Observatory browser QA boundary", () => {
  it.each([
    { NEXT_PUBLIC_API_BASE_URL: "https://example.invalid" },
    { NEXT_PUBLIC_PAYMENT_GATEWAY: "paymob" },
    { OBSERVATORY_QA_NONCE: "" },
  ])("refuses unsafe server environment %j", patch => {
    const result = run("process.exit(0)", { ...safeEnv, ...patch });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Invalid isolated Observatory QA environment");
  });

  it("blocks non-loopback TCP synchronously before DNS or network access", () => {
    const result = run(`
      const net = require("node:net");
      const assert = require("node:assert/strict");
      assert.throws(() => net.connect({host:"example.invalid",port:443}), /Non-loopback connection blocked/);
      assert.throws(() => net.connect({host:"192.0.2.1",port:443}), /Non-loopback connection blocked/);
    `);
    expect(result.status, result.stderr).toBe(0);
  });

  it("allows a real loopback-only TCP round trip", () => {
    const result = run(`
      const net = require("node:net");
      const assert = require("node:assert/strict");
      const server = net.createServer(socket => socket.end("ok"));
      server.listen(0,"127.0.0.1",()=>{
        const socket = net.connect({host:"127.0.0.1",port:server.address().port});
        socket.on("data", data => assert.equal(data.toString(),"ok"));
        socket.on("end", () => server.close());
      });
    `);
    expect(result.status, result.stderr).toBe(0);
  });

  it("refuses standalone smoke invocation even with fixture environment", () => {
    const result = spawnSync(process.execPath, [smoke, "enabled"], {
      env:safeEnv,encoding:"utf8",timeout:5000,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("standalone smoke is disabled");
  });
});
