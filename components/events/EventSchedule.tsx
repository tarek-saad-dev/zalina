import { CalendarDays, Clock3 } from "lucide-react";
import type { EventEdition } from "@/lib/api/events";

export type ScheduleEntry = { key: string; label: string; value: string };
export function getEventSchedule(event: Pick<EventEdition,"admission_opens_at"|"event_starts_at"|"admission_closes_at"|"event_ends_at">, ar: boolean): ScheduleEntry[] {
  const items = [
    {key:"admission-open",label:ar?"فتح الدخول":"Doors open",value:event.admission_opens_at},
    {key:"start",label:ar?"بداية الفعالية":"Event begins",value:event.event_starts_at},
    {key:"admission-close",label:ar?"إغلاق الدخول":"Admission closes",value:event.admission_closes_at},
    {key:"end",label:ar?"نهاية الفعالية":"Event ends",value:event.event_ends_at}
  ];
  return items.filter((item): item is ScheduleEntry => typeof item.value === "string" && Number.isFinite(Date.parse(item.value))).sort((a,b)=>Date.parse(a.value)-Date.parse(b.value));
}

export function EventSchedule({ entries, ar }: { entries: ScheduleEntry[]; ar: boolean }) {
  if (!entries.length) return null;
  const formatTime = new Intl.DateTimeFormat(ar?"ar-EG":"en-GB",{hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"});
  const formatDay = new Intl.DateTimeFormat(ar?"ar-EG":"en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Cairo"});
  return <section data-event-reveal className="event-schedule-section" aria-labelledby="event-schedule-title">
    <div className="event-eyebrow"><span aria-hidden="true"/>{ar?"خطط لزيارتك":"Plan your visit"}</div>
    <h2 id="event-schedule-title">{ar?"مواعيد الفعالية":"Event schedule"}</h2><div className="event-editorial-rule" aria-hidden="true"/>
    <ol className="event-schedule-track">{entries.map((entry,index)=><li data-event-reveal key={entry.key}><div className="event-schedule-node"><Clock3 size={17} aria-hidden="true"/></div><div className="event-schedule-card"><span className="event-schedule-number">{String(index+1).padStart(2,"0")}</span><h3>{entry.label}</h3><time dateTime={entry.value}>{formatTime.format(new Date(entry.value))}</time><small><CalendarDays size={13} aria-hidden="true"/>{formatDay.format(new Date(entry.value))}</small></div></li>)}</ol>
  </section>;
}
