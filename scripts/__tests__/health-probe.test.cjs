const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
async function run(mode) {
  const server = http.createServer((req, res) => {
    if (mode === 'timeout') return;
    if (mode === 'external') { res.writeHead(302, { location: 'http://example.invalid/?secret=hidden' }); return res.end(); }
    if (mode === 'redirect' && req.url === '/en') { res.writeHead(302, { location: '/en/' }); return res.end(); }
    if (req.url === '/assets/zalina-logo-full.png') { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=60', 'set-cookie': 'secret=hidden' }); return res.end('png'); }
    const locale = req.url.startsWith('/ar') ? 'ar' : 'en';
    res.writeHead(200, { 'content-type': mode === 'invalid' ? 'text/plain' : 'text/html', 'set-cookie': 'secret=hidden' });
    res.end(`<html lang="${mode === 'wrong-locale' ? 'xx' : locale}"><body>Zalina</body></html>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const child = spawn(process.execPath, ['scripts/health-probe.cjs', '--origin', origin, '--allow-origin', origin, '--timeout-ms', '200']);
  let output = ''; child.stdout.on('data', chunk => output += chunk); child.stderr.on('data', chunk => output += chunk);
  const code = await new Promise(resolve => child.on('close', resolve));
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  return { code, output, data: JSON.parse(output) };
}
test('checks locales, booking and asset with sanitized evidence', async () => {
  const r = await run('ok'); assert.equal(r.code, 0); assert.deepEqual(r.data.checks.map(c => c.path), ['/en', '/ar', '/en/book-now', '/assets/zalina-logo-full.png']); assert.equal(typeof r.data.checks[0].timingMs.total, 'number'); assert.doesNotMatch(r.output, /secret/);
});
test('accepts same-origin redirects', async () => assert.equal((await run('redirect')).code, 0));
test('rejects external redirects without disclosing location', async () => { const r = await run('external'); assert.equal(r.code, 1); assert.doesNotMatch(r.output, /hidden/); });
test('rejects invalid content and locale', async () => { assert.equal((await run('invalid')).code, 1); assert.equal((await run('wrong-locale')).code, 1); });
test('times out stalled responses', async () => assert.equal((await run('timeout')).code, 1));
