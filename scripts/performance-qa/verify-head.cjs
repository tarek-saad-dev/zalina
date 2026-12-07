// Run in a disposable, trusted checkout after dependency installation.
const { spawnSync } = require('node:child_process');
const { run } = require('./process.cjs');
const fs = require('node:fs');
const path = require('node:path');
const expected = process.argv[2];
const out = process.argv[3];
if (!/^[a-f0-9]{40}$/.test(expected || '') || !out) throw Error('Usage: node verify-head.cjs <full-commit-sha> <output-directory>');
const git = (...args) => { const r = spawnSync('git', args, {encoding:'utf8'}); if (r.status !== 0) throw Error(r.stderr); return r.stdout.trim(); };
const root = git('rev-parse', '--show-toplevel');
fs.mkdirSync(out, {recursive:true});
const resolvedOut = fs.realpathSync(out);
if (resolvedOut === root || resolvedOut.startsWith(root + path.sep)) throw Error('Output must be outside checkout');
const head = git('rev-parse', 'HEAD');
if (head !== expected || git('status', '--porcelain', '--untracked-files=normal')) throw Error('Checkout must be clean and match the requested commit');
const tree = git('rev-parse', 'HEAD^{tree}');
async function main() {
const results = {};
for (const [name,args] of Object.entries({test:['test'],typecheck:['run','typecheck'],build:['run','build']})) {
  const r = await run('npm', args);
  const log = r.output + (r.error ? `\n${r.error}\n` : '');
  fs.writeFileSync(path.join(out, `${name}.log`), log);
  results[name] = {exitCode:r.exitCode, signal:r.signal, error:r.error, timedOut:r.timedOut, interrupted:r.interrupted, overflow:r.overflow};
  if (r.interrupted) break;
  if (name === 'test') {
    const files = log.match(/Test Files\s+(\d+) passed/);
    const tests = log.match(/Tests\s+(\d+) passed/);
    results[name].files = files ? Number(files[1]) : null;
    results[name].tests = tests ? Number(tests[1]) : null;
  }
}
const unchanged = git('rev-parse', 'HEAD') === head && git('rev-parse', 'HEAD^{tree}') === tree && !git('status', '--porcelain', '--untracked-files=normal');
const passed = unchanged && Object.values(results).every(r => r.exitCode === 0 && !r.signal && !r.error && !r.timedOut && !r.interrupted && !r.overflow) && results.test.files > 0 && results.test.tests > 0;
fs.writeFileSync(path.join(out,'verification.json'), JSON.stringify({environment:'checkout (operator must identify trusted workflow or sandbox)', node:process.version, platform:process.platform, dependencyInstall:'separate evidence required', head, tree, unchanged, results, passed}, null, 2)+'\n');
process.exitCode = passed ? 0 : 1;

}
main().catch(error => { console.error(error); process.exitCode = 1; });
