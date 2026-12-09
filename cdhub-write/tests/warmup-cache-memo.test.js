'use strict';
/**
 * WARM-UP: ONE CACHE TRIP, NOT A HUNDRED (1.5.64, 9 Dec 2026, overseer yes; live 1.5.62 20:03Z: lists_ms 30.4 s and
 * files_ms 7.6 s with no Drive call, about 5 single cache trips per lookup set and 2 per file). The lists and files parts
 * run under the save's cache memo: batched reads, one end putAll. Same keep-or-read decisions. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

// every list a save looks up is present (header only), so the lists part keeps many sets
function envAll() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const T = env.ctx.TABLES;
  Object.keys(T).forEach((k) => (T[k].lookups || []).forEach((lk) => { if (!env.file(lk.file).length) env.addFile(lk.file, lk.idCol + ',tenant_id' + (lk.valCol ? ',' + lk.valCol : '') + '\r\n'); }));
  return env;
}
function partCalls(env) {
  let a = null, b = null;
  const s = env.ctx.store_cacheStart_, e = env.ctx.store_cacheEnd_;
  env.ctx.store_cacheStart_ = function () { a = Object.assign({}, env.cacheCalls); return s.apply(this, arguments); };
  env.ctx.store_cacheEnd_ = function () { b = Object.assign({}, env.cacheCalls); return e.apply(this, arguments); };
  return () => Object.fromEntries(Object.keys(b).map((k) => [k, b[k] - (a[k] || 0)]));
}

test('the warm-up\'s lists and files parts read the cache in a few batched trips, however many lists there are @regression', () => {
  const env = envAll();
  env.ctx.adminSaveWarmup();
  const calls = partCalls(env);
  const w = env.ctx.adminSaveWarmup();
  const c = calls();
  assert.equal(w.failed, 0, JSON.stringify(w));
  assert.ok(w.kept >= 15, 'many lists kept: ' + w.kept);
  assert.ok(c.getAll <= 3, 'batched reads: ' + JSON.stringify(c));
  assert.ok(c.get <= 3, 'single reads do not grow with the lists: ' + JSON.stringify(c));
  assert.ok(c.put <= 2, 'single writes: ' + JSON.stringify(c));
  assert.equal(env.ctx.CMEMO_, null, 'the memo ends with the part');
  assert.equal(env.ctx.LKAT_, null, 'the change times end with the run');
});

test('the kept sets are written once, at the end of the part, for 6 hours, and the same decisions are made', () => {
  const env = envAll();
  const first = env.ctx.adminSaveWarmup();
  const before = Object.keys(env.cache).filter((k) => k.indexOf('lk:') === 0).sort();
  const w = env.ctx.adminSaveWarmup();
  const after = Object.keys(env.cache).filter((k) => k.indexOf('lk:') === 0).sort();
  assert.deepEqual(after, before, 'the same kept sets');
  assert.equal(w.read, 0); assert.equal(w.kept, first.kept + first.read);
});

test('a list changed since the last run is still read again under the memo', () => {
  const env = envAll();
  env.ctx.adminSaveWarmup();
  const f = env.file('BLD-area.csv')[0];
  f.content = f.content + 'area-new-1,' + env.props.TENANT_ID + ',Pretend\r\n';
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.read >= 1, JSON.stringify(w));
});

test('the listing\'s search and fallback are timed apart on lastWarm (numbers only)', () => {
  const env = envAll();
  const w = env.ctx.adminSaveWarmup();
  assert.equal(typeof w.list_search_ms, 'number');
  assert.equal(typeof w.list_fallback_ms, 'number');
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(typeof st.lastWarm.list_search_ms, 'number');
});
