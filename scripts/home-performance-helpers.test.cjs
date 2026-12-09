const test = require('node:test');
const assert = require('node:assert/strict');
const { metrics, assertSafeCounters, blockAsset } = require('./home-performance-helpers.cjs');
test('metrics use navigation cutoff and CLS session boundaries', () => {
  assert.deepEqual(metrics([100, 5100], [{time:0,value:0.1},{time:1000,value:0.2},{time:5001,value:0.9}], 5000), {lcp:100,cls:0.2});
  assert.throws(() => metrics([Infinity], [], 5000));
  assert.throws(() => metrics([], [], 5000));
  assert.throws(() => metrics([1], [{time:2,value:NaN}], 5000));
});
test('counter guard fails closed on mutation or missing counters', () => {
  assertSafeCounters({create:0,pay:0,announcementReceived:1,announcementSent:1});
  for (const c of [{create:1,pay:0},{create:0},{create:0,pay:0,announcementReceived:1,announcementSent:0}]) assert.throws(() => assertSafeCounters(c));
});
test('asset predicate blocks extensionless image and media requests', () => {
  assert.ok(blockAsset('image', new URL('http://localhost/media/assets/fixture')));
  assert.ok(blockAsset('media', new URL('http://localhost/video')));
  assert.ok(blockAsset('other', new URL('http://localhost/_next/image')));
  assert.equal(blockAsset('document', new URL('http://localhost/en')), false);
});
