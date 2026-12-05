const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:3000',relay='http://127.0.0.1:4188',slug='published-after-build';
const mode=async value=>assert.equal((await fetch(relay+'/__mode?value='+value,{method:'POST'})).status,200);
(async()=>{
 await fs.mkdir('artifacts/event-production',{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [390,1440])for(const locale of ['en','ar']){
   const ar=locale==='ar',tag=locale+'-'+width;
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());return ['GET','HEAD'].includes(r.method())&&[base,relay].includes(u.origin)?route.continue():route.abort();});
   const page=await context.newPage(),errors=[];
   let phase='initial';
   page.on('pageerror',e=>{errors.push(phase+': '+e.message);console.log('PAGEERROR '+tag+' '+phase+' '+e.message);});
   const goto=async path=>{phase=path;const response=await page.goto(base+'/'+locale+path,{waitUntil:'load',timeout:60000});return response;};
   const heading=()=>page.locator('.event-landing h1');
   try{
    await mode('missing');assert.equal((await goto('/events/'+slug)).status(),404);
    await page.getByRole('heading',{name:ar?'الفعالية غير متاحة':'Event unavailable'}).waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:15000});
    assert.deepEqual(errors,[]);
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
        await mode(failure);const r=await goto('/events/'+slug);
        assert.notEqual(r.status(),404,'Upstream failure is not a missing event');
        await page.getByRole('heading',{name:ar?'تعذر تحميل الفعالية':'Unable to load the event'}).waitFor({timeout:30000});
        console.log('PASS '+tag+' localized '+failure+' recovery');
      }
    }
   }finally{await context.close();}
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
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   try{
    const response=await page.goto(base+'/'+locale+'/events/'+actual,{waitUntil:'domcontentloaded',timeout:60000});assert.equal(response.status(),200);
    await page.getByRole('heading',{name:locale==='ar'?data.name_ar:data.name_en,exact:true}).waitFor();
    await page.locator('.event-package-card').first().waitFor();
    assert.equal(await page.locator('.event-package-card').count(),data.packages.filter(p=>p.is_active).length);
    if(data.purchase_enabled&&av?.sales_enabled)await page.locator('.event-quantity-stepper input').first().waitFor({timeout:20000});
    for(const pkg of data.packages.filter(p=>p.is_active)){
      const card=page.locator('.event-package-card').filter({has:page.getByRole('heading',{name:locale==='ar'?pkg.name_ar:pkg.name_en,exact:true})});
      assert.equal(await card.count(),1);
      assert.ok((await card.locator('.event-package-price').innerText()).includes(pkg.website_price));
      if(pkg.image_url===null)assert.equal(await card.locator('.event-package-image').count(),0);
    }
    assert.deepEqual(errors,[]);
    await page.screenshot({path:'artifacts/event-production/live-'+locale+'-'+width+'.png',fullPage:true});
    await page.goto(base+'/'+locale,{waitUntil:'domcontentloaded',timeout:60000});
    const link=page.locator('.event-feature__secondary[href="/'+locale+'/events/'+actual+'"]');
    await link.waitFor({state:'visible',timeout:30000});
    await page.waitForFunction(()=>!document.querySelector('[data-zalina-loading-overlay]'),null,{timeout:30000});
    await link.click();
    await page.waitForURL('**/'+locale+'/events/'+actual);
    await page.locator('.event-landing h1').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS live API '+locale+' '+width);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
