// Run against an isolated local production server and event-acceptance-mock.cjs.
// NEXT_PUBLIC_API_BASE_URL must point to the fixture at build/start time.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('Use a local server');
const fixture = 'http://127.0.0.1:4187';
const timeout = 30000;
const heroSelector = '.lux-hero .lux-hero-cta a[href*="book-now"]';
async function configure(input) {
  const response = await fetch(fixture + '/__fixture', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(input), signal:AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
}
async function visible(locator, viewport = false) {
  await locator.waitFor({state:'visible', timeout});
  const state = await locator.evaluate(node => {
    let opacity = 1;
    for (let e = node; e; e = e.parentElement) {
      const s = getComputedStyle(e); opacity *= Number(s.opacity);
      if (s.display === 'none' || s.visibility === 'hidden') return {opacity:0, inViewport:false};
    }
    const r = node.getBoundingClientRect();
    return {opacity, inViewport:r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth};
  });
  assert.ok(state.opacity > 0.01, `hidden ancestor opacity: ${state.opacity}`);
  if (viewport) assert.ok(state.inViewport, 'hero CTA outside viewport');
}
(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const type of ['card','banner']) for (const locale of ['en','ar']) for (const mobile of [false,true]) for (const js of [false,true]) for (const mode of ['blocked','warm']) {
      await configure({announcement:type, delayMs:0});
      const context = await browser.newContext({javaScriptEnabled:js, viewport:mobile ? {width:390,height:844} : {width:1440,height:900}});
      const page = await context.newPage();
      page.setDefaultTimeout(timeout);
      // GET-only browser traffic; intercepting requests disables cache, so warm runs have no route.
      if (mode === 'blocked') await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (!['localhost','127.0.0.1'].includes(u.hostname) || !['GET','HEAD'].includes(route.request().method()) || /\.(png|jpe?g|webp|avif)(\?|$)|\/_next\/image\?/.test(u.href)) return route.abort();
        return route.continue();
      });
      if (js && mode === 'blocked') {
        // Separately prove the hero is usable while the fixture is still pending.
        await configure({announcement:type, delayMs:4000});
        await page.goto(`${base}/${locale}`, {waitUntil:'domcontentloaded', timeout:30000});
        await visible(page.locator('h1').first(), true);
        const hero = page.locator(heroSelector).first();
        await visible(hero, true);
        assert.equal(await page.locator(`[data-event-announcement="${type}"]`).count(), 0, 'announcement arrived before delayed-hero assertion');
        await hero.focus(); assert.ok(await hero.evaluate(el => el === document.activeElement));
        // Let the delayed request complete before resetting the fixture.
        await page.locator(`[data-event-announcement="${type}"]`).waitFor({timeout:10000});
        await configure({announcement:type, delayMs:0});
      }
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {offline:false, latency:400, downloadThroughput:400*1024/8, uploadThroughput:400*1024/8});
      await cdp.send('Emulation.setCPUThrottlingRate', {rate:mobile ? 6 : 4});
      await page.addInitScript(() => {
        window.__homeMetrics = {lcp:0, cls:0};
        new PerformanceObserver(list => { for (const e of list.getEntries()) window.__homeMetrics.lcp = e.startTime; }).observe({type:'largest-contentful-paint', buffered:true});
        new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__homeMetrics.cls += e.value; }).observe({type:'layout-shift', buffered:true});
      });
      const url = `${base}/${locale}?utm_source=fixture&tag=one&tag=two`;
      if (mode === 'warm') {
        // Populate cache without route interception; the test navigation below is the warm sample.
        await page.goto(url, {waitUntil:'load', timeout:90000});
      }
      let navigations = 0;
      page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
      await page.goto(url, {waitUntil:'domcontentloaded', timeout:90000});
      if (!js) await page.waitForURL(/nojs=1/, {timeout:90000});
      await page.locator(`[data-event-announcement="${type}"]`).waitFor({timeout:30000});
      assert.ok(navigations <= (js ? 1 : 2), `redirect loop: ${navigations}`);
      const current = new URL(page.url());
      assert.equal(current.pathname, `/${locale}`); assert.equal(current.searchParams.get('utm_source'), 'fixture');
      assert.deepEqual(current.searchParams.getAll('tag'), ['one','two']);
      for (const section of await page.locator('main > section').all()) {
        const content = section.locator('h1,h2,h3,p,a').first();
        if (await content.count()) { await content.scrollIntoViewIfNeeded(); await visible(content); }
      }
      const eventLink = page.locator(`[data-event-announcement="${type}"] a[href*="/events/fixture"]`).first();
      await eventLink.scrollIntoViewIfNeeded(); await visible(eventLink); await eventLink.focus();
      assert.ok(await eventLink.evaluate(el => el === document.activeElement));
      const metrics = await page.evaluate(() => ({...window.__homeMetrics, navigation:performance.getEntriesByType('navigation').map(e=>e.toJSON()), bytes:performance.getEntriesByType('resource').reduce((n,e)=>n+e.transferSize,0), scrollWidth:document.documentElement.scrollWidth, clientWidth:document.documentElement.clientWidth}));
      assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, 'horizontal overflow');
      console.log(JSON.stringify({type,locale,mobile,js,mode,metrics}));
      const hero = page.locator(heroSelector).first();
      await hero.scrollIntoViewIfNeeded(); await visible(hero); await hero.click();
      await page.waitForURL(/\/book-now(?:[/?#]|$)/, {timeout:90000});
      const counts = await (await fetch(fixture + '/__fixture', {signal:AbortSignal.timeout(5000)})).json();
      assert.equal(counts.data.create, 0); assert.equal(counts.data.pay, 0);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
