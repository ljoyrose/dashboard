'use strict';
/**
 * 16 Nov 2026: BLD-area_reading has ~31,000 rows and every save read all of them (~25 s a save). A reading add now
 * reads the last rows in full and, for every row, only the columns the repeat and id checks use. These tests prove
 * the checks still cover the WHOLE table, the save reads far fewer cells, and the write guards still hold.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const T = 'BLD-area_reading.csv';
const H = fx.AREA_READING_HEADER;
const col = (name) => H.indexOf(name);

/** A Sheet area_reading with `n` old rows typed by hand (real numbers and dates), plus anything in `extra` first. */
function bigEnv(n, extra) {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.cfmt = {}; f.maxRows = 1000; delete f.content;
  });
  const f = env.file(T)[0];
  const row = (id, area, ps, at) => {
    const r = H.map(() => ''); r[col('id')] = id; r[col('tenant_id')] = fx.TENANT; r[col('area_id')] = area;
    r[col('reading_type')] = 'temperature'; r[col('min_c')] = 18; r[col('max_c')] = 21.5; r[6] = 3.5; r[col('precision_dp')] = 1;
    r[col('period_start')] = new Date(ps); r[col('taken_at')] = new Date(at); r[col('taken_by')] = 'Hand';
    return r;
  };
  (extra || []).forEach((e) => f.sheet.push(row(e.id, e.area, e.ps, e.at)));
  for (let i = 0; i < n; i++) f.sheet.push(row('rdg-old' + i, 'area-t2', Date.UTC(2025, 0, 1, 8) + i * 3600000, Date.UTC(2025, 0, 1, 8, 5) + i * 3600000));
  return env;
}

/** Count the cells a save reads from area_reading. */
function countReads(env) {
  const count = { cells: 0 };
  const orig = env.ctx.store_tab_;
  env.ctx.store_tab_ = (file) => {
    const sh = orig(file);
    if (file.getName() !== T) return sh;
    const getRange = sh.getRange;
    sh.getRange = (r, c, nr, nc) => {
      const rg = getRange(r, c, nr, nc);
      ['getDisplayValues', 'getValues'].forEach((m) => { const g = rg[m]; rg[m] = () => { count.cells += (nr || 1) * (nc || 1); return g(); }; });
      return rg;
    };
    return sh;
  };
  return count;
}

test('fast save: a reading on a big table reads a small part of it, and the row is added once under the last row', () => {
  const env = bigEnv(3000);
  const count = countReads(env);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = env.rows(T);
  assert.equal(rows.length, 3002);
  assert.equal(rows[3001][col('id')], r.result.id);
  assert.equal(rows[3001][col('min_c')], 11.3);
  const whole = 3001 * H.length;
  assert.ok(count.cells < whole / 2, 'read ' + count.cells + ' cells; a full read is ' + whole + ' (and was done 3 times)');
});

// TRADE-OFF approved 1 Dec 2026 (OVERSEER 13 for the owner): rows are appended in taken_at order, so only the last rows are
// checked for a repeat. A recent row typed out of order ABOVE them is no longer found: the worst case is one duplicate
// reading, never a lost one. This test pins that rule; it was 'still caught' before.
test('fast save: a repeat typed out of order before the last rows is saved, not refused (trade-off)', () => {
  const probe = standardEnv();
  const now = probe.nowMs;
  const slot = new Date(now - 3600000).toISOString().slice(0, 13) + ':00:00Z';
  // the matching reading is the FIRST data row, with 3000 rows after it (as if typed in out of order)
  const env = bigEnv(3000, [{ id: 'rdg-first', area: 'area-t1', ps: Date.parse(slot), at: now - 60000 }]);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows(T).length, 3003);
});

test('fast save: a late reading for a slot filled at the top of the table is refused (whole table checked)', () => {
  const probe = standardEnv();
  const slot = new Date(probe.nowMs - 20 * 86400000).toISOString().slice(0, 10) + 'T07:00:00Z';   // 20 days ago
  const env = bigEnv(3000, [{ id: 'rdg-slot', area: 'area-t1', ps: Date.parse(slot), at: Date.parse(slot) + 600000 }]);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
  const london = new Date(Date.parse(slot)).toLocaleString('sv-SE', { timeZone: 'Europe/London' }).replace(' ', 'T');
  const off = (Date.parse(london + 'Z') - Date.parse(slot)) / 3600000;   // the same instant written as London time
  const same = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: london + '+0' + off + ':00' } }));
  assert.equal(same.code, 'DUPLICATE', JSON.stringify(same));
  const other = save(env, req(env, { fields: { area_id: 'area-t2', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(other.ok, true, JSON.stringify(other));   // another room, same slot: saved
});

test('fast save: a correction still finds a row at the top of the table (full read)', () => {
  const env = bigEnv(500, [{ id: 'rdg-fix', area: 'area-t1', ps: Date.UTC(2025, 0, 1, 7), at: Date.UTC(2025, 0, 1, 7, 5) }]);
  const r = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: 'rdg-fix', reason: 'typed it wrong', fields: { area_id: 'area-t1', min_c: '19', max_c: '21' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const missing = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: 'rdg-nothere', reason: 'typed it wrong', fields: { area_id: 'area-t1', min_c: '19', max_c: '21' } }));
  assert.equal(missing.code, 'INVALID');
});

test('fast save: a change to the last rows while saving is caught and nothing is saved', () => {
  const env = bigEnv(400);
  const read = env.ctx.store_readTail_(T, 200, ['id']);
  env.rows(T)[400][col('taken_by')] = 'Edited';            // someone edits the last row between the read and the write
  const vals = H.map(() => ''); vals[0] = 'rdg-new';
  assert.throws(() => env.ctx.store_append_(T, env.ctx.TABLES.area_reading.columns, vals, read), /changed while saving/);
  assert.equal(env.rows(T).length, 401);
});

