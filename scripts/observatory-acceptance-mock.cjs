// Synthetic in-memory fixture; no upstream exists.
const http = require('node:http');
const assert = require('node:assert/strict');
const host = '127.0.0.1', port = 4188;
const nonce = process.env.OBSERVATORY_QA_NONCE;
if (!/^[a-f0-9]{64}$/.test(nonce || '')) throw new Error('Start fixture with observatory-browser-run.cjs');
let sequence = 0;
let control = {}, counts = { create: 0, pay: 0 }, booking = null;
const product = { id: 1, slug: 'fixture-observatory', name_en: 'Fixture Observatory', name_ar: 'مرصد تجريبي', description_en: null, description_ar: null, price_per_guest: '700.00', currency: 'USD', is_active: true, product_type: 'observatory', has_subtypes: false };
function send(res, status, data) { res.writeHead(status, {'content-type':'application/json','cache-control':'no-store'}); res.end(JSON.stringify(status < 400 ? {success:true,message:'Success',data} : {success:false,message:'Fixture error'})); }
function read(req, cb) { let body = ''; req.on('data', chunk => { body += chunk; if (body.length > 10000) req.destroy(); }); req.on('end', () => { try { cb(JSON.parse(body || '{}')); } catch { req.destroy(); } }); }
http.createServer((req,res) => {
  const url = new URL(req.url, 'http://127.0.0.1:4188');
  const path = url.pathname;
  if (path === '/__fixture' && req.method === 'POST') return read(req, input => { control=input; counts={create:0,pay:0}; booking=null; send(res,200,counts); });
  if (path === '/__fixture' && req.method === 'GET') return send(res,200,counts);
  if (path === '/api/v1/booking-restrictions' && req.method === 'GET') {
    const product_type=url.searchParams.get('product_type'),from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(control.restrictionError)return send(res,503,null);
    const restricted_dates=(control.restrictedDates||[]).filter(date=>date>=from&&date<=to).map(date=>({date,available:false,reason_code:'EVENT_BOOKING_RESTRICTED',message:req.headers['accept-language']==='ar'?'هذا التاريخ غير متاح بسبب وجود فعالية مجدولة. يرجى اختيار تاريخ اخر.':'This date is unavailable due to a scheduled event. Please select another date.'}));
    return send(res,200,{product_type,timezone:'Africa/Cairo',from,to,restricted_dates});
  }
  if (path === '/api/v1/observatory' && req.method === 'GET') return control.catalog === 'error' ? send(res,503,null) : send(res,200,control.catalog === 'null' ? null : {...product, fixture_nonce: nonce, ...(control.price ? {price_per_guest:control.price} : {}), ...(control.currency ? {currency:control.currency} : {})});
  if(path==='/api/v1/accommodations' && req.method==='GET') return send(res,200,[{id:9,name_en:'Fixture Cabin',name_ar:'إقامة تجريبية',slug_en:'fixture-cabin',slug_ar:'fixture-cabin',max_guests:4,price_per_night:'900.00',is_active:true,bubbles_count:1,bubbles:[{id:1,name_en:'Fixture',name_ar:'تجريبي',status:'available'}]}]);
  if(path==='/api/v1/day-use' && req.method==='GET') return send(res,200,[]);
  if (path === '/api/v1/bookings' && req.method === 'POST') return read(req, input => {
    counts.create++; counts.lastCreate=input;
    try { assert.deepEqual(Object.keys(input).sort(), ['product_type','visit_date','guests','guest_name','guest_email','guest_phone'].sort()); assert.equal(input.product_type,'observatory'); } catch { return send(res,422,null); }
    const expires = new Date(Date.now()+900000).toISOString();
    booking={booking_reference:'FIXTURE-'+(++sequence),booking_code:'FIXTURE-CODE',product_type:'observatory',status:'pending_payment',operational_status:null,total:(Number(control.price || 700)*input.guests).toFixed(2),currency:control.currency || 'USD',guests:input.guests,hold_expires_at:expires,payment_expires_at:expires,valid_from:input.visit_date,valid_to:input.visit_date,visit_date:null,observatory_product:product,tickets_count:1,credential:{type:'booking',booking_code:'FIXTURE-CODE',lookup_path:'/api/v1/tickets/FIXTURE-CODE',qr_payload_url:'http://127.0.0.1:4188/api/v1/tickets/FIXTURE-CODE'}};
    send(res,201,booking);
  });
  if (path === '/api/v1/bookings/'+booking?.booking_reference && req.method === 'GET' && booking) return send(res,200,booking);
  if (path === '/api/v1/bookings/'+booking?.booking_reference+'/pay' && req.method === 'POST' && booking) return read(req, input => { counts.pay++; counts.lastGateway=input.gateway; if (input.gateway !== 'mock') return send(res,422,null); if (control.failPay && counts.pay === 1) return send(res,503,null); send(res,200,{payment_url:'http://127.0.0.1:4188/mock-pay?locale='+(req.headers['accept-language'] === 'ar' ? 'ar' : 'en')}); });
  if (path === '/mock-pay' && req.method === 'GET' && booking) { booking.status='confirmed'; res.writeHead(303,{location:'http://127.0.0.1:3000/'+(url.searchParams.get('locale') === 'ar' ? 'ar' : 'en')+'/booking/'+booking.booking_reference,'cache-control':'no-store'}); return res.end(); }
  send(res,404,null);
}).listen(port,host,()=>console.log('Loopback Observatory fixture ready'));
