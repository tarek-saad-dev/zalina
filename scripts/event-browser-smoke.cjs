// Chromium acceptance against the loopback fixture only. Run with next dev, not production.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const base = 'http://127.0.0.1:3000';
const artifacts = 'artifacts/event-browser';
(async () => {
  await fs.mkdir(artifacts, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
      for (const locale of ['en','ar']) {
        const context = await browser.newContext({viewport, locale: locale === 'ar' ? 'ar-EG' : 'en-GB', serviceWorkers: 'block'});
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          return url.hostname === '127.0.0.1' && ['3000','4187'].includes(url.port) ? route.continue() : route.abort();
        });
        const page = await context.newPage();
        const tag = locale + '-' + viewport.width;
        const ar = locale === 'ar';
        const goto = path => page.goto(base + '/' + locale + path, {waitUntil:'domcontentloaded', timeout:90000});
        const visible = locator => locator.waitFor({state:'visible', timeout:90000});
        try {
          await goto('/events/fixture');
          if (process.env.WEBSITE_BOOKINGS_ENABLED === 'mock') {
            await visible(page.locator('[data-mock-booking-notice]'));
            const status = await page.evaluate(async () => (await fetch('/api/v1/bookings/FIXTURE-NOT-CREATED/pay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({gateway:'paymob'})})).status);
            assert.equal(status,403,'Mock mode must reject Paymob at the website proxy');
          }
          await visible(page.getByRole('heading', {name: ar ? 'فعالية تجريبية' : 'Fixture event', exact:true}));
          assert.equal(await page.locator('html').getAttribute('dir'), ar ? 'rtl' : 'ltr');
          await visible(page.locator('input[type=number]').first());
          assert.equal(await page.locator('html').getAttribute('lang'), locale);
          assert.equal(await page.locator('main h1').count(), 1);
          const quantity = page.getByRole('spinbutton', {name: ar ? 'كمية باقة 1' : 'Quantity for Package 1', exact:true});
          await quantity.focus();
          assert.equal(await quantity.evaluate(el => el === document.activeElement), true);
          assert.ok(await quantity.evaluate(el => el.getBoundingClientRect().height >= 44));
          assert.equal(await page.locator('input[name=email]').getAttribute('autocomplete'), 'email');
          assert.equal(await page.locator('input[name=phone]').getAttribute('autocomplete'), 'tel');
          await page.waitForFunction(()=>document.querySelectorAll('div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-landing-hero__image').evaluate(img=>img.decode());
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Event layout overflow');
          assert.equal(await page.locator('.event-landing-hero h1').count(),1);
          await page.waitForFunction(()=>document.querySelector('.event-landing')?.getAttribute('data-event-hero-ready')==='true');
          assert.equal(await page.locator('.event-hero-atmosphere').count(),1);
          assert.equal(await page.locator('.event-journey-nav').count(),1);
          const journey = page.locator('.event-journey-nav');
          const progress = page.locator('.event-journey-progress');
          assert.equal(await journey.evaluate(el=>getComputedStyle(el).position),'static');
          assert.equal(await progress.count(),1);
          assert.equal(await progress.getAttribute('aria-hidden'),'true');
          assert.equal(await progress.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
          assert.equal(await progress.evaluate(el=>getComputedStyle(el).position),'fixed');
          assert.ok(await progress.evaluate(el=>el.getBoundingClientRect().height<=12));
          await page.locator('#event-packages').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
          await page.waitForFunction(()=>Number.parseFloat(document.querySelector('.event-landing')?.style.getPropertyValue('--event-page-progress')||'0')>0.1);
          assert.ok(await journey.evaluate(el=>el.getBoundingClientRect().bottom<0),'Secondary navigation must scroll out of view');
          assert.ok(await progress.evaluate((el,rtl)=>{const outer=el.getBoundingClientRect(),fill=el.firstElementChild.getBoundingClientRect();return fill.width>0&&(rtl?Math.abs(outer.right-fill.right)<2:Math.abs(outer.left-fill.left)<2);},ar),'Progress must start at the locale reading edge');
          await page.locator('.event-landing-hero').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          const heroCTA=page.locator('.event-hero-cta');
          assert.equal(await page.locator('.event-poster-title-mask h1').count(),1);
          assert.equal(await page.locator('.event-schedule-section').count(),0,'Schedule timeline removed');
          assert.equal(await journey.locator('a[href="#event-schedule-title"]').count(),0);
          assert.equal(await journey.locator('a[href="#event-packages"]').count(),1);
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.evaluate(()=>window.scrollTo({top:180,behavior:'instant'}));
          await page.waitForFunction(()=>Number.parseFloat(document.querySelector('.event-landing')?.style.getPropertyValue('--event-scroll-y')||'0')>0);
          await page.emulateMedia({reducedMotion:'reduce'});
          await page.waitForFunction(()=>document.querySelector('.event-landing')?.style.getPropertyValue('--event-scroll-y')==='0px');
          await page.emulateMedia({reducedMotion:'no-preference'});
          assert.equal(await heroCTA.getAttribute('href'),'#event-packages');
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifacts+'/'+tag+'-landing-hero.png',animations:'disabled'});
          await visible(page.locator('.event-countdown'));
          assert.equal(await page.locator('.event-countdown-cell').count(),4);
          assert.equal(await page.locator('.event-countdown [role=timer]').getAttribute('aria-live'),'off');
          const openPhoto=page.locator('.event-gallery-open').first();
          await openPhoto.click();
          const dialog=page.getByRole('dialog',{name:ar?'معرض صور الفعالية':'Event photo gallery'});
          await visible(dialog);
          assert.equal(await dialog.locator('.event-gallery-stage img').count(),1);
          await dialog.locator('.event-gallery-stage img').evaluate(img=>img.decode());
          await dialog.getByRole('button',{name:ar?'الصورة التالية':'Next photo'}).click();
          assert.equal(await dialog.locator('.event-gallery-thumbnails [aria-current=true]').getAttribute('aria-label'),ar?'الصورة 2 من 2':'Photo 2 of 2');
          await dialog.locator('.event-gallery-stage img').evaluate(img=>img.decode());
          await page.screenshot({path:artifacts+'/'+tag+'-gallery-viewer.png',animations:'disabled'});
          await page.keyboard.press(ar?'ArrowRight':'ArrowLeft');
          assert.equal(await dialog.locator('.event-gallery-thumbnails [aria-current=true]').getAttribute('aria-label'),ar?'الصورة 1 من 2':'Photo 1 of 2');
          await page.keyboard.press('Escape');
          await dialog.waitFor({state:'hidden'});
          assert.equal(await openPhoto.evaluate(el=>el===document.activeElement),true);
          console.log('PASS interactive gallery and countdown '+tag);
          const plus=page.getByRole('button',{name:ar?'زيادة كمية باقة 1':'Increase quantity for Package 1',exact:true});
          const minus=page.getByRole('button',{name:ar?'تقليل كمية باقة 1':'Decrease quantity for Package 1',exact:true});
          await plus.click(); assert.equal(await quantity.inputValue(),'1');
          await minus.click(); assert.equal(await quantity.inputValue(),'0');
          await page.locator('#event-packages').scrollIntoViewIfNeeded();
          await page.screenshot({path:artifacts+'/'+tag+'-landing.png',fullPage:true,animations:'disabled'});
          console.log('PASS event landing layout '+tag);
          // Free booking: no payment initiation.
          await page.locator('input[type=number]').first().fill('1');
          await page.locator('input[name=name]').fill('Test Fixture');
          await page.locator('input[name=email]').fill('fixture@example.invalid');
          await page.locator('input[name=phone]').fill('01000000000');
          await page.getByRole('button',{name:ar?'احجز الآن':'Book now',exact:true}).click();
          await page.waitForURL('**/events/booking/FIXTURE-*',{timeout:90000});
          await visible(page.getByText(ar?'الحالة: مؤكد':'Status: Confirmed',{exact:true}));
          assert.equal(await page.getByRole('button',{name:ar?'المتابعة للدفع':'Continue to payment'}).count(),0);
          assert.equal(await page.locator('.event-checkout[data-event-checkout-state="confirmed"]').count(),1);
          assert.equal(await page.locator('.event-checkout-steps li').count(),3);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Checkout overflow');
          await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifacts+'/'+tag+'-free.png',fullPage:true});
          // Positive booking -> mock provider -> generic /booking recovery.
          await goto('/events/fixture');
          await visible(page.locator('input[type=number]').nth(1));
          await page.locator('input[type=number]').nth(1).fill('1');
          await page.locator('input[name=name]').fill('Test Fixture');
          await page.locator('input[name=email]').fill('fixture@example.invalid');
          await page.locator('input[name=phone]').fill('01000000000');
          await page.getByRole('button',{name:ar?'احجز الآن':'Book now',exact:true}).click();
          await page.waitForURL('**/events/booking/FIXTURE-*',{timeout:90000});
          const paymentButton=page.getByRole('button',{name:ar?'المتابعة للدفع':'Continue to payment',exact:true});
          await visible(paymentButton);
          assert.equal(await page.locator('.event-checkout[data-event-checkout-state="pending"]').count(),1);
          assert.equal(await page.locator('.event-checkout-clock').count(),1);
          await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifacts+'/'+tag+'-checkout-pending.png',fullPage:true,animations:'disabled'});
          await paymentButton.click();
          await page.waitForURL(base+'/'+locale+'/booking/FIXTURE-*',{timeout:90000});
          await visible(page.getByText(ar?'صالحة للدخول':'Valid for admission',{exact:true}));
          assert.equal(await page.locator('.event-digital-ticket[data-ticket-state="valid"]').count(),1);
          assert.equal(await page.locator('.event-ticket-stub bdi').count(),1);
          await page.emulateMedia({reducedMotion:'reduce'});
          assert.equal(await page.locator('.event-checkout-symbol').evaluate(el=>getComputedStyle(el).animationName),'none');
          await page.emulateMedia({reducedMotion:'no-preference'});
          assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex.*nofollow/);
          assert.equal(await page.locator('meta[name=referrer]').getAttribute('content'), 'no-referrer');
          assert.equal(await page.locator('link[rel=canonical]').count(),0);
          assert.equal(await page.locator('meta[property="og:url"]').count(),0);
          assert.ok(await page.locator('main [role=status]').count() > 0);
          await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
          await page.screenshot({path:artifacts+'/'+tag+'-paid.png',fullPage:true});
          // All three preview scopes; booking buttons must be absent.
          for (const scope of ['landing','card','banner']) {
            const path = scope === 'landing' ? '/events/fixture' : '/events/preview/'+scope;
            await goto(path+'?preview_token=fixture-only-'+scope);
            await visible(page.getByText(scope === 'landing' ? (ar?'معاينة فقط — الحجز غير متاح':'Preview only — booking is disabled') : (ar?'معاينة':'Preview'),{exact:true}));
            assert.equal(await page.getByRole('button',{name:ar?'احجز الآن':'Book now',exact:true}).count(),0);
            assert.equal(await page.locator('.event-countdown,.event-gallery-open').count(),0);
            await page.screenshot({path:artifacts+'/'+tag+'-preview-'+scope+'.png',fullPage:true});
          }
          console.log('PASS '+tag+' landing, free booking, mock payment return, three previews');
        } catch (error) {
          await page.screenshot({path:artifacts+'/'+tag+'-failure.png',fullPage:true}).catch(()=>{});
          throw error;
        } finally { await context.close(); }
      }
    }
    await require('./event-browser-acceptance.cjs')(browser);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
