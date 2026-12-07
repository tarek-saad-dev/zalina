// Linux process groups contain the disposable verification commands and their children.
const {spawn} = require('node:child_process');
async function run(command, args, {timeout = 900000, maxBuffer = 5 * 1024 * 1024} = {}) {
  if (process.platform !== 'linux') throw Error('Process cleanup requires Linux');
  const child = spawn(command,args,{detached:true,stdio:['ignore','pipe','pipe']});
  let output = '', timedOut = false, interrupted = false, overflow = false;
  const kill = signal => { if (child.pid) try { process.kill(-child.pid,signal); } catch (e) { if (e.code !== 'ESRCH') throw e; } };
  const abort = () => { interrupted = true; kill('SIGKILL'); };
  process.once('SIGINT',abort); process.once('SIGTERM',abort);
  const timer = setTimeout(() => { timedOut = true; kill('SIGKILL'); },timeout);
  for (const stream of [child.stdout,child.stderr]) stream.on('data', chunk => {
    output += chunk.toString();
    if (Buffer.byteLength(output) > maxBuffer) { overflow = true; output = output.slice(-maxBuffer); kill('SIGKILL'); }
  });
  try {
    const result = await new Promise(resolve => {
      child.once('error', error => resolve({exitCode:null,signal:null,error:error.message}));
      child.once('close',(exitCode,signal) => resolve({exitCode,signal,error:null}));
    });
    kill('SIGKILL');
    return {...result,output,timedOut,interrupted,overflow};
  } finally { clearTimeout(timer); process.removeListener('SIGINT',abort); process.removeListener('SIGTERM',abort); }
}
module.exports = {run};
