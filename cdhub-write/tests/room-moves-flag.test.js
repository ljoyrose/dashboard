'use strict';
/**
 * Room moves only when some wait (6 Dec 2026, TEST 1.5.33: room_moves 0.77 s on every save after a minute's quiet).
 * Room moves go straight in since 12 Nov, so the approvals queue almost never holds one. A pass that finds none leaves
 * a 15-minute mark and saves skip the queue read; a room move put in the queue removes the mark, so it still lands on
 * the very next save; a lost mark or a row added to the queue by hand is picked up within 15 minutes.
 * 1.5.103 R1 (18 Dec 2026; allowed by the owner 19 Dec 2026): the mark now lives 6 hours and holds the queue's write mark; any write
 * by the script to the queue changes that mark, so the next save looks. A row added by hand waits up to 6 hours.
 * Node harness only: invented rows and codes, a fake Drive and a fake clock.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 14, 10, 0, 0);
const T = fx.TENANT;
const PEND = 'BLD-_pending.csv';
const MIN = 60 * 1000;

function fresh() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_area_reading: '', TABLE_ON_occupancy: 'true' } });
  // the real cache forgets a key when its life has passed; the harness cache never does
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const o = c.getAll(ks); Object.keys(o).forEach((k) => { if (!alive(k)) delete o[k]; }); return o; },
    put: (k, v, t) => { born[k] = env.nowMs; life[k] = t || 600; return c.put(k, v, t); },
    putAll: (o, t) => { Object.keys(o).forEach((k) => { born[k] = env.nowMs; life[k] = t || 600; }); return c.putAll(o, t); }
  }); };
  return env;
}
let n = 0;
function post(env, body) {
  n += 1;
  const b = Object.assign({ v: 1, request_id: 'req-moves-' + String(n).padStart(5, '0') }, body);
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
}
/** Counts how often the approvals queue is read. */
function queueReads(env) {
  const c = { n: 0 }, real = env.ctx.loadPending_;
  env.ctx.loadPending_ = function () { c.n++; return real.apply(this, arguments); };
  return c;
}
const move = (env, subject, area) => post(env, { table: 'occupancy', action: 'add', code: env.codes.staff, fields: { subject_id: subject, area_id: area } });
/** A room move written into the queue by hand (the save path no longer queues them). Ids have a second hyphen, which newId_ never makes. */
function handQueued(env, rowId, movedIn) {
  const q = { event_id: 'evt-' + rowId, pending_id: 'pnd-' + rowId, event: 'queued', at: '2026-11-14T10:00:00+00:00', by: 'Sam Staff', role: 'STAFF',
    target_file: 'BLD-occupancy.csv', kind: 'new', row_id: rowId, corrects_id: '', note: '',
    payload_json: JSON.stringify({ id: rowId, tenant_id: T, subject_id: 'sub-test-b', area_id: 'area-t2', off_site_kind: '', moved_in: movedIn || '2026-11-14', moved_out: '', classification: '', classification_note: '' }), result: '' };
  return q;
}
function addByHand(env, q) {
  const pf = env.file(PEND)[0];
  pf.content += env.ctx.csvLine_(fx.PENDING_HEADER.map((h) => q[h])) + '\r\n';
}

test('a save 11 minutes after the last does not read the approvals queue when no room move waits @regression', () => {
  const env = fresh();
  assert.equal(move(env, 'sub-test-e', 'area-t1').ok, true);
  const reads = queueReads(env);
  env.nowMs += 11 * MIN;
  const out = move(env, 'sub-test-e', 'area-t2');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(reads.n, 0, 'no waiting move: the queue is left alone');
  assert.equal(out.result.timing.room_moves, undefined);
});

test('a room move put in the queue is applied on the very next save, however soon', () => {
  const env = fresh();
  assert.equal(move(env, 'sub-test-e', 'area-t1').ok, true);   // the pass finds nothing and leaves its mark
  env.ctx.appendPendingEvent_(handQueued(env, 'occ-test-q1'));   // the script path that queues: removes the mark
  env.nowMs += 1 * MIN;
  assert.equal(move(env, 'sub-test-e', 'area-t2').ok, true);
  assert.ok(env.text('BLD-occupancy.csv').includes('occ-test-q1'), 'the next save applied it');
});

