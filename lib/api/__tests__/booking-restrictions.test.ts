import { afterEach, describe, expect, it, vi } from "vitest";
import { getBookingRestrictions, restrictionRanges, verifyRestrictionRange, occupiedNightRange, cairoToday, calendarMonthRange, isEventRestrictionError } from "../booking-restrictions";

import { apiFetch } from "../client";
import { beforeEach } from "vitest";
beforeEach(()=>vi.stubEnv("NEXT_PUBLIC_API_BASE_URL","http://127.0.0.1:4188"));
afterEach(() => {vi.unstubAllGlobals();vi.unstubAllEnvs();});

describe("booking restrictions contract", () => {
  it("splits inclusive ranges into at most 92 dates across years", () => {
    expect(restrictionRanges("2026-12-30", "2027-04-02")).toEqual([
      { from: "2026-12-30", to: "2027-03-31" },
      { from: "2027-04-01", to: "2027-04-02" },
    ]);
  });
  it.each(["day_use", "observatory", "bubble_stay", "wedding"] as const)("accepts an empty verified response for %s", async product => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{product_type:product,timezone:"Africa/Cairo",from:"2026-12-01",to:"2026-12-31",restricted_dates:[]}}), {status:200})));
    expect(await getBookingRestrictions(product, "2026-12-01", "2026-12-31", "ar")).toEqual([]);
    expect(vi.mocked(fetch).mock.calls[0][1]?.cache).toBe("no-store");
    expect(new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers).get("Accept-Language")).toBe("ar");
  });
  it("rejects malformed success payloads rather than treating them as unrestricted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{restricted_dates:[]}}), {status:200})));
    await expect(getBookingRestrictions("wedding", "2026-12-01", "2026-12-31", "en")).rejects.toThrow();
  });
});

describe("restriction calendar semantics and errors",()=>{
  it("excludes checkout from occupied nights and crosses the year boundary",()=>{
    expect(occupiedNightRange("2026-12-30","2026-12-31")).toEqual({from:"2026-12-30",to:"2026-12-30"});
    expect(occupiedNightRange("2026-12-30","2027-01-01")).toEqual({from:"2026-12-30",to:"2026-12-31"});
    expect(occupiedNightRange("2026-12-31","2027-01-01")).toEqual({from:"2026-12-31",to:"2026-12-31"});
    expect(occupiedNightRange("2027-01-01","2027-01-02")).toEqual({from:"2027-01-01",to:"2027-01-01"});
    expect(()=>occupiedNightRange("2027-01-01","2027-01-01")).toThrow();
  });
  it("uses Cairo today and real leap-year calendar months",()=>{
    expect(cairoToday(new Date("2026-12-31T22:30:00Z"))).toBe("2027-01-01");
    expect(calendarMonthRange(2028,2)).toEqual({from:"2028-02-01",to:"2028-02-29"});
    expect(()=>restrictionRanges("2026-02-30","2026-03-01")).toThrow();
  });
  it.each([404,422,503])("fails closed on HTTP %s",async status=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:false,message:"unavailable"}),{status})));
    await expect(getBookingRestrictions("day_use","2026-12-01","2026-12-31","en")).rejects.toMatchObject({status});
  });
  it("deduplicates matching in-flight requests, not completed responses",async()=>{
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({success:true,data:{product_type:"observatory",timezone:"Africa/Cairo",from:"2026-12-01",to:"2026-12-31",restricted_dates:[]}})));
    vi.stubGlobal("fetch",fetcher);
    const a=getBookingRestrictions("observatory","2026-12-01","2026-12-31","en");
    const b=getBookingRestrictions("observatory","2026-12-01","2026-12-31","en");
    expect(a).toBe(b);
    await a;
    await getBookingRestrictions("observatory","2026-12-01","2026-12-31","en");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("merges restrictions from all bounded chunks",async()=>{
    const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
      const u=new URL(String(input));const from=u.searchParams.get("from"),to=u.searchParams.get("to");
      return new Response(JSON.stringify({success:true,data:{product_type:"bubble_stay",timezone:"Africa/Cairo",from,to,restricted_dates:[{date:from,available:false,reason_code:"EVENT_BOOKING_RESTRICTED",message:"Restricted"}]}}));
    });
    vi.stubGlobal("fetch",fetcher);
    const result=await verifyRestrictionRange("bubble_stay","2026-12-30","2027-04-02","en");
    expect(result.map(x=>x.date)).toEqual(["2026-12-30","2027-04-01"]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("rejects mismatched response identity and invalid restricted dates",async()=>{
    const base={product_type:"day_use",timezone:"Africa/Cairo",from:"2026-12-01",to:"2026-12-31",restricted_dates:[]};
    const entry={date:"2026-12-31",available:false,reason_code:"EVENT_BOOKING_RESTRICTED",message:"Restricted"};
    for(const data of [{...base,product_type:"wedding"},{...base,timezone:"UTC"},{...base,to:"2027-01-01"},{...base,restricted_dates:[entry,entry]},{...base,restricted_dates:[{...entry,date:"2027-01-01"}]},{...base,restricted_dates:[{...entry,available:true}]}]){
      vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data}))));
      await expect(getBookingRestrictions("day_use","2026-12-01","2026-12-31","en")).rejects.toThrow();
    }
  });
  it("preserves the exact structured booking rejection code and affected nights",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:false,code:"EVENT_BOOKING_RESTRICTED",message:"Choose another date",errors:{date:["2026-12-31"]}}),{status:409})));
    const error=await apiFetch("/bookings",{method:"POST",body:{product_type:"bubble_stay"}}).catch(e=>e);
    expect(isEventRestrictionError(error)).toBe(true);
    if(!isEventRestrictionError(error)) throw new Error("Expected structured event restriction error");
    expect(error.errors?.date).toEqual(["2026-12-31"]);
  });
});
