// Run only against the loopback fixture, never a production service.
const nonce = process.env.OBSERVATORY_QA_NONCE;
if (!process.send || !/^[a-f0-9]{64}$/.test(nonce || '')) throw new Error('Run scripts/observatory-browser-run.cjs; standalone smoke is disabled');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const base = 'http://127.0.0.1:3000', fixture = 'http://127.0.0.1:4188';
const mode = process.argv[2];
if (!['closed','disabled','enabled','mock'].includes(mode)) throw new Error('Specify closed, disabled, enabled or mock');
async function control(value) { const r = await fetch(fixture+'/__fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)}); assert.equal(r.status,200); }
async function verifyFixtureProxy() {
  const response = await fetch(base+'/api/v1/observatory',{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.data?.fixture_nonce,nonce,'Next proxy does not point to this run’s fixture');
}
async function counts() { return (await (await fetch(fixture+'/__fixture')).json()).data; }
async function isolated(browser, options = {}) {
  const context = await browser.newContext({...options,serviceWorkers:'block',reducedMotion:'reduce'});
  await context.route('**/*', route => { const u=new URL(route.request().url()); return u.hostname === '127.0.0.1' && ['3000','4188'].includes(u.port) ? route.continue() : route.abort(); });
  return context;
}
(async () => {
  await fs.mkdir('artifacts/observatory-browser',{recursive:true});
  const browser = await chromium.launch({headless:true});
  try {
    for (const width of [375,1280]) for (const locale of ['en','ar']) {
      await control({});
      await verifyFixtureProxy();
      const context = await isolated(browser,{viewport:{width,height:900},timezoneId:'America/Los_Angeles',locale:locale === 'ar' ? 'ar-EG' : 'en-GB'});
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const ar = locale === 'ar', tag = mode+'-'+locale+'-'+width;
      try {
        await page.goto(base+'/'+locale+'/book-now',{waitUntil:'domcontentloaded',timeout:60000});
        if (mode === 'closed') await page.locator('.zalina-ticket-picker article[aria-disabled="true"]').first().waitFor();
        else await page.getByRole('heading',{name:ar?'مرصد تجريبي':'Fixture Observatory',exact:true}).waitFor();
        assert.equal(await page.locator('html').getAttribute('dir'),ar?'rtl':'ltr');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2),'horizontal overflow');
        const card = page.getByRole('button',{name:ar?'استكشف تجربة المرصد':'Explore Observatory Experience',exact:true});
        if (mode === 'closed') {
          assert.equal(await page.locator('.zalina-ticket-picker article[aria-disabled="true"]').count(),3);
          assert.equal(await page.locator('.zalina-ticket-picker button').count(),0);
          await verifyFixtureProxy();
          for (const product_type of ['day_use','bubble_stay','observatory','event','wedding']) {
            const status = await page.evaluate(async product_type => (await fetch('/api/v1/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({product_type})})).status,product_type);
            assert.equal(status,403,'Website create must be closed for '+product_type);
          }
          assert.equal((await counts()).create,0);
          assert.equal((await counts()).pay,0);
        } else if (mode === 'disabled') {
          assert.equal(await card.count(),0);
          const response = await page.evaluate(async () => fetch('/api/v1/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({product_type:'observatory',visit_date:'2030-01-01',guests:1,guest_name:'Fixture Guest',guest_email:'fixture@example.invalid',guest_phone:'01000000000'})}).then(r=>r.status));
          assert.equal(response,403); assert.equal((await counts()).create,0);
        } else {
          const blocked = await page.evaluate(()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=type=>parts.find(p=>p.type===type).value;return [get('year'),get('month'),get('day')].join('-')<'2026-12-01'?'2026-12-01':[get('year'),get('month'),get('day')].join('-');});
          await control({restrictedDates:[blocked]});
          if(mode==='mock'){
            assert.equal(await page.locator('.zalina-ticket-picker button').count(),3);
            assert.equal(await page.locator('[data-mock-booking-notice]').count(),1);
            const payStatus=await page.evaluate(async()=> (await fetch('/api/v1/bookings/FIXTURE-1/pay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({gateway:'paymob'})})).status);
            assert.equal(payStatus,403);
          }
          await card.click();
          await page.locator('button[aria-label="'+blocked+'"][data-restriction-reason="EVENT_BOOKING_RESTRICTED"]').waitFor({state:'visible'});
          assert.equal(await page.locator('button[aria-label="'+blocked+'"]').isDisabled(),true);
          assert.equal((await counts()).create,0);
          const dates = page.locator('button[aria-label^="20"]:not([disabled])');
          await dates.first().waitFor();
          await page.getByText(ar?'المرصد — التاريخ والضيوف':'Observatory — Date & Guests',{exact:true}).waitFor();
          assert.equal(await page.getByText(ar?'استخدام يومي — التاريخ والضيوف':'Day Use — Date & Guests',{exact:true}).count(),0);
          assert.equal(await page.getByRole('button',{name:ar?/^إنقاص /:/^Decrease /}).first().isDisabled(),true);
          const date = await dates.first().getAttribute('aria-label');
          const continueButton = () => page.getByRole('button',{name:ar?'متابعة':'Continue',exact:true}).filter({visible:true}).first();
          assert.equal(await continueButton().isDisabled(),true);
          await dates.first().click();
          await page.getByRole('button',{name:ar?/^زيادة /:/^Increase /}).first().click();
          assert.match(await page.locator('main').innerText(),/1,400|١٬٤٠٠|1400/);
          await continueButton().click();
          await page.locator('#guest-name').waitFor();
          assert.equal(await continueButton().isDisabled(),true);
          await page.locator('#guest-name').fill('Fixture Guest');
          await page.locator('#guest-email').fill('invalid');
          await page.locator('#guest-phone').fill('01000000000');
          assert.equal(await continueButton().isDisabled(),true);
          await page.locator('#guest-email').fill('fixture@example.invalid');
          await continueButton().click();
          const reserve = page.getByRole('button',{name:ar?/^(احجزوا وواصلوا إلى الدفع|احجزوا)$/:/^(Reserve & Continue to Payment|Reserve)$/}).filter({visible:true}).first();
          await reserve.waitFor();
          await verifyFixtureProxy();
          await reserve.click();
          await page.waitForURL(/\/booking\/FIXTURE-\d+$/,{timeout:30000});
          const state = await counts();
          assert.equal(state.create,1); assert.equal(state.pay,1); assert.equal(state.lastGateway,'mock');
          assert.deepEqual(state.lastCreate,{product_type:'observatory',visit_date:date,guests:2,guest_name:'Fixture Guest',guest_email:'fixture@example.invalid',guest_phone:'01000000000'});
          await page.getByText(ar?'مرصد تجريبي':'Fixture Observatory',{exact:true}).first().waitFor();
          // HTTP fixture credentials are deliberately untrusted for QR.
          assert.equal(await page.locator('article[aria-label="'+(ar?'عرض التذكرة':'View Ticket')+'"]').count(),0);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2),'status horizontal overflow');
        }
        await page.screenshot({path:'artifacts/observatory-browser/'+tag+'.png',fullPage:true,animations:'disabled'});
        console.log('PASS '+tag);
      } catch (error) { await page.screenshot({path:'artifacts/observatory-browser/'+tag+'-failure.png',fullPage:true}).catch(()=>{}); throw error; }
      finally { await context.close(); }
    }
    if (mode === 'enabled') {
      await control({catalog:'null'});
      const context=await isolated(browser);
      try {
        const page=await context.newPage();
        await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/v1/observatory'),{timeout:60000}), page.goto(base+'/en/book-now',{waitUntil:'domcontentloaded',timeout:60000})]);
        await page.getByRole('heading',{name:'Observatory Experience',exact:true}).waitFor();
        assert.equal(await page.getByRole('button',{name:'Explore Observatory Experience',exact:true}).count(),0);
        assert.equal((await counts()).create,0);
        console.log('PASS null catalog unavailable');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
