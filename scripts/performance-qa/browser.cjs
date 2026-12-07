// Run only with an OS-level outbound deny boundary; routing is defense in depth.
const {chromium} = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {cls} = require('./metrics.cjs');
const output = process.argv[2];
if (!output) throw Error('Usage: node browser.cjs <output.json>');
const fixture = 'http://127.0.0.1:4187/__fixture';
const origin = 'http://127.0.0.1:3000';
async function counts() { return (await (await fetch(fixture)).json()).data; }
(async () => {
  const browser = await chromium.launch({headless:true});
  const report = {kind:'lab; not field INP', browserVersion:browser.version(), window:'navigation through load plus 3000ms; encoded response bytes in that window', cache:'interception disables HTTP cache; repeated navigation is not warm', results:[], failures:[]};
  try {
    // Pairwise coverage keeps execution bounded; every locale and format has default and constrained coverage.
    for (const locale of ['en','ar']) for (const announcement of ['card','banner']) for (const profile of ['default','slow4','slow6']) {
      const scenario = `${locale}-${announcement}-${profile}`;
      const blocked = profile === 'slow6';
      let context;
      try {
        assert.equal((await fetch(fixture,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({announcement,delayMs:8000})})).status,200);
        context = await browser.newContext({viewport:profile === 'default' ? {width:1280,height:800} : {width:390,height:844},locale,serviceWorkers:'block',reducedMotion:blocked ? 'reduce' : 'no-preference'});
        await context.route('**/*', route => {
          const req = route.request(), url = new URL(req.url());
          if (url.hostname !== '127.0.0.1' || !['3000','4187'].includes(url.port) || !['GET','HEAD'].includes(req.method()) || (blocked && ['image','media'].includes(req.resourceType()))) return route.abort();
          return route.continue();
        });
        const page = await context.newPage(), cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        if (profile !== 'default') {
          await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:400,downloadThroughput:50000,uploadThroughput:50000});
          await cdp.send('Emulation.setCPUThrottlingRate',{rate:profile === 'slow4' ? 4 : 6});
        }
        await page.addInitScript(() => {
          window.__lab = {lcp:null, shifts:[]};
          new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lab.lcp = e.startTime; }).observe({type:'largest-contentful-paint',buffered:true});
          new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lab.shifts.push({startTime:e.startTime,value:e.value,hadRecentInput:e.hadRecentInput}); }).observe({type:'layout-shift',buffered:true});
        });
        let bytes = 0, cached = 0;
        cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
        cdp.on('Network.requestServedFromCache', () => { cached++; });
        const navigation = page.goto(`${origin}/${locale}?qa=preserved`,{waitUntil:'load',timeout:90000});
        navigation.catch(() => {}); // The context may close after an earlier assertion fails.
        // Observe the upstream request and verify the hero while the fixture is still holding it.
        const deadline = Date.now()+15000;
        while (!(await counts()).announcementRequests && Date.now()<deadline) await new Promise(r=>setTimeout(r,100));
        assert.ok((await counts()).announcementRequests > 0, 'Fixture did not receive announcement request');
        try {
          const hero = page.locator('main > section:first-child .lux-hero-cta a[href*="/book-now"]');
          await hero.waitFor({state:'visible',timeout:5000});
          await page.waitForFunction(el => {
            const rect = el.getBoundingClientRect();
            if (!(rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth)) return false;
            for (let node = el; node; node = node.parentElement) {
              const style = getComputedStyle(node);
              if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) <= 0) return false;
            }
            return true;
          }, await hero.elementHandle(), {timeout:5000});
          assert.equal((await counts()).announcementResponses,0,'Hero appeared only after delayed announcement resolved');
        } catch (e) { report.failures.push({scenario,error:String(e.stack || e)}); }
        await navigation;
        await page.waitForTimeout(3000);
        const lab = await page.evaluate(() => ({fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,...window.__lab}));
        const row = {scenario,fcp:lab.fcp,lcp:lab.lcp,cls:cls(lab.shifts),transferredBytes:bytes,cacheResponses:cached};
        for (const key of ['fcp','lcp','cls','transferredBytes']) assert.ok(Number.isFinite(row[key]) && row[key]>=0,`Missing ${key}`);
        report.results.push(row);
        const section = page.locator(`[data-event-announcement="${announcement}"]`);
        await section.waitFor({state:'visible',timeout:30000});
        const link = section.locator('a[href*="/events/fixture"]').last();
        await link.waitFor({state:'visible'}); await link.focus();
        assert.equal(await link.evaluate(el=>el===document.activeElement),true);
        await link.click(); await page.waitForURL(url => url.origin === origin && url.pathname === `/${locale}/events/fixture`, {timeout:90000});
        await page.getByRole('heading', {name:locale === 'ar' ? 'فعالية تجريبية' : 'Fixture event'}).first().waitFor({state:'visible',timeout:90000});
        const booking = page.locator('#event-packages');
        await booking.waitFor({state:'visible'});
        await booking.locator('input, button').first().waitFor({state:'visible'});
        const status = await counts(); assert.equal(status.create,0); assert.equal(status.pay,0);
      } catch (e) { report.failures.push({scenario,error:String(e.stack || e)}); }
      finally { if (context) await context.close(); }
    }
    // Wait for the no-JS fallback to make the hero usable before checking the URL.
    for (const locale of ['en','ar']) {
      const scenario = `${locale}-no-js`;
      const context = await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block'});
      try {
        await context.route('**/*', route => { const r=route.request(), u=new URL(r.url()); return u.hostname==='127.0.0.1' && ['3000','4187'].includes(u.port) && ['GET','HEAD'].includes(r.method()) ? route.continue() : route.abort(); });
        const page = await context.newPage();
        await page.goto(`${origin}/${locale}?qa=preserved`,{waitUntil:'load',timeout:90000});
        const link = page.locator('main > section:first-child .lux-hero-cta a[href*="/book-now"]');
        await link.waitFor({state:'visible', timeout:15000});
        await page.waitForFunction(el => {
          const rect = el.getBoundingClientRect();
          for (let node = el; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) <= 0) return false;
          }
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return !!hit && (hit === el || el.contains(hit));
        }, await link.elementHandle(), {timeout:15000});
        assert.equal(new URL(page.url()).searchParams.get('qa'),'preserved');
        await link.click();
        assert.match(new URL(page.url()).pathname, /\/book-now\/?$/);
        const status = await counts(); assert.equal(status.create,0); assert.equal(status.pay,0);
      } catch(e) { report.failures.push({scenario,error:String(e.stack || e)}); }
      finally { await context.close(); }
    }
  } finally {
    await browser.close(); report.passed = report.failures.length === 0 && report.results.length === 12;
    fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
    if (!report.passed) process.exitCode=1;
  }
})().catch(error => { console.error(error); process.exitCode=1; });
