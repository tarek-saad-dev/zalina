// Only supported entry point for Observatory browser QA. Linux / CI.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:net');
const { resolve } = require('node:path');
const { mkdirSync, openSync, closeSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { homedir } = require('node:os');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '..');
const evidence = resolve(root, 'artifacts/observatory-browser');
const nonce = randomBytes(32).toString('hex');
const base = 'http://127.0.0.1:3000', fixture = 'http://127.0.0.1:4188';
const children = new Set();
const delay = ms => new Promise(r => setTimeout(r,ms));
const env = Object.fromEntries(['PATH','HOME','TMPDIR','TEMP','TMP','LANG','LC_ALL','TZ','CI','PLAYWRIGHT_BROWSERS_PATH'].filter(k => process.env[k] !== undefined).map(k => [k,process.env[k]]));
Object.assign(env,{NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_API_BASE_URL:fixture,NEXT_PUBLIC_SITE_URL:base,NEXT_PUBLIC_PAYMENT_GATEWAY:'mock',OBSERVATORY_QA_NONCE:nonce});
const guard = resolve(__dirname,'observatory-loopback-only.cjs');
function launch(args,name,mode,ipc=false) {
  const fd = openSync(resolve(evidence,name+'.log'),'w');
  const childEnv = {...env,WEBSITE_BOOKINGS_ENABLED:mode === 'closed' ? 'false' : 'mock',WEBSITE_BOOKING_OBSERVATORY_ENABLED:mode === 'disabled' ? 'false' : 'true'};
  if (!ipc) childEnv.NODE_OPTIONS = '--require='+JSON.stringify(guard);
  let child;
  try {
    child = spawn(process.execPath,args,{cwd:root,env:childEnv,detached:true,stdio:['ignore',fd,fd,...(ipc?['ipc']:[])]});
  } finally { closeSync(fd); }
  const entry={child,exited:false,done:null};
  children.add(entry);
  entry.done=new Promise(resolveDone=>{
    child.once('error',error=>{entry.exited=true;resolveDone({error});});
    child.once('exit',(code,signal)=>{entry.exited=true;resolveDone({code,signal});});
  });
  return entry;
}
function signal(entry,name) {
  if (!entry.child.pid) return;
  try { process.kill(-entry.child.pid,name); } catch(error) { if(error.code!=='ESRCH') throw error; }
}
async function stop(entry) {
  signal(entry,'SIGTERM');
  await Promise.race([entry.done,delay(3000)]);
  // Kill any remaining descendant, even if the group leader already exited.
  signal(entry,'SIGKILL');
  await Promise.race([entry.done,delay(1000)]);
  children.delete(entry);
}
function alive(entry) { assert.equal(entry.exited,false,'QA child exited unexpectedly'); }
async function requireFree(port) {
  const server=createServer();
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen({port,host:'127.0.0.1',exclusive:true},ok);});
  await new Promise((ok,fail)=>server.close(error=>error?fail(error):ok()));
}
async function waitFor(url,check,entries) {
  const until=Date.now()+120000;
  while(Date.now()<until) {
    entries.forEach(alive);
    try {
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
      if(response.ok && await check(response)) { entries.forEach(alive); return; }
    } catch {}
    await delay(500);
  }
  throw new Error('Isolated QA readiness check failed: '+url);
}
let interrupted=false;
for(const signalName of ['SIGINT','SIGTERM']) process.once(signalName,()=>{
  interrupted=true;
  for(const entry of children) signal(entry,'SIGTERM');
});
async function main() {
  if(process.platform!=='linux') throw new Error('QA launcher requires Linux process groups');
  mkdirSync(evidence,{recursive:true});
  await requireFree(4188); await requireFree(3000);
  // The CMS rejects storage under the checkout and system temporary directory.
  const storage = mkdtempSync(resolve(homedir(), '.zalina-observatory-qa-'));
  env.ZALINA_STATIC_CMS_DIR = storage;
  const products = Object.fromEntries(['event','day_use','observatory','bubble_stay','wedding'].map(k => [k, false]));
  const closed = {mode:'closed', products};
  const mockChoice = {mode:'mock', products:Object.fromEntries(Object.keys(products).map(k => [k,true]))};
  const save = (version, previous, next) => {
    const at = new Date().toISOString();
    writeFileSync(resolve(storage,'booking-settings.json'), JSON.stringify({version,updatedAt:at,choice:next,audit:[{at,actor:'CMS administrator',previous,next}]}), {mode:0o600});
  };
  save(1, closed, closed);
  const mock=launch([resolve(__dirname,'observatory-acceptance-mock.cjs')],'fixture','disabled');
  const prove=async response=>(await response.json()).data?.fixture_nonce===nonce;
  try {
    await waitFor(fixture+'/api/v1/observatory',prove,[mock]);
    for(const mode of ['closed','disabled','enabled','mock']) {
      if(interrupted) throw new Error('QA interrupted');
      await requireFree(3000);
      save(mode === 'closed' ? 1 : 2, closed, mode === 'closed' ? closed : mockChoice);
      // Each smoke run can change the catalog response; restore the fixture before readiness.
      const reset = await fetch(fixture+'/__fixture', {method:'POST', headers:{'content-type':'application/json'}, body:'{}'});
      assert.equal(reset.status, 200, 'Fixture reset failed');
      const app=launch([resolve(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','3000'],'next-'+mode,mode);
      try {
        await waitFor(base+'/api/v1/observatory',prove,[mock,app]);
        const smoke=launch([resolve(__dirname,'observatory-browser-smoke.cjs'),mode],'smoke-'+mode,mode,true);
        try {
          const result=await Promise.race([smoke.done,mock.done.then(()=>({error:new Error('Fixture exited')})),app.done.then(()=>({error:new Error('Next exited')}))]);
          if(result.error) throw result.error;
          assert.equal(result.code,0,'Browser smoke failed: '+mode);
          console.log('PASS isolated '+mode);
        } finally { await stop(smoke); }
      } finally { await stop(app); }
    }
  } finally { await stop(mock); rmSync(storage,{recursive:true,force:true}); }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{for(const entry of [...children]) await stop(entry);});
