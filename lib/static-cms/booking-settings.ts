import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { cmsDirectory } from "./store";
import { websiteBookingPolicy, type WebsiteProduct } from "../api/website-booking-sales";

export const bookingProducts: WebsiteProduct[] = ["event", "day_use", "observatory", "bubble_stay", "wedding"];
export type BookingChoice = { mode: "closed" | "mock" | "live"; products: Record<WebsiteProduct, boolean> };
type Audit = { at: string; actor: "CMS administrator"; previous: BookingChoice | null; next: BookingChoice | null };
export type BookingSettings = { version: number; updatedAt: string | null; choice: BookingChoice | null; audit: Audit[] };
const empty = (): BookingSettings => ({version: 0, updatedAt: null, choice: {mode: "closed", products: Object.fromEntries(bookingProducts.map(k => [k, false])) as Record<WebsiteProduct, boolean>}, audit: []});
function validChoice(value: unknown): value is BookingChoice {
 if (!value || typeof value !== "object" || Array.isArray(value)) return false;
 const v = value as Record<string, unknown>;
 if (Object.keys(v).sort().join() !== "mode,products" || (typeof v.mode !== "string" || !["closed", "mock", "live"].includes(v.mode)) || !v.products || typeof v.products !== "object" || Array.isArray(v.products)) return false;
 const p = v.products as Record<string, unknown>;
 return Object.keys(p).sort().join() === [...bookingProducts].sort().join() && bookingProducts.every(k => typeof p[k] === "boolean");
}
function validSettings(v: BookingSettings): boolean {
 return !!v && typeof v === "object" && Object.keys(v).sort().join() === "audit,choice,updatedAt,version" && Number.isSafeInteger(v.version) && v.version >= 1 && typeof v.updatedAt === "string" && !Number.isNaN(Date.parse(v.updatedAt)) && (v.choice === null || validChoice(v.choice)) && Array.isArray(v.audit) && v.audit.length <= 30 && v.audit.every(a => !!a && Object.keys(a).sort().join() === "actor,at,next,previous" && a.actor === "CMS administrator" && typeof a.at === "string" && !Number.isNaN(Date.parse(a.at)) && (a.previous === null || validChoice(a.previous)) && (a.next === null || validChoice(a.next)));
}
export function readBookingSettings(): BookingSettings {
 const dir = cmsDirectory();
 if (!dir) { if (process.env.ZALINA_STATIC_CMS_DIR?.trim()) throw new Error("Storage unavailable"); return empty(); }
 try {
  const data = fs.readFileSync(path.join(dir, "booking-settings.json"), "utf8");
  if (Buffer.byteLength(data) > 65536) throw new Error("Invalid booking settings");
  const parsed = JSON.parse(data) as BookingSettings;
  if (!validSettings(parsed)) throw new Error("Invalid booking settings");
  return parsed;
 } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") {
   try { if (fs.statSync(dir).isDirectory()) return empty(); }
   catch (dirError) { if ((dirError as NodeJS.ErrnoException).code === "ENOENT") return empty(); throw dirError; }
  } throw error; }
}
export function saveBookingSettings(version: number, choice: unknown, confirmLive: unknown): BookingSettings {
 if (!Number.isSafeInteger(version) || version < 0 || typeof confirmLive !== "boolean" || !(choice === null || validChoice(choice)) || (choice && choice.mode === "live" && confirmLive !== true)) throw new Error("Invalid settings");
 const dir = cmsDirectory(); if (!dir) throw new Error("Storage unavailable");
 const previous = readBookingSettings();
 if (previous.version !== version) throw new Error("Conflict");
 if (previous.version === 0 && (!choice || choice.mode !== "closed")) throw new Error("Invalid settings");
 fs.mkdirSync(dir, {recursive:true, mode:0o700});
 const at = new Date().toISOString();
 const entry: Audit = {at, actor:"CMS administrator", previous: previous.choice, next: choice};
 const next: BookingSettings = {version: version + 1, updatedAt: at, choice, audit: [entry, ...previous.audit].slice(0,30)};
 const tmp = path.join(dir, `.booking-settings.${randomBytes(8).toString("hex")}.tmp`);
 try { fs.writeFileSync(tmp, JSON.stringify(next)+"\n", {mode:0o600, flag:"wx"}); fs.renameSync(tmp, path.join(dir,"booking-settings.json")); }
 finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
 return next;
}
export function effectiveBookingSettings(env: Readonly<Record<string,string | undefined>> = process.env) {
 const ceiling = websiteBookingPolicy(env);
 // Next embeds this public value in the client bundle at build time.
 const buildGateway = process.env.NEXT_PUBLIC_PAYMENT_GATEWAY;
 if ((env.WEBSITE_BOOKINGS_ENABLED === "true" && (env.NEXT_PUBLIC_PAYMENT_GATEWAY !== "paymob" || (env === process.env && buildGateway !== "paymob"))) ||
     (env.WEBSITE_BOOKINGS_ENABLED === "mock" && (env.NEXT_PUBLIC_PAYMENT_GATEWAY !== "mock" || (env === process.env && buildGateway !== "mock")))) {
  for (const key of bookingProducts) ceiling[key] = false;
 }
 let settings: BookingSettings;
 try { settings = readBookingSettings(); } catch { return {policy: Object.fromEntries(bookingProducts.map(k=>[k,false])) as Record<WebsiteProduct,boolean>, mode:"closed" as const, error:true}; }
 const choice = settings.choice;
 const allowedMode = !choice ? true : choice.mode === "mock" ? env.WEBSITE_BOOKINGS_ENABLED === "mock" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "mock" : choice.mode === "live" ? env.WEBSITE_BOOKINGS_ENABLED === "true" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "paymob" && (env !== process.env || buildGateway === "paymob") : false;
 const policy = Object.fromEntries(bookingProducts.map(k=>[k, ceiling[k] && allowedMode && (!choice || choice.products[k])])) as Record<WebsiteProduct,boolean>;
 const mode = !allowedMode || !Object.values(policy).some(Boolean) ? "closed" : choice?.mode ?? (env.WEBSITE_BOOKINGS_ENABLED === "mock" ? "mock" : "live");
 return {policy, mode, error:false};
}
