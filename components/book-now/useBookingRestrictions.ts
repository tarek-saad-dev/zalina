"use client";
import {useCallback,useEffect,useState} from "react";
import {verifyRestrictionRange,restrictionRetryDelay,type RestrictedDate,type RestrictionProduct} from "@/lib/api/booking-restrictions";

type Result={key:string;status:"ready"|"error";dates:RestrictedDate[]};
const EMPTY:RestrictedDate[]=[];
/** Results are keyed to the exact product/window/locale/retry, not reused across transitions. */
export function useBookingRestrictions(product:RestrictionProduct|null,from:string|null,to:string|null,locale:string,enabled=true) {
  const [attempt,setAttempt]=useState(0);
  const [result,setResult]=useState<Result|null>(null);
  const [retryWait,setRetryWait]=useState(0);
  const key=enabled&&product&&from&&to?JSON.stringify([product,from,to,locale,attempt]):null;
  const [observedKey,setObservedKey]=useState(key);
  if(observedKey!==key){setObservedKey(key);setResult(null);setRetryWait(0);}
  useEffect(()=>{
    if (!key||!product||!from||!to) return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const syncWait=()=>{if(!active)return;const wait=restrictionRetryDelay();setRetryWait(wait);if(wait>0)timer=setTimeout(syncWait,Math.min(wait,1000));};
    void verifyRestrictionRange(product,from,to,locale).then(dates=>{
      if(active){setResult({key,status:"ready",dates});setRetryWait(0);}
    },()=>{
      if(active){setResult({key,status:"error",dates:[]});syncWait();}
    });
    return()=>{active=false;clearTimeout(timer);};
  },[key,product,from,to,locale]);
  const current=key&&result?.key===key?result:null;
  const refresh=useCallback(()=>{if(restrictionRetryDelay()===0)setAttempt(n=>n+1);},[]);
  return {status:!key?"idle" as const:current?.status??"loading" as const,dates:current?.dates??EMPTY,refresh,retryWait};
}