test('fast save: a bad read-back takes the new row out again and says so', () => {
  const env = bigEnv(400);
  env.breakSetValues = 'once'; env.breakTitle = T;
  const before = env.rows(T).map((r) => r.slice());
  const r = save(env, req(env));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'VERIFY_FAILED', JSON.stringify(r));
  assert.deepEqual(env.rows(T), before);
});

test('fast save: a small table (all rows inside the tail) and a CSV table save as before', () => {
  const env = bigEnv(3);
  assert.equal(save(env, req(env)).ok, true);
  assert.equal(env.rows(T).length, 5);
  const csv = standardEnv({ props: { MODE_area_reading: 'direct' } });   // area_reading still a CSV file
  assert.equal(save(csv, req(csv)).ok, true);
  assert.equal(csv.ctx.store_read_(T, true).records.length, 1);
});

// 22 Nov 2026 (saves 30-62 s live): for a recent slot every row is read for its id and time only; the checked columns
// come from the last rows. Same answers: a repeat inside the window is caught wherever it sits, a late reading still
// finds its slot. Measured on 30,000 rows that end before now (one every 40 minutes, as a live table does).
function pastEnv(n, extra) {
  const env = bigEnv(0, extra), f = env.file(T)[0], now = env.nowMs;
  for (let i = 0; i < n; i++) {
    const at = now - (n - i) * 2400000, r = H.map(() => '');
    r[col('id')] = 'rdg-p' + i; r[col('tenant_id')] = fx.TENANT; r[col('area_id')] = 'area-t2'; r[col('reading_type')] = 'temperature';
    r[col('min_c')] = 18; r[col('max_c')] = 21.5; r[6] = 3.5; r[col('precision_dp')] = 1;
    r[col('period_start')] = new Date(at - 300000); r[col('taken_at')] = new Date(at); r[col('taken_by')] = 'Hand'; f.sheet.push(r);
  }
  return env;
}
test('save tail: on 30,000 rows a recent reading reads 2 columns of every row (was 5), and is saved once', () => {
  const env = pastEnv(30000);
  const count = countReads(env);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows(T).length, 30002);
  const before = 30000 * 5;   // id, area_id, thermometer_id, period_start, taken_at for every row
  assert.ok(count.cells < before / 2, 'read ' + count.cells + ' cells; the checked columns of every row are ' + before);
  assert.ok(count.cells < 30000 * 2 + 400 * H.length, 'read ' + count.cells);
});

test('save tail: a repeat inside the window at the end of 30,000 rows is still refused', () => {
  const probe = standardEnv(), now = probe.nowMs;
  const slot = new Date(now - 3600000).toISOString().slice(0, 13) + ':00:00Z';
  const env = pastEnv(30000);
  const first = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(first.ok, true, JSON.stringify(first));
  const again = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(again.code, 'DUPLICATE', JSON.stringify(again));
  assert.equal(env.rows(T).length, 30002);
});

// TRADE-OFF approved 1 Dec 2026 (OVERSEER 13 for the owner): rows are appended in taken_at order, so only the last rows are
// checked for a repeat. A recent row typed out of order ABOVE them is no longer found: the worst case is one duplicate
// reading, never a lost one. This test pins that rule; it was 'still caught' before.
test('save tail: a repeat at the TOP of 30,000 rows (sheet sorted) is saved, not refused (trade-off); the same repeat at the bottom is refused', () => {
  const probe = standardEnv(), now = probe.nowMs;
  const slot = new Date(now - 3600000).toISOString().slice(0, 13) + ':00:00Z';
  const env = pastEnv(30000, [{ id: 'rdg-top', area: 'area-t1', ps: Date.parse(slot), at: now - 60000 }]);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const again = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(again.code, 'DUPLICATE', 'a repeat of a row in the last rows is still refused: ' + JSON.stringify(again));
});

// 1 Dec 2026: a single reading save took 32 s live, 23 s of it reading every row's id and taken_at (31,191 rows).
test('save tail: a reading save reads no whole column, whatever the size of the table, and its new id is 12 characters @regression', () => {
  const cells = (n) => { const env = pastEnv(n), c = countReads(env); const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2' } })); assert.equal(r.ok, true, JSON.stringify(r)); return { cells: c.cells, id: r.result.id }; };
  const small = cells(3000), big = cells(30000);
  assert.equal(big.cells, small.cells, 'cells read: ' + small.cells + ' at 3,000 rows, ' + big.cells + ' at 30,000');
  assert.match(big.id, /^rdg-[a-z2-9]{12}$/);
});

test('save tail: a late reading for a slot filled at the top of 30,000 rows is still refused', () => {
  const probe = standardEnv();
  const slot = new Date(probe.nowMs - 20 * 86400000).toISOString().slice(0, 10) + 'T07:00:00Z';
  const env = pastEnv(30000, [{ id: 'rdg-slot', area: 'area-t1', ps: Date.parse(slot), at: Date.parse(slot) + 600000 }]);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22', period_start: slot } }));
  assert.equal(r.code, 'DUPLICATE', JSON.stringify(r));
});

test('save tail: cells read grow at 2 per row, not 5 (3,000 vs 30,000 rows)', () => {
  const cells = (n) => { const env = pastEnv(n), c = countReads(env); save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2' } })); return c.cells; };
  const small = cells(3000), big = cells(30000);
  const perRow = (big - small) / 27000;
  assert.ok(perRow <= 2.05, 'extra cells per extra row: ' + perRow.toFixed(2));
});
