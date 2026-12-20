'use strict';
/**
 * First save of the day faster (1.5.103, 18 Dec 2026). Live 1.5.88: the first job-log save of the morning spent its time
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

// 1. TIMING FROM BEFORE THE ROOM MOVES (1.5.103). The pass ran before the save's clock started, so ?status totals left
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


// 2. THE JOB LOG'S HEADER KEPT 6 HOURS (1.5.103). The tail read asked the sheet's column count and read the header row on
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

test('a second save\'s tail read uses the kept header: no header read, one column count @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  const c = tailCalls(env);
  env.nowMs += MIN;
  const before = env.rows(LOG).length;
  const out = save(env, 'sub-test-b');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(env.rows(LOG).length, before + 1, 'the row was written');
  // overseer 18 Dec 2026 (a column added by hand must be seen at once): the column count is asked again, one call
  assert.deepEqual([c.head, c.lastCol], [0, 1], 'header reads and column counts in the tail read');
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

// 3. THE FILTER ASKED EVERY 6 HOURS (1.5.103). The filter check only feeds the ?status=1 warning, so asking it every 10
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

// 4. ALLOWED BY THE OWNER 19 Dec 2026 (1.5.103 R1 + R2): the nothing-waits mark lasts 6 hours and holds the queue's write mark; the
// warm-up and the hourly file check look at the queue (applying nothing) and set it. Any script write to the queue
// changes the write mark, so a room move the app queues is applied on the very next save; a row added to the queue BY
// HAND waits up to 6 hours (was 15 minutes), or until the next save after any script write to the queue.
/** A room move written into the queue as a queued event (ids with a second hyphen, which newId_ never makes). */
function queuedMove(rowId) {
  return { event_id: 'evt-' + rowId, pending_id: 'pnd-' + rowId, event: 'queued', at: '2026-12-18T10:00:00+00:00', by: 'Sam Staff', role: 'STAFF',
    target_file: 'BLD-occupancy.csv', kind: 'new', row_id: rowId, corrects_id: '', note: '',
    payload_json: JSON.stringify({ id: rowId, tenant_id: fx.TENANT, subject_id: 'sub-test-b', area_id: 'area-t2', off_site_kind: '', moved_in: '2026-12-18', moved_out: '', classification: '', classification_note: '' }), result: '' };
}
const H = 60 * MIN;

test('HELD: saves at 10:00 and 11:00: the second does not read the approvals queue', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  const reads = queueReads(env);
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.equal(reads.n, 1, 'the first save looks');
  env.nowMs = Date.UTC(2026, 11, 18, 11, 0);
  const out = save(env, 'sub-test-b');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(reads.n, 1, 'nothing waits and nothing was written to the queue: not read again');
  assert.equal(out.result.timing.room_moves, undefined);
});

test('HELD: save 23:38, warm-ups 00:03, 04:03 and 08:03, first save 11:20 reads no queue and times no room moves', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  [0, 4, 8].forEach((h) => { env.nowMs = Date.UTC(2026, 11, 18, h, 3); env.ctx.adminSaveWarmup(); });
  const reads = queueReads(env);
  env.nowMs = Date.UTC(2026, 11, 18, 11, 20);
  const out = save(env, 'sub-test-b');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(reads.n, 0, 'the 08:03 warm-up looked and left the mark');
  assert.equal(out.result.timing.room_moves, undefined);
  assert.equal(status(env).lastSaveTimings[0].room_moves, undefined);
});

test('a room move the app puts in the queue between saves is applied on the very next save', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  assert.equal(save(env, 'sub-test-a').ok, true);   // nothing waits: the mark is left
  env.nowMs += MIN;
  env.ctx.appendPendingEvent_(queuedMove('occ-test-q1'));   // the script path that queues
  env.nowMs += MIN;
  assert.equal(save(env, 'sub-test-b').ok, true);
  assert.ok(env.text('BLD-occupancy.csv').includes('occ-test-q1'), 'applied by the next save');
});

