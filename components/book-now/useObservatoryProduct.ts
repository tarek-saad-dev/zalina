"use client";

import { useCallback, useEffect, useState } from "react";
import { getObservatoryProduct, type ObservatoryProduct } from "@/lib/api/observatory";

export function useObservatoryProduct(locale: string) {
  const [product, setProduct] = useState<ObservatoryProduct | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const reload = useCallback(async () => {
    setStatus("loading");
    try {
      setProduct(await getObservatoryProduct(locale));
      setStatus("ready");
    } catch {
      setProduct(null);
      setStatus("error");
    }
  }, [locale]);
  useEffect(() => { void reload(); }, [reload]);
  return { product, status, reload };
}
