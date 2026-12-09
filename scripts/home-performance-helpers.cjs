const assert = require('node:assert/strict');
function assertSafeCounters(c) {
  for (const key of ['create', 'pay', 'announcementReceived', 'announcementSent']) assert.ok(Number.isFinite(c?.[key]) && c[key] >= 0, `invalid fixture counter: ${key}`);
  assert.equal(c.create, 0, 'fixture create mutation');
  assert.equal(c.pay, 0, 'fixture pay mutation');
  assert.equal(c.announcementReceived, c.announcementSent, 'fixture still has an outstanding announcement');
}
function blockAsset(type, url) {
  return ['image', 'media'].includes(type) || /\.(png|jpe?g|webp|avif|svg)(\?|$)/i.test(url.href) || url.pathname === '/_next/image';
}
function metrics(lcps, shifts, cutoff) {
  const valid = n => Number.isFinite(n) && n >= 0;
  assert.ok(lcps.every(valid) && shifts.every(s => valid(s.time) && valid(s.value)), 'invalid performance entry');
  const lcp = lcps.filter(t => t <= cutoff).at(-1);
  assert.ok(Number.isFinite(lcp) && lcp > 0, 'missing LCP');
  let cls = 0, sum = 0, start = 0, last = 0, active = false;
  for (const s of shifts.filter(s => s.time <= cutoff).sort((a,b) => a.time-b.time)) {
    if (!active || s.time - last >= 1000 || s.time - start >= 5000) { start = s.time; sum = 0; active = true; }
    sum += s.value; last = s.time; cls = Math.max(cls, sum);
  }
  assert.ok(valid(cls), 'invalid CLS');
  return {lcp, cls};
}
module.exports = {assertSafeCounters, blockAsset, metrics};