test('HELD: a move the hourly check or the warm-up finds waiting is left for the next save, which applies it', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  assert.equal(save(env, 'sub-test-a').ok, true);
  const pf = env.file(PEND)[0];
  pf.content += env.ctx.csvLine_(fx.PENDING_HEADER.map((h) => queuedMove('occ-test-w1')[h])) + '\r\n';   // by hand
  env.nowMs += 6 * H + MIN;   // the 6-hour mark has lapsed
  const r = env.ctx.adminTrustRenew();
  assert.equal(r.moves_waiting, 1, JSON.stringify(r));
  assert.ok(!env.text('BLD-occupancy.csv').includes('occ-test-w1'), 'the check applies nothing');
  assert.equal(env.alive('moves:none') ? env.cache['moves:none'] : undefined, undefined, 'no mark while a move waits');
  assert.equal(save(env, 'sub-test-b').ok, true);
  assert.ok(env.text('BLD-occupancy.csv').includes('occ-test-w1'), 'the next save applied it');
});

test('a room move added to the queue by hand is applied within 6 hours (the mark\'s life; was 15 minutes)', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  assert.equal(save(env, 'sub-test-a').ok, true);
  const pf = env.file(PEND)[0];
  pf.content += env.ctx.csvLine_(fx.PENDING_HEADER.map((h) => queuedMove('occ-test-h1')[h])) + '\r\n';   // outside the script: no write mark
  let applied = false, k = 0;
  for (let m = 10; m <= 6 * 60 + 10 && !applied; m += 10) {
    env.nowMs = Date.UTC(2026, 11, 18, 10, 0) + m * MIN;
    const o = save(env, 'sub-test-' + 'abcde'[k++ % 5]);   // the pass runs before the save, saved or a repeat
    assert.ok(o.ok || o.code === 'DUPLICATE', JSON.stringify(o));
    applied = env.text('BLD-occupancy.csv').includes('occ-test-h1');
  }
  assert.ok(applied, 'applied within 6 hours and 10 minutes of the last look');
});

test('HELD: any script write to the queue, not only a room move, makes the next save read it', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  assert.equal(save(env, 'sub-test-a').ok, true);
  const reads = queueReads(env);
  env.ctx.appendPendingEvent_(Object.assign(queuedMove('per-test-x1'), { target_file: 'BLD-person.csv', payload_json: '{}' }));   // not a room move: the old remove does not fire
  env.nowMs += MIN;
  assert.equal(save(env, 'sub-test-b').ok, true);
  assert.equal(reads.n, 1, 'the queue\'s write mark changed: the next save looked');
});

// 2a. A COLUMN ADDED BY HAND IS SEEN AT ONCE (1.5.103, overseer 18 Dec 2026: "A silently blank cell is never acceptable").
// The kept header also holds the sheet's column count when it was kept; each tail read asks the count (one call) and a
// different count drops the kept header and reads row 1 again before anything is written.
function saveWith(env, subj, extra) {
  n += 1;
  const body = { v: 1, request_id: 'req-fsf-' + String(n).padStart(6, '0'), code: env.codes.staff, table: 'check_log', action: 'add',
    fields: Object.assign({ check_type_id: 'cty-daily-1', subject_id: subj, outcome: 'ok', how_recorded: 'tapped' }, extra || {}) };
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}

test('a column added by hand at the end of the job log gets its cell written on the next save, and the kept header is refreshed @regression', () => {
  const env = build();
  const spec = env.ctx.TABLES.check_log;   // pretend this list has one optional column the owner may add by hand
  spec.moreColumns = ['pretend_extra'];
  spec.input.pretend_extra = { type: 'text' };
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.ok(kept(env), 'the header is kept after a save');
  env.rows(LOG)[0].push('pretend_extra');   // added by hand at the end of row 1
  env.nowMs += MIN;
  const out = saveWith(env, 'sub-test-b', { pretend_extra: 'pretend value' });
  assert.equal(out.ok, true, JSON.stringify(out));
  const rows = env.rows(LOG), last = rows[rows.length - 1];
  assert.equal(last[LOG_H.length], 'pretend value', 'the new cell is written, never left blank');
  assert.deepEqual(JSON.parse(kept(env)).h, LOG_H.concat(['pretend_extra']), 'the kept header now has the new column');
});

