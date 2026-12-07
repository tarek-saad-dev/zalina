"use client";
import { useEffect, useState } from "react";
import { getBookableTicketAddOns, type BookableTicketAddOn } from "@/lib/api";

export function useTicketAddOns(locale: "en" | "ar", enabled = true) {
  const [data, setData] = useState<{status: "idle" | "loading" | "ready" | "error"; items: BookableTicketAddOn[]}>({status:"loading",items:[]});
  const [loadedLocale, setLoadedLocale] = useState(locale);
  useEffect(() => {
    let cancelled = false;
    if (!enabled) {
      setData({status:"idle",items:[]});
      return;
    }
    const controller = new AbortController();
    setLoadedLocale(locale);
    setData({status:"loading",items:[]});
    void getBookableTicketAddOns(locale, controller.signal).then((items) => {
      if (!cancelled) setData({status:"ready",items});
    }).catch(() => {
      if (!cancelled) setData({status:"error",items:[]});
    });
    return () => { cancelled = true; controller.abort(); };
  }, [locale, enabled]);
  return !enabled ? {status: "idle" as const, items: []} : loadedLocale !== locale ? {status: "loading" as const, items: []} : data;
}
