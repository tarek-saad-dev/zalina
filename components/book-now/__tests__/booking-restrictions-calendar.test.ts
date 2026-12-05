import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { BookingCalendar } from "../BookingCalendar";
import { WeddingDatePicker } from "@/sections/weddings/WeddingDatePicker";
import { useBookingRestrictions } from "../useBookingRestrictions";
import type { RestrictedDate,RestrictionProduct } from "@/lib/api/booking-restrictions";
const mocks=vi.hoisted(()=>({verify:vi.fn(),locale:"en"}));
vi.mock("next-intl",()=>({useTranslations:()=> (key:string)=>key}));
vi.mock("../useBookingLocale",()=>({useBookingLocale:()=>mocks.locale}));
vi.mock("@/lib/api/booking-restrictions",async importOriginal=>({
  ...await importOriginal<typeof import("@/lib/api/booking-restrictions")>(),
  verifyRestrictionRange:mocks.verify,
}));
let rendered:ReactTestRenderer|undefined;
const restricted:RestrictedDate={date:"2099-12-31",available:false,reason_code:"EVENT_BOOKING_RESTRICTED",message:"Restricted by event"};
beforeEach(()=>{
  mocks.locale="en";
  mocks.verify.mockReset().mockImplementation(async (_product:string,from:string,to:string)=>restricted.date>=from&&restricted.date<=to?[restricted]:[]);
});
afterEach(()=>{if(rendered)act(()=>rendered!.unmount());rendered=undefined;vi.unstubAllGlobals();});
const day=(iso:string)=>rendered!.root.findByProps({"aria-label":iso});
describe("real calendar restriction controls",()=>{
  it.each(["en","ar"] as const)("blocks Day Use and Observatory while keeping adjacent days selectable (%s)",async locale=>{
    mocks.locale=locale;
    for(const product of ["day_use","observatory"] as const){
      const onSelectDate=vi.fn();
      await act(async()=>{rendered=create(React.createElement(BookingCalendar,{mode:"single",restrictionProduct:product,minDate:"2099-12-01",onSelectDate,onRestrictedSelection:vi.fn()}));});
      expect(day("2099-12-31").props.disabled).toBe(true);
      expect(day("2099-12-31").props["data-restriction-reason"]).toBe("EVENT_BOOKING_RESTRICTED");
      act(()=>day("2099-12-31").props.onClick());
      expect(onSelectDate).not.toHaveBeenCalled();
      act(()=>day("2099-12-30").props.onClick());
      expect(onSelectDate).toHaveBeenCalledWith("2099-12-30");
      expect(mocks.verify).toHaveBeenCalledWith(product,"2099-12-01","2099-12-31",locale);
      act(()=>rendered!.unmount());rendered=undefined;
    }
  });
  it("permits checkout on a restricted date but not a stay through that night",async()=>{
    const onSelectRange=vi.fn(),onRestrictedSelection=vi.fn();
    await act(async()=>{rendered=create(React.createElement(BookingCalendar,{mode:"range",restrictionProduct:"bubble_stay",minDate:"2099-12-01",checkIn:"2099-12-30",onSelectRange,onRestrictedSelection}));});
    expect(day("2099-12-31").props.disabled).toBe(false);
    act(()=>day("2099-12-31").props.onClick());
    expect(onSelectRange).toHaveBeenCalledWith("2099-12-30","2099-12-31");
    await act(async()=>{rendered!.root.findByProps({"aria-label":"calendar.nextMonth"}).props.onClick();});
    expect(day("2100-01-01").props.disabled).toBe(true);
    act(()=>day("2100-01-01").props.onClick());
    expect(onSelectRange).toHaveBeenCalledTimes(1);
    expect(mocks.verify).toHaveBeenCalledWith("bubble_stay","2099-12-30","2100-01-31","en");
  });
  it.each(["en","ar"] as const)("blocks restricted wedding days in its actual date picker (%s)",async locale=>{
    vi.stubGlobal("window",Object.assign(new EventTarget(),{innerWidth:1280}));
    vi.stubGlobal("document",new EventTarget());
    const onChange=vi.fn();
    await act(async()=>{rendered=create(React.createElement(WeddingDatePicker,{id:"date",value:"2099-12-30",locale,onChange,fieldStyle:{}}));});
    await act(async()=>{rendered!.root.findAllByType("button").find(node=>node.props.id==="date")!.props.onClick();});
    const blocked=rendered!.root.findByProps({"data-restriction-reason":"EVENT_BOOKING_RESTRICTED"});
    expect(blocked.props.disabled).toBe(true);
    act(()=>blocked.props.onClick());
    expect(onChange).not.toHaveBeenCalled();
    expect(mocks.verify).toHaveBeenCalledWith("wedding","2099-12-01","2099-12-31",locale);
  });
  it("ignores old product responses after switching products and fails closed on error",async()=>{
    let old!: (dates:RestrictedDate[])=>void;
    let reject!: (error:Error)=>void;
    mocks.verify.mockReset().mockImplementationOnce(()=>new Promise(resolve=>{old=resolve;})).mockImplementationOnce(()=>new Promise((_,fail)=>{reject=fail;}));
    function Probe({product}:{product:RestrictionProduct}){
      const result=useBookingRestrictions(product,"2099-12-01","2099-12-31","en");
      return React.createElement("output",{"data-status":result.status},String(result.dates.length));
    }
    await act(async()=>{rendered=create(React.createElement(Probe,{product:"day_use"}));});
    await act(async()=>{rendered!.update(React.createElement(Probe,{product:"observatory"}));});
    await act(async()=>{old([restricted]);});
    expect(rendered!.root.findByType("output").props["data-status"]).toBe("loading");
    await act(async()=>{reject(new Error("failed"));});
    expect(rendered!.root.findByType("output").props["data-status"]).toBe("error");
    expect(rendered!.root.findByType("output").children).toEqual(["0"]);
  });
});