test('a column the job log does not know, added by hand, is refused with nothing written (never a row with a blank cell) @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  env.rows(LOG)[0].push('pretend_unknown');
  const before = env.rows(LOG).length;
  env.nowMs += MIN;
  const out = save(env, 'sub-test-b');
  assert.equal(out.code, 'HEADER_MISMATCH', JSON.stringify(out));
  assert.equal(env.rows(LOG).length, before, 'nothing written');
  const k = kept(env);
  assert.ok(!k || JSON.parse(k).h.includes('pretend_unknown'), 'no stale kept header left');
});

// 2b. THE WARM-UP KEEPS THE JOB LOG'S HEADER AND FILTER MARK WARM (1.5.103, overseer 18 Dec 2026). Both last 6 hours,
// so after a quiet night both had lapsed by the first save; the 4-hourly warm-up now refreshes them.
test('save 23:38, warm-ups 00:03, 04:03 and 08:03: the job-log save at 11:20 makes no header read and no filter call @regression', () => {
  const env = build();
  let asked = 0; const f = env.file(LOG)[0];
  Object.defineProperty(f, 'filter', { get() { asked++; return false; }, configurable: true });
  assert.equal(save(env, 'sub-test-a').ok, true);
  let w = null;
  [0, 4, 8].forEach((h) => { env.nowMs = Date.UTC(2026, 11, 18, h, 3); w = env.ctx.adminSaveWarmup(); });
  ['head_ms', 'filter_ms'].forEach((k) => assert.equal(typeof w[k], 'number', k + ' ' + JSON.stringify(w)));
  const c = tailCalls(env), askedBefore = asked;
  env.nowMs = Date.UTC(2026, 11, 18, 11, 20);
  const out = save(env, 'sub-test-b');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.deepEqual([c.head, c.lastCol], [0, 1], 'header reads and column counts (the one count the hand-added-column check needs)');
  assert.equal(asked, askedBefore, 'no filter call in the save');
  const st = status(env).lastWarm;
  ['head_ms', 'filter_ms'].forEach((k) => assert.equal(typeof st[k], 'number', 'numbers only on ?status=1: ' + k));
});

// W1 / W2 (1.5.103, overseer 18 Dec 2026): the write's pre-check made three sheet reads (the row count, row 1, the last
// row read). W1: a save that read row 1 itself, inside the lock, does not read it again. W2: the row count and the last
// row are one read of rows lastRow..lastRow+1 (the last row as read, the row below it empty).
/** Sheet reads (row count, column count, cell reads) on the job log in the write's pre-check: from the start of
 *  store_appendSheet_ to the range it writes. Each read: [kind, row, rows]. */
function preCheckReads(env) {
  const c = { list: [], on: false }, f = env.file(LOG)[0];
  const realApp = env.ctx.store_appendSheet_, realGrow = env.ctx.store_rangeGrow_;
  env.ctx.store_appendSheet_ = function () { c.on = true; try { return realApp.apply(this, arguments); } finally { c.on = false; } };
  env.ctx.store_rangeGrow_ = function () { c.on = false; return realGrow.apply(this, arguments); };
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const ss = open.apply(this, arguments), tabs = ss.getSheets();
    if (id !== f.id) return ss;
    tabs.forEach((t) => {
      const lr = t.getLastRow, lc = t.getLastColumn, gr = t.getRange;
      t.getLastRow = function () { if (c.on) c.list.push(['lastRow']); return lr.apply(this, arguments); };
      t.getLastColumn = function () { if (c.on) c.list.push(['lastCol']); return lc.apply(this, arguments); };
      t.getRange = function (r, col, nr) { const rg = gr.apply(this, arguments), dv = rg.getDisplayValues;
        rg.getDisplayValues = function () { if (c.on) c.list.push(['cells', r, nr || 1]); return dv.apply(this, arguments); }; return rg; };
    });
    return Object.assign({}, ss, { getSheets: () => tabs });
  };
  return c;
}

