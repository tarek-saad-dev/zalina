import "server-only";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { cmsDirectory } from "./store";

type Gateway = "mock" | "paymob";
type Entry = { digest: string; gateway: Gateway; expires: number };
const limit = 10000;
// Zero means the backend supplied no deadline; never assume such a hold expired.
const active = (entry: Entry, now: number) => entry.expires === 0 || entry.expires > now;
// flock owns the lock in a child process. Closing stdin (including when this
// process dies) ends the child and releases the kernel lock automatically.
export async function withProvenanceLock<T>(operation: () => Promise<T>): Promise<T> {
 const file = location();
 const child = spawn("flock", ["-x", "-w", "5", `${file}.flock`, "sh", "-c", "printf 'ready\\n'; cat >/dev/null"], {stdio: ["pipe", "pipe", "ignore"]});
 child.stdin.on("error", () => {});
 try {
  await new Promise<void>((resolve, reject) => {
   child.once("error", reject);
   child.once("exit", () => reject(new Error("Provenance lock unavailable")));
   child.stdout.once("data", () => resolve());
  });
  return await operation();
 } finally {
  child.stdin.end();
 }
}
function location() {
 const dir = cmsDirectory();
 if (!dir || !fs.statSync(dir).isDirectory()) throw new Error("Storage unavailable");
 return path.join(dir, "booking-provenance.json");
}
function read(file: string): Entry[] {
 let raw: string;
 try { raw = fs.readFileSync(file, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
 if (Buffer.byteLength(raw) > 2_000_000) throw new Error("Invalid provenance");
 const entries: unknown = JSON.parse(raw);
 if (!Array.isArray(entries) || entries.length > limit || !entries.every(e => e && Object.keys(e).sort().join() === "digest,expires,gateway" && /^[a-f0-9]{64}$/.test(e.digest) && (e.gateway === "mock" || e.gateway === "paymob") && Number.isSafeInteger(e.expires) && e.expires >= 0)) throw new Error("Invalid provenance");
 return entries;
}
function write(file: string, entries: Entry[]) {
 const tmp = `${file}.${randomBytes(8).toString("hex")}.tmp`;
 try { fs.writeFileSync(tmp, JSON.stringify(entries), {mode: 0o600, flag: "wx"}); fs.renameSync(tmp, file); }
 finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}
const digest = (reference: string) => createHash("sha256").update(reference).digest("hex");
// Verify read and write access before creating an upstream booking; prune only expired entries.
export function prepareProvenance() {
 const file = location();
 const entries = read(file).filter(e => active(e, Date.now()));
 if (entries.length >= limit) throw new Error("Provenance capacity reached");
 write(file, entries);
}
export function recordProvenance(payload: unknown, gateway: string | undefined) {
 if (gateway !== "mock" && gateway !== "paymob") throw new Error("Invalid gateway");
 const data = (payload as {data?: Record<string, unknown>})?.data;
 const reference = data?.booking_reference;
 if (typeof reference !== "string" || !reference || reference.length > 512) throw new Error("Invalid booking reference");
 // A confirmed zero-total booking needs no payment provenance.
 if (data?.status === "confirmed" && data.requires_payment === false && typeof data.total === "string" && /^0+(?:\.0+)?$/.test(data.total)) return;
 const values = [data?.hold_expires_at, data?.payment_expires_at];
 if (values.some(v => v != null && (typeof v !== "string" || !Number.isFinite(Date.parse(v))))) throw new Error("Invalid booking expiry");
 const deadlines = values.filter((v): v is string => typeof v === "string").map(Date.parse);
 const expires = deadlines.length === values.length ? Math.max(...deadlines) : 0;
 if (expires !== 0 && expires <= Date.now()) throw new Error("Invalid booking expiry");
 const file = location();
 const entries = read(file).filter(e => active(e, Date.now()));
 if (entries.length >= limit || entries.some(e => e.digest === digest(reference))) throw new Error("Provenance capacity or duplicate");
 entries.push({digest: digest(reference), gateway, expires}); write(file, entries);
}
export function hasProvenance(reference: string, gateway: string | undefined): boolean {
 try { return (gateway === "mock" || gateway === "paymob") && read(location()).some(e => e.digest === digest(reference) && e.gateway === gateway && active(e, Date.now())); } catch { return false; }
}
