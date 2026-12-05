// No credentials, no customer data, no mutations, no redirects or retries.
const assert=require("node:assert/strict");
const origin="https://api.zalinaarabianvillage.com";
const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
const get=type=>parts.find(p=>p.type===type).value;
const from=[get("year"),get("month"),get("day")].join("-");
const to=new Date(Date.parse(from+"T00:00:00Z")+30*86400000).toISOString().slice(0,10);
const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(Date.parse(d+"T00:00:00Z")).toISOString().slice(0,10)===d;
(async()=>{
  let failures=0;
  for(const product_type of ["day_use","observatory","bubble_stay","wedding"]){
    for(const locale of ["en","ar"]){
      const url=new URL("/api/v1/booking-restrictions",origin);
      url.search=new URLSearchParams({product_type,from,to}).toString();
      try{
        const r=await fetch(url,{method:"GET",headers:{Accept:"application/json","Accept-Language":locale},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
        assert.equal(r.status,200,"HTTP status");
        const body=await r.json(),d=body.data;
        assert.equal(body.success,true);
        assert.equal(d.product_type,product_type);assert.equal(d.timezone,"Africa/Cairo");
        assert.equal(d.from,from);assert.equal(d.to,to);
        assert.ok(Array.isArray(d.restricted_dates),"Missing restricted_dates");
        const seen=new Set();
        for(const row of d.restricted_dates){
          assert.ok(validDate(row.date)&&row.date>=from&&row.date<=to&&!seen.has(row.date),"Invalid restriction date");
          seen.add(row.date);assert.equal(row.available,false);assert.equal(row.reason_code,"EVENT_BOOKING_RESTRICTED");assert.equal(typeof row.message,"string");
        }
        console.log("PASS "+product_type+" "+locale+" HTTP "+r.status+" restricted count="+seen.size);
      }catch(e){failures++;console.error("FAIL "+product_type+" "+locale+": "+e.message);}
    }
  }
  if(failures)process.exitCode=1;
})();