test('W1: a save that read row 1 itself makes no row-1 read in its pre-check; a header changed by hand is still caught next save @regression', () => {
  const env = build();
  const c = preCheckReads(env);
  assert.equal(save(env, 'sub-test-a').ok, true);   // cold: the tail read reads row 1 inside the lock
  assert.deepEqual(c.list.filter((x) => x[0] === 'cells' && x[1] === 1), [], 'no row-1 read in the pre-check: ' + JSON.stringify(c.list));
  env.rows(LOG)[0][LOG_H.indexOf('note')] = 'notes';   // renamed by hand
  const before = env.rows(LOG).length;
  env.nowMs += MIN;
  const r2 = save(env, 'sub-test-b');   // uses the kept header: its pre-check reads row 1 and catches it
  assert.equal(r2.ok, false, JSON.stringify(r2));
  assert.equal(env.rows(LOG).length, before, 'nothing written');
});

test('W2: the pre-check makes one sheet read, and a row added by hand between the read and the write is refused @regression', () => {
  const env = build();
  const c = preCheckReads(env);
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.equal(c.list.length, 1, 'one read in the pre-check: ' + JSON.stringify(c.list));
  // a row appended by hand after the tail read, before the write
  const realRead = env.ctx.appendRead_;
  env.ctx.appendRead_ = function () { const r = realRead.apply(this, arguments); env.rows(LOG).push(LOG_H.map((h) => (h === 'id' ? 'clg-byhand1' : h === 'tenant_id' ? fx.TENANT : ''))); return r; };
  const before = env.rows(LOG).length + 1;
  env.nowMs += MIN;
  const r2 = save(env, 'sub-test-b');
  assert.equal(r2.code, 'CHANGED_DURING_WRITE', JSON.stringify(r2));
  assert.equal(env.rows(LOG).length, before, 'only the hand row: nothing written by the save');
});

test('W2: a job log full to its grid\'s last row also takes one pre-check read, and a row added by hand there is refused @regression', () => {
  const env = build();
  const f = env.file(LOG)[0];
  f.maxRows = f.sheet.length;   // no spare row below the last (each save grows the grid by exactly one row)
  const c = preCheckReads(env);
  assert.equal(save(env, 'sub-test-a').ok, true);
  assert.deepEqual(c.list, [['cells', f.sheet.length - 1, 1]], 'one read of the last row: ' + JSON.stringify(c.list));
  f.maxRows = f.sheet.length;
  const realRead = env.ctx.appendRead_;
  env.ctx.appendRead_ = function () { const r = realRead.apply(this, arguments); env.rows(LOG).push(LOG_H.map((h) => (h === 'id' ? 'clg-byhand2' : h === 'tenant_id' ? fx.TENANT : ''))); return r; };
  const before = env.rows(LOG).length + 1;
  env.nowMs += MIN;
  const r2 = save(env, 'sub-test-b');
  assert.equal(r2.code, 'CHANGED_DURING_WRITE', JSON.stringify(r2));
  assert.equal(env.rows(LOG).length, before, 'only the hand row');
});

// 5. REVIEW FINDINGS (19 Dec 2026, PR review of 1.5.103). Each was a narrow case; each is pinned here.
test('a queue write whose after-write mark cannot be put leaves no nothing-waits mark that still matches @regression', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  const gk = 'lkgen:' + PEND;
  env.cache[gk] = 'g1'; env.cache['moves:none'] = 'g1';   // a look that read the queue before the new row landed
  const real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => Object.assign({}, real(), {
    putAll: () => { throw new Error('pretend cache error'); },
    put: (k, v, s) => { if (k === gk) throw new Error('pretend cache error'); return real().put(k, v, s); }
  });
  env.ctx.WROTE_ = {}; env.ctx.WROTE_[PEND] = 1; env.ctx.LOCK_PUTS_ = {};
  env.ctx.store_marksAfterWrite_();
  env.ctx.CacheService.getScriptCache = real;
  const c = real(), got = c.getAll(['moves:none', gk]);
  assert.ok(got['moves:none'] == null || got['moves:none'] !== (got[gk] || '0'), 'the next save reads the queue: ' + JSON.stringify(got));
});

