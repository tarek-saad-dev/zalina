import { describe,expect,it } from "vitest";
import { getEventCountdown } from "../eventCountdownModel";
describe("event countdown",()=>{
 it("uses the absolute start timestamp and rounds up fractional seconds",()=>{expect(getEventCountdown("2027-01-03T01:02:03Z",Date.parse("2027-01-01T00:00:00.500Z"))).toEqual({days:2,hours:1,minutes:2,seconds:3});});
 it("never displays a countdown at or after the start",()=>{const t=Date.parse("2027-01-01T00:00:00Z");expect(getEventCountdown("2027-01-01T00:00:00Z",t)).toBeNull();expect(getEventCountdown("2027-01-01T00:00:00Z",t+1000)).toBeNull();});
 it("rejects missing or invalid timestamps",()=>{expect(getEventCountdown(null,0)).toBeNull();expect(getEventCountdown("invalid",0)).toBeNull();expect(getEventCountdown("2027-01-01T00:00:00Z",NaN)).toBeNull();});
});
