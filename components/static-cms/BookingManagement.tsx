"use client";
import { useEffect, useState } from "react";
type Product = "event" | "day_use" | "observatory" | "bubble_stay" | "wedding";
type Choice = {mode:"closed"|"mock"|"live"; products:Record<Product,boolean>};
type Data = {settings:{version:number; updatedAt:string|null; choice:Choice|null; audit:{at:string; actor:string; previous:Choice|null; next:Choice|null}[]}; effective:{mode:string; policy:Record<Product,boolean>}; capabilities:{mock:boolean;live:boolean}};
const products: [Product,string,string][] = [["event","الفعاليات","Events"],["day_use","اليوم الواحد","Day Use"],["observatory","المرصد","Observatory"],["bubble_stay","الإقامة","Cabin Stay"],["wedding","الأفراح","Weddings"]];
const defaults = ():Choice => ({mode:"closed",products:Object.fromEntries(products.map(([k])=>[k,true])) as Record<Product,boolean>});
export function BookingManagement({arabic}:{arabic:boolean}) {
 const t=(ar:string,en:string)=>arabic?ar:en;
 const [data,setData]=useState<Data|null>(null); const [choice,setChoice]=useState<Choice>(defaults); const [reset,setReset]=useState(false); const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
 async function load() { const res=await fetch("/api/cms/booking-settings",{cache:"no-store"}); if(!res.ok) throw new Error(t("تعذر تحميل إعدادات الحجز","Could not load booking settings")); const value:Data=await res.json(); setData(value); setChoice(value.settings.choice || defaults()); setReset(!value.settings.choice); }
 useEffect(()=>{void load().catch(e=>setMessage(e.message));},[]);
 async function save(){
  if(!data || busy)return;
  if(((!reset && choice.mode==="live") || (reset && data.capabilities.live)) && !window.confirm(t("تأكيد فتح الحجز المباشر؟","Confirm enabling live bookings?")))return;
  setBusy(true);setMessage("");
  try { const res=await fetch("/api/cms/booking-settings",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({version:data.settings.version,choice:reset?null:choice,confirmLive:(!reset&&choice.mode==="live")||(reset&&data.capabilities.live)})}); const result=await res.json(); if(!res.ok)throw new Error(res.status===409?t("تغيرت الإعدادات. أعد التحميل قبل الحفظ.","Settings changed. Reload before saving."):t("تعذر حفظ الإعدادات","Could not save settings")); setData(result);setMessage(t("تم حفظ إعدادات الحجز","Booking settings saved")); }
  catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 return <section className="mb-6 rounded-xl border border-[#D4AF37]/30 bg-[#17130F] p-5 space-y-4">
  <h2 className="text-xl">{t("إدارة الحجوزات","Booking Management")}</h2>
  <p className="text-sm text-white/70">{t("إعدادات الخادم تحدد الحد الأقصى. النشر والتوافر والأسعار يحددها النظام الخلفي. تغيير بوابة الدفع يتطلب إعداد المشغل وإعادة البناء.","Server settings set the maximum permitted access. Publication, availability and prices remain controlled by the backend. Changing the payment gateway requires operator configuration and a rebuild.")}</p>
  {message&&<p role="status">{message}</p>}
  {!data && <button onClick={()=>void load().catch(e=>setMessage(e.message))} className="rounded border border-white/30 px-4 py-2">{t("إعادة تحميل","Reload")}</button>}
  {data&&<>
   {data.settings.version===0 && <p>{t("الإعدادات غير مهيأة والحجز مغلق. احفظ الوضع المغلق أولاً.","Settings are uninitialized and bookings are closed. Save Closed to initialize first.")}</p>}
   <p>{t("الوضع المحفوظ","Saved requested mode")}: {data.settings.choice?.mode || t("إعدادات البيئة","Environment defaults")} · {t("الوضع الفعلي","Effective mode")}: {data.effective.mode}</p>
   <p className="text-sm text-white/60">{t("آخر حفظ","Last saved")}: {data.settings.updatedAt || "—"}</p>
   <label className="block">{t("الوضع المطلوب","Requested mode")} <select value={choice.mode} onChange={e=>{setReset(false);setChoice({...choice,mode:e.target.value as Choice["mode"]});}} className="ml-2 rounded bg-[#30281c] p-2">
    <option value="closed">{t("مغلق","Closed")}</option><option value="mock" disabled={!data.capabilities.mock}>{t("تجريبي","Mock")}</option><option value="live" disabled={!data.capabilities.live}>{t("مباشر","Live")}</option>
   </select></label>
   <p className="text-sm text-white/60">{t("الخيارات غير المتاحة مقفولة بإعدادات البيئة أو بوابة الدفع.","Unavailable modes are locked by the environment or payment gateway.")}</p>
   <div className="flex flex-wrap gap-3">
    <button type="button" disabled={busy || (!data.capabilities.mock && !data.capabilities.live)} onClick={()=>{setReset(false);setChoice({mode:data.capabilities.mock?"mock":"live",products:Object.fromEntries(products.map(([key])=>[key,true])) as Record<Product,boolean>});}} className="rounded border border-[#D4AF37]/60 px-4 py-2 disabled:opacity-50">{t("فتح الكل","Open all")}</button>
    <button type="button" disabled={busy} onClick={()=>{setReset(false);setChoice({mode:"closed",products:Object.fromEntries(products.map(([key])=>[key,false])) as Record<Product,boolean>});}} className="rounded border border-white/30 px-4 py-2 disabled:opacity-50">{t("إغلاق الكل","Close all")}</button>
   </div>
   <div className="grid gap-3">{products.map(([key,ar,en])=><div key={key} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 p-3">
    <div><p className="font-medium">{t(ar,en)}</p><p className="text-xs text-white/70">{t("الحالة الحالية","Current status")}: {data.effective.policy[key]?t("الحجز مفتوح","Booking open"):t("قريباً","Coming Soon")}</p></div>
    <div role="group" aria-label={t(ar,en)} className="flex gap-1">
     <button type="button" disabled={busy} aria-pressed={!choice.products[key]} onClick={()=>{setReset(false);setChoice(prev=>({...prev,products:{...prev.products,[key]:false}}));}} className={`rounded px-3 py-2 text-sm ${!choice.products[key]?"bg-white/20":"border border-white/20"}`}>{t("قريباً","Coming Soon")}</button>
     <button type="button" disabled={busy} aria-pressed={choice.products[key]} onClick={()=>{setReset(false);setChoice(prev=>({...prev,products:{...prev.products,[key]:true}}));}} className={`rounded px-3 py-2 text-sm ${choice.products[key]?"bg-[#D4AF37] text-black":"border border-white/20"}`}>{t("مفتوح","Open")}</button>
    </div>
   </div>)}</div>
   <p className="text-sm text-white/70">{t("اضغط حفظ لتطبيق الاختيارات. الوضع المغلق العام يمنع جميع الحجوزات الجديدة مهما كانت اختيارات الخدمات.","Press Save to apply selections. Global Closed mode blocks all new bookings regardless of the individual selections.")}</p>
   <div className="flex flex-wrap gap-3"><button disabled={busy} onClick={()=>void save()} className="rounded bg-[#D4AF37] px-4 py-2 text-black disabled:opacity-50">{t("حفظ","Save")}</button><button disabled={busy} onClick={()=>{setReset(true);setMessage(t("اضغط حفظ لاستعادة إعدادات البيئة","Press Save to restore environment defaults"));}} className="rounded border border-white/30 px-4 py-2">{t("استعادة إعدادات البيئة","Reset to environment defaults")}</button><button onClick={()=>void load().catch(e=>setMessage(e.message))} className="rounded border border-white/30 px-4 py-2">{t("إعادة تحميل","Reload")}</button></div>
   {reset&&<p>{t("سيتم استخدام إعدادات البيئة عند الحفظ.","Saving will use environment defaults.")}</p>}
   <h3>{t("سجل التغييرات الأخير","Recent audit")}</h3><ul className="space-y-2 text-sm text-white/70">{data.settings.audit.map((a,i)=><li key={i}>{a.at} · {t("مدير النظام","CMS administrator")}: {a.previous?.mode || t("إعدادات البيئة","environment defaults")} → {a.next?.mode || t("إعدادات البيئة","environment defaults")} <span className="break-all">{JSON.stringify(a.previous?.products ?? {})} → {JSON.stringify(a.next?.products ?? {})}</span></li>)}</ul>
  </>}
 </section>;
}
