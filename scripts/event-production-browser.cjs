// Live public UI only. Never submit a booking or initiate payment.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const SITE = 'https://zalinaarabianvillage.com', API = 'https://api.zalinaarabianvillage.com';
const allowedOrigins = new Set([SITE, API]);
const artifact = 'artifacts/event-production-browser';
const cents = value => {
  assert.match(value,/^\d+(?:\.\d{1,2})?$/);
  const [whole,fraction=''] = value.split('.');
  const result=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  assert.ok(Number.isSafeInteger(result));
  return result;
};
const money = value => (value/100).toFixed(2);
async function get(context,path,locale) {
  const r=await context.request.get(API+'/api/v1'+path,{headers:{Accept:'application/json','Accept-Language':locale},maxRedirects:0,timeout:20000});
  assert.equal(r.status(),200,'Public API request failed');
  const envelope=await r.json();
  assert.ok(envelope && envelope.success!==false && Object.hasOwn(envelope,'data'));
  return envelope.data;
}
(async()=>{
  await fs.mkdir(artifact,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    for (const locale of ['en','ar']) {
      const ar=locale==='ar';
      for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
        const tag=locale+'-'+viewport.width;
        const context=await browser.newContext({viewport,locale:ar?'ar-EG':'en-GB',serviceWorkers:'block'});
        let blockedWrites=0;
        await context.route('**/*',route=>{
          const req=route.request(), u=new URL(req.url());
          if (!['GET','HEAD'].includes(req.method())) { blockedWrites++; return route.abort(); }
          if (!allowedOrigins.has(u.origin) || u.username || u.password || /\/(?:bookings?|payments?|tickets?|preview)(?:\/|$)/i.test(u.pathname) || u.searchParams.has('preview_token')) return route.abort();
          return route.continue();
        });
        if (typeof context.routeWebSocket==='function') await context.routeWebSocket('**/*', ws=>ws.close());
        const page=await context.newPage();
        try {
          const ann=await get(context,'/events/announcement',locale);
          assert.ok(ann && ['card','banner'].includes(ann.type),'No active public announcement');
          assert.match(ann.edition_slug,/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/);
          assert.equal(ann.landing_path,'/events/'+ann.edition_slug);
          const event=await get(context,'/events/editions/'+ann.edition_slug,locale);
          const availability=await get(context,'/events/editions/'+ann.edition_slug+'/availability',locale);
          assert.ok(['booking_open','sales_not_open','sold_out','sales_closed'].includes(event.availability_state),'Announcement must identify a public full edition');
          const heroBooking=event.availability_state==='booking_open'&&event.purchase_enabled===true&&event.public_sales_enabled===true;
          const announcementBooking=heroBooking&&event.packages.some(p=>p.is_active&&p.is_purchasable);
          const bookingAllowed=heroBooking&&availability.sales_enabled===true&&availability.availability_state==='booking_open';
          console.log('LIVE EDITION '+tag+' state='+event.availability_state+' booking_allowed='+bookingAllowed);
          const response=await page.goto(SITE+'/'+locale,{waitUntil:'domcontentloaded',timeout:60000});
          assert.equal(response.status(),200);
          const link=page.getByRole('link',{name:ar?'اكتشف الفعالية':'Explore event',exact:true});
          await link.waitFor({state:'visible',timeout:30000});
          assert.equal(new URL(await link.getAttribute('href'),SITE).pathname,'/'+locale+ann.landing_path);
          const feature=page.locator('[data-event-announcement="'+ann.type+'"]');
          await feature.waitFor({state:'visible',timeout:30000});
          await page.waitForFunction(()=>document.querySelectorAll('div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          if(ann.type==='banner') {
            const cover=feature.locator('.event-banner-atmosphere__cover');
            assert.equal(await cover.count(),1,'New decorative banner cover missing');
            assert.match(await cover.evaluate(el=>getComputedStyle(el).backgroundImage),/event-banner-atmosphere\.svg/);
            const asset=await context.request.get(SITE+'/assets/event-banner-atmosphere.svg',{maxRedirects:0,timeout:15000});
            assert.equal(asset.status(),200,'Decorative cover unavailable');
            assert.notEqual(await feature.locator('.event-banner-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationName),'none');
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await feature.locator('.event-banner-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationName),'none');
            await page.emulateMedia({reducedMotion:'no-preference'});
            await feature.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
            console.log('PASS LIVE BANNER COVER AND MOTION '+tag);
          }
          if(ann.type==='card') {
            const slot=page.locator('.lux-hero-event-slot');
            await slot.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await page.waitForFunction(()=>document.querySelector('.lux-hero-event-slot')?.getAttribute('data-event-card-reveal')==='revealed');
            await feature.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
            assert.equal(await feature.locator('.event-card-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationPlayState),'running');
            if(viewport.width===390 && ann.image_url) {
              const image=await feature.locator('.event-feature__image').boundingBox(),copy=await feature.locator('.event-feature__copy').boundingBox();
              assert.ok(image&&copy&&image.width<=112,'Compact artwork missing');
              assert.ok(ar?copy.x+copy.width<=image.x+1:image.x+image.width<=copy.x+1,'Compact horizontal layout missing');
            }
            console.log('PASS LIVE CARD MOTION AND COMPACT LAYOUT '+tag);
          }
          assert.equal(await page.locator('[data-event-announcement]').count(),1,'Duplicate announcement');
          assert.equal(await page.locator((ann.type==='card'?'.lux-hero-event-slot':'.lux-hero-event-banner')+' [data-event-announcement]').count(),1,'Incorrect announcement placement');
          assert.ok(await feature.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;}),'Announcement outside screen width');
          const copy=await page.locator('.lux-hero-copy').boundingBox(),box=await feature.boundingBox();
          assert.ok(copy&&box,'Hero layout missing');
          if(ann.type==='card'&&viewport.width===1440) assert.ok(ar?box.x+box.width<=copy.x+1:copy.x+copy.width<=box.x+1,'Hero/card overlap');
          else if(ann.type==='card') assert.ok(box.y>=copy.y+copy.height-1,'Mobile card overlap');
          else assert.ok(box.y+box.height<=copy.y+1,'Banner overlap');
          if(ann.image_url) await feature.locator('img').evaluate(img=>img.decode());
          const primary=feature.getByRole('link',{name:ar?'احجز الآن':'Book now',exact:true});
          assert.equal(await primary.count(),announcementBooking?1:0,'Announcement CTA must follow authoritative sales gate');
          const action=announcementBooking?primary:feature.locator('.event-feature__secondary');
          await action.waitFor({state:'visible',timeout:15000});
          if(announcementBooking) assert.equal(new URL(await primary.getAttribute('href'),SITE).hash,'#event-packages');
          await action.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
          assert.ok(await action.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===el||el.contains(hit);}), 'Announcement CTA obscured');
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifact+'/'+tag+'-announcement.png',animations:'disabled'});
          if(viewport.width===390) await feature.screenshot({path:artifact+'/'+tag+'-announcement-detail.png',animations:'disabled'});
          console.log('PASS LIVE ANNOUNCEMENT '+ann.type+' '+tag);
          await page.goto(SITE+'/'+locale+ann.landing_path,{waitUntil:'domcontentloaded',timeout:60000});
          await page.getByRole('heading',{name:ar?event.name_ar:event.name_en,exact:true}).waitFor({state:'visible',timeout:30000});
          assert.equal(await page.locator('html').getAttribute('lang'),locale);
          assert.equal(await page.locator('html').getAttribute('dir'),ar?'rtl':'ltr');
          assert.equal(await page.locator('main h1').count(),1);
          await page.locator('.event-landing-hero h1').waitFor({state:'visible',timeout:30000});
          await page.waitForFunction(()=>document.querySelectorAll('div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          if(event.cover_url) await page.locator('.event-landing-hero__image').evaluate(img=>img.decode());
          assert.equal(await page.locator('.event-hero-cta').count(),heroBooking?1:0);
          if(heroBooking) assert.equal(await page.locator('.event-hero-cta').getAttribute('href'),'#event-packages');
          await page.waitForFunction(()=>document.querySelector('.event-landing')?.getAttribute('data-event-hero-ready')==='true');
          assert.equal(await page.locator('.event-hero-atmosphere').count(),1);
          assert.equal(await page.locator('.event-journey-nav').count(),1);
          await page.locator('.event-landing-hero').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.emulateMedia({reducedMotion:'reduce'});
          assert.equal(await page.locator('.event-hero-atmosphere>span').evaluate(el=>getComputedStyle(el).animationName),'none');
          await page.emulateMedia({reducedMotion:'no-preference'});
          await page.locator('.event-landing-hero').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          const title=page.locator('.event-poster-title-mask h1');
          assert.equal(await title.count(),1,'V3 poster heading missing');
          assert.equal(await title.getAttribute('aria-label'),ar?event.name_ar:event.name_en);
          assert.ok(await title.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);const r=range.getBoundingClientRect(),box=el.closest('.event-poster-title-mask').getBoundingClientRect();return r.left>=box.left-2&&r.right<=box.right+2&&r.top>=box.top-2&&r.bottom<=box.bottom+2;}),'Event title outside poster frame');
          assert.equal(await page.locator('.event-poster-outline').count(),1);
          assert.notEqual(await page.locator('.event-landing-hero__details').evaluate(el=>getComputedStyle(el).backdropFilter),'none','Glass metadata missing');
          const schedule=[event.admission_opens_at,event.event_starts_at,event.admission_closes_at,event.event_ends_at].filter(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))).sort((a,b)=>Date.parse(a)-Date.parse(b));
          assert.deepEqual(await page.locator('.event-schedule-track time').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('datetime'))),schedule,'Schedule differs from authoritative timestamps');
          await page.evaluate(()=>window.scrollTo({top:180,behavior:'instant'}));
          await page.waitForFunction(()=>Number.parseFloat(document.querySelector('.event-landing')?.style.getPropertyValue('--event-scroll-y')||'0')>0);
          await page.emulateMedia({reducedMotion:'reduce'});
          await page.waitForFunction(()=>document.querySelector('.event-landing')?.style.getPropertyValue('--event-scroll-y')==='0px');
          await page.emulateMedia({reducedMotion:'no-preference'});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.locator('.event-landing-hero').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          console.log('PASS LIVE V3 POSTER SCROLL AND SCHEDULE '+tag+' schedule_entries='+schedule.length);
          console.log('PASS LIVE IMMERSIVE HERO '+tag);
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifact+'/'+tag+'-landing-hero.png',animations:'disabled'});
          if(schedule.length){
            await page.locator('.event-schedule-section').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await page.locator('.event-schedule-section').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
            await page.locator('.event-schedule-section').screenshot({path:artifact+'/'+tag+'-schedule.png',animations:'disabled'});
          }
          const countdown=page.locator('.event-countdown');
          const start=typeof event.event_starts_at==='string'?Date.parse(event.event_starts_at):NaN;
          const countdownRemaining=Math.ceil((start-Date.now())/1000);
          if(Number.isFinite(countdownRemaining)&&countdownRemaining>5){
            await countdown.waitFor({state:'visible',timeout:15000});
            assert.equal(await countdown.locator('time').getAttribute('datetime'),event.event_starts_at);
            const digits=(await countdown.locator('.event-countdown-cell bdi').allTextContents()).map(Number);
            assert.equal(digits.length,4);
            assert.ok(digits.every(Number.isSafeInteger));
            const shown=digits[0]*86400+digits[1]*3600+digits[2]*60+digits[3];
            assert.ok(Math.abs(shown-Math.ceil((start-Date.now())/1000))<=3,'Countdown differs from real event start');
            await countdown.scrollIntoViewIfNeeded();
            await countdown.screenshot({path:artifact+'/'+tag+'-countdown.png',animations:'disabled'});
            console.log('PASS LIVE COUNTDOWN FUTURE '+tag);
          } else if(!Number.isFinite(countdownRemaining)||countdownRemaining<=0){
            await countdown.waitFor({state:'hidden',timeout:15000});
            console.log('PASS LIVE COUNTDOWN NOT APPLICABLE '+tag+' (missing or elapsed start)');
          } else console.log('SKIP LIVE COUNTDOWN BOUNDARY '+tag);
          const expectedGallery=(event.gallery||[]).flatMap(image=>{
            try {const u=new URL(image.url,API);return u.origin===API&&/^\/media\/assets\/[a-zA-Z0-9-]+(?:\/thumbnail)?$/.test(u.pathname)&&!u.search&&!u.hash&&!u.username&&!u.password?[u.href]:[];}catch{return [];}
          });
          const photoButtons=page.locator('.event-gallery-open');
          assert.equal(await photoButtons.count(),expectedGallery.length,'Public gallery differs from approved API images');
          if(expectedGallery.length){
            const opener=photoButtons.first();
            await opener.click();
            const gallery=page.getByRole('dialog',{name:ar?'معرض صور الفعالية':'Event photo gallery'});
            await gallery.waitFor({state:'visible',timeout:15000});
            const image=gallery.locator('.event-gallery-stage img');
            await image.evaluate(el=>el.decode());
            assert.equal(await image.getAttribute('src'),expectedGallery[0]);
            assert.equal(await image.getAttribute('referrerpolicy'),'no-referrer');
            assert.equal(await image.evaluate(el=>getComputedStyle(el).objectFit),'contain');
            if(expectedGallery.length>1){
              await gallery.getByRole('button',{name:ar?'الصورة التالية':'Next photo',exact:true}).click();
              await image.evaluate(el=>el.decode());
              assert.equal(await image.getAttribute('src'),expectedGallery[1]);
              await page.keyboard.press(ar?'ArrowRight':'ArrowLeft');
              assert.equal(await image.getAttribute('src'),expectedGallery[0]);
              if(viewport.width===390){
                // Exercise the same touch handlers with synthetic touches, not a physical device.
                await gallery.locator('.event-gallery-stage').evaluate((el,rtl)=>{
                  const point=(x)=>new Touch({identifier:1,target:el,clientX:x,clientY:100});
                  const from=point(rtl?70:230),to=point(rtl?230:70);
                  el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[from],changedTouches:[from]}));
                  el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[to]}));
                },ar);
                await page.waitForFunction(src=>document.querySelector('.event-gallery-stage img')?.getAttribute('src')===src,expectedGallery[1]);
                console.log('PASS LIVE SYNTHETIC SWIPE '+tag);
              }
            }
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await image.evaluate(el=>getComputedStyle(el).animationName),'none');
            await page.screenshot({path:artifact+'/'+tag+'-gallery-viewer.png',animations:'disabled'});
            await page.keyboard.press('Escape');
            await gallery.waitFor({state:'hidden'});
            await page.waitForFunction(()=>document.activeElement===document.querySelector('.event-gallery-open'));
            await page.emulateMedia({reducedMotion:'no-preference'});
            console.log('PASS LIVE GALLERY '+tag+' images='+expectedGallery.length);
          } else console.log('SKIP LIVE GALLERY '+tag+' (no approved images)');
          await page.locator('.event-journey-nav a[href="#event-packages"]').click();
          await page.waitForFunction(()=>document.querySelector('.event-journey-nav a[href="#event-packages"]')?.getAttribute('aria-current')==='location');
          assert.equal(await page.locator('.event-journey-nav').evaluate(el=>getComputedStyle(el).position),'static');
          const progress=page.locator('.event-journey-progress');
          assert.equal(await progress.evaluate(el=>getComputedStyle(el).position),'fixed');
          assert.equal(await progress.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
          assert.ok(await progress.evaluate((el,rtl)=>{const r=el.getBoundingClientRect(),f=el.firstElementChild.getBoundingClientRect();return r.height<=12&&f.width>0&&(rtl?Math.abs(r.right-f.right)<2:Math.abs(r.left-f.left)<2);},ar),'Incorrect scroll progress geometry');
          assert.ok(await page.locator('.event-booking-intro').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.top<innerHeight;}),'Package section outside viewport');
          await page.screenshot({path:artifact+'/'+tag+'-scroll-progress.png',animations:'disabled'});
          console.log('PASS LIVE SCROLL PROGRESS '+tag);
          let count=0,guests=0,total=0;
          if(bookingAllowed){
          console.log('PASS LIVE V3 SECTION NAV '+tag);
          assert.equal(await page.locator('.event-order-panel').evaluate(el=>getComputedStyle(el).position),viewport.width===1440?'sticky':'static');
          console.log('PASS LIVE LANDING HERO AND SUMMARY '+tag);
          const buy=page.getByRole('button',{name:ar?'احجز الآن':'Book now',exact:true});
          const controls=page.getByRole('spinbutton');
          await controls.first().waitFor({state:'visible',timeout:30000});
          assert.ok(await buy.isDisabled(),'Empty cart must be disabled');
          let remaining=availability.remaining_guest_capacity;
          const selected=[];
          for(const p of event.packages) {
            const a=availability.packages.find(a=>a.id===p.id);
            if(!p.is_active||!p.is_purchasable||!a?.is_purchasable||p.guests_per_package>remaining||a.remaining_units===0||a.max_purchasable_units===0)continue;
            const input=page.getByRole('spinbutton',{name:(ar?'كمية ':'Quantity for ')+(ar?p.name_ar:p.name_en),exact:true});
            await input.waitFor({state:'visible',timeout:15000});
            assert.ok(await input.evaluate(el=>el.getBoundingClientRect().height>=44),'Quantity touch target too small');
            const plus=page.getByRole('button',{name:(ar?'زيادة كمية ':'Increase quantity for ')+(ar?p.name_ar:p.name_en),exact:true});
            const minus=page.getByRole('button',{name:(ar?'تقليل كمية ':'Decrease quantity for ')+(ar?p.name_ar:p.name_en),exact:true});
            await plus.click();
            assert.equal(await input.inputValue(),'1','Stepper increment');
            await minus.click();
            assert.equal(await input.inputValue(),'0','Stepper decrement');
            await plus.click();
            assert.equal(await input.inputValue(),'1');
            selected.push({p,input});
            guests+=p.guests_per_package; remaining-=p.guests_per_package; total+=cents(p.website_price); count++;
            if(count===2)break;
          }
          assert.ok(count>0,'No selectable package');
          const expected=(ar?'تقدير الضيوف':'Estimated guests')+': '+guests+' · '+(ar?'الإجمالي التقديري':'Estimated total')+': '+money(total)+' '+event.currency;
          await page.getByText(expected,{exact:true}).waitFor({state:'visible',timeout:15000});
          assert.ok(await buy.isEnabled(),'Valid cart must be enabled');
          if(viewport.width===390) {
            const quick=page.locator('.event-mobile-reservation');
            await page.locator('.event-booking-intro').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await quick.waitFor({state:'visible',timeout:15000});
            assert.equal(await quick.locator('strong').innerText(),money(total)+' '+event.currency);
            await page.screenshot({path:artifact+'/'+tag+'-quick-reservation.png',animations:'disabled'});
            await quick.getByRole('link',{name:ar?'راجع حجزك':'Review booking',exact:true}).click();
            await page.waitForFunction(()=>document.querySelector('.event-landing')?.getAttribute('data-event-summary-visible')==='true');
            await quick.waitFor({state:'hidden',timeout:15000});
            await page.screenshot({path:artifact+'/'+tag+'-reservation-summary.png',animations:'disabled'});
            console.log('PASS LIVE MOBILE QUICK RESERVATION '+tag);
          }
          assert.equal(await page.locator('input[name=email]').getAttribute('autocomplete'),'email');
          assert.equal(await page.locator('input[name=phone]').getAttribute('autocomplete'),'tel');
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'Horizontal page overflow');
          await page.screenshot({path:artifact+'/'+tag+'-cart.png',fullPage:true});
          const first=selected[0];
          await first.input.fill(String(Math.floor(availability.remaining_guest_capacity/first.p.guests_per_package)+1));
          await page.getByText(ar?'يرجى تعديل الكميات حسب السعة المتاحة.':'Please adjust quantities to fit the available capacity.',{exact:true}).waitFor({state:'visible',timeout:15000});
          assert.ok(await buy.isDisabled(),'Over-capacity cart must be disabled');
          for(const {input} of selected) await input.fill('0');
          assert.ok(await buy.isDisabled(),'Cleared cart must be disabled');
          assert.equal(await page.locator('.event-mobile-reservation').count(),0,'Empty cart must not keep mobile bar');
          }else{
            assert.equal(await page.locator('.event-order-panel,.event-quantity-stepper,.event-mobile-reservation,.event-order-submit').count(),0,'Closed sales must not expose purchase controls');
            console.log('PASS LIVE NON-PURCHASABLE UI '+tag+' state='+event.availability_state+'; cart interaction not applicable');
          }
          // Only public images from approved origins; inspect actual load state.
          const images=page.locator('main img');
          let loaded=0,failed=0;
          for(let i=0;i<await images.count();i++){
            const img=images.nth(i);
            await img.scrollIntoViewIfNeeded();
            try { await img.evaluate(el=>el.decode()); loaded++; } catch { failed++; }
          }
          console.log('PUBLIC MEDIA '+tag+' loaded='+loaded+' failed='+failed);
          assert.equal(failed,0,'Public event image failed to decode');
          assert.equal(blockedWrites,0,'Unexpected mutation request was blocked');
          console.log('PASS LIVE UI '+tag+(bookingAllowed?' packages_selected='+count+' guests='+guests+' total='+money(total)+' '+event.currency:' (sales unavailable)')+'; no booking submitted');
        } catch(error) {
          await page.screenshot({path:artifact+'/'+tag+'-failure.png',fullPage:true}).catch(()=>{});
          console.error('FAIL LIVE UI '+tag+' '+(error.name==='AssertionError'?error.message:'browser timeout or unavailable public content'));
          process.exitCode=1;
        } finally { await context.close(); }
      }
    }
  } finally { await browser.close(); }
})().catch(()=>{console.error('Live browser gate failed');process.exitCode=1;});
