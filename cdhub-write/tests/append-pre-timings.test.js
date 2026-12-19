'use strict';
// 8 Dec 2026 (live 1.5.43: about 0.74 s of a 1.7 s write median was outside in_pre_check, in_set, in_flush and in_readback).
// store_append_ now also times the two steps before the sheet write: in_forget (the table's remembered copies cleared)
// and in_allowed (the allow-list built). Timing only: the same Drive, cache and property calls as before, in the same
// order. LIVE STEP (LIVECHECK, after publish): the first real check save shows in_forget and in_allowed in ?status=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

function counted() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const c = { drive: 0, sheets: 0, props: 0 };
  const wrap = (obj, key) => { Object.keys(obj).forEach((k) => { if (typeof obj[k] === 'function') { const f = obj[k]; obj[k] = function () { c[key]++; return f.apply(this, arguments); }; } }); };
  wrap(env.ctx.DriveApp, 'drive'); wrap(env.ctx.SpreadsheetApp, 'sheets');
  const gp = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = function () {
    const p = gp(), g = p.getProperty, all = p.getProperties;
    p.getProperty = function () { c.props++; return g.apply(this, arguments); };
    if (all) p.getProperties = function () { c.props++; return all.apply(this, arguments); };   // 1.5.49: one call for every switch
    return p;
  };
  return { env, c };
}
const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());

test('a save times the two steps before the sheet write, in_forget and in_allowed @regression', () => {
  const { env } = counted();
  const r = post(env, req(env, {}));
  assert.equal(r.ok, true, JSON.stringify(r));
  ['in_forget', 'in_allowed'].forEach((k) => assert.equal(typeof r.result.timing[k], 'number', k));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(typeof st.lastSaveTimings[0].in_forget, 'number');
  assert.equal(typeof st.lastSaveTimings[0].in_allowed, 'number');
});

test('timing only: two saves make exactly the Drive, cache and property calls they made on 1.5.43', () => {
  const { env, c } = counted();
  assert.equal(post(env, req(env, {})).ok, true);
  // 1.5.45 (tempyoung by change time): a room reading asks the band file, the three dog files and its room list in one
  // Drive search before the lock (+1 drive and the folder property per save; the files' ids in one cache trip, so one
  // get becomes a getAll) instead of the room list on its own. Nothing else changed.
  // 1.5.49 (switches in one call): a save asks every setting once and its switches never one by one: 29 -> 18 calls
  // (one getProperties; the rest are settings a save always asks fresh, and the two switches the room-moves pass asks
  // before the save starts). Nothing else changed.
  // 1.5.63 (change times shared 60 s): each save asks the folder once more (the shared key, +1 props) and puts the shared
  // times in the end-of-save batch (+1 putAll); the second save, within 60 s, makes one Drive search fewer (-1 drive).
  // 1.5.67 (fewer calls per save): a write's mark and cleared copy go in one putAll, not a put and a remove (-1 put,
  // -1 remove, +1 putAll per save: one cache trip fewer); the filter is asked once per table per 10 minutes.
  // 1.5.68 (moved while waiting): a room reading's resend check inside the lock also reads the three dog files' write
  // marks, so that one get becomes a getAll (-1 get, +1 getAll per reading: the same number of cache trips).
  // 1.5.69 (write marks on kept copies): the save's resend note and the after-write mark of the file it wrote go in ONE
  // putAll before the lock is released (-1 put, +1 putAll per save: the same number of cache trips).
  // 1.5.74 (slowest save in 6 hours): the timings list and the slowest save go in one getAll and one putAll, in place
  // of one get and one put (-1 get, +1 getAll, -1 put, +1 putAll per save). The number of cache trips is unchanged:
  const trips = (x) => x.get + x.put + x.remove + x.getAll + x.putAll;
  // 1.5.97 (NO TIMING LOST, Web.gs): the list and slowest go in the same getAll and putAll, now inside the lock, and the
  // save's numbers go to its own key after the lock: +1 put per save, so no two saves ever overwrite each other's timing.
  // 1.5.103 R1 (allowed by the owner 19 Dec 2026): the room-moves mark and the queue's write mark come in one getAll in place of the
  // mark's one get (-1 get, +1 getAll per save: the same number of cache trips).
  assert.equal(trips(env.cacheCalls), trips({ get: 9, put: 17, remove: 6, getAll: 3, putAll: 3 }) + 1, 'the cache trips of 1.5.73, +1 put (1.5.97)');
  assert.deepEqual(Object.assign({}, c, env.cacheCalls), { drive: 10, sheets: 0, props: 19, get: 7, put: 17, remove: 6, getAll: 5, putAll: 4 });
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } })).ok, true);
  assert.equal(trips(env.cacheCalls), trips({ get: 15, put: 18, remove: 6, getAll: 6, putAll: 6 }) + 1, 'the cache trips of 1.5.73, +1 put (1.5.97; the second save takes no new place)');
  assert.deepEqual(Object.assign({}, c, env.cacheCalls), { drive: 14, sheets: 0, props: 30, get: 11, put: 17, remove: 6, getAll: 10, putAll: 8 });   // 1.5.103 R1: -1 get, +1 getAll per save
});
