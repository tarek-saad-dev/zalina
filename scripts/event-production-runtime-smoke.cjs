const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:3000',relay='http://127.0.0.1:4188',slug='published-after-build';
const mode=async value=>assert.equal((await fetch(relay+'/__mode?value='+value,{method:'POST'})).status,200);
const safeUrl=value=>{try{const url=new URL(value);return url.origin+url.pathname;}catch{return String(value||'').slice(0,200);}};
async function attachDiagnostics(context,page,tag,getPhase,errors){
  const report=(kind,details)=>console.log('DIAGNOSTIC '+tag+' '+getPhase()+' '+kind+' '+JSON.stringify(details).slice(0,3500));
  await page.addInitScript(()=>{
    const describe=value=>{
      if(value instanceof Error)return {name:value.name,message:value.message,stack:value.stack};
      if(value instanceof Event){
        const target=value.target;
        return {name:value.constructor.name,type:value.type,target:target?.tagName,src:target?.src||target?.href||null};
      }
      return {type:typeof value,value:String(value)};
    };
    window.addEventListener('error',e=>{
      console.info('[qa-error]',JSON.stringify({type:e.type,message:e.message,filename:e.filename,line:e.lineno,detail:describe(e.error||e)}));
    },true);
    window.addEventListener('unhandledrejection',e=>console.info('[qa-rejection]',JSON.stringify(describe(e.reason))));
  });
  page.on('console',m=>{if(m.text().startsWith('[qa-')||m.type()==='error')report('console',{text:m.text(),location:m.location()});});
  page.on('requestfailed',r=>report('requestfailed',{url:safeUrl(r.url()),type:r.resourceType(),failure:r.failure()?.errorText}));
  page.on('response',r=>{if(r.status()>=400)report('http',{status:r.status(),url:safeUrl(r.url()),type:r.request().resourceType()});});
  page.on('pageerror',e=>{errors.push(getPhase()+': '+e.message);report('pageerror',{message:e.message,stack:e.stack,name:e.name});});
  const cdp=await context.newCDPSession(page);
  await cdp.send('Runtime.enable');
  cdp.on('Runtime.exceptionThrown',({exceptionDetails:d})=>report('exception',{text:d.text,url:safeUrl(d.url),line:d.lineNumber,column:d.columnNumber,description:d.exception?.description,className:d.exception?.className,stack:d.stackTrace?.callFrames?.slice(0,12)}));
}
async function inspectLiveContract(){
  await mode('live');
  const actual='zalina-new-year-2027';
  for(const path of ['/api/v1/events/announcement','/api/v1/events/editions/'+actual,'/api/v1/events/editions/'+actual+'/availability']){
    try{
      const r=await fetch(relay+path,{signal:AbortSignal.timeout(20000)});
      const d=(await r.json()).data;
      console.log('LIVE CONTRACT '+JSON.stringify({path,http:r.status,keys:Object.keys(d||{}),state:d?.availability_state,capacity:d?.remaining_guest_capacity,unlimited:d?.unlimited,sales_enabled:d?.sales_enabled,packages:Array.isArray(d?.packages)?d.packages.map(p=>({id:p.id,keys:Object.keys(p),price:p.website_price,image_null:p.image_url===null})):null}));
    }catch(e){console.log('LIVE CONTRACT unavailable '+path+' '+e.message);}
  }
  await mode('missing');
}
(async()=>{
 await fs.mkdir('artifacts/event-production',{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{
  await inspectLiveContract();
  for(const width of [390,1440])for(const locale of ['en','ar']){
   const ar=locale==='ar',tag=locale+'-'+width;
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());return ['GET','HEAD'].includes(r.method())&&[base,relay].includes(u.origin)?route.continue():route.abort();});
   const page=await context.newPage(),errors=[];
   let phase='initial';
   await attachDiagnostics(context,page,tag,()=>phase,errors);
   const goto=async path=>{const response=await page.goto(base+'/'+locale+path,{waitUntil:'load',timeout:60000});console.log('DOCUMENT '+tag+' '+phase+' '+response?.status());return response;};
   const heading=()=>page.locator('.event-landing h1');
   try{
    phase='missing-404';
    await mode('missing');assert.equal((await goto('/events/'+slug)).status(),404);
    await page.getByRole('heading',{name:ar?'الفعالية غير متاحة':'Event unavailable'}).waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:15000});
    assert.deepEqual(errors,[]);
    phase='republished-200';
    await mode('published');
    assert.equal((await goto('/events/'+slug)).status(),200);
    await page.getByRole('heading',{name:ar?'فعالية تجريبية غير محدودة':'Unlimited fixture event'}).waitFor();
    await page.locator('.event-package-card').first().waitFor();
    assert.equal(await page.locator('.event-package-card').count(),2);
    assert.equal(await page.locator('.event-package-image').count(),0);
    assert.match(await page.locator('.event-package-list').innerText(),/300\.00[\s\S]*500\.00/);
    assert.equal(await page.locator('html').getAttribute('dir'),ar?'rtl':'ltr');
    await page.locator('.event-quantity-stepper input').first().waitFor();
    await page.locator('.event-quantity-stepper input').first().fill('50');
    await page.getByText(/15000\.00/).first().waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await page.screenshot({path:'artifacts/event-production/'+tag+'-unlimited.png',fullPage:true});
    assert.deepEqual(errors,[]);
    phase='hard reload';
    assert.equal((await page.reload({waitUntil:'domcontentloaded'})).status(),200);
    await page.getByRole('heading',{name:ar?'فعالية تجريبية غير محدودة':'Unlimited fixture event'}).waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:15000});
    assert.deepEqual(errors,[]);
    phase='homepage';
    await goto('/');
    await page.locator('.event-feature__secondary').waitFor({state:'visible',timeout:30000});
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:30000});
    assert.deepEqual(errors,[]);
    phase='homepage CTA';
    await page.locator('.event-feature__secondary').click();
    await page.waitForURL('**/'+locale+'/events/'+slug);
    await heading().waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:15000});
    assert.deepEqual(errors,[]);
    console.log('PASS '+tag+' newly published/404 recovery, hard reload, homepage CTA, unlimited packages, layout');
    if(width===1440){
      for(const failure of ['invalid','error','network']){
        phase=failure;await mode(failure);const r=await goto('/events/'+slug);
        assert.notEqual(r.status(),404,'Upstream failure is not a missing event');
        await page.getByRole('heading',{name:ar?'تعذر تحميل الفعالية':'Unable to load the event'}).waitFor({timeout:30000});
        console.log('PASS '+tag+' localized '+failure+' recovery');
      }
    }
   }catch(e){await page.screenshot({path:'artifacts/event-production/'+tag+'-failure.png',fullPage:true}).catch(()=>{});throw e;}finally{await context.close();}
  }
  await mode('live');
  const actual='zalina-new-year-2027';
  const details=await fetch(relay+'/api/v1/events/editions/'+actual);
  const data=(await details.json()).data;
  console.log('LIVE EDITION '+JSON.stringify({http:details.status,state:data?.availability_state,capacity:data?.remaining_guest_capacity,unlimited:data?.unlimited,packages:Array.isArray(data?.packages)?data.packages.map(p=>({id:p.id,price:p.website_price})):null}));
  assert.equal(details.status,200);assert.equal(data.availability_state,'booking_open','Live event no longer booking_open');
  const avail=await fetch(relay+'/api/v1/events/editions/'+actual+'/availability');const av=(await avail.json()).data;
  console.log('LIVE AVAILABILITY '+JSON.stringify({http:avail.status,state:av?.availability_state,capacity:av?.remaining_guest_capacity,unlimited:av?.unlimited,sales_enabled:av?.sales_enabled,keys:Object.keys(av||{})}));
  for(const width of [390,1440])for(const locale of ['en','ar']){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());return ['GET','HEAD'].includes(r.method())&&[base,relay].includes(u.origin)?route.continue():route.abort();});
   const page=await context.newPage(),errors=[];let phase='live-direct';await attachDiagnostics(context,page,'live-'+locale+'-'+width,()=>phase,errors);
   try{
    const response=await page.goto(base+'/'+locale+'/events/'+actual,{waitUntil:'domcontentloaded',timeout:60000});assert.equal(response.status(),200);
    await page.getByRole('heading',{name:locale==='ar'?data.name_ar:data.name_en,exact:true}).waitFor();
    await page.locator('.event-package-card').first().waitFor();
    assert.equal(await page.locator('.event-package-card').count(),data.packages.filter(p=>p.is_active).length);
    const details=page.locator('.event-landing-hero__details');
    assert.equal(await details.locator('small').filter({hasText:/^(THE TIME|الوقت)$/}).count(),0);
    for(const selector of ['.event-landing-hero__details','.event-info-panel','.event-countdown-copy']){
      const nodes=page.locator(selector);
      for(const value of await nodes.allTextContents())assert.doesNotMatch(value,/[0-9٠-٩۰-۹]{1,2}:[0-9٠-٩۰-۹]{2}/,'No displayed clock time in '+selector);
    }
    assert.equal(await page.locator('.event-schedule-section, .event-schedule-card').count(),0);
    assert.equal(await page.locator('.event-journey-nav a[href="#event-schedule-title"]').count(),0);
    assert.equal(await page.locator('.event-journey-nav a[href="#event-packages"]').count(),1);
    console.log('PASS date-only presentation '+locale+' '+width);
    if(data.purchase_enabled&&av?.sales_enabled)await page.locator('.event-quantity-stepper input').first().waitFor({timeout:20000});
    for(const pkg of data.packages.filter(p=>p.is_active)){
      const card=page.locator('.event-package-card').filter({has:page.getByRole('heading',{name:locale==='ar'?pkg.name_ar:pkg.name_en,exact:true})});
      assert.equal(await card.count(),1);
      assert.ok((await card.locator('.event-package-price').innerText()).includes(pkg.website_price));
      if(pkg.image_url===null)assert.equal(await card.locator('.event-package-image').count(),0);
    }
    assert.deepEqual(errors,[]);
    await page.screenshot({path:'artifacts/event-production/live-'+locale+'-'+width+'.png',fullPage:true});
    phase='live-home';await page.goto(base+'/'+locale,{waitUntil:'domcontentloaded',timeout:60000});
    const link=page.locator('.event-feature__secondary[href="/'+locale+'/events/'+actual+'"]');
    await link.waitFor({state:'visible',timeout:30000});
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:30000});
    phase='live-homepage-CTA';await link.click();
    await page.waitForURL('**/'+locale+'/events/'+actual);
    await page.locator('.event-landing h1').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS live API '+locale+' '+width);
   }catch(e){await page.screenshot({path:'artifacts/event-production/live-'+locale+'-'+width+'-failure.png',fullPage:true}).catch(()=>{});throw e;}finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
