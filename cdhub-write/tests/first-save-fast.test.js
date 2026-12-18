'use strict';
/**
 * First save of the day faster (1.5.102, 18 Dec 2026). Live 1.5.88: the first job-log save of the morning spent its time
 * in the room-moves pass (the whole approvals queue read, untimed in ?status totals) and in the job log's tail read (six
 * sheet calls cold: open, filter check, two size calls, the header row, the last rows). Each part is pinned here.
 * Node harness only: invented rows and codes, a fake Drive and Sheets, a fake clock, and a cache that forgets a key when
 * its life has passed (the harness cache never does).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const LOG = 'BLD-check_log.csv', PEND = 'BLD-_pending.csv';
const MIN = 60000;
const DAY0 = Date.UTC(2026, 11, 17, 23, 38, 0);   // the last save of the evening before (London = UTC in December)

function build(opts = {}) {
  const env = standardEnv({ nowMs: opts.nowMs || DAY0, props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true', TABLE_ON_occupancy: 'true' } });
  const t = env.props.TENANT_ID;
  env.addFile('BLD-check_type.csv', TYPE_H.join(',') + '\r\n' + TYPE_H.map((h) => ({ id: 'cty-daily-1', tenant_id: t, type_key: 'daily.check', label: 'Daily', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'test' }[h] || '')).join(',') + '\r\n');
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  const rows = [LOG_H.slice()];
  for (let i = 0; i < 300; i++) {
    const at = new Date(DAY0 - (300 - i) * 60 * MIN).toISOString();
    rows.push(LOG_H.map((h) => ({ id: 'clg-x' + i, tenant_id: t, check_type_id: 'cty-daily-1', subject_id: 'sub-test-a', outcome: 'ok', taken_at: at, taken_by: 'S' }[h] || '')));
  }
  const f = env.addSheet(LOG, rows);
  f.maxRows = rows.length + 50;
  // the real cache forgets a key when its life has passed
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ttl = life;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const o = c.getAll(ks); Object.keys(o).forEach((k) => { if (!alive(k)) delete o[k]; }); return o; },
    put: (k, v, s) => { born[k] = env.nowMs; life[k] = s || 600; return c.put(k, v, s); },
    putAll: (o, s) => { Object.keys(o).forEach((k) => { born[k] = env.nowMs; life[k] = s || 600; }); return c.putAll(o, s); }
  }); };
  env.alive = alive;
  return env;
}
let n = 0;
function save(env, subj) {
  n += 1;
  const body = { v: 1, request_id: 'req-fsf-' + String(n).padStart(6, '0'), code: env.codes.staff, table: 'check_log', action: 'add',
    fields: { check_type_id: 'cty-daily-1', subject_id: subj, outcome: 'ok', how_recorded: 'tapped' } };
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
/** Counts how often the approvals queue is read (and lets a read take time on the fake clock). */
function queueReads(env, ms) {
  const c = { n: 0 }, real = env.ctx.loadPending_;
  env.ctx.loadPending_ = function () { c.n++; env.nowMs += ms || 0; return real.apply(this, arguments); };
  return c;
}

// 1. TIMING FROM BEFORE THE ROOM MOVES (1.5.102). The pass ran before the save's clock started, so ?status totals left
// it out (a first save could show 3 s total after 4 s).
test('a save whose room-moves pass reads the queue reports a total that includes the pass @regression', () => {
  const env = build();
  const reads = queueReads(env, 700);   // the queue read takes 0.7 s
  const out = save(env, 'sub-test-a');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(reads.n, 1, 'the pass read the queue');
  const t = status(env).lastSaveTimings[0];
  assert.ok(t.room_moves >= 700, 'room_moves kept as its own key: ' + JSON.stringify(t));
  assert.ok(t.total >= t.room_moves, 'total ' + t.total + ' includes room_moves ' + t.room_moves);
});


