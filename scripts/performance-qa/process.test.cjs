const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {run} = require('./process.cjs');
test('timeout terminates a disposable descendant process', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-process-'));
  const pidfile = path.join(dir,'pid');
  try {
    const script = `const {spawn}=require('node:child_process'); const fs=require('node:fs'); const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)']); fs.writeFileSync(process.argv[1],String(c.pid)); setInterval(()=>{},1000)`;
    const result = await run(process.execPath,['-e',script,pidfile],{timeout:1000});
    assert.equal(result.timedOut,true);
    const pid = Number(fs.readFileSync(pidfile,'utf8'));
    // Linux may briefly retain an orphan zombie; it cannot execute work.
    let state; try { state = fs.readFileSync(`/proc/${pid}/stat`,'utf8').split(' ')[2]; } catch { state = 'gone'; }
    assert.ok(state === 'gone' || state === 'Z', `descendant still running: ${state}`);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
