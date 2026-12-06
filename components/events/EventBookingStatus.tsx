"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Clock3, CreditCard, Mail, ShieldCheck, Ticket, Users, Sparkles, AlertCircle } from "lucide-react";
import type { EventBooking } from "@/lib/api/events";
import { canPayEventBooking, eventDeadlinePassed } from "@/lib/api/event-view";
import { eventLandingPath } from "@/lib/api/events";
import { resolvePaymentGateway } from "@/components/book-now/paymentGateway";
import { initiatePayment } from "@/lib/api/payments";
import { ApiError } from "@/lib/api/types";
import { savePendingPaymentBooking } from "@/components/book-now/paymentHandoffStorage";
import { isSafePaymentUrl, navigateAfterPaymentInitiation } from "@/components/book-now/paymentUrl";

export function EventBookingStatus({ reference, locale, booking, refresh, fresh, inFlight }: { reference: string; locale: string; booking: EventBooking; refresh: () => Promise<unknown>; fresh: boolean; inFlight: React.MutableRefObject<boolean> }) {
  const ar = locale === "ar";
  const [message, setMessage] = useState("");
  const [failedSnapshot, setFailedSnapshot] = useState<EventBooking | null>(null);
  const latestBooking = useRef(booking);
  latestBooking.current = booking;
  // Only an authoritative new snapshot (not a refresh click or failed GET) unlocks retry.
  const paymentError = failedSnapshot !== null;
  useEffect(() => {
    if (failedSnapshot && fresh && booking.booking_reference === reference && booking !== failedSnapshot) {
      setFailedSnapshot(null);
      setMessage("");
    }
  }, [booking, fresh, failedSnapshot, reference]);
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  async function pay() {
    if (!booking || booking.booking_reference !== reference || flight.current || inFlight.current || !canPayEventBooking(booking, fresh && !paymentError)) return;
    flight.current = true; setBusy(true);
    let redirecting = false;
    try {
      const session = await initiatePayment(reference, resolvePaymentGateway(), locale);
      if (!isSafePaymentUrl(session.payment_url) || (process.env.NODE_ENV === "production" && new URL(session.payment_url).protocol !== "https:")) throw new Error("Invalid payment URL");
      savePendingPaymentBooking(booking);
      navigateAfterPaymentInitiation({ paymentUrl: session.payment_url, bookingReference: reference });
      redirecting = true;
    } catch (error) {
      setFailedSnapshot(latestBooking.current);
      if (error instanceof ApiError && (error.status === 409 || error.status === 422)) void refresh();
      setMessage(ar ? "تعذر بدء الدفع. يرجى تحديث حالة الحجز." : "Payment could not be started. Please refresh your booking status.");
    } finally { if (!redirecting) { flight.current = false; setBusy(false); } }
  }
  const mayPay = now > 0 && booking.booking_reference === reference && canPayEventBooking(booking, fresh && !paymentError);
  const expired = booking.status === "expired" || (booking.status === "pending_payment" && eventDeadlinePassed(booking.hold_expires_at, booking.payment_expires_at));
  const newBookingPath = expired && booking.event_edition && !booking.event_edition.is_cancelled ? eventLandingPath(`/events/${booking.event_edition.slug}`, booking.event_edition.slug) : null;
  const confirmed = booking.status === "confirmed";
  const paid = booking.status === "paid";
  const pending = booking.status === "pending_payment" && !expired;
  const readyTickets = booking.tickets?.filter(t => t.status === "valid").length ?? 0;
  const completed = confirmed && booking.ticket_fulfillment_status === "completed" && readyTickets > 0;
  const success = confirmed && fresh;
  const preparing = booking.ticket_fulfillment_status === "pending" || booking.ticket_fulfillment_status === "processing";
  const failed = booking.ticket_fulfillment_status === "failed";
  const blocked = expired || ["cancelled","failed","no_show"].includes(booking.status);
  const format = (value: string) => new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Cairo" }).format(new Date(value));
  const deadlines = [booking.hold_expires_at, booking.payment_expires_at].filter((v): v is string => typeof v === "string" && Number.isFinite(Date.parse(v))).map(v => Date.parse(v));
  const seconds = deadlines.length ? Math.max(0, Math.ceil((Math.min(...deadlines)-now)/1000)) : null;
  const timerText = seconds === null ? null : [Math.floor(seconds/3600), Math.floor((seconds%3600)/60), seconds%60].map(v=>String(v).padStart(2,"0")).join(":");
  const stateLabel = ({ pending_payment: ar ? "بانتظار الدفع" : "Awaiting payment", paid: ar ? "تم الدفع" : "Paid", confirmed: ar ? "مؤكد" : "Confirmed", expired: ar ? "منتهي" : "Expired", cancelled: ar ? "ملغى" : "Cancelled", failed: ar ? "فشل" : "Failed", no_show: ar ? "لم يحضر" : "No show" } as Record<string,string>)[booking.status] || booking.status;
  const heading = blocked ? (ar ? "راجع حالة حجزك" : "Review your reservation") : confirmed ? (ar ? "حجزك مؤكد" : "Your reservation is confirmed") : paid ? (ar ? "تم استلام الدفع" : "Payment received") : (ar ? "أكمل حجزك" : "Complete your reservation");
  return <main className="event-checkout" data-event-checkout-state={blocked?"blocked":success?"confirmed":paid?"paid":pending?"pending":"waiting"}>
    <div className="event-checkout-atmosphere" aria-hidden="true"><i/><i/><i/><i/><span/></div>
    <div className="event-checkout-container">
      <header className="event-checkout-hero">
        <div className="event-checkout-kicker"><span/><Sparkles size={15} aria-hidden="true"/>{ar?"فعاليات زالينا":"ZALINA · EVENTS"}<span/></div>
        <div className="event-checkout-symbol" aria-hidden="true">{success?<Check size={32}/>:blocked?<AlertCircle size={30}/>:pending?<CreditCard size={30}/>:<Ticket size={30}/>}</div>
        <h1>{heading}</h1>
        <p className="event-checkout-status" role="status" aria-atomic="true">{ar ? "الحالة" : "Status"}: {stateLabel}</p>
        {!fresh && <p className="event-checkout-muted" role="status">{ar?"يتم تحديث حالة الحجز.":"Updating reservation status."}</p>}
        {booking.event_edition && <h2>{ar ? booking.event_edition.name_ar : booking.event_edition.name_en}</h2>}
      </header>
      <ol className="event-checkout-steps" aria-label={ar?"مراحل الحجز":"Reservation stages"}>
        <li data-complete="true"><span><Check size={17} aria-hidden="true"/></span>{ar?"تم إنشاء الحجز":"Reservation created"}</li>
        <li data-complete={String(confirmed)} aria-current={pending||paid?"step":undefined}><span>{confirmed?<Check size={17} aria-hidden="true"/>:<CreditCard size={17} aria-hidden="true"/>}</span>{ar?"تأكيد الحجز":"Confirmation"}</li>
        <li data-complete={String(completed)} aria-current={preparing&&confirmed&&!blocked?"step":undefined}><span>{completed?<Check size={17} aria-hidden="true"/>:<Ticket size={17} aria-hidden="true"/>}</span>{ar?"إصدار التذاكر":"Tickets issued"}</li>
      </ol>
      <div className="event-checkout-grid">
        <section className="event-checkout-panel event-checkout-details" aria-label={ar?"تفاصيل الحجز":"Reservation details"}>
          <div className="event-checkout-eyebrow">{ar?"ملخص الحجز":"YOUR RESERVATION"}</div>
          <h2>{ar?"تفاصيل الحجز":"Reservation details"}</h2>
          <div className="event-checkout-reference"><span>{ar ? "رقم الحجز" : "Booking reference"}</span><bdi>{booking.booking_reference}</bdi></div>
          {booking.event_edition?.event_starts_at && <div className="event-checkout-detail"><CalendarDays size={20} aria-hidden="true"/><div><small>{ar?"موعد الفعالية":"Event date"}</small><p>{format(booking.event_edition.event_starts_at)}</p></div></div>}
          {booking.event_edition?.admission_opens_at && <div className="event-checkout-detail"><Clock3 size={20} aria-hidden="true"/><div><small>{ar ? "الدخول" : "Admission"}</small><p>{format(booking.event_edition.admission_opens_at)}</p></div></div>}
          <div className="event-checkout-detail"><Users size={20} aria-hidden="true"/><p>{ar ? "عدد الضيوف المؤكد" : "Confirmed guests"}: {booking.guests}</p></div>
          {!!booking.event_items?.length && <div className="event-checkout-items">{booking.event_items.map(item => <div key={item.package_id}><span>{ar ? item.package_name_ar : item.package_name_en} × {item.quantity_active}</span></div>)}</div>}
          <div className="event-checkout-total"><span>{ar ? "الإجمالي المؤكد" : "Confirmed total"}</span><strong><bdi>{booking.total} {booking.currency}</bdi></strong></div>
        </section>
        <section className="event-checkout-panel event-checkout-action" aria-label={ar?"الخطوة التالية":"Next step"}>
          <div className="event-checkout-eyebrow">{ar?"الخطوة التالية":"NEXT STEP"}</div>
          <h2>{pending?(ar?"إتمام الدفع":"Complete payment"):blocked?(ar?"حالة الحجز":"Reservation status"):(ar?"تذاكر الفعالية":"Event tickets")}</h2>
          {pending && timerText && <div className="event-checkout-clock"><Clock3 size={21} aria-hidden="true"/><div><span>{ar?"الوقت المتبقي للدفع":"Payment window remaining"}</span><bdi>{timerText}</bdi></div></div>}
          {pending && <p className="event-checkout-muted">{ar?"يتم تأكيد الدفع من خلال بوابة الدفع. لا يتم تأكيد الحجز قبل تحديث حالته.":"Payment is handled by the payment provider. Your reservation status is verified before confirmation."}</p>}
          {failed && <p role="alert" className="event-checkout-notice event-checkout-notice--warning">{ar ? "تعذر إصدار التذاكر. يرجى التواصل مع الدعم." : "Ticket fulfillment failed. Please contact support for help."}</p>}
          {preparing && <p role="status" className="event-checkout-notice">{ar ? "جارٍ تجهيز التذاكر." : "Your tickets are being prepared."}</p>}
          {completed && !blocked && <p className="event-checkout-notice">{ar?"تم إصدار تذاكرك. راجع تفاصيل الدخول أدناه.":"Your tickets are issued. Review the admission details below."}</p>}
          {!pending && !blocked && !preparing && !failed && !completed && <p className="event-checkout-muted">{ar?"راجع حالة الحجز والتذاكر الموضحة في الصفحة.":"Review the reservation and ticket status shown on this page."}</p>}
          {expired && <p role="status" className="event-checkout-notice event-checkout-notice--warning">{ar ? "انتهت مهلة الدفع. يمكنك بدء حجز جديد حسب التوافر." : "The payment window has ended. You can start a new booking subject to availability."}</p>}
          {newBookingPath && <a href={`/${locale}${newBookingPath}`} className="event-checkout-primary">{ar ? "حجز جديد" : "Start a new booking"}</a>}
          {mayPay && <button type="button" disabled={busy} onClick={() => void pay()} className="event-checkout-primary">{ar ? "المتابعة للدفع" : "Continue to payment"}</button>}
          {message && <p role="alert" className="event-checkout-notice event-checkout-notice--warning">{message}</p>}
          <button type="button" className="event-checkout-refresh" disabled={busy} onClick={() => { void refresh(); }}>{ar ? "تحديث" : "Refresh"}</button>
          {pending && <p className="event-checkout-security"><ShieldCheck size={16} aria-hidden="true"/>{ar?"تتم مراجعة حالة الدفع قبل تأكيد الحجز":"Payment status is verified before confirmation"}</p>}
        </section>
      </div>
      {!!booking.tickets?.length && <section className="event-checkout-ticket-section" aria-labelledby="event-digital-tickets">
        <div className="event-checkout-kicker"><span/><Ticket size={16} aria-hidden="true"/>{ar?"دخول الفعالية":"ADMISSION"}<span/></div>
        <h2 id="event-digital-tickets">{ar?"تذاكرك الرقمية":"Your digital tickets"}</h2>
        <div className="event-checkout-tickets">{booking.tickets.map((ticket,index)=><article key={ticket.ticket_code} className="event-digital-ticket" data-ticket-state={ticket.status}>
          <div className="event-ticket-head"><span>ZALINA</span><small>{ar?"تذكرة":"TICKET"} {String(index+1).padStart(2,"0")}</small></div>
          <div className="event-ticket-body"><h3>{(ar ? ticket.package_name_ar : ticket.package_name_en) ?? (ar ? "تذكرة فعالية" : "Event ticket")}</h3>
          <p className="event-ticket-status">{ticket.status === "valid" ? (ar ? "صالحة للدخول" : "Valid for admission") : (ar ? "ملغاة وغير صالحة للدخول" : "Invalidated — not valid for admission")}</p>
          {ticket.guests_per_package != null && <p className="event-ticket-meta"><Users size={16} aria-hidden="true"/>{ticket.guests_per_package} {ar ? "ضيوف" : "guests"}</p>}
          {ticket.valid_from && <p className="event-ticket-meta">{ar ? "صالحة من" : "Valid from"}: {format(ticket.valid_from)}</p>}
          {ticket.valid_to && <p className="event-ticket-meta">{ar ? "حتى" : "Until"}: {format(ticket.valid_to)}</p>}</div>
          <div className="event-ticket-stub"><small>{ar?"رمز التذكرة":"TICKET CODE"}</small><bdi>{ticket.ticket_code}</bdi></div>
        </article>)}</div>
        <p className="event-ticket-email"><Mail size={18} aria-hidden="true"/>{ar ? "ستجد ملف التذاكر PDF في رسالة البريد الإلكتروني." : "Your ticket PDF is sent as an email attachment."}</p>
      </section>}
    </div>
  </main>;
}
