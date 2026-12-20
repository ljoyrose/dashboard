'use strict';
/**
 * 20 Dec 2026 (overseer): late-slot targeted check. Live 20 Dec 01:12-01:35Z, back-filled November readings sent as lists
 * of 6 took 20-45 s each: a back-dated slot read the checked columns of every row of the temperature log. A late add now
 * finds its room's rows with a search of area_id and reads only those rows; the repeat rules and messages are unchanged,
 * and any failed search or mismatch reads every row as before (late_fallback).
 * Node harness only: invented rooms, thermometers and readings, a fake Sheet of a few thousand rows, a fake clock.
 *  1. guard (passes on the base too): a back-filled repeat is refused exactly as before.
 *  2. guard: a back-filled new slot is saved.
 *  3-6 pin the change (each fails on the base): no whole-column read; the fallback; a list across two rooms; too many runs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const AR = 'BLD-area_reading.csv';
const H = fx.AREA_READING_HEADER;
const col = (n) => H.indexOf(n);
const NOW = Date.UTC(2026, 11, 20, 1, 20, 0);   // 20 Dec 2026 01:20Z
const HOUR = 3600000;
const THM = ['id', 'tenant_id', 'name', 'area_id', 'made_at', 'made_by'];
const slot = (day, h) => Date.UTC(2026, 10, day, h || 8);   // a November slot
const isoSlot = (day, h) => new Date(slot(day, h)).toISOString().replace('.000Z', 'Z');

/** A temperature log Sheet of `filler` rows across four other rooms (one an hour, ending an hour ago), with `mine` rows
 *  for the rooms back-filled (area-t1 with thermometer thm-a, area-t2 with none) spread through it. */
function build(opts = {}) {
  const env = standardEnv({ nowMs: NOW, props: { MODE_area_reading: 'direct' } });
  env.addFile('BLD-thermometer.csv', [THM.join(','), `thm-a,${fx.TENANT},Left,area-t1,2026-10-01T09:00:00Z,o`].join('\r\n') + '\r\n');
  [AR, 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.cfmt = {}; delete f.content;
  });
  const f = env.file(AR)[0], filler = opts.filler || 3000, mine = opts.mine || [];
  const row = (id, area, thm, ps, at) => {
    const r = H.map(() => ''); r[col('id')] = id; r[col('tenant_id')] = fx.TENANT; r[col('area_id')] = area;
    r[col('reading_type')] = 'temperature'; r[col('min_c')] = 18; r[col('max_c')] = 21.5; r[6] = 3.5; r[col('precision_dp')] = 1;
    r[col('period_start')] = new Date(ps); r[col('taken_at')] = new Date(at); r[col('taken_by')] = 'Hand'; r[col('thermometer_id')] = thm || '';
    return r;
  };
  const every = Math.max(1, Math.floor(filler / (mine.length + 1)));
  let k = 0;
  for (let i = 0; i < filler; i++) {
    const at = NOW - (filler - i) * HOUR;
    f.sheet.push(row('rdg-f' + i, 'area-f' + (i % 4), '', at - 300000, at));
    if ((i + 1) % every === 0 && k < mine.length) { const m = mine[k++]; f.sheet.push(row(m.id, m.area, m.thm, m.ps, at + 1000)); }
  }
  while (k < mine.length) { const m = mine[k++]; f.sheet.push(row(m.id, m.area, m.thm, m.ps, NOW - 30 * HOUR)); }
  f.maxRows = f.sheet.length + 100;
  return env;
}
/** The November rows already saved: area-t1 (thm-a) and area-t2 for 1-10 Nov 08:00. */
const OLD = [];
for (let d = 1; d <= 10; d++) { OLD.push({ id: 'rdg-a' + d, area: 'area-t1', thm: 'thm-a', ps: slot(d) }); OLD.push({ id: 'rdg-b' + d, area: 'area-t2', thm: '', ps: slot(d) }); }

