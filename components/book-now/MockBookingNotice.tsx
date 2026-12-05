/** Explicitly label public mock-gateway test journeys; no real payment details. */
export function MockBookingNotice({locale}:{locale:string}) {
  return <p data-mock-booking-notice role="status" className="mx-auto my-3 max-w-xl rounded-lg border border-[#D9B96C]/40 bg-[#191713] px-4 py-3 text-center text-sm leading-relaxed text-[#F9F3E8]">{locale==="ar"?"وضع اختبار الحجز — الدفع تجريبي فقط. لا تدخل بيانات بطاقة حقيقية.":"Booking test mode — simulated payments only. Do not enter real card details."}</p>;
}