// 2. THE JOB LOG'S HEADER KEPT 6 HOURS (1.5.102). The tail read asked the sheet's column count and read the header row on
// every save; the write's own pre-check reads row 1 again anyway. The header is now kept (6 h, with the file's id) and
// the tail read uses it; a refusal that may come from a changed header, and Add new fields, drop it.
/** Sheets calls on the job log made inside the tail read (appendRead_) of the next save. */
function tailCalls(env) {
  const c = { lastCol: 0, head: 0, on: false }, f = env.file(LOG)[0];
  const realRead = env.ctx.appendRead_;
  env.ctx.appendRead_ = function () { c.on = true; const r0 = env.ranges.length; try { return realRead.apply(this, arguments); } finally { c.on = false; c.head += env.ranges.slice(r0).filter((x) => x[0] === LOG && x[1] === 1 && x[3] === 1).length; } };
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const ss = open.apply(this, arguments), tabs = ss.getSheets();
    tabs.forEach((t) => { const g = t.getLastColumn; t.getLastColumn = function () { if (id === f.id && c.on) c.lastCol++; return g.apply(this, arguments); }; });
    return Object.assign({}, ss, { getSheets: () => tabs });
  };
  return c;
}
const kept = (env) => (env.alive('sheethead:' + LOG) ? env.cache['sheethead:' + LOG] : undefined);

test('a second save\'s tail read uses the kept header: no header read and no column count @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  const c = tailCalls(env);
  env.nowMs += MIN;
  const before = env.rows(LOG).length;
  const out = save(env, 'sub-test-b');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(env.rows(LOG).length, before + 1, 'the row was written');
  assert.deepEqual([c.head, c.lastCol], [0, 0], 'header reads and column counts in the tail read');
  assert.equal(env.ttl['sheethead:' + LOG], 21600, 'kept 6 hours');
});

test('a header changed by hand is refused with nothing written, the kept header dropped, then refused as a header mismatch @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.ok(kept(env), 'the header is kept after a save');
  env.rows(LOG)[0][LOG_H.indexOf('note')] = 'notes';   // renamed by hand in the sheet
  const before = env.rows(LOG).length;
  env.nowMs += MIN;
  const r2 = save(env, 'sub-test-b');
  assert.equal(r2.ok, false, JSON.stringify(r2));
  assert.equal(env.rows(LOG).length, before, 'nothing written');
  assert.equal(kept(env), undefined, 'the kept header was dropped');
  env.nowMs += MIN;
  const r3 = save(env, 'sub-test-c');
  assert.equal(r3.code, 'HEADER_MISMATCH', JSON.stringify(r3));
  assert.equal(env.rows(LOG).length, before, 'still nothing written');
});

test('adding a column (Add new fields) drops the kept header, so the next tail read reads row 1 again @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.ok(kept(env), 'the header is kept after a save');
  env.ctx.store_addColumns_(LOG, LOG_H, ['pretend_extra']);
  assert.equal(kept(env), undefined, 'dropped by the script path that adds columns');
  const c = tailCalls(env);
  env.nowMs += MIN;
  save(env, 'sub-test-b');
  assert.ok(c.head >= 1, 'row 1 read again');
});

// 3. THE FILTER ASKED EVERY 6 HOURS (1.5.102). The filter check only feeds the ?status=1 warning, so asking it every 10
// minutes cost the first save after each quiet 10 minutes one more sheet call.
test('a save 30 minutes after a filter check makes no filter call @regression', () => {
  const env = build();
  let asked = 0; const f = env.file(LOG)[0];
  Object.defineProperty(f, 'filter', { get() { asked++; return false; }, configurable: true });
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.equal(asked, 1, 'asked on the first save');
  env.nowMs += 30 * MIN;
  assert.equal(save(env, 'sub-test-b').ok, true);
  assert.equal(asked, 1, 'not asked again 30 minutes later');
  env.nowMs += 6 * 60 * MIN;
  assert.equal(save(env, 'sub-test-c').ok, true);
  assert.equal(asked, 2, 'asked again once 6 hours have passed');
});
