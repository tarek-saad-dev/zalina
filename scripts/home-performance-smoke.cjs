// Local fixture-only checks. Route interception does not isolate server-side code.
// Run only with an independently isolated local server built against the fixture.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const {assertSafeCounters, blockAsset, metrics: calculateMetrics} = require('./home-performance-helpers.cjs');
const metricWindowMs = 5000;
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const fixture = 'http://127.0.0.1:4187';
const origin = new URL(base);
if (origin.origin !== base || origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('BASE_URL must be an exact loopback origin');
const heroSelector = '.lux-hero .lux-hero-cta a[href*="book-now"]';
const deadline = 90000;
async function counts() {
  const response = await fetch(fixture + '/__fixture', { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  return (await response.json()).data;
}
async function configure(input) {
  const previous = await counts();
  assertSafeCounters(previous);
  const response = await fetch(fixture + '/__fixture', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(input), signal:AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
}
async function visible(locator, viewport = false) {
  await locator.waitFor({state:'visible'});
  const state = await locator.evaluate(node => {
    let opacity = 1;
    for (let e = node; e; e = e.parentElement) {
      const s = getComputedStyle(e); opacity *= Number(s.opacity);
      if (s.display === 'none' || s.visibility === 'hidden') opacity = 0;
    }
    const r = node.getBoundingClientRect();
    const x = Math.max(0, Math.min(innerWidth - 1, (r.left + r.right) / 2));
    const y = Math.max(0, Math.min(innerHeight - 1, (r.top + r.bottom) / 2));
    const hit = document.elementFromPoint(x, y);
    return {opacity, inViewport:r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth, hit: !!hit && (node === hit || node.contains(hit))};
  });
  assert.ok(state.opacity >= 0.99, `ancestor opacity: ${state.opacity}`);
  if (viewport) assert.ok(state.inViewport && state.hit, 'element outside viewport or blocked');
}
async function contextFor(browser, mobile, js, blocked) {
  const context = await browser.newContext({javaScriptEnabled:js, serviceWorkers:'block', viewport:mobile ? {width:390,height:844} : {width:1440,height:900}});
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (![base, fixture].includes(url.origin) || !['GET','HEAD'].includes(request.method()) || (blocked && blockAsset(request.resourceType(), url))) return route.abort();
    return route.continue();
  });
  return context;
}
async function waitSettled() {
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    const c = await counts();
    if (c.announcementReceived === c.announcementSent) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('fixture announcement did not settle');
}
(async () => {
  console.log('Warm cache and baseline/candidate comparison BLOCKED: independent OS egress isolation and provenance required. Interception does not isolate the server.');
  const browser = await chromium.launch({headless:true});
  try {
    for (const type of ['card','banner']) for (const locale of ['en','ar']) for (const mobile of [false,true]) {
      // Dedicated unthrottled pending-response functional check; separate from metric samples.
      await configure({announcement:type, delayMs:8000});
      let context = await contextFor(browser, mobile, true, true);
      let page = await context.newPage(); page.setDefaultTimeout(deadline);
      await page.goto(`${base}/${locale}`, {waitUntil:'commit', timeout:deadline});
      await visible(page.locator('h1').first(), true);
      await visible(page.locator(heroSelector).first(), true);
      const pending = await counts();
      assert.equal(pending.create, 0); assert.equal(pending.pay, 0);
      assert.ok(pending.announcementReceived > 0 && pending.announcementSent === 0, 'current fixture response is not pending');
      await page.locator(heroSelector).first().click();
      await page.waitForURL(url => url.origin === base && url.pathname === `/${locale}/book-now`, {timeout:deadline});
      await waitSettled(); assertSafeCounters(await counts()); await context.close();
      for (const js of [false,true]) for (const blocked of (js ? [false,true] : [false])) {
        await configure({announcement:type, delayMs:0});
        context = await contextFor(browser, mobile, js, blocked);
        page = await context.newPage(); page.setDefaultTimeout(deadline);
        let bytes = 0, navigationTimestamp = null;
        if (js) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Network.enable');
          cdp.on('Network.requestWillBeSent', event => { if (navigationTimestamp === null && event.type === 'Document') navigationTimestamp = event.timestamp; });
          cdp.on('Network.loadingFinished', event => { if (navigationTimestamp !== null && event.timestamp <= navigationTimestamp + metricWindowMs / 1000) bytes += event.encodedDataLength; });
          await cdp.send('Network.emulateNetworkConditions', {offline:false, latency:400, downloadThroughput:50000, uploadThroughput:50000});
          await cdp.send('Emulation.setCPUThrottlingRate', {rate:mobile ? 6 : 4});
          await page.addInitScript(() => {
            window.__homeMetrics = {lcps:[], shifts:[]};
            new PerformanceObserver(list => { for (const e of list.getEntries()) window.__homeMetrics.lcps.push(e.startTime); }).observe({type:'largest-contentful-paint', buffered:true});
            new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__homeMetrics.shifts.push({time:e.startTime,value:e.value}); }).observe({type:'layout-shift', buffered:true});
          });
        }
        const url = `${base}/${locale}?utm_source=fixture&tag=one&tag=two`;
        let navigations = 0;
        page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
        await page.goto(url, {waitUntil:js ? 'commit' : 'domcontentloaded', timeout:deadline});
        if (js) {
          // Every sample ends 5000 ms after navigation time origin, before interaction.
          await page.evaluate(async cutoff => { const remaining = cutoff - performance.now(); if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining)); }, metricWindowMs);
          const entries = await page.evaluate(() => ({...window.__homeMetrics, navigation:performance.getEntriesByType('navigation').map(e => e.toJSON())}));
          const result = calculateMetrics(entries.lcps, entries.shifts, metricWindowMs);
          assert.ok(navigationTimestamp !== null && Number.isFinite(bytes) && bytes >= 0, 'invalid CDP byte sample');
          // Completed document and resource encoded bytes through the navigation-relative cutoff;
          // unfinished requests, cache and protocol overhead are excluded.
          console.log(JSON.stringify({type,locale,mobile,blocked,metrics:result,navigation:entries.navigation,completedEncodedBytes:bytes,metricWindowMs}));
        } else await page.waitForURL(/nojs=1/, {timeout:deadline});
        await page.locator(`[data-event-announcement="${type}"]`).waitFor({timeout:deadline});
        assert.ok(navigations <= (js ? 1 : 2), `redirect loop: ${navigations}`);
        const current = new URL(page.url());
        assert.equal(current.pathname, `/${locale}`); assert.equal(current.searchParams.get('utm_source'), 'fixture');
        assert.deepEqual(current.searchParams.getAll('tag'), ['one','two']);
        for (const section of await page.locator('main > section').all()) {
          const content = section.locator('h1,h2,h3,p,a').first();
          if (await content.count()) { await content.scrollIntoViewIfNeeded(); await visible(content); }
        }
        const eventLink = page.locator(`[data-event-announcement="${type}"] a[href*="/events/fixture"]`).first();
        await eventLink.scrollIntoViewIfNeeded(); await visible(eventLink, true); await eventLink.focus();
        assert.ok(await eventLink.evaluate(el => el === document.activeElement));
        const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        assert.ok(dimensions[0] <= dimensions[1] + 1, 'horizontal overflow');
        const hero = page.locator(heroSelector).first();
        await hero.scrollIntoViewIfNeeded(); await visible(hero, true); await hero.click();
        await page.waitForURL(url => url.origin === base && url.pathname === `/${locale}/book-now`, {timeout:deadline});
        await waitSettled();
        assertSafeCounters(await counts());
        console.log(JSON.stringify({type,locale,mobile,js,blocked,functional:'passed'}));
        await context.close();
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error('Scenario failed or incomplete:', error); process.exitCode = 1; });
