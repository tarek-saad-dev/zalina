"use client";

import { useParams } from "next/navigation";

export default function EventError() {
  const params = useParams<{ locale: string }>();
  const ar = params?.locale === "ar";

  return (
    <main className="event-landing">
      <section className="event-landing-container flex min-h-[65vh] flex-col items-center justify-center gap-6 text-center" role="alert">
        <h1 className="text-3xl">{ar ? "تعذر تحميل الفعالية" : "Unable to load the event"}</h1>
        <p>{ar ? "أعد تحميل الصفحة للاطلاع على أحدث تفاصيل الفعالية. لا يؤدي ذلك إلى إنشاء حجز." : "Reload the page to get the latest event details. This does not create a booking."}</p>
        <button type="button" className="event-landing-primary" onClick={() => window.location.reload()}>
          {ar ? "إعادة تحميل الصفحة" : "Reload page"}
        </button>
        <a className="event-landing-back" href={ar ? "/ar" : "/en"}>{ar ? "العودة إلى زالينا" : "Back to Zalina"}</a>
      </section>
    </main>
  );
}