let n = 0;
const rid = () => 'req-lsc-' + String(++n).padStart(6, '0');
function post(env, body) { return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ v: 1, request_id: rid(), code: env.codes.staff }, body)) } }).getContent()); }
const one = (env, fields) => post(env, { table: 'area_reading', action: 'add', fields });
const many = (env, list) => post(env, { action: 'add_many', items: list.map((fields) => ({ request_id: rid(), table: 'area_reading', fields })) });
const empty = (area, day, thm) => Object.assign({ area_id: area, period_start: isoSlot(day), room_empty: 'yes' }, thm ? { thermometer_id: thm } : {});
const timings = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastSaveTimings[0];
/** Every read of the temperature log's cells (getValues / getDisplayValues), as [row, rows, cols]. A search is not a read. */
function reads(env) {
  const out = [], orig = env.ctx.store_tab_;
  env.ctx.store_tab_ = (file) => {
    const sh = orig(file);
    if (file.getName() !== AR) return sh;
    const g = sh.getRange;
    sh.getRange = (r, c, nr, nc) => {
      const rg = g(r, c, nr, nc);
      ['getDisplayValues', 'getValues'].forEach((m) => { const f0 = rg[m]; rg[m] = () => { out.push([r, nr || 1, nc || 1]); return f0(); }; });
      return rg;
    };
    return sh;
  };
  return out;
}
const DUP_MSG = (id) => 'This looks like the same entry as one already saved (' + id + '). If that one is wrong, tell the owner.';

// 1. GUARD (passes on the base fc220412 too): a back-filled repeat is refused exactly as before.
test('a back-filled repeat of an old slot, same room and thermometer, is refused with the same code and message @regression', () => {
  const env = build({ mine: OLD });
  const r = one(env, empty('area-t1', 4, 'thm-a'));
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.code, 'DUPLICATE');
  assert.equal(r.message, DUP_MSG('rdg-a4'));
  assert.equal(r.duplicate_of, 'rdg-a4');
  const r2 = one(env, Object.assign(empty('area-t2', 7), { room_empty: '', min_c: '17.0', max_c: '19.5' }));
  assert.equal(r2.code, 'DUPLICATE', JSON.stringify(r2));
  assert.equal(r2.message, DUP_MSG('rdg-b7'));
});

