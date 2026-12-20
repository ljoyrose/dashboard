'use strict';
/**
 * WHOLE READ IN ONE RANGE, DATES AS TEXT (overseer 20 Dec 2026; live 20 Dec 01:12-01:35Z: back-dated temperature lists
 * read id, area_id, thermometer_id, period_start and taken_at of every row one column per call, the two date columns as
 * real dates, in_full_cols 18-37 s with the save lock held). Every row is still read, now in one range as shown text;
 * each shown date is turned into the same instant the real-date read gives. A row whose answer could turn on the seconds
 * a minute hides has its own dates read exactly; a date text that cannot be read with certainty reads the dates as
 * before (span_date_fallback). Same repeat rules, same messages. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, save, nextRid } = require('./harness');
const fx = require('./fixtures');

const T = 'BLD-area_reading.csv';
const H = fx.AREA_READING_HEADER;
const col = (name) => H.indexOf(name);
const NOW = Date.UTC(2026, 11, 20, 2, 0, 0);   // 20 Dec 2026 02:00 UTC (GMT)
const MIN = 60000, HOUR = 3600000;
const FAST = ['id', 'area_id', 'thermometer_id', 'period_start', 'taken_at'];

/** A Sheet temperature log: `extra` rows first (x.ps / x.at a real date or text; x.psFmt / x.atFmt a number format),
 *  then `n` older rows of another room, typed by hand (whole minutes) and stamped by the script (with seconds). */
