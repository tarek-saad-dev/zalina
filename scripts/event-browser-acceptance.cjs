// Additional acceptance scenarios against the loopback fixture only.
const assert = require('node:assert/strict');
module.exports = async function acceptance(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && ['3000', '4187'].includes(url.port) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const fixture = 'http://127.0.0.1:4187/__fixture';
  const control = async value => { const r = await context.request.post(fixture, { data: value }); assert.equal(r.status(), 200); };
  const counts = async () => (await (await context.request.get(fixture)).json()).data;
  const goto = path => page.goto('http://127.0.0.1:3000/en' + path, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const text = (value) => page.getByText(value, { exact: true });
  const absent = async locator => assert.equal(await locator.count(), 0);
  const fill = async () => { await page.locator('input[name=name]').fill('Test Fixture'); await page.locator('input[name=email]').fill('fixture@example.invalid'); await page.locator('input[name=phone]').fill('01000000000'); };
  try {
    // Actual homepage click, not just an isolated deep link. The archived fixture
    // matches the sparse production response (no packages/gallery/dates).
    for (const locale of ['en','ar']) for (const state of ['booking_open','archived']) {
      await control({ announcement:'card', state });
      const errors=[];
      const onError=error=>errors.push(error.message);
      page.on('pageerror',onError);
      try {
        await page.goto('http://127.0.0.1:3000/'+locale,{waitUntil:'domcontentloaded',timeout:90000});
        await page.locator('[data-event-announcement="card"]').waitFor({state:'visible',timeout:90000});
        await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:30000});
        await page.evaluate(()=>{window.__eventNavigationProbe=true;});
        const link=page.locator('.event-feature__secondary');
        assert.equal(await link.getAttribute('href'),'/'+locale+'/events/fixture');
        await link.click({timeout:30000});
        await page.waitForURL('**/'+locale+'/events/fixture',{timeout:90000});
        await page.locator('.event-landing h1').waitFor({state:'visible',timeout:90000});
        await page.waitForFunction(()=>document.querySelector('.event-landing')?.getAttribute('data-event-hero-ready')==='true',null,{timeout:30000});
        assert.equal(await page.evaluate(()=>window.__eventNavigationProbe),undefined,'Event CTA must load a fresh document');
        if(state==='archived') {
          await text(locale==='ar'?'انتهت الفعالية':'Event archived').waitFor({state:'visible'});
          assert.equal(await page.locator('.event-booking-form').count(),0);
        }
        assert.deepEqual(errors,[]);
        assert.equal((await counts()).create,0);
        assert.equal((await counts()).pay,0);
        console.log('PASS featured event document navigation '+locale+' '+state);
      } finally { page.off('pageerror',onError); }
    }
    for (const [mode, title] of [['none', null], ['card', 'Fixture announcement'], ['banner', 'Replacement banner'], ['none', null]]) {
      await control({ announcement: mode, title: title || undefined });
      await goto('/');
      if (title) await text(title).waitFor({ state: 'visible', timeout: 90000 });
      else await absent(text('Fixture announcement'));
      if (mode !== 'banner') await absent(text('Replacement banner'));
      if (mode !== 'none') {
        const feature = page.locator('[data-event-announcement="'+mode+'"]');
        assert.equal(await feature.count(),1);
        assert.equal(await page.locator((mode==='card'?'.lux-hero-event-slot':'.lux-hero-event-banner')+' [data-event-announcement]').count(),1);
        // A Playwright visible locator may still be covered by the cinematic loader.
        const capture = async (locale, width) => {
          const ar = locale === 'ar';
          await page.setViewportSize({width,height:width===390?844:900});
          await page.goto('http://127.0.0.1:3000/'+locale, {waitUntil:'domcontentloaded',timeout:90000});
          const card=page.locator('[data-event-announcement="'+mode+'"]');
          await card.waitFor({state:'visible',timeout:30000});
          await page.waitForFunction(() => document.querySelectorAll('div.fixed.inset-0[class*="z-[9999]"]').length === 0, null, {timeout:30000});
          await page.locator('.lux-hero-headline').waitFor({state:'visible'});
          if(mode==='card') {
            const slot=page.locator('.lux-hero-event-slot');
            await slot.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await slot.locator('[data-event-announcement="card"]').waitFor({state:'visible'});
            await page.waitForFunction(()=>document.querySelector('.lux-hero-event-slot')?.getAttribute('data-event-card-reveal')==='revealed',null,{timeout:30000});
            assert.equal(await slot.getAttribute('data-event-card-in-view'),'true');
            assert.equal(await page.locator('[data-zalina-loading-overlay]').count(),0);
            await card.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
            assert.equal(await card.locator('.event-card-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationPlayState),'running');
            if(width===390) {
              const image=await card.locator('.event-feature__image').boundingBox(), copy=await card.locator('.event-feature__copy').boundingBox(), whole=await card.boundingBox();
              assert.ok(image&&copy&&whole);
              assert.ok(ar?copy.x+copy.width<=image.x+1:image.x+image.width<=copy.x+1,'Compact image and copy must be side-by-side');
              assert.ok(whole.height<=350,'Compact card unexpectedly tall');
              assert.ok(image.width<=112,'Compact thumbnail unexpectedly wide');
              assert.equal(await card.locator('.event-feature__copy p').evaluate(el=>getComputedStyle(el).display),'none','Compact card should show essentials, not clipped description');
            }
            await page.evaluate(()=>window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
            await page.waitForFunction(()=>document.querySelector('.lux-hero-event-slot')?.getAttribute('data-event-card-in-view')==='false');
            assert.equal(await card.locator('.event-card-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
            await slot.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await page.waitForFunction(()=>document.querySelector('.lux-hero-event-slot')?.getAttribute('data-event-card-in-view')==='true');
            assert.equal(await slot.getAttribute('data-event-card-reveal'),'revealed','Entrance must not reset');
          }
          await card.locator('img').evaluate(img=>img.decode());
          if(mode==='banner') {
            const cover=card.locator('.event-banner-atmosphere__cover');
            assert.equal(await cover.count(),1);
            assert.match(await cover.evaluate(el=>getComputedStyle(el).backgroundImage),/event-banner-atmosphere\.svg/);
            const asset=await context.request.get('http://127.0.0.1:3000/assets/event-banner-atmosphere.svg');
            assert.equal(asset.status(),200);
            assert.equal(await card.locator('.event-feature__image img').count(),1,'CMS image must remain separate');
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await card.locator('.event-banner-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationName),'none');
            await page.emulateMedia({reducedMotion:'no-preference'});
            // Wait for finite entrance animations before measuring geometry.
            await card.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          } else {
            assert.equal(await card.locator('.event-banner-atmosphere').count(),0);
            assert.equal(await card.locator('.event-card-atmosphere__cover').count(),1);
            assert.match(await card.locator('.event-card-atmosphere__cover').evaluate(el=>getComputedStyle(el).backgroundImage),/event-banner-atmosphere\.svg/);
            assert.equal(await card.locator('.event-card-top .event-feature__status').count(),1);
            const artwork=card.locator('.event-feature__image img');
            assert.equal(await artwork.evaluate(el=>getComputedStyle(el).objectFit),'contain','Artwork must not be cropped');
            assert.ok(await artwork.evaluate(el=>el.naturalHeight>el.naturalWidth),'Fixture must exercise portrait media');
            assert.equal(await card.locator('.event-feature__image img').count(),1);
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await card.locator('.event-card-atmosphere__glow').evaluate(el=>getComputedStyle(el).animationName),'none');
            await page.emulateMedia({reducedMotion:'no-preference'});
            await card.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          }
          await card.getByRole('link',{name:ar?'احجز الآن':'Book now',exact:true}).waitFor({state:'visible',timeout:15000});
          assert.equal(await page.locator('html').getAttribute('dir'),ar?'rtl':'ltr');
          assert.ok(await card.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.width>100&&r.height>100;}),'Announcement outside viewport width');
          const grid=await page.locator('.lux-hero-copy').boundingBox(), box=await card.boundingBox();
          assert.ok(grid&&box);
          if(mode==='card'&&width===1440) {
            assert.ok(ar?box.x+box.width<=grid.x+1:grid.x+grid.width<=box.x+1,'Hero and card overlap');
          } else if(mode==='card') assert.ok(box.y>=grid.y+grid.height-1,'Mobile card overlaps hero copy');
          else assert.ok(box.y+box.height<=grid.y+1,'Banner overlaps hero copy');
          await page.evaluate(()=>document.fonts.ready);
          if(width===390) await card.scrollIntoViewIfNeeded();
          const primary=card.getByRole('link',{name:ar?'احجز الآن':'Book now',exact:true});
          await primary.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
          await page.waitForFunction(() => Math.abs(document.querySelector('.lux-hero-stage')?.getBoundingClientRect().width || 0) > 0);
          assert.ok(await primary.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===el||el.contains(hit);}), 'Announcement CTA obscured');
          await page.evaluate(()=>window.scrollTo(0,0));
          await page.screenshot({path:'artifacts/event-browser/home-'+mode+'-'+locale+'-'+width+'.png',fullPage:false,animations:'disabled'});
          if(width===390) await card.screenshot({path:'artifacts/event-browser/home-'+mode+'-'+locale+'-mobile-detail.png',animations:'disabled'});
          console.log('PASS announcement layout '+mode+' '+locale+'-'+width);
        };
        for(const locale of ['en','ar']) for(const width of [1440,390]) await capture(locale,width);
        await page.setViewportSize({width:1440,height:900});
        await goto('/');
      } else assert.equal(await page.locator('[data-event-announcement]').count(),0);
    }
    for (const [state, label] of [['sales_not_open','Sales have not opened'], ['booking_open','Booking open'], ['sold_out','Sold out'], ['sales_closed','Sales closed'], ['archived','Event archived'], ['cancelled','Event cancelled']]) {
      await control({ state }); await goto('/events/fixture'); await text(label).waitFor({ state: 'visible', timeout: 90000 });
      if (state === 'archived' || state === 'cancelled') await absent(text('Package 1'));
      if (state !== 'booking_open') await absent(page.getByRole('button', { name: 'Book now', exact: true }));
    }
    for (const state of ['draft', 'feature_disabled']) { await control({ state }); assert.equal((await goto('/events/fixture')).status(), 404); }
    await control({});
    for (const path of ['/events/preview/card', '/events/preview/card?preview_token=invalid', '/events/preview/card?preview_token=fixture-only-banner', '/events/fixture?preview_token=invalid', '/events/fixture?preview_token=fixture-only-landing&preview_token=invalid', '/events/preview/card?preview_token=fixture-only-card&preview_token=invalid']) {
      const response = await goto(path); assert.equal(response.status(), 404, path);
    }
    const preview = await goto('/events/preview/card?preview_token=fixture-only-card');
    await text('Preview').waitFor({ state: 'visible', timeout: 90000 });
    assert.match((await page.locator('meta[name=robots]').getAttribute('content')), /noindex.*nofollow/);
    assert.equal(await page.locator('meta[name=referrer]').getAttribute('content'), 'no-referrer');
    assert.match(preview.headers()['cache-control'] || '', /no-store|private/);
    await absent(page.getByRole('link', { name: 'Explore event' }));
    const proxy = await context.request.get('http://127.0.0.1:3000/api/v1/events/preview/card', { headers: { 'X-Event-Preview-Token': 'fixture-only-card' } });
    assert.equal(proxy.status(), 200); assert.match(proxy.headers()['cache-control'] || '', /no-store/);
    assert.equal(proxy.headers()['referrer-policy'], 'no-referrer');
    await control({ rejectPackages: true }); await goto('/events/fixture');
    await page.locator('input[type=number]').first().fill('1'); await page.locator('input[type=number]').nth(1).fill('2'); await fill();
    await text('Estimated guests: 6 · Estimated total: 25.00 EGP').waitFor({ state: 'visible', timeout: 90000 });
    await page.getByRole('button', { name: 'Book now', exact: true }).click();
    await text('Availability changed or some details are invalid. Please review your selection.').waitFor({ state: 'visible', timeout: 90000 });
    let seen = await counts(); assert.equal(seen.create, 1); assert.ok(seen.availability >= 3);
    assert.deepEqual(seen.lastCreate, { product_type:'event', event_edition_id:1, packages:[{package_id:1,quantity:1},{package_id:2,quantity:2}], guest_name:'Test Fixture', guest_email:'fixture@example.invalid', guest_phone:'01000000000' });
    await page.getByRole('button', { name: 'Book now', exact: true }).click();
    await page.waitForURL('**/events/booking/FIXTURE-*', { timeout: 90000 });
    await page.locator('.event-checkout-total').getByText('25.00 EGP',{exact:true}).waitFor({state:'visible',timeout:90000});
    seen = await counts(); assert.equal(seen.create, 2); assert.equal(seen.pay, 0);
    await control({ rateLimit: 2 }); await goto('/events/fixture');
    const refresh = page.getByRole('button', { name: 'Refresh availability' });
    const waitCount = async expected => {
      const until = Date.now() + 15000;
      while (Date.now() < until) {
        const seen = (await counts()).availability;
        if (seen === expected) return;
        assert.ok(seen < expected, 'Unexpected duplicate availability request: ' + seen);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.equal((await counts()).availability, expected);
    };
    // Wait for hydration and each actual rate-limited response, not arbitrary sleeps.
    await waitCount(1);
    for (let expected = 2; expected <= 3; expected++) {
      await refresh.waitFor({ state: 'visible', timeout: 15000 });
      await text('Unable to refresh availability. Please try again later.').waitFor({ state: 'visible', timeout: 15000 });
      assert.equal((await counts()).availability, expected - 1);
      await refresh.click({ timeout: 15000 }); // Playwright waits for the cooldown-disabled button.
      await waitCount(expected);
    }
    await page.locator('input[type=number]').first().waitFor({ state: 'visible', timeout: 15000 }); assert.equal((await counts()).availability, 3);
    await control({ expired: true }); await goto('/events/fixture'); await page.locator('input[type=number]').nth(1).fill('1'); await fill(); await page.getByRole('button', { name:'Book now', exact:true }).click(); await page.waitForURL('**/events/booking/FIXTURE-*', { timeout:90000 }); await text('Status: Awaiting payment').waitFor({ state:'visible', timeout:90000 }); await page.locator('.event-checkout[data-event-checkout-state="blocked"]').waitFor({state:'visible'}); await text('The payment window has ended. You can start a new booking subject to availability.').waitFor({state:'visible'}); await absent(page.locator('.event-checkout-clock')); await absent(page.getByRole('button', { name:'Continue to payment' })); assert.equal((await counts()).pay, 0);
    await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:'artifacts/event-browser/advanced-expired-checkout.png',fullPage:true,animations:'disabled'});
    await page.goto(page.url() + '?success=true', { waitUntil:'domcontentloaded' }); await text('Status: Awaiting payment').waitFor({ state:'visible', timeout:90000 }); await absent(text('Status: Confirmed'));
    await control({ payConflict: true }); await goto('/events/fixture'); await page.locator('input[type=number]').nth(1).fill('1'); await fill(); await page.getByRole('button', { name:'Book now', exact:true }).click(); await page.waitForURL('**/events/booking/FIXTURE-*', { timeout:90000 }); await page.getByRole('button', { name:'Continue to payment' }).click(); await text('Your tickets are being prepared.').waitFor({ state:'visible', timeout:90000 }); await absent(page.getByRole('button', { name:'Continue to payment' })); assert.equal((await counts()).pay, 1);
    const bookingPath = new URL(page.url()).pathname.replace(/^\/en/, '');
    await control({ fulfillment: 'failed' }); await goto(bookingPath + '?success=true');
    await text('Ticket fulfillment failed. Please contact support for help.').waitFor({ state:'visible', timeout:90000 });
    await text('Invalidated — not valid for admission').waitFor({ state:'visible', timeout:90000 });
    assert.equal(await page.locator('.event-digital-ticket[data-ticket-state="invalidated"]').count(),1);
    await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:'artifacts/event-browser/advanced-invalidated-ticket.png',fullPage:true,animations:'disabled'});
    await absent(text('Valid for admission')); await absent(page.getByRole('button', { name:'Continue to payment' })); assert.equal((await counts()).pay, 0);
    await control({draftMedia:true});
    await goto('/events/fixture?preview_token=fixture-only-landing');
    const draftImage = page.locator('img[src*="/media/assets/draft-fixture"]');
    await draftImage.waitFor({state:'visible',timeout:15000});
    await page.waitForFunction(() => Array.from(document.images).some(img => img.src.includes('/media/assets/draft-fixture') && img.complete && img.naturalWidth > 0));
    assert.equal(await draftImage.getAttribute('referrerpolicy'),'no-referrer');
    assert.equal((await context.request.get('http://127.0.0.1:4187/media/assets/draft-fixture')).status(),404);
    assert.equal((await context.request.get('http://127.0.0.1:4187/media/assets/draft-fixture?preview_token=fixture-only-card')).status(),404);
    await absent(page.getByRole('button',{name:'Book now',exact:true}));
    await control({finishOnPoll:true});
    await goto('/events/fixture');
    await page.locator('input[type=number]').first().fill('1');
    await page.locator('input[type=number]').nth(1).fill('2');
    await fill();
    await page.getByRole('button',{name:'Book now',exact:true}).click();
    await page.waitForURL('**/events/booking/FIXTURE-*',{timeout:90000});
    await page.getByRole('button',{name:'Continue to payment',exact:true}).click();
    await page.waitForURL('**/en/booking/FIXTURE-*',{timeout:90000});
    await text('Confirmed guests: 6').waitFor({state:'visible',timeout:15000});
    await text('Your tickets are being prepared.').waitFor({state:'visible',timeout:15000});
    await absent(text('Valid for admission'));
    assert.equal((await context.request.post(fixture + '/finish-fulfillment')).status(),200);
    await text('Valid for admission').nth(2).waitFor({state:'visible',timeout:30000});
    assert.equal(await text('Valid for admission').count(),3);
    await absent(text('Your tickets are being prepared.'));
    await absent(page.getByRole('button',{name:'Continue to payment'}));
    const completed = await counts();
    assert.equal(completed.create,1); assert.equal(completed.pay,1); assert.ok(completed.fulfillmentPolls >= 2);
    await page.waitForFunction(()=>document.querySelectorAll('[data-zalina-loading-overlay],div.fixed.inset-0[class*="z-[9999]"]').length===0,null,{timeout:30000});
          await page.locator('.event-checkout').evaluate(async el=>{await document.fonts.ready;await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:'artifacts/event-browser/advanced-multiple-tickets.png',fullPage:true});
    console.log('PASS advanced loopback acceptance: announcements, states, preview, mixed capacity race, repeated 429, expiry and 409');
    console.log('PASS protected draft media and delayed three-ticket fulfillment');
  } catch (error) { await page.screenshot({ path:'artifacts/event-browser/advanced-failure.png', fullPage:true }).catch(() => {}); throw error; }
  finally { await context.close(); }
};
