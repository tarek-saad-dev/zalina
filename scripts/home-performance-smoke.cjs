// Run against a local production build configured with the isolated event fixture:
// NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4187; start event-acceptance-mock.cjs and next start.
// Install the optional Playwright browser QA dependency separately.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('Use a local server');
const fixture = 'http://127.0.0.1:4187';
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const type of ['card', 'banner']) for (const locale of ['en', 'ar']) for (const mobile of [false, true]) for (const js of [false, true]) for (const blocked of [false, true]) {
      const control = await fetch(fixture + '/__fixture', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ announcement:type, delayMs:1200 }) });
      assert.equal(control.status, 200);
      const context = await browser.newContext({ javaScriptEnabled:js, viewport:mobile ? {width:390,height:844} : {width:1440,height:900} });
      const page = await context.newPage();
      let navigations = 0;
      page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
      await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (!['localhost', '127.0.0.1'].includes(u.hostname) || (blocked && /\.(png|jpe?g|webp|avif)(\?|$)|\/_next\/image\?/.test(u.href))) return route.abort();
        if (!['GET','HEAD'].includes(route.request().method())) return route.abort();
        return route.continue();
      });
      const started = Date.now();
      await page.goto(`${base}/${locale}?utm_source=fixture&tag=one&tag=two`, {waitUntil:'domcontentloaded',timeout:90000});
      if (!js) await page.waitForURL(/nojs=1/, {timeout:90000});
      await page.locator(`[data-event-announcement="${type}"]`).waitFor({timeout:90000});
      assert.ok(navigations <= (js ? 1 : 2), `redirect loop: ${navigations}`);
      const url = new URL(page.url());
      assert.equal(url.pathname, `/${locale}`); assert.equal(url.searchParams.get('utm_source'), 'fixture');
      assert.deepEqual(url.searchParams.getAll('tag'), ['one','two']);
      const visible = async locator => {
        assert.ok(await locator.count(), 'missing content');
        const el = locator.first(); await el.scrollIntoViewIfNeeded();
        assert.ok(await el.isVisible(), 'content is not visible');
        const state = await el.evaluate(node => { let opacity = 1; for (let e=node; e; e=e.parentElement) { const s=getComputedStyle(e); opacity *= Number(s.opacity); if (s.display==='none' || s.visibility==='hidden') return 0; } return opacity; });
        assert.ok(state > 0.01, `content has hidden ancestor opacity: ${state}`);
      };
      await visible(page.locator('h1'));
      for (const section of await page.locator('main > section').all()) {
        const content = section.locator('h1,h2,h3,p,a');
        if (await content.count()) await visible(content.first());
      }
      for (const heading of await page.locator('main h1, main h2').all()) await visible(heading);
      const eventLink = page.locator(`[data-event-announcement="${type}"] a[href*="/events/fixture"]`).first();
      await visible(eventLink);
      const booking = page.locator('a[href*="book-now"]').first(); await visible(booking);
      await booking.focus(); assert.ok(await booking.evaluate(el => el === document.activeElement));
      const metrics = await page.evaluate(() => ({navigation:performance.getEntriesByType('navigation').map(e=>e.toJSON()),paint:performance.getEntriesByType('paint').map(e=>e.toJSON()),resources:performance.getEntriesByType('resource').length,scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth}));
      assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1, 'horizontal overflow');
      console.log(JSON.stringify({type,locale,mobile,js,blocked,elapsedMs:Date.now()-started,navigations,metrics}));
      if (!js) { await eventLink.click(); await page.waitForURL(`**/${locale}/events/fixture`, {timeout:90000}); }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
