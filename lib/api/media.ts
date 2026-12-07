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

// The gallery currently starts at most 12 enrichments. Do not queue excess work.
const MEDIA_READ_LIMIT = 12;
const MEDIA_READ_TIMEOUT_MS = 5_000;

/** In-flight dedupe only; successful and failed results are never retained here. */
const inflight = new Map<string, Promise<CmsMedia[]>>();

/**
 * GET /api/v1/media/{model_type}/{model_id}
 * Only accommodation | bubble | zone | experience (and plural aliases).
 * Add-on is intentionally rejected — use nested catalog media instead.
 */
export function listMediaForModel(
  modelType: CmsMediaOwner | string,
  modelId: number | string,
  locale?: string
): Promise<CmsMedia[]> {
  const owner = assertCmsMediaOwner(String(modelType));
  const id = String(modelId);
  const apiLocale = resolveApiLocale(locale);
  const cacheKey = JSON.stringify([owner, id, apiLocale]);

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  if (inflight.size >= MEDIA_READ_LIMIT) {
    console.warn("[media] public read skipped: capacity");
    return Promise.resolve([]);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, MEDIA_READ_TIMEOUT_MS);

  // An explicit signal opts out of Next's request memoization. Keep its existing
  // 60-second data-cache policy; this map shares concurrent identical reads.
  const promise = apiFetch<RawApiMedia[]>(`/media/${owner}/${id}`, {
    locale: apiLocale,
    next: { revalidate: 60 },
    signal: controller.signal,
  }).catch(() => {
    console.warn(timedOut ? "[media] public read timed out" : "[media] public read failed");
    return [] as RawApiMedia[];
  }).then((raw) => normalizeRawMediaArray(raw)).then(
    (value) => {
      clearTimeout(timer);
      if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
      return value;
    },
    (error: unknown) => {
      clearTimeout(timer);
      if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey);
      throw error;
    }
  );
  inflight.set(cacheKey, promise);

  return promise;
}

/** Test helper — clears in-flight media request cache. */
export function clearMediaRequestCache(): void {
  inflight.clear();
}
