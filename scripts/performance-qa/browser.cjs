// Read-only browser measurements against a production build and the local fixture.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const output = process.argv[2];
if (!output) throw Error('Usage: node browser.cjs <output.json>');
const origin = 'http://127.0.0.1:3000';
(async () => {
  const browser = await chromium.launch({headless:true});
  const results = [];
  try {
    for (const locale of ['en','ar']) for (const announcement of ['card','banner']) for (const blocked of [false,true]) for (const slow of [false,true]) {
      const response = await fetch('http://127.0.0.1:4187/__fixture', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({announcement})});
      assert.equal(response.status,200);
      const context = await browser.newContext({viewport:{width:390,height:844}, locale, serviceWorkers:'block'});
      try {
        await context.route('**/*', async route => {
          const req = route.request(), url = new URL(req.url());
          if (url.hostname !== '127.0.0.1' || !['3000','4187'].includes(url.port) || !['GET','HEAD'].includes(req.method())) return route.abort();
          if (blocked && ['image','media'].includes(req.resourceType())) return route.abort();
          if (url.pathname.includes('/events/announcement')) await new Promise(resolve => setTimeout(resolve,1500));
          return route.continue();
        });
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        if (slow) {
          await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});
          await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
        }
        await page.addInitScript(() => {
          window.__lab = {lcp:null, cls:0};
          new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lab.lcp = e.startTime; }).observe({type:'largest-contentful-paint',buffered:true});
          new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__lab.cls += e.value; }).observe({type:'layout-shift',buffered:true});
        });
        for (const cache of ['cold','warm']) {
          let bytes = 0;
          const onFinished = event => { bytes += event.encodedDataLength; };
          cdp.on('Network.loadingFinished',onFinished);
          await page.goto(`${origin}/${locale}`,{waitUntil:'load',timeout:90000});
          await page.waitForTimeout(3000);
          const metrics = await page.evaluate(() => ({fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,...window.__lab}));
          const event = page.getByText(locale === 'ar' ? 'إعلان تجريبي' : 'Fixture announcement', {exact:false}).first();
          await event.waitFor({state:'visible',timeout:30000});
          const link = event.locator('xpath=ancestor-or-self::a[1]');
          assert.equal(await link.count(),1,'Announcement must be a link');
          await link.focus();
          assert.equal(await link.evaluate(el => el === document.activeElement),true);
          cdp.off('Network.loadingFinished',onFinished);
          results.push({locale,announcement,blocked,slow,cache,...metrics,transferredBytes:bytes});
          assert.notEqual(metrics.fcp,null,'FCP unavailable');
          assert.notEqual(metrics.lcp,null,'LCP unavailable');
        }
      } finally { await context.close(); }
    }
  } finally { await browser.close(); fs.writeFileSync(output,JSON.stringify({kind:'lab; not field INP',results},null,2)+'\n'); }
})().catch(error => { console.error(error); process.exitCode=1; });