// 1.5.103 R1 (18 Dec 2026; allowed by the owner 19 Dec 2026): the mark lives 6 hours (was 15 minutes) and holds the queue's write
// mark, so this test now pins 6 hours: skipped at 5 h 59 min, applied once the mark ran out. A room-move save writes
// only the occupancy file, never the queue, so it does not change the queue's write mark.
test('a lost mark, or a move added to the queue by hand, is picked up within 6 hours (was 15 minutes)', () => {
  const env = fresh();
  assert.equal(move(env, 'sub-test-e', 'area-t1').ok, true);
  addByHand(env, handQueued(env, 'occ-test-h1'));                 // outside Sink: the mark stays
  env.nowMs += 359 * MIN;
  assert.equal(move(env, 'sub-test-e', 'area-t2').ok, true);
  assert.ok(!env.text('BLD-occupancy.csv').includes('occ-test-h1'), 'inside the 6 hours the pass is skipped');
  env.nowMs += 2 * MIN;
  assert.equal(move(env, 'sub-test-a', 'area-t1').ok, true);
  assert.ok(env.text('BLD-occupancy.csv').includes('occ-test-h1'), 'once the mark ran out the next save applied it');
  // a cache that lost the mark looks again on the next save
  assert.equal(move(env, 'sub-test-a', 'area-t2').ok, true);      // nothing waits now: the mark is back
  assert.equal(env.cache['moves:none'], env.cache['lkgen:' + PEND] || '0', 'the mark holds the queue\'s write mark');
  const reads = queueReads(env);
  delete env.cache['moves:none'];
  assert.equal(move(env, 'sub-test-b', 'area-t1').ok, true);
  assert.equal(reads.n, 1);
});

test('a move dated later keeps the queue looked at until it is applied, and is applied by the next pass', () => {
  const env = fresh();
  assert.equal(move(env, 'sub-test-e', 'area-t1').ok, true);
  env.ctx.appendPendingEvent_(handQueued(env, 'occ-test-f1', '2026-11-20'));
  assert.equal(env.cache['moves:none'], undefined, 'queued: no skip mark');
  const r = env.ctx.applyWaitingOccupancyMoves_();
  assert.equal(r.waiting, 1);
  assert.equal(r.applied, 1, 'there is no due time: a later-dated move is applied now, as before');
  assert.ok(env.text('BLD-occupancy.csv').includes('occ-test-f1'));
  assert.equal(env.ctx.applyWaitingOccupancyMoves_().waiting, 0, 'once applied nothing waits');
});

test('a waiting move that cannot be applied keeps the next save looking', () => {
  const env = fresh();
  const reads = queueReads(env);
  const q = handQueued(env, 'occ-test-b1');
  q.payload_json = JSON.stringify(Object.assign(JSON.parse(q.payload_json), { area_id: 'area-none' }));   // a room that does not exist
  addByHand(env, q);
  assert.equal(move(env, 'sub-test-e', 'area-t1').ok, true);
  assert.equal(env.cache['moves:none'], undefined, 'a move still waits: no skip mark');
  const after1 = reads.n;
  assert.ok(after1 >= 1);
  assert.equal(move(env, 'sub-test-e', 'area-t2').ok, true);
  assert.ok(reads.n > after1, 'each save looks again while a move waits');
});

test('the save counts the settings files it opened, and the warm-up names the files it could not find in its own log only', () => {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_area_reading: '' } });
  env.addFile('BLD-check_setting.csv', 'id,tenant_id,setting,value\r\nset-test-1,' + T + ',invented,1\r\n');
  env.ctx.SAVE_TIMING_ = {};
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(env.ctx.SAVE_TIMING_.pf_settings_opened, 1, 'read from the file');
  env.ctx.READ_ONCE_ = null;
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(env.ctx.SAVE_TIMING_.pf_settings_opened, 1, 'the kept copy: not opened again');
  env.ctx.SAVE_TIMING_ = null;
  const real = env.ctx.store_findOne_;
  env.ctx.store_findOne_ = (t) => (t === 'BLD-check_setting.csv' ? null : real(t));
  const w = env.ctx.adminSaveWarmup();
  assert.ok(Array.isArray(w.missing_names) && w.missing_names.indexOf('BLD-check_setting.csv') >= 0, JSON.stringify(w));
  assert.ok(w.missing_names.length <= 20);
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastWarm.missing_names, undefined, 'the public status keeps counts only');
  assert.equal(typeof st.lastWarm.missing, 'number');
});
