'use strict';
/**
 * CHANGE TIMES SHARED FOR 10 MINUTES (1.5.100, 17 Dec 2026, the owner said yes; live: 3 of 10 warm saves spent 377-429 ms
 * on the change-time search because the 60 s share had just run out). A hand edit in the sheet may take up to 10 minutes
 * to show; a save by the app is seen at once, because it changes the table's write mark. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const searchesOn = (env) => { const n = { c: 0 }, s = env.ctx.DriveApp.searchFiles; env.ctx.DriveApp.searchFiles = (q) => { n.c++; return s(q); }; return n; };
function inSave(env, fn) { env.ctx.store_cacheStart_(); try { return fn(); } finally { env.ctx.store_cacheEnd_(); } }
const TITLES = ['BLD-area.csv', 'BLD-subject.csv', 'BLD-occupancy.csv'];

test('a save 9 minutes after another uses its change times; after 10 minutes Drive is asked again @regression', () => {
  const env = standardEnv({}); const n = searchesOn(env);
  const a = inSave(env, () => { env.ctx.store_changeTimesFor_(TITLES); return Object.assign({}, env.ctx.LKAT_); });
  assert.equal(n.c, 1);
  env.nowMs += 9 * 60000;
  const b = inSave(env, () => { env.ctx.store_changeTimesFor_(TITLES); return Object.assign({}, env.ctx.LKAT_); });
  assert.equal(n.c, 1, 'no second search within 10 minutes');
  assert.deepEqual(b, a);
  env.nowMs += 61000;   // 10 min 1 s after the first
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  assert.equal(n.c, 2, 'after 10 minutes Drive is asked again');
});

test('the shared times are kept in the cache for longer than the 10 minutes they are used for @regression', () => {
  const env = standardEnv({});
  const c = env.ctx.CacheService.getScriptCache(), ttl = {};
  const pa = c.putAll.bind(c), p = c.put.bind(c);
  c.putAll = (o, s) => { Object.keys(o).forEach((k) => { ttl[k] = s; }); return pa(o, s); };
  c.put = (k, v, s) => { ttl[k] = s; return p(k, v, s); };
  env.ctx.CacheService.getScriptCache = () => c;
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  const k = 'chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID];
  assert.ok(ttl[k] >= 600, 'kept for ' + ttl[k] + ' s');
});

// The proof: the shared time of each table is replaced by a marker. A table the app did not write keeps the marker (the
// share is in use); the table the save wrote never gets it (its write mark changed, so its time is asked again).
const shareThenMark = (env, T) => {
  inSave(env, () => env.ctx.store_changeTimesFor_(T));
  const k = 'chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID], o = JSON.parse(env.cache[k]);
  Object.keys(o.f).forEach((t) => { o.f[t].at = 'OLD-' + t; });
  env.cache[k] = JSON.stringify(o);
};
const timesNow = (env, T) => inSave(env, () => { env.ctx.store_changeTimesFor_(T); return Object.assign({}, env.ctx.LKAT_); });
const T4 = TITLES.concat(['BLD-area_reading.csv']);

test('a save by the app is seen at once: the table it wrote is never taken from the share @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  shareThenMark(env, T4);
  env.nowMs += 60000;
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } })).ok, true);
  env.nowMs += 60000;
  const got = timesNow(env, T4);
  assert.equal(got['BLD-area.csv'], 'OLD-BLD-area.csv', 'a table the save did not write: shared');
  assert.ok(got['BLD-area_reading.csv'] === undefined || !/^OLD-/.test(got['BLD-area_reading.csv']), 'the written table is asked again: ' + got['BLD-area_reading.csv']);
});

test('control: with no save in between, every table comes from the share', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  shareThenMark(env, T4);
  env.nowMs += 120000;
  const got = timesNow(env, T4);
  T4.forEach((t) => assert.equal(got[t], 'OLD-' + t));
});
