'use strict';
// 8 Dec 2026 (live 1.5.44: list saves, add_many, showed none of the steps before the write that #1319 timed on a single
// save). store_appendMany_ now times in_forget (the table's remembered copies cleared) and in_allowed (the allow-list
// built) under the same names, and sets rows_written (how many rows its appends wrote, counted only once written; a count,
// not ms, so set directly with no timing_ log line; summed when a list writes to two tables).
// Timing only: the same Drive, sheet, cache and property calls as main before it, in the same order.
// LIVE STEP (LIVECHECK, after publish): the first real list save shows in_forget, in_allowed and rows_written in ?status=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

function counted() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const c = { drive: 0, sheets: 0, props: 0 };
  const wrap = (obj, key) => { Object.keys(obj).forEach((k) => { if (typeof obj[k] === 'function') { const f = obj[k]; obj[k] = function () { c[key]++; return f.apply(this, arguments); }; } }); };
  wrap(env.ctx.DriveApp, 'drive'); wrap(env.ctx.SpreadsheetApp, 'sheets');
  const gp = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = function () { const p = gp(); const g = p.getProperty; p.getProperty = function () { c.props++; return g.apply(this, arguments); }; return p; };
  return { env, c };
}
// counted on main before this change (1.5.44; 1.5.45: a room reading's one Drive search before the lock; 1.5.49: one settings call per save; the same on
// both sides of this change) with these two lists; this change must not move them
// 1.5.63 (change times shared 60 s): +1 props (the shared key's folder) and +1 putAll (shared times, end-of-save batch) per
// save; the second list save, within 60 s, makes one Drive search fewer (-1 drive).
// 1.5.67: per save -1 put, -1 remove, +1 putAll (the write mark and cleared copy in one trip).
// 1.5.69: each list's resend note and the after-write mark go in one putAll before the lock is released (-1 put, +1 putAll).
// 1.5.74: the timings list and the slowest save in one getAll and one putAll (-1 get, +1 getAll, -1 put, +1 putAll).
// 1.5.97 (NO TIMING LOST): +1 put per save, the save's numbers in its own key after the lock.
// 1.5.102 R1 (allowed by the owner 19 Dec 2026): the room-moves mark and the queue's write mark in one getAll in place of the mark's
// one get (-1 get, +1 getAll per save: the same number of cache trips).
const BASE = [{ drive: 10, sheets: 0, props: 18, get: 6, put: 17, remove: 6, getAll: 6, putAll: 4 },
  { drive: 14, sheets: 0, props: 28, get: 9, put: 17, remove: 6, getAll: 12, putAll: 8 }];
const TRIPS_1573 = [8 + 17 + 6 + 4 + 3 + 1, 13 + 18 + 6 + 8 + 6 + 1];   // the cache trips before 1.5.74, +1 put per save since 1.5.97
const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const list = (env, tag, areas) => ({ v: 1, request_id: 'r-batch-' + tag, code: env.codes.staff, action: 'add_many', items:
  areas.map((a, i) => ({ request_id: 'r-item-' + tag + i, table: 'area_reading', fields: { area_id: a, min_c: '18.0', max_c: '21.0' } })) });

test('a list save times the two steps before its one append, in_forget and in_allowed, and counts the rows it wrote (rows_written) @regression', () => {
  const { env } = counted();
  const r = post(env, list(env, 'mt01', ['area-t1', 'area-t2']));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.result.items.map((x) => x.ok), [true, true]);
  const t = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastSaveTimings[0];
  assert.equal(t.table, 'add_many');
  ['in_forget', 'in_allowed', 'write'].forEach((k) => assert.equal(typeof t[k], 'number', k + ': ' + JSON.stringify(t)));
  assert.equal(t.rows_written, 2, JSON.stringify(t));
  assert.equal(t.rows, undefined);
});

test('timing only: two list saves make exactly the Drive, sheet, cache and property calls they made before', () => {
  const { env, c } = counted();
  assert.equal(post(env, list(env, 'mt02', ['area-t1'])).ok, true);
  const tripsOf = (x) => x.get + x.put + x.remove + x.getAll + x.putAll;
  assert.equal(tripsOf(env.cacheCalls), TRIPS_1573[0], 'same number of cache trips as 1.5.73');
  assert.deepEqual(Object.assign({}, c, env.cacheCalls), BASE[0]);
  assert.equal(post(env, list(env, 'mt03', ['area-t2'])).ok, true);
  assert.equal(tripsOf(env.cacheCalls), TRIPS_1573[1], 'same number of cache trips as 1.5.73');
  assert.deepEqual(Object.assign({}, c, env.cacheCalls), BASE[1]);
});
