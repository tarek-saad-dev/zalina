import { it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fork, type ChildProcess } from "node:child_process";
import ts from "typescript";

it("serializes the last capacity slot across processes and recovers after a crash", async () => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), "provenance-process-"));
 const source = fs.readFileSync(path.resolve("lib/static-cms/booking-provenance.ts"), "utf8");
 fs.writeFileSync(path.join(dir, "provenance.cjs"), ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText);
 fs.writeFileSync(path.join(dir, "worker.cjs"), `
 const Module = require('module'); const load = Module._load;
 Module._load = function(id, ...args) { if (id === 'server-only') return {}; if (id === './store') return {cmsDirectory: () => process.env.DIR}; return load.call(this, id, ...args); };
 const p = require('./provenance.cjs');
 p.withProvenanceLock(async () => { p.prepareProvenance(); process.send('upstream'); await new Promise(r => setTimeout(r, 500)); p.recordProvenance({data:{booking_reference:process.pid.toString()}}, 'mock'); }).then(() => process.send('done'), error => process.send(error?.message === 'Provenance capacity reached' ? 'blocked' : 'error: '+String(error?.stack || error)));
 `);
 const file = path.join(dir, "booking-provenance.json");
 const entries = Array.from({length:9999}, (_, i) => ({digest:i.toString(16).padStart(64, "0"), gateway:"mock", expires:0}));
 fs.writeFileSync(file, JSON.stringify(entries));
 const children: ChildProcess[] = [];
 const start = () => { const child = fork(path.join(dir, "worker.cjs"), [], {env:{...process.env, DIR:dir}, stdio:["ignore", "ignore", "inherit", "ipc"]}); children.push(child); return child; };
 const message = (child: ChildProcess) => new Promise<string>((resolve, reject) => { child.once("message", value => resolve(String(value))); child.once("error", reject); });
 try {
  const first = start(); expect(await message(first)).toBe("upstream");
  const second = start(); const secondResult = message(second);
  expect(await message(first)).toBe("done"); expect(await secondResult).toBe("blocked");
  expect(JSON.parse(fs.readFileSync(file, "utf8"))).toHaveLength(10000);
  fs.writeFileSync(file, JSON.stringify(entries));
  const crashed = start(); expect(await message(crashed)).toBe("upstream");
  const exited = new Promise(resolve => crashed.once("exit", resolve)); crashed.kill("SIGKILL"); await exited;
  const recovered = start(); expect(await message(recovered)).toBe("upstream"); expect(await message(recovered)).toBe("done");
 } finally { for (const child of children) child.kill(); fs.rmSync(dir, {recursive:true, force:true}); }
}, 15000);