// 2. GUARD: an old slot with no row yet is saved.
test('a back-filled reading for an old slot with no row yet is saved @regression', () => {
  const env = build({ mine: OLD });
  const before = env.rows(AR).length;
  const r = one(env, empty('area-t1', 20, 'thm-a'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.status, 'saved');
  assert.equal(env.rows(AR).length, before + 1);
  const last = env.rows(AR)[env.rows(AR).length - 1];
  assert.equal(last[col('area_id')], 'area-t1');
  assert.equal(last[col('thermometer_id')], 'thm-a');
});

// 3. PINS THE CHANGE (fails on the base: it read whole columns, in_full_cols)
test('a back-dated list save reads no whole column; late_find and late_rows are numbers @regression', () => {
  const env = build({ mine: OLD });
  const got = reads(env), rows = env.rows(AR).length;
  const r = many(env, [empty('area-t1', 11, 'thm-a'), empty('area-t1', 12, 'thm-a'), empty('area-t1', 13, 'thm-a')]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.result.items.map((x) => x.ok), [true, true, true]);
  const whole = got.filter(([, nr, nc]) => nc === 1 && nr >= rows - 1);
  assert.deepEqual(whole, [], 'whole-column reads: ' + JSON.stringify(whole));
  const t = timings(env);
  assert.equal(t.in_full_cols, undefined, JSON.stringify(t));
  assert.equal(typeof t.late_find, 'number', JSON.stringify(t));
  assert.equal(t.late_rows, 10, 'one search for the room, its 10 rows checked: ' + JSON.stringify(t));
  assert.equal(t.late_fallback, undefined);
  assert.equal(env.finders, 1);
  assert.ok(got.length <= 40, 'sheet reads: ' + got.length);
});

// 4. PINS THE FALLBACK (fails on the base: no late_fallback)
test('a failed search reads every row as before, still refuses the repeat, and records late_fallback @regression', () => {
  const env = build({ mine: OLD });
  env.breakTextFinder = true;
  const r = many(env, [empty('area-t1', 4, 'thm-a'), empty('area-t1', 21, 'thm-a')]);
  assert.equal(r.ok, true, JSON.stringify(r));
  const [a, b] = r.result.items;
  assert.equal(a.ok, false); assert.equal(a.code, 'DUPLICATE'); assert.equal(a.message, DUP_MSG('rdg-a4'));
  assert.equal(b.ok, true, JSON.stringify(b));
  const t = timings(env);
  assert.equal(t.late_fallback, 1, JSON.stringify(t));
  assert.equal(typeof t.in_full_cols, 'number', 'the full read: ' + JSON.stringify(t));
  // a found row that is not that room when read: the same fallback
  const env2 = build({ mine: OLD });
  const orig = env2.ctx.store_tab_;
  env2.ctx.store_tab_ = (file) => {
    const sh = orig(file);
    if (file.getName() !== AR) return sh;
    const g = sh.getRange;
    sh.getRange = (r0, c, nr, nc) => { const rg = g(r0, c, nr, nc), ctf = rg.createTextFinder; rg.createTextFinder = (txt) => { const tf = ctf(txt), fa = tf.findAll; tf.findAll = () => fa().concat([{ getRow: () => 5, getColumn: () => c }]); return tf; }; return rg; };
    return sh;
  };
  const r2 = many(env2, [empty('area-t1', 4, 'thm-a')]);
  assert.equal(r2.result.items[0].code, 'DUPLICATE', JSON.stringify(r2));
  assert.equal(timings(env2).late_fallback, 1);
});

// 5. PINS THE LIST ACROSS ROOMS (fails on the base: whole columns, no late_rows)
test('a list of 6 back-dated readings across 2 rooms: each repeat refused, each new one saved, one search per room @regression', () => {
  const env = build({ mine: OLD });
  const got = reads(env), rows = env.rows(AR).length;
  const r = many(env, [
    empty('area-t1', 2, 'thm-a'), empty('area-t2', 2), empty('area-t1', 25, 'thm-a'),
    empty('area-t2', 26), empty('area-t1', 9, 'thm-a'), empty('area-t2', 26)   // the last repeats the 4th, in the same list
  ]);
  assert.equal(r.ok, true, JSON.stringify(r));
  const it = r.result.items;
  assert.deepEqual(it.map((x) => x.ok), [false, false, true, true, false, false], JSON.stringify(it));
  assert.equal(it[0].message, DUP_MSG('rdg-a2'));
  assert.equal(it[1].message, DUP_MSG('rdg-b2'));
  assert.equal(it[4].message, DUP_MSG('rdg-a9'));
  assert.equal(it[5].code, 'DUPLICATE');
  assert.equal(it[5].duplicate_of, it[3].result.id);
  assert.equal(env.rows(AR).length, rows + 2);
  assert.deepEqual(got.filter(([, nr, nc]) => nc === 1 && nr >= rows - 1), []);
  const t = timings(env);
  assert.equal(env.finders, 2, 'one search per room');
  assert.equal(t.late_rows, 20);
  assert.equal(typeof t.late_find, 'number');
  assert.equal(t.in_full_cols, undefined);
});

// 6. PINS THE LIMIT (fails on the base: no late_fallback): a room whose rows lie in more runs than the limit reads every row
test('a room whose rows lie in more than 40 separate runs reads every row as before, late_fallback and late_runs @regression', () => {
  const lots = [];
  for (let d = 1; d <= 30; d++) for (const h of [8, 16]) lots.push({ id: 'rdg-l' + d + '-' + h, area: 'area-t1', thm: 'thm-a', ps: slot(d, h) });
  const env = build({ mine: lots });
  const r = many(env, [empty('area-t1', 6, 'thm-a'), Object.assign(empty('area-t1', 6, 'thm-a'), { period_start: isoSlot(6, 12) })]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.items[0].code, 'DUPLICATE');
  assert.equal(r.result.items[0].message, DUP_MSG('rdg-l6-8'));
  assert.equal(r.result.items[1].ok, true);
  const t = timings(env);
  assert.equal(t.late_fallback, 1, JSON.stringify(t));
  assert.equal(t.late_runs, 60);
  assert.equal(typeof t.in_full_cols, 'number');
});