function mkEnv(extra, n) {
  const env = standardEnv({ nowMs: NOW, props: { MODE_area_reading: 'direct' } });
  env.addFile('BLD-thermometer.csv', 'id,tenant_id,area_id,label\r\nth-a1,' + fx.TENANT + ',area-t1,A1\r\nth-a2,' + fx.TENANT + ',area-t1,A2\r\n');
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.cfmt = {}; f.maxRows = 4000; delete f.content;
  });
  const f = env.file(T)[0];
  const push = (x) => {
    const r = H.map(() => ''); r[col('id')] = x.id; r[col('tenant_id')] = fx.TENANT; r[col('area_id')] = x.area || 'area-t1';
    r[col('reading_type')] = 'temperature'; r[col('min_c')] = 18; r[col('max_c')] = 21.5; r[6] = 3.5; r[col('precision_dp')] = 1;
    r[col('period_start')] = x.ps === undefined ? '' : x.ps; r[col('taken_at')] = x.at === undefined ? '' : x.at;
    r[col('taken_by')] = 'Hand'; r[col('thermometer_id')] = x.th || '';
    f.sheet.push(r);
    const at = f.sheet.length;
    if (x.psFmt) f.cfmt[at + ':' + (col('period_start') + 1)] = x.psFmt;
    if (x.atFmt) f.cfmt[at + ':' + (col('taken_at') + 1)] = x.atFmt;
  };
  (extra || []).forEach(push);
  for (let i = 0; i < (n || 0); i++) {
    const ps = Date.UTC(2026, 0, 1, 8) + i * 2.5 * HOUR;
    push({ id: 'rdg-old' + i, area: 'area-t2', ps: new Date(ps), at: new Date(ps + 5 * MIN + (i % 7) * 7000) });
  }
  env.ranges.length = 0;
  return env;
}
const fields = (o) => Object.assign({ area_id: 'area-t1', min_c: '18.0', max_c: '21.0', read_method: 'typed' }, o);
function many(env, list) {
  return save(env, { v: 1, request_id: nextRid(), code: env.codes.staff, action: 'add_many',
    items: list.map((o) => ({ request_id: nextRid(), table: 'area_reading', action: 'add', fields: fields(o) })) });
}
function one(env, o) {
  return save(env, { v: 1, request_id: nextRid(), code: env.codes.staff, table: 'area_reading', action: 'add', fields: fields(o) });
}
function spyTimings(env) {
  const got = {}, orig = env.ctx.timing_;
  env.ctx.timing_ = (k, ms) => { got[k] = (got[k] || 0) + ms; return orig(k, ms); };
  return got;
}
// reads of the temperature log that reach past the last rows (SAVE_TAIL_ROWS, 200): every data row
const everyRow = (e) => e.ranges.filter((r) => r[0] === T && r[1] === 2 && r[3] > 200);
const answer = (x) => (x.ok ? { ok: true } : { ok: false, code: x.code, message: x.message, duplicate_of: x.duplicate_of });
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const londonIso = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/London' }).replace(' ', 'T') +
  (new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', timeZoneName: 'short' }).includes('BST') ? '+01:00' : '+00:00');

const SLOT = Date.UTC(2026, 10, 20, 8, 0, 0);   // 20 Nov 2026 08:00 UTC, a month back

test('a back-filled repeat (same room, back-dated slot, same thermometer as an old row) is still refused, same message @regression', () => {
  const e = mkEnv([{ id: 'rdg-slot', th: 'th-a1', ps: new Date(SLOT), at: new Date(SLOT + 10 * MIN + 23000) }], 600);
  const r = many(e, [
    { period_start: iso(SLOT - 86400000), thermometer_id: 'th-a1' },
    { period_start: iso(SLOT), thermometer_id: 'th-a1' },
    { period_start: londonIso(SLOT), thermometer_id: 'th-a1' }
  ]);
  assert.equal(r.ok, true, JSON.stringify(r));
  const it = r.result.items;
  assert.equal(it[0].ok, true, JSON.stringify(it[0]));
  [1, 2].forEach((k) => {
    assert.equal(it[k].code, 'DUPLICATE', JSON.stringify(it[k]));
    assert.equal(it[k].message, 'This looks like the same entry as one already saved (rdg-slot). If that one is wrong, tell the owner.');
    assert.equal(it[k].duplicate_of, 'rdg-slot');
  });
  // another thermometer in the same room, same slot: not a repeat
  assert.equal(many(e, [{ period_start: iso(SLOT), thermometer_id: 'th-a2' }]).result.items[0].ok, true);
});

test('a back-filled new reading is saved once under the last row @regression', () => {
  const e = mkEnv([{ id: 'rdg-slot', th: 'th-a1', ps: new Date(SLOT), at: new Date(SLOT + 10 * MIN) }], 600);
  const before = e.rows(T).length;
  const r = many(e, [{ period_start: iso(SLOT + 6 * HOUR), thermometer_id: 'th-a1' }]);
  assert.equal(r.result.items[0].ok, true, JSON.stringify(r));
  assert.equal(e.rows(T).length, before + 1);
  const last = e.rows(T)[before];
  assert.equal(last[col('area_id')], 'area-t1');
  assert.equal(last[col('period_start')].getTime(), SLOT + 6 * HOUR);
});

test('a back-dated list reads all its checked columns of every row in ONE call (6 items, ~3,000 rows) @regression @live', () => {
  const e = mkEnv([{ id: 'rdg-slot', th: 'th-a1', ps: new Date(SLOT), at: new Date(SLOT + 10 * MIN) }], 3000);
  const tm = spyTimings(e);
  const list = [1, 2, 3, 4, 5, 6].map((d) => ({ period_start: iso(SLOT + d * 86400000), thermometer_id: 'th-a1' }));
  const r = many(e, list);
  assert.equal(r.ok, true, JSON.stringify(r));
  r.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  const every = everyRow(e);
  assert.equal(every.length, 1, 'reads of every row: ' + JSON.stringify(every));
  const first = Math.min(...FAST.map(col)) + 1, last = Math.max(...FAST.map(col)) + 1;
  assert.ok(every[0][2] <= first && every[0][2] + every[0][4] - 1 >= last, 'one range holds every checked column: ' + JSON.stringify(every[0]));
  assert.equal(tm.span_date_fallback, undefined);
  assert.ok('in_span_all' in tm && 'in_full_cols' in tm, JSON.stringify(Object.keys(tm)));
});

/* Every way a date is kept in the live log, with London's clock changes (29 Mar and 25 Oct 2026, 30 Mar and 26 Oct 2025). */
const BST26 = Date.UTC(2026, 2, 29, 1), GMT26 = Date.UTC(2026, 9, 25, 1), BST25 = Date.UTC(2025, 2, 30, 1), GMT25 = Date.UTC(2025, 9, 26, 1);
const FORMS = [
  { id: 'rdg-f01', th: 'th-a1', ps: new Date(SLOT), at: new Date(SLOT + 5 * MIN) },                                     // typed by hand
  { id: 'rdg-f02', th: 'th-a1', ps: new Date(SLOT + 12 * HOUR), at: new Date(SLOT + 12 * HOUR + 4 * MIN + 37000) },      // script stamp, seconds
  { id: 'rdg-f03', ps: new Date(SLOT + 86400000 + 41000), at: new Date(SLOT + 86400000 + 9 * MIN + 999) },               // a slot with seconds
  { id: 'rdg-f04', ps: '2026-11-22T08:00:00+00:00', at: '2026-11-22T08:07:12+00:00' },                                   // ISO text cells
  { id: 'rdg-f05', th: 'th-a2', ps: '2026-07-01T08:00:00+01:00', at: '2026-07-01T07:10:00Z' },
  { id: 'rdg-f06', ps: '2026-06-02T09:30:00.250Z', at: '2026-06-02T09:31:00.000+01:00' },
  { id: 'rdg-f07', ps: new Date(SLOT + 2 * 86400000 + 12000), psFmt: 'yyyy-mm-dd hh:mm:ss', at: new Date(SLOT + 2 * 86400000 + 5 * MIN), atFmt: 'yyyy-mm-dd hh:mm:ss' },
  { id: 'rdg-f08', ps: new Date(BST26 - 30 * MIN), at: new Date(BST26 - 30000) },                                       // GMT 00:30, 00:59:30
  { id: 'rdg-f09', ps: new Date(BST26), at: new Date(BST26 + 30 * MIN) },                                               // BST 02:00, 02:30
  { id: 'rdg-f10', ps: new Date(GMT26 - 30 * MIN), at: new Date(GMT26 - 1000) },                                        // BST 01:30 (shown twice that night)
  { id: 'rdg-f11', ps: new Date(GMT26 + 30 * MIN), at: new Date(GMT26 + 59 * MIN + 59000) },                            // GMT 01:30 (the second 01:30)
  { id: 'rdg-f12', ps: new Date(GMT26 + HOUR), at: new Date(GMT26 + HOUR + 15000) },
  { id: 'rdg-f13', th: 'th-a1', ps: new Date(BST25), at: new Date(GMT25 + 30 * MIN) },
  { id: 'rdg-f14', ps: '2025-11-02 08:00', at: '2025-11-02 08:05' },                                                     // old import kept as text
  { id: 'rdg-f15', ps: '', at: '' },                                                                                     // blank
  { id: 'rdg-f16', ps: new Date(SLOT + 3 * 86400000), at: new Date(NOW - 30 * MIN + 20000) },                           // stamped near the window's edge
  { id: 'rdg-f17', ps: new Date(SLOT + 3 * 86400000), at: new Date(NOW - 30 * MIN - 20000) }
];
const PROBES = [];
FORMS.forEach((x) => {
  const ps = x.ps instanceof Date ? x.ps.getTime() : Date.parse(x.ps);
  if (isNaN(ps)) return;
  [0, 1000, -30000, 59000, -MIN, HOUR].forEach((d) => {
    const at = Math.floor((ps + d) / 1000) * 1000;
    if (NOW - at < 8 * 86400000) return;
    PROBES.push({ period_start: iso(at), thermometer_id: x.th || '' });
    if (d === 0) PROBES.push({ period_start: londonIso(at), thermometer_id: x.th || '' });
  });
});

/** Two logs, the same rows: one read the new way, one the old. Each probe is answered by both; a saved probe's row is
 *  taken off again, so every probe meets the same rows. */
function pair(forms, n) {
  const es = [true, false].map((on) => { const e = mkEnv(forms, n); e.ctx.STORE_SPAN_DATES_ = on; e.ctx.console = { log() {} }; return e; });
  return (probe) => es.map((e) => { const len = e.rows(T).length, a = answer(one(e, probe)); e.rows(T).length = len; return a; });
}

test('every stored date form: the one-range text read gives the same values and the same repeat answers as reading real dates @regression', () => {
  const e = mkEnv(FORMS, 250);
  e.ctx.STORE_SPAN_DATES_ = false;
  const old = e.ctx.store_readTail_(T, 200, FAST);
  e.ctx.STORE_SPAN_DATES_ = true;
  e.ranges.length = 0;
  const tm = spyTimings(e);
  const now = e.ctx.store_readTail_(T, 200, FAST);
  assert.equal(everyRow(e).length, 1, 'the one-range read ran: ' + JSON.stringify(everyRow(e)));
  assert.equal(tm.span_date_fallback, undefined);
  ['id', 'area_id', 'thermometer_id'].forEach((c) => assert.deepEqual(now.full[c], old.full[c], c));
  let same = 0;
  ['period_start', 'taken_at'].forEach((c) => {
    old.full[c].forEach((v, i) => {
      if (now.full[c][i] === v) { same++; return; }
      // a shown minute hides seconds (or which of two 01:30s): the real instant is inside the range kept with it
      const rg = now.fullRange && now.fullRange[c] && now.fullRange[c][i];
      assert.ok(rg && Date.parse(v) >= rg[0] && Date.parse(v) <= rg[1], c + ' row ' + (i + 2) + ': ' + v + ' vs ' + now.full[c][i] + ' ' + JSON.stringify(rg));
    });
  });
  // whole-minute dates, ISO text and blanks come back as exactly the same text
  ['rdg-f01', 'rdg-f04', 'rdg-f05', 'rdg-f06', 'rdg-f08', 'rdg-f09', 'rdg-f12', 'rdg-f13', 'rdg-f15'].forEach((id) => {
    const i = old.full.id.indexOf(id);
    assert.equal(now.full.period_start[i], old.full.period_start[i], id);
  });
  assert.ok(same > 280, 'same values: ' + same);
  // the same answer for every probe: each form's own slot, a second, half a minute, a minute and an hour either side
  assert.ok(PROBES.length > 60, String(PROBES.length));
  const both = pair(FORMS, 250);
  let refused = 0;
  PROBES.forEach((p) => { const [a, b] = both(p); assert.deepEqual(a, b, JSON.stringify(p)); if (!a.ok) refused++; });
  assert.ok(refused > 10 && refused < PROBES.length - 10, 'refused ' + refused + ' of ' + PROBES.length);
  // and a list: the same answers item by item
  const list = PROBES.filter((p, k) => k % 9 === 0).slice(0, 6);
  const run = (on) => { const x = mkEnv(FORMS, 250); x.ctx.STORE_SPAN_DATES_ = on; return Array.from(many(x, list).result.items, answer); };
  assert.deepEqual(run(true), run(false));
});

test('dd/mm/yyyy dates (text or a date cell shown that way): the same answers, by the real-date read @regression', () => {
  const uk = FORMS.concat([
    { id: 'rdg-u1', th: 'th-a1', ps: '20/11/2026 12:00', at: '20/11/2026 12:05' },
    { id: 'rdg-u2', ps: new Date(SLOT + 4 * 86400000), psFmt: 'dd/mm/yyyy hh:mm:ss', at: new Date(SLOT + 4 * 86400000 + MIN), atFmt: 'dd/mm/yyyy hh:mm:ss' }
  ]);
  const both = pair(uk, 250);
  [{ period_start: iso(SLOT + 4 * 86400000), thermometer_id: '' }, { period_start: iso(SLOT), thermometer_id: 'th-a1' },
   { period_start: iso(SLOT + 4 * HOUR), thermometer_id: 'th-a1' }, { period_start: iso(Date.UTC(2026, 0, 20, 12)), thermometer_id: 'th-a1' }]
    .forEach((p) => { const [a, b] = both(p); assert.deepEqual(a, b, JSON.stringify(p)); });
});

test('a date text that cannot be read with certainty reads the dates as before, records span_date_fallback, and a repeat is still refused @regression @live', () => {
  ['01/12/2026 08:00', 'pending', '45231.5'].forEach((odd) => {
    const e = mkEnv([{ id: 'rdg-slot', th: 'th-a1', ps: new Date(SLOT), at: new Date(SLOT + 10 * MIN) },
      { id: 'rdg-odd', area: 'area-t2', ps: odd, at: new Date(SLOT) }], 600);
    const tm = spyTimings(e);
    const r = many(e, [{ period_start: iso(SLOT + 86400000), thermometer_id: 'th-a1' }, { period_start: iso(SLOT), thermometer_id: 'th-a1' }]);
    assert.equal(tm.span_date_fallback, 1, odd + ': ' + JSON.stringify(Object.keys(tm)));
    assert.equal(r.result.items[0].ok, true, JSON.stringify(r.result.items[0]));
    assert.equal(r.result.items[1].code, 'DUPLICATE', JSON.stringify(r.result.items[1]));
    assert.equal(r.result.items[1].duplicate_of, 'rdg-slot');
    // the date columns were read again one call each, as real dates
    const dates = e.ranges.filter((x) => x[0] === T && x[1] === 2 && x[4] === 1 && [col('period_start') + 1, col('taken_at') + 1].includes(x[2]));
    assert.equal(dates.length, 2, JSON.stringify(dates));
  });
});
