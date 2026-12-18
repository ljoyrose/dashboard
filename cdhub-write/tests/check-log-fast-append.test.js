'use strict';
/**
 * 25 Nov 2026: the live job log grew past 4,900 rows and every Present tap read every column of every row
 * while holding the lock. A save must append, leave existing taken_by values alone, and read only the last
 * rows (plus id and time) unless a row inside the 30-minute window sits higher up the sheet.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const LOG = 'BLD-check_log.csv';
const NOW = Date.UTC(2026, 10, 25, 16, 0, 0);   // 16:00 GMT, 25 Nov 2026
const OLD_N = 400;   // more than SAVE_TAIL_ROWS (200), so a full-sheet read is visible
const whoAt = LOG_H.indexOf('taken_by');

function iso(ms) { return new Date(ms).toISOString(); }

function row(over) {
  const o = Object.assign({ tenant_id: fx.TENANT, area_id: 'area-t1', outcome: 'recorded', item: 'present', taken_by: 'Hafwen' }, over);
  return LOG_H.map((c) => (o[c] == null ? '' : String(o[c])));
}

function bigLog(recent) {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile(LOG, fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'round.presence', label: 'Present', target: 'dog', effective_from: '2026-01-01' } }));
  assert.equal(t.ok, true, JSON.stringify(t));
  const typeId = t.result.id;
  const sheet = [LOG_H.slice()];
  for (let i = 0; i < OLD_N; i++) {
    const at = iso(NOW - (OLD_N - i) * 3600000);
    sheet.push(row({ id: 'clg-old' + i, check_type_id: typeId, subject_id: 'sub-test-e', happened_at: at, taken_at: at, taken_by: i % 2 ? 'Hafwen' : 'Demo' }));
  }
  if (recent) {
    sheet[recent.index] = row({ id: recent.id, check_type_id: typeId, subject_id: recent.subject || 'sub-test-a', item: 'present', outcome: 'recorded', happened_at: iso(recent.ms), taken_at: iso(recent.ms), taken_by: recent.who || 'LC' });
  }
  const f = env.file(LOG)[0];
  f.sheet = sheet;
  f.fmt = {};
  f.maxRows = sheet.length + 20;
  delete f.content;
  env.ranges.length = 0;
  env.sheetWrites.length = 0;
  return { env, typeId, before: sheet.length };
}

function wideReads(env) {
  return env.ranges.filter((r) => r[0] === LOG && r[3] > 200 && r[4] > 1);
}
function fields(typeId, subject) {
  return { check_type_id: typeId, area_id: 'area-t1', subject_id: subject, item: 'present', outcome: 'recorded', happened_at: iso(NOW), how_recorded: 'tapped' };
}

test('a Present save on a long job log appends one row and does not read or rewrite the old rows @regression', () => {
  const { env, typeId, before } = bigLog();
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const sheet = env.rows(LOG);
  assert.equal(sheet.length, before + 1);
  assert.equal(sheet[1][whoAt], 'Demo');
  assert.equal(sheet[2][whoAt], 'Hafwen');
  assert.equal(wideReads(env).length, 0, JSON.stringify(wideReads(env)));
  assert.ok(env.sheetWrites.every((w) => w.title !== LOG || w.row > before), JSON.stringify(env.sheetWrites));
});

test('the same Present tap inside 30 minutes is still a repeat, and an older one is not', () => {
  const recent = bigLog({ index: OLD_N, id: 'clg-recent', ms: NOW - 5 * 60000, who: 'LC' });
  const dup = save(recent.env, req(recent.env, { table: 'check_log', fields: fields(recent.typeId, 'sub-test-a') }));
  assert.equal(dup.code, 'DUPLICATE', JSON.stringify(dup));
  assert.equal(recent.env.rows(LOG).length, recent.before);
  assert.equal(recent.env.rows(LOG)[OLD_N][whoAt], 'LC');
  assert.equal(wideReads(recent.env).length, 0);

  const old = bigLog({ index: OLD_N, id: 'clg-earlier', ms: NOW - 2 * 3600000, who: 'Hafwen' });
  const ok = save(old.env, req(old.env, { table: 'check_log', fields: fields(old.typeId, 'sub-test-a') }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(old.env.rows(LOG)[OLD_N][whoAt], 'Hafwen');
  assert.equal(wideReads(old.env).length, 0);
});

// TRADE-OFF approved 1 Dec 2026 (OVERSEER 13 for the owner): rows are appended in taken_at order, so only the last rows are
// checked for a repeat. A recent row typed out of order ABOVE them is no longer found: the worst case is one duplicate
// reading, never a lost one. This test pins that rule; it was 'still caught' before.
test('a repeat typed out of order above the last rows is saved, not refused (trade-off), and no whole column is read', () => {
  const { env, typeId, before } = bigLog({ index: 1, id: 'clg-high', ms: NOW - 60000, who: 'Owner (written by Claude)', subject: 'sub-test-b' });
  const dup = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-b') }));
  assert.equal(dup.ok, true, JSON.stringify(dup));
  assert.equal(env.rows(LOG).length, before + 1);
  assert.equal(env.rows(LOG)[1][whoAt], 'Owner (written by Claude)');
  assert.equal(wideReads(env).length, 0, JSON.stringify(wideReads(env)));
});

test('a list of Present taps reads the job log once and appends once, and the second identical tap is a repeat', () => {
  const { env, typeId, before } = bigLog();
  const many = (items) => save(env, { v: 1, request_id: 'r-batch-log01', code: env.codes.staff, action: 'add_many', items });
  const r = many([
    { request_id: 'r-item-log001', table: 'check_log', fields: fields(typeId, 'sub-test-a') },
    { request_id: 'r-item-log002', table: 'check_log', fields: fields(typeId, 'sub-test-b') },
    { request_id: 'r-item-log003', table: 'check_log', fields: fields(typeId, 'sub-test-a') }
  ]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.items[0].ok, true, JSON.stringify(r.result.items[0]));
  assert.equal(r.result.items[1].ok, true, JSON.stringify(r.result.items[1]));
  assert.equal(r.result.items[2].ok, false);
  assert.equal(r.result.items[2].code, 'DUPLICATE');
  assert.equal(env.rows(LOG).length, before + 2);
  assert.equal(env.rows(LOG)[1][whoAt], 'Demo');
  const tall = env.ranges.filter((x) => x[0] === LOG && x[3] > 200 && x[4] === 1);
  assert.ok(tall.length <= 2, 'id and time once, not once per tap: ' + tall.length);
  const adds = env.sheetWrites.filter((w) => w.title === LOG);
  assert.equal(adds.length, 1, JSON.stringify(adds.map((w) => [w.row, w.vals.length])));
  assert.equal(adds[0].vals.length, 2);
  assert.ok(adds[0].row > before);
});

// 1 Dec 2026: a filter left on the live job log (hiding nearly every row) went with saves of 27 s to read and 27 s to
// write. The script cannot take it off (the owner's choice), but ?status=1 now says which table has one.
test('a table with a filter on is named on ?status=1 after a save, and drops off once the filter is taken off @regression', () => {
  const { env, typeId } = bigLog();
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const status = () => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.deepEqual(status().sheetWarnings, []);
  env.file(LOG)[0].filter = true;
  const r = post(req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const w = status().sheetWarnings;
  assert.equal(w.length, 1);
  assert.equal(w[0].file, LOG);
  assert.match(w[0].message, /filter on: saves are slower/);
  env.file(LOG)[0].filter = false;
  delete env.cache['filterseen:' + LOG];   // 1.5.67: the filter is asked once per table per 10 minutes; here they have passed
  // 1.5.102 (18 Dec 2026): now once per 6 hours (Store.gs FILTER_SEEN_S_); removing the mark stands for those having passed
  const r2 = post(req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-b') }));
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual(status().sheetWarnings, []);
});

// 4 Dec 2026 (live: every check_log save spent 10-12 s reading the whole id and repeat columns): the last 200 rows began
// with a long run of rows with no taken_at (an earlier backfill), so the first tail row never parsed as a time and the
// window was taken to reach the tail. The oldest tail row WITH a time decides; a repeat inside 30 minutes is still caught.
test('a job log whose last rows start with blank taken_at reads only the last rows, and a repeat is still caught @regression', () => {
  const { env, typeId, before } = bigLog();
  const sheet = env.file(LOG)[0].sheet, at = LOG_H.indexOf('taken_at');
  for (let i = sheet.length - 200; i < sheet.length - 3; i++) sheet[i][at] = '';   // blank times at the top of the tail
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows(LOG).length, before + 1);
  const tall = (e) => e.ranges.filter((x) => x[0] === LOG && x[3] > 200 && x[4] === 1);   // a whole column
  assert.equal(tall(env).length, 0, 'no whole column read: ' + JSON.stringify(tall(env)));
  const again = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(again.code, 'DUPLICATE', JSON.stringify(again));
  // a tail with no time at all still reads everything (it cannot tell how old the rows above are)
  const all = bigLog();
  all.env.file(LOG)[0].sheet.slice(1).forEach((rw) => { rw[at] = ''; });
  const r2 = save(all.env, req(all.env, { table: 'check_log', fields: fields(all.typeId, 'sub-test-b') }));
  assert.equal(r2.ok, true, JSON.stringify(r2));
  // 1.5.73 (A BURST GROWS THE TAIL): a sheet that fits in the first larger block is read whole, every row in full;
  // either way every row is checked
  const everyRow = (e) => e.ranges.some((x) => x[0] === LOG && x[1] <= 2 && x[3] >= OLD_N);
  assert.ok(tall(all.env).length > 0 || everyRow(all.env), 'every row is read: ' + JSON.stringify(all.env.ranges.filter((x) => x[0] === LOG)));
});

// 4 Dec 2026 (drill: 0.2-0.4 s of work per list item, two single cache trips each): the saved-request check is one
// batch read before the lock and one inside it. The repeat guarantee is unchanged.
test('a list of 38 taps, new and repeated mixed, saves each new one once and turns down each repeat, with two batched request checks @regression', () => {
  const { env, typeId, before } = bigLog();
  const items = [];
  for (let n = 0; n < 19; n++) {
    const f = Object.assign(fields(typeId, 'sub-test-a'), { item: 'pretend-item-' + n });
    items.push({ request_id: 'r-mix-new-' + String(n).padStart(3, '0'), table: 'check_log', fields: f });
    items.push({ request_id: 'r-mix-dup-' + String(n).padStart(3, '0'), table: 'check_log', fields: Object.assign({}, f) });
  }
  const calls0 = Object.assign({}, env.cacheCalls);
  const r = save(env, { v: 1, request_id: 'r-batch-mix01', code: env.codes.staff, action: 'add_many', items });
  assert.equal(r.ok, true, JSON.stringify(r));
  const res = r.result.items;
  assert.equal(res.length, 38);
  for (let n = 0; n < 19; n++) {
    assert.equal(res[2 * n].ok, true, JSON.stringify(res[2 * n]));
    assert.equal(res[2 * n + 1].ok, false, JSON.stringify(res[2 * n + 1]));
  }
  assert.equal(env.rows(LOG).length, before + 19);
  const ridGets = env.cacheCalls.getAll - calls0.getAll;
  assert.ok(ridGets >= 2, 'request checks batched: ' + ridGets);
  // the saved items sent again: each answered from its saved request, nothing written
  const again = save(env, { v: 1, request_id: 'r-batch-mix02', code: env.codes.staff, action: 'add_many', items: items.filter((x, i) => i % 2 === 0) });
  assert.equal(again.ok, true, JSON.stringify(again));
  again.result.items.forEach((x) => assert.equal(x.result.repeat, true, JSON.stringify(x)));
  assert.equal(env.rows(LOG).length, before + 19);
});

test('one request id twice in a list is saved once and the second answers as a repeat of the first @regression', () => {
  const { env, typeId, before } = bigLog();
  const one = { request_id: 'r-same-id-0001', table: 'check_log', fields: Object.assign(fields(typeId, 'sub-test-a'), { item: 'pretend-twice' }) };
  const other = { request_id: 'r-same-id-0002', table: 'check_log', fields: Object.assign(fields(typeId, 'sub-test-b'), { item: 'pretend-other' }) };
  const r = save(env, { v: 1, request_id: 'r-batch-same1', code: env.codes.staff, action: 'add_many', items: [one, other, Object.assign({}, one, { fields: Object.assign({}, one.fields, { item: 'pretend-changed' }) })] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const res = r.result.items;
  assert.equal(res[0].ok, true, JSON.stringify(res[0]));
  assert.equal(res[2].ok, true, JSON.stringify(res[2]));
  assert.equal(res[2].request_id, 'r-same-id-0001');
  assert.equal(res[2].result.repeat, true);
  assert.equal(res[2].result.id, res[0].result.id);
  assert.equal(env.rows(LOG).length, before + 2);
  assert.equal(env.rows(LOG).filter((x) => x.includes('pretend-changed')).length, 0);
});

// 1.5.67 (10 Dec 2026, overseer yes; live 1.5.64: a warm single save 2.1-3.9 s, about 13 Sheets and cache calls in a
// row). Three calls that check nothing about the row written are cut; every safety step stays.
const postIt = (env, r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());

// 1.5.102 (18 Dec 2026): the rule is now once per table per 6 hours (first-save-fast.test.js pins the 30-minute case);
// this test still pins once for two saves, and asked again once the mark is gone.
test('the filter is asked once per table per 6 hours (was 10 minutes), not on every save @regression', () => {
  const { env, typeId } = bigLog();
  let asked = 0; const f = env.file(LOG)[0];
  Object.defineProperty(f, 'filter', { get() { asked++; return false; }, configurable: true });
  assert.equal(postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') })).ok, true);
  assert.equal(postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-b') })).ok, true);
  assert.equal(asked, 1, 'once for the two saves');
  delete env.cache['filterseen:' + LOG];   // 10 minutes later (1.5.102: 6 hours later; the mark now lives 21600 s)
  assert.equal(postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-c') })).ok, true);
  assert.equal(asked, 2, 'asked again once the mark has lapsed');
});

test('a save does not ask the sheet\'s size when the new row fits, and grows a sheet shortened by hand @regression', () => {
  const { env, typeId, before } = bigLog();
  const f = env.file(LOG)[0];
  let sized = 0;
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const ss = open.apply(this, arguments), tabs = ss.getSheets();
    tabs.forEach((t) => { const g = t.getMaxRows; t.getMaxRows = function () { if (id === f.id) sized++; return g.apply(this, arguments); }; });
    return Object.assign({}, ss, { getSheets: () => tabs });
  };
  const r1 = postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(sized, 0, 'the row fits: the size is not asked');
  f.maxRows = f.sheet.length;   // shortened by hand: no spare row below the data
  const r2 = postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-b') }));
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(f.sheet.length, before + 2, 'both rows written');
  assert.ok(f.maxRows >= f.sheet.length, 'the sheet grew to fit');
  assert.equal(sized, 1, 'asked once, only when the row did not fit');
});

test('the write mark is set before the row is written, so a save that fails after writing still leaves it @regression', () => {
  const { env, typeId } = bigLog();
  env.cache['lkgen:' + LOG] = 'before';
  const real = env.ctx.store_backShown_;
  env.ctx.store_backShown_ = () => { throw new Error('pretend failure after the row was written'); };
  const r = postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, false);
  env.ctx.store_backShown_ = real;
  assert.notEqual(env.cache['lkgen:' + LOG], 'before', 'the next save sees the new mark');
});

test('the time outside the steps is timed: save_open and save_close on ?status=1 (numbers only)', () => {
  const { env, typeId } = bigLog();
  assert.equal(postIt(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') })).ok, true);
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(typeof st.lastSaveTimings[0].save_open, 'number');
  assert.equal(typeof st.lastSaveTimings[0].save_close, 'number');
});

// A BURST GROWS THE TAIL (1.5.73, overseer; live 11 Dec 00:39-00:40Z: 226 check rows in six minutes, then every list read
// the repeat columns of all 13,054 rows inside the lock, in_full_cols 9.6 s). Invented rows only.
function burstLog(nOld, nRecent, opts = {}) {
  const b = bigLog();
  const sheet = [LOG_H.slice()];
  for (let i = 0; i < nOld; i++) { const at = iso(NOW - (nOld - i + 10) * 3600000); sheet.push(row({ id: 'clg-o' + i, check_type_id: b.typeId, subject_id: 'sub-old-' + i, happened_at: at, taken_at: at })); }
  for (let i = 0; i < nRecent; i++) {
    const at = iso(NOW - 25 * 60000 + Math.floor(i * (24 * 60000) / nRecent));   // all inside the last 25 minutes, in order
    sheet.push(row({ id: 'clg-r' + i, check_type_id: b.typeId, subject_id: 'sub-burst-' + i, happened_at: at, taken_at: at }));
  }
  if (opts.dupAt != null) { const r = sheet.length - opts.dupAt; sheet[r] = row({ id: 'clg-dup', check_type_id: b.typeId, subject_id: 'sub-test-a', happened_at: sheet[r][LOG_H.indexOf('taken_at')], taken_at: sheet[r][LOG_H.indexOf('taken_at')] }); }
  const f = b.env.file(LOG)[0];
  f.sheet = sheet; f.maxRows = sheet.length + 20;
  b.env.ranges.length = 0;
  return Object.assign(b, { before: sheet.length });
}
const tallCols = (e) => e.ranges.filter((x) => x[0] === LOG && x[3] > 200 && x[4] === 1);   // a whole column
const blocks = (e) => e.ranges.filter((x) => x[0] === LOG && x[4] > 1).map((x) => x[3]);

test('a burst of more than 200 rows inside the repeat window reads a bigger last block, not every row\'s columns @regression', () => {
  const { env, typeId, before } = burstLog(1500, 300);
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows(LOG).length, before + 1);
  assert.equal(tallCols(env).length, 0, 'no whole column read: ' + JSON.stringify(tallCols(env)));
  assert.ok(blocks(env).some((n) => n === 1000), 'the 1,000-row block: ' + JSON.stringify(blocks(env)));
});

test('in a burst, a repeat 250 rows up and inside the window is still refused', () => {
  const { env, typeId, before } = burstLog(1500, 300, { dupAt: 250 });
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
  assert.equal(r.duplicate_of || (r.fields && r.fields.duplicate_of) || 'clg-dup', 'clg-dup');
  assert.equal(env.rows(LOG).length, before);
  assert.equal(tallCols(env).length, 0);
});

test('a longer burst grows the block twice (1,000 then 2,000) and still reads no whole column', () => {
  const { env, typeId } = burstLog(1500, 1500);
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const b = blocks(env);
  assert.ok(b.includes(1000) && b.includes(2000), JSON.stringify(b));
  assert.equal(tallCols(env).length, 0);
});

test('a burst block whose times go backwards takes today\'s whole-sheet path, and a repeat above the block is still refused', () => {
  const { env, typeId } = burstLog(1500, 300);
  const sheet = env.file(LOG)[0].sheet, at = LOG_H.indexOf('taken_at');
  const k = sheet.length - 100;
  sheet[k][at] = iso(NOW - 3 * 3600000);   // one row in the block out of time order
  // and a repeat far above the block, inside the window (out of order): today's whole-sheet path finds it
  sheet[5] = row({ id: 'clg-high', check_type_id: typeId, subject_id: 'sub-test-a', happened_at: iso(NOW - 60000), taken_at: iso(NOW - 60000) });
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
  assert.ok(tallCols(env).length > 0, 'whole columns read, as before');
});

test('a burst with blank times among its rows: blank rows are skipped, the block is used, a repeat is still refused', () => {
  const { env, typeId } = burstLog(1500, 300, { dupAt: 150 });
  const sheet = env.file(LOG)[0].sheet, at = LOG_H.indexOf('taken_at');
  for (let i = sheet.length - 280; i < sheet.length - 200; i++) sheet[i][at] = '';
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
  assert.equal(tallCols(env).length, 0);
});

// Overseer (live: the 226 rows were an import of past records; happened_at mixes 2025 and 2026 dates, not in row order):
// the window and the order check go by taken_at, the save time, never by happened_at.
test('an import-sized burst with old, mixed happened_at dates uses the block by taken_at, and a repeat in it is refused', () => {
  const { env, typeId } = burstLog(1500, 600, { dupAt: 400 });
  const sheet = env.file(LOG)[0].sheet, hap = LOG_H.indexOf('happened_at'), how = LOG_H.indexOf('how_recorded');
  const dupRow = sheet.length - 400;
  for (let i = sheet.length - 600; i < sheet.length; i++) {
    if (i === dupRow) continue;   // the repeat itself: the same check, so the same happened_at as the new save
    sheet[i][hap] = iso(Date.UTC(i % 2 ? 2025 : 2026, (i * 7) % 12, 1 + (i % 27), 9, 0, 0));   // past dates, out of order
    sheet[i][how] = 'import';
  }
  sheet[dupRow][hap] = iso(NOW);
  const r = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-a') }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
  assert.equal(tallCols(env).length, 0, 'the block by taken_at, not the whole sheet');
  const ok = save(env, req(env, { table: 'check_log', fields: fields(typeId, 'sub-test-c') }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(tallCols(env).length, 0);
});
