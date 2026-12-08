#!/usr/bin/env node
'use strict';
const http = require('node:http');
const https = require('node:https');
const { performance } = require('node:perf_hooks');

const DEFAULT = 'https://zalinaarabianvillage.com';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
function origin(value) {
  const u = new URL(value);
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('invalid_origin');
  return u.origin;
}
function options(args) {
  const values = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!['--origin', '--allow-origin', '--timeout-ms'].includes(args[i]) || !args[i + 1] || values[args[i]]) throw Error('invalid_arguments');
    values[args[i]] = args[i + 1];
  }
  const target = origin(values['--origin'] || DEFAULT);
  const allowed = origin(values['--allow-origin'] || DEFAULT);
  if (target !== allowed) throw Error('origin_not_allowlisted');
  const timeout = Number(values['--timeout-ms'] || 5000);
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 30000) throw Error('invalid_timeout');
  return { target, timeout };
}
function safeHeader(value, pattern) {
  return typeof value === 'string' && value.length <= 160 && pattern.test(value) ? value : null;
}
async function probe(target, spec, timeout) {
  const started = performance.now();
  const timing = { dns: null, tcp: null, tls: null, ttfb: null, total: null };
  let redirects = 0;
  async function request(url) {
    const remaining = timeout - (performance.now() - started);
    if (remaining <= 0) throw Error('deadline');
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err, result) => { if (settled) return; settled = true; clearTimeout(deadline); clearTimeout(connectDeadline); err ? reject(err) : resolve(result); };
      const req = (url.protocol === 'https:' ? https : http).get(url, { headers: { 'accept-encoding': 'identity', accept: '*/*' }, agent: false }, res => {
        timing.ttfb = Math.round(performance.now() - started);
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          res.resume();
          try {
            const next = new URL(res.headers.location, url);
            if (next.origin !== target || next.username || next.password || next.search || next.hash || next.pathname.replace(/\/$/, '') !== spec.path.replace(/\/$/, '')) return finish(Error('unsafe_redirect'));
            if (++redirects > MAX_REDIRECTS) return finish(Error('redirect_limit'));
            return finish(null, { next });
          } catch { return finish(Error('invalid_redirect')); }
        }
        let bytes = 0; const chunks = [];
        res.on('data', chunk => { bytes += chunk.length; if (bytes > MAX_BYTES) { req.destroy(); finish(Error('response_too_large')); } else chunks.push(chunk); });
        res.on('end', () => finish(null, { status: res.statusCode, headers: res.headers, bytes, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', () => finish(Error('response_error')));
        res.on('aborted', () => finish(Error('response_aborted')));
      });
      const deadline = setTimeout(() => { req.destroy(); finish(Error('deadline')); }, remaining);
      const connectDeadline = setTimeout(() => { req.destroy(); finish(Error('connect_timeout')); }, Math.min(3000, remaining));
      req.on('socket', socket => {
        socket.once('lookup', () => { timing.dns = Math.round(performance.now() - started); });
        socket.once('connect', () => { timing.tcp = Math.round(performance.now() - started); if (url.protocol === 'http:') clearTimeout(connectDeadline); });
        socket.once('secureConnect', () => { timing.tls = Math.round(performance.now() - started); clearTimeout(connectDeadline); });
      });
      req.on('error', () => finish(Error('request_error')));
    });
  }
  const result = { path: spec.path, kind: spec.locale ? 'dynamic_html' : 'static_asset', ok: false, status: null, redirects: 0, bytes: null, timingMs: timing, headers: {}, error: null };
  try {
    let url = new URL(spec.path, target), response;
    do { response = await request(url); if (response.next) url = response.next; } while (response.next);
    result.status = response.status; result.bytes = response.bytes;
    const h = response.headers;
    result.headers = {
      contentType: safeHeader(h['content-type'], /^(?:text\/html|image\/png)(?:\s*;\s*charset=[a-zA-Z0-9-]+)?$/i),
      cacheControl: safeHeader(h['cache-control'], /^(?:(?:public|private|no-cache|no-store|must-revalidate|immutable|proxy-revalidate|no-transform|s-maxage=\d+|max-age=\d+|stale-while-revalidate=\d+|stale-if-error=\d+)\s*,?\s*)+$/i),
      contentEncoding: safeHeader(h['content-encoding'], /^(identity|gzip|br|deflate)$/i),
    };
    if (response.status !== 200) throw Error('unexpected_status');
    if (spec.locale) {
      if (!/^text\/html(?:\s*;|$)/i.test(h['content-type'] || '')) throw Error('unexpected_content_type');
      if (!new RegExp('<html\\b[^>]*\\blang\\s*=\\s*["\']' + spec.locale + '(?:-[a-zA-Z]+)?["\']', 'i').test(response.body)) throw Error('locale_mismatch');
      if (!/<body\b/i.test(response.body)) throw Error('invalid_html');
    } else if (!/^image\/png(?:\s*;|$)/i.test(h['content-type'] || '') || !response.bytes) throw Error('invalid_asset');
    result.ok = true;
  } catch (error) { result.error = error.message; }
  result.redirects = redirects; timing.total = Math.round(performance.now() - started); return result;
}
(async () => {
  try {
    const { target, timeout } = options(process.argv.slice(2));
    const specs = [{ path: '/en', locale: 'en' }, { path: '/ar', locale: 'ar' }, { path: '/en/book-now', locale: 'en' }, { path: '/assets/zalina-logo-full.png' }];
    const checks = [];
    for (const spec of specs) checks.push(await probe(target, spec, timeout));
    const ok = checks.every(check => check.ok);
    console.log(JSON.stringify({ ok, checks }, null, 2));
    if (!ok) process.exitCode = 1;
  } catch { console.log(JSON.stringify({ ok: false, error: 'invalid_configuration' })); process.exitCode = 1; }
})();