test('a header named by hand inside the sheet\'s used width is seen on the next save, never a blank cell @regression', () => {
  const env = build();
  const spec = env.ctx.TABLES.check_log;
  spec.moreColumns = ['pretend_extra'];
  spec.input.pretend_extra = { type: 'text' };
  const rows = env.rows(LOG);
  rows[5] = rows[5].concat(['', 'pretend note by hand']);   // content two columns past the header: the used width is wider
  assert.equal(save(env, 'sub-test-a').ok, true);
  rows[0][LOG_H.length] = 'pretend_extra';   // named by hand; the used width does not change
  env.nowMs += MIN;
  const out = saveWith(env, 'sub-test-b', { pretend_extra: 'pretend value' });
  assert.equal(out.ok, true, JSON.stringify(out));
  const all = env.rows(LOG), last = all[all.length - 1];
  assert.equal(last[LOG_H.length], 'pretend value', 'the named column is written');
});

test('a pre-check read that fails for any other reason than a full grid still finds a row added by hand @regression', () => {
  const env = build();
  assert.equal(save(env, 'sub-test-a').ok, true);
  const f = env.file(LOG)[0];
  let failOnce = false;
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const ss = open.apply(this, arguments);
    if (id !== f.id) return ss;
    const tabs = ss.getSheets();
    tabs.forEach((t) => { const gr = t.getRange; t.getRange = function (r, c, nr) {
      if (failOnce && nr === 2) { failOnce = false; env.threw = (env.threw || 0) + 1; throw new Error('pretend service error'); } return gr.apply(this, arguments); }; });
    return Object.assign({}, ss, { getSheets: () => tabs });
  };
  const realRead = env.ctx.appendRead_;
  env.ctx.appendRead_ = function () { const r = realRead.apply(this, arguments); env.rows(LOG).push(LOG_H.map((h) => (h === 'id' ? 'clg-byhand3' : h === 'tenant_id' ? fx.TENANT : ''))); failOnce = true; return r; };
  env.nowMs += MIN;
  const r2 = save(env, 'sub-test-b');
  assert.equal(r2.code, 'CHANGED_DURING_WRITE', JSON.stringify(r2));
  assert.equal(env.threw, 1, 'the two-row read failed once');
  assert.ok(env.rows(LOG).some((row) => row[0] === 'clg-byhand3'), 'the row added by hand is still there');
});

test('a write mark that cannot be put is never removed, so a copy kept while the mark had lapsed is not taken as current @regression', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  const gk = 'lkgen:' + LOG;
  env.cache[gk] = '1766052000000.5';   // the before-write mark of a write in this lock
  const real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => Object.assign({}, real(), {
    putAll: () => { throw new Error('pretend cache error'); },
    put: () => { throw new Error('pretend cache error'); }
  });
  env.ctx.WROTE_ = {}; env.ctx.WROTE_[LOG] = 1; env.ctx.LOCK_PUTS_ = {};
  env.ctx.store_marksAfterWrite_();
  env.ctx.CacheService.getScriptCache = real;
  assert.equal(env.cache[gk], '1766052000000.5', 'the before-write mark stands (never read as 0)');
});

test('a look that read a before-write mark leaves no nothing-waits mark; a finished write mark is kept @regression', () => {
  const env = build({ nowMs: Date.UTC(2026, 11, 18, 10, 0) });
  assert.equal(save(env, 'sub-test-a').ok, true);
  const gk = 'lkgen:' + PEND;
  delete env.cache['moves:none'];
  env.cache[gk] = '1766052000000.5';   // a write to the queue may be landing now
  env.ctx.movesLook_();
  assert.equal(env.cache['moves:none'], undefined, 'no mark while a write may be in flight');
  env.cache[gk] = 'w1766052000001.5';   // that write is done
  env.ctx.movesLook_();
  assert.equal(env.cache['moves:none'], 'w1766052000001.5');
});
