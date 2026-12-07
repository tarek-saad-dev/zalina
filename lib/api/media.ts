import { apiFetch } from "./client";
import { resolveApiLocale } from "./locale";
import {
  CMS_MEDIA_OWNER_ALIASES,
  type CmsMedia,
  type CmsMediaOwner,
  type RawApiMedia,
  normalizeRawMediaArray,
} from "@/lib/media";

export class UnsupportedMediaOwnerError extends Error {
  constructor(modelType: string) {
    super(`Unsupported media model type: ${modelType}`);
    this.name = "UnsupportedMediaOwnerError";
  }
}

export function assertCmsMediaOwner(modelType: string): CmsMediaOwner {
  const owner = CMS_MEDIA_OWNER_ALIASES[modelType.toLowerCase()];
  if (!owner) {
    throw new UnsupportedMediaOwnerError(modelType);
  }
  return owner;
}

// A deadline covers admission and execution. Active slots are retained until fetch
// settles after abort, so even a misbehaving transport cannot exceed the limit.
const MEDIA_READ_LIMIT = 12;
const MEDIA_QUEUE_LIMIT = 24;
const MEDIA_READ_TIMEOUT_MS = 5_000;
const DIAGNOSTIC_INTERVAL_MS = 60_000;

type MediaReadResult =
  | { status: "ok"; media: CmsMedia[] }
  | { status: "overload" | "timeout" | "error"; media: CmsMedia[] };
type Entry = {
  key: string;
  run: () => void;
  expire: () => void;
};
const inflight = new Map<string, Promise<MediaReadResult>>();
const compatibility = new Map<string, Promise<CmsMedia[]>>();
const queue: Entry[] = [];
let active = 0;
let lastDiagnostic = -Infinity;

function diagnostic(status: string) {
  const now = Date.now();
  if (now - lastDiagnostic >= DIAGNOSTIC_INTERVAL_MS) {
    lastDiagnostic = now;
    console.warn(`[media] public read ${status}`);
  }
}

function drain() {
  while (active < MEDIA_READ_LIMIT && queue.length) queue.shift()!.run();
}

/** Strict result path: empty success is distinct from admission and transport failure. */
export function listMediaForModelResult(
  modelType: CmsMediaOwner | string,
  modelId: number | string,
  locale?: string
): Promise<MediaReadResult> {
  const owner = assertCmsMediaOwner(String(modelType));
  const id = String(modelId);
  const apiLocale = resolveApiLocale(locale);
  const key = JSON.stringify([owner, id, apiLocale]);
  const existing = inflight.get(key);
  if (existing) return existing;
  if (active >= MEDIA_READ_LIMIT && queue.length >= MEDIA_QUEUE_LIMIT) {
    diagnostic("overload");
    return Promise.resolve({ status: "overload", media: [] });
  }

  const deadline = Date.now() + MEDIA_READ_TIMEOUT_MS;
  const controller = new AbortController();
  let started = false;
  let timedOut = false;
  let resolve!: (value: MediaReadResult) => void;
  const promise = new Promise<MediaReadResult>((done) => { resolve = done; });
  const finish = (result: MediaReadResult) => {
    clearTimeout(timer);
    if (inflight.get(key) === promise) inflight.delete(key);
    if (result.status !== "ok") diagnostic(result.status);
    resolve(result);
  };
  const entry: Entry = {
    key,
    expire: () => {
      timedOut = true;
      if (started) controller.abort();
      else {
        const index = queue.indexOf(entry);
        if (index !== -1) queue.splice(index, 1);
        finish({ status: "timeout", media: [] });
      }
    },
    run: () => {
      if (Date.now() >= deadline) { entry.expire(); return; }
      started = true;
      active++;
      // Explicit no-store avoids Next 14's signal-stripping stale revalidation.
      void apiFetch<RawApiMedia[]>(`/media/${owner}/${id}`, {
        locale: apiLocale, cache: "no-store", signal: controller.signal,
      }).then((raw): MediaReadResult => ({ status: "ok", media: normalizeRawMediaArray(raw) }))
        .catch((): MediaReadResult => ({ status: timedOut ? "timeout" : "error", media: [] }))
        .then((result) => {
          active--;
          finish(timedOut ? { status: "timeout", media: [] } : result);
          drain();
        });
    },
  };
  const timer = setTimeout(entry.expire, MEDIA_READ_TIMEOUT_MS);
  inflight.set(key, promise);
  if (active < MEDIA_READ_LIMIT && queue.length === 0) entry.run();
  else queue.push(entry);
  return promise;
}

/** Compatibility path for callers that historically treat failures as empty. */
export function listMediaForModel(
  modelType: CmsMediaOwner | string, modelId: number | string, locale?: string
): Promise<CmsMedia[]> {
  const owner = assertCmsMediaOwner(String(modelType));
  const key = JSON.stringify([owner, String(modelId), resolveApiLocale(locale)]);
  const existing = compatibility.get(key);
  if (existing) return existing;
  const promise = listMediaForModelResult(owner, modelId, locale).then(result => result.media)
    .finally(() => { if (compatibility.get(key) === promise) compatibility.delete(key); });
  compatibility.set(key, promise);
  return promise;
}

/** Test helper; active work is allowed to settle normally. */
export function clearMediaRequestCache(): void {
  for (const entry of [...queue]) entry.expire();
  compatibility.clear();
  lastDiagnostic = -Infinity;
}
