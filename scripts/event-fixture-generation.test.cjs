const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
test('delayed announcement retains its generation control after reset', {timeout:12000}, async () => {
  const child = spawn(process.execPath, [require.resolve('./event-acceptance-mock.cjs')], {stdio:['ignore','pipe','pipe']});
  try {
    await new Promise((resolve, reject) => {
      child.once('error', reject); child.once('exit', code => reject(new Error(`fixture exited ${code}`)));
      child.stdout.once('data', resolve); child.stderr.once('data', data => reject(new Error(String(data))));
    });
    const base = 'http://127.0.0.1:4187';
    const reset = data => fetch(base+'/__fixture', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    await reset({announcement:'banner',title:'original',delayMs:5200});
    const started = Date.now();
    const pending = fetch(base+'/api/v1/events/announcement');
    while ((await (await fetch(base+'/__fixture')).json()).data.announcementReceived !== 1) await new Promise(r => setTimeout(r, 10));
    await reset({announcement:'none'});
    const result = await (await pending).json();
    assert.equal(result.data.type, 'banner'); assert.equal(result.data.title_en, 'original');
    assert.ok(Date.now()-started >= 5100, 'delay capped below fixture contract');
    const current = (await (await fetch(base+'/__fixture')).json()).data;
    assert.equal(current.announcementReceived, 0); assert.equal(current.announcementSent, 0);
  } finally { child.kill(); }
});
