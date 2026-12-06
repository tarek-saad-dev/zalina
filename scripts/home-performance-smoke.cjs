// Run against a local production build: BASE_URL=http://127.0.0.1:3000 node scripts/home-performance-smoke.cjs
// Requires the existing optional browser QA setup: npm install --no-save --package-lock=false playwright
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('Use a local, non-production server');
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const locale of ['en', 'ar']) for (const mobile of [true, false]) for (const js of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled: js, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      if (mobile) {
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 400000 / 8, uploadThroughput: 400000 / 8 });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      }
      await page.route(/\.(png|jpe?g|webp|avif)(\?|$)|\/_next\/image\?/, route => route.abort());
      await page.goto(`${base}/${locale}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const heading = page.locator('h1').first();
      const book = page.locator('a[href*="book-now"]').first();
      if (!await heading.isVisible() || !await book.isVisible()) throw new Error(`${locale} mobile=${mobile} js=${js}: critical content hidden`);
      await book.focus();
      if (!await book.evaluate(el => el === document.activeElement)) throw new Error('Booking link is not keyboard focusable');
      const metrics = await page.evaluate(() => ({ navigation: performance.getEntriesByType('navigation').map(e => e.toJSON()), paint: performance.getEntriesByType('paint').map(e => e.toJSON()), resources: performance.getEntriesByType('resource').map(e => ({ name: e.name, initiatorType: e.initiatorType, transferSize: e.transferSize, duration: e.duration })) }));
      console.log(JSON.stringify({ locale, mobile, js, blockedImages: true, metrics }));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
