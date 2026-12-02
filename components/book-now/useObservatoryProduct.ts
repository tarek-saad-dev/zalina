"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getObservatoryProduct, type ObservatoryProduct } from "@/lib/api/observatory";

export function useObservatoryProduct(locale: string) {
  const [product, setProduct] = useState<ObservatoryProduct | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const request = useRef(0);
  const reload = useCallback(async () => {
    const id = ++request.current;
    setStatus("loading");
    try {
      const result = await getObservatoryProduct(locale);
      if (id !== request.current) return undefined;
      setProduct(result);
      setStatus("ready");
      return result;
    } catch {
      if (id !== request.current) return undefined;
      setProduct(null);
      setStatus("error");
    }
  }, [locale]);
  useEffect(() => { void reload(); return () => { request.current++; }; }, [reload]);
  return { product, status, reload };
}
