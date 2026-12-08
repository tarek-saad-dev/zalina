"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  getDayUseProducts,
  type DayUseProduct,
  ApiError,
} from "@/lib/api";

export type DayUseProductsStatus =
  | "idle"
  | "loading"
  | "ready"
  | "error";

export type DayUseSettingsStatus = DayUseProductsStatus;

export function useDayUseSettings(options: {
  enabled: boolean;
  locale?: string;
  /** Optional override for non-ApiError fallback (defaults to translated checkout.productsLoadFailed). */
  errorFallback?: string;
}) {
  const { enabled, locale, errorFallback } = options;
  const t = useTranslations("bookNow");
  const fallback = errorFallback ?? t("checkout.productsLoadFailed");
  const [status, setStatus] = useState<DayUseProductsStatus>("idle");
  const [products, setProducts] = useState<DayUseProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadedLocale, setLoadedLocale] = useState<string | undefined>(undefined);

  const request = useRef<{ id: number; controller: AbortController | null }>({ id: 0, controller: null });
  const committedLoad = useRef<(() => Promise<void>) | null>(null);
  const load: () => Promise<void> = useCallback(async () => {
    if (!enabled || committedLoad.current !== load) return;
    request.current.controller?.abort();
    const controller = new AbortController();
    const id = ++request.current.id;
    request.current.controller = controller;
    setProducts([]);
    setLoadedLocale(locale);
    setStatus("loading");
    setError(null);
    try {
      const data = await getDayUseProducts(locale, controller.signal);
      if (id !== request.current.id) return;
      setProducts(data);
      setStatus("ready");
    } catch (err) {
      if (id !== request.current.id) return;
      const message =
        err instanceof ApiError ? err.message : fallback;
      setProducts([]);
      setError(message);
      setStatus("error");
    }
  }, [enabled, locale, fallback]);

  useLayoutEffect(() => {
    committedLoad.current = load;
    return () => {
      committedLoad.current = null;
      request.current.id++;
      request.current.controller?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (!enabled) {
      setProducts([]);
      setError(null);
      setStatus("idle");
      return;
    }
    void load();
    return () => {
      request.current.id++;
      request.current.controller?.abort();
    };
  }, [enabled, load]);

  return {
    status: !enabled ? "idle" as const : loadedLocale !== locale ? "loading" as const : status,
    products: enabled && loadedLocale === locale ? products : [],
    /** @deprecated Use products — single settings object no longer returned. */
    settings: null as null,
    error: enabled && loadedLocale === locale ? error : null,
    reload: load,
  };
}
