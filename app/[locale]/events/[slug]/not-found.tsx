"use client";
import { useParams } from "next/navigation";
export default function EventNotFound() {
  const ar = useParams<{ locale: string }>()?.locale === "ar";
  return <main className="event-landing"><section className="event-landing-container flex min-h-[65vh] flex-col items-center justify-center gap-6 text-center" role="status"><h1 className="text-3xl">{ar ? "الفعالية غير متاحة" : "Event unavailable"}</h1><p>{ar ? "قد تكون الفعالية غير منشورة أو لم تعد متاحة." : "This event may not be published or may no longer be available."}</p><a className="event-landing-back" href={ar ? "/ar" : "/en"}>{ar ? "العودة إلى زالينا" : "Back to Zalina"}</a></section></main>;
}
