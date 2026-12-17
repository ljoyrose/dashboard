// Yearly print speed (SPEED's profile via the overseer, 17 Dec 2026): the check records are read once per build, not once per
// job type and month, and a month's grid looks up each day's records instead of filtering the whole month for every box.
// Yearly print is a Steward hold: the print, the CSV and the on-screen gap list stay byte-identical, pinned below by hash
// (taken on main before this change). Invented data only.
// Run: node --test tests/yearly-print-speed.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Y = require('../cdhub/yearly-print.js');
const Meds = require('../cdhub/meds-register.js');

const TODAY = '2026-12-17';
const h = (s) => crypto.createHash('sha256').update(s).digest('hex');

// a site with 60 dogs, 15 rooms and 22 daily jobs, about 90% done over 90 days (seeded, so the same every run)
function site(scale) {
  const dogs = [], areas = [], types = [], logs = [];
  for (let i = 0; i < 15; i++) areas.push({ id: 'a' + i, name: 'Room ' + i, onSite: true, room: true });
  for (let i = 0; i < 60 * scale; i++) dogs.push({ id: 'd' + i, name: 'Dog ' + i, dob: '2022-01-01', area_id: 'a' + (i % 15), onSite: true });
  const add = (n, target) => { for (let i = 0; i < n; i++) types.push({ id: 'ct-' + target + i, type_key: target + '_job_' + i, label: target + ' job ' + i, target, every_days: '1', effective_from: '2026-01-01' }); };
  add(10, 'dog'); add(8, 'area'); add(4, 'none');
  let seq = 0, s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const start = Date.parse('2026-09-18T00:00:00Z');
  for (let d = 0; d < 90; d++) {
    const iso = new Date(start + d * 864e5).toISOString().slice(0, 10);
    types.forEach((t) => {
      const subs = t.target === 'dog' ? dogs.map((x) => ['subject_id', x.id]) : t.target === 'area' ? areas.map((x) => ['area_id', x.id]) : [['', '']];
      subs.forEach(([k, v]) => {
        if (rnd() >= 0.9) return;
        const r = { id: 'clg-' + (seq++), check_type_id: t.id, outcome: rnd() < 0.05 ? 'concern' : 'ok', happened_at: iso + 'T09:' + String(seq % 60).padStart(2, '0') + ':00Z', taken_by: 'Sample Staff', subject_id: '', area_id: '', note: seq % 7 ? '' : 'sample note' };
        if (k) r[k] = v;
        logs.push(r);
        if (seq % 97 === 0) logs.push(Object.assign({}, r, { id: 'clg-' + (seq++), corrects_id: r.id, outcome: 'ok' }));   // a correction
      });
    });
  }
  const tables = {
    'BLD-microchip.csv': [{ id: 'mc-1', subject_id: 'd1', chip_number: '900000000000001' }, { id: 'mc-2', subject_id: 'd2', chip_number: '900000000000002', registered_on: '2026-10-04' }],
    'BLD-weight.csv': [{ id: 'w1', subject_id: 'd1', performed_on: '2026-11-05', weight_kg: '12.5', unit: 'kg' }]
  };
  return { today: TODAY, kennel: 'Sample Kennel', printed: '17 Dec 2026', types, logs, dogs, areas, tables, requirements: [],
    dogName: (id) => (dogs.find((d) => d.id === id) || {}).name || '', areaName: (id) => (areas.find((a) => a.id === id) || {}).name || '',
    meds: (ym) => ({ columns: Meds.COLUMNS, lines: ym !== '2026-11' ? [] : Meds.build([{ id: 'dsp1', subject_id: 'd1', given_on: '2026-11-08', product: 'Med C', dose_volume: '1 tablet', given_by: 'Sample Staff' }], { month: ym, dog: () => ({ name: 'Dog 1', chip: '' }) }), cell: (l, k) => Meds.cell(l, k) }) };
}
const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];

test('yearly print, CSV, gap list and missed days are byte-identical to before (Steward hold) @regression', () => {
  const c = site(1), ids = Y.catalogue(c).map((s) => s.id);
  const year = { period: 'year', year: 2026, ids: ids, today: TODAY }, month = { period: 'month', year: 2026, month: 10, ids: ids, today: TODAY };
  const by = Y.build(year, c), bm = Y.build(month, site(1));
  assert.ok(by.pages.length > 20);   // a real pack: grids for every job and month, lists, medicines
  const got = {
    yearHtml: h(by.html), monthHtml: h(bm.html), csv: h(Y.toCsv(year, site(1))), gaps: h(Y.gapsHtml(by.gaps)),
    missed: h(JSON.stringify(MONTHS.map((ym) => Y.missedFor(site(1), ym, TODAY))))
  };
  assert.deepEqual(got, PINS);
});

test('missed days over 90 days read the check records once, not once per job and month @regression', () => {
  const c = site(1); let reads = 0;
  const counted = c.logs.slice(); counted.forEach = function () { reads++; return Array.prototype.forEach.apply(this, arguments); };
  c.logs = counted;
  MONTHS.forEach((ym) => Y.missedFor(c, ym, TODAY));
  assert.ok(reads <= MONTHS.length, 'the records were read ' + reads + ' times for ' + MONTHS.length + ' months');
});

// The time is logged, never asserted (the overseer: a slow CI runner would make a time budget flaky); the read count above
// is the guard. For the record: about 3,200 ms on main, about 500 ms with this change, on a fast machine.
test('missed days over 90 days for 22 daily jobs and 58,000 records: the time, logged only', (t) => {
  const c = site(1);
  const t0 = process.hrtime.bigint();
  MONTHS.forEach((ym) => Y.missedFor(c, ym, TODAY));
  t.diagnostic('missedFor, 4 months: ' + (Number(process.hrtime.bigint() - t0) / 1e6).toFixed(0) + ' ms');
});

const PINS = {
  yearHtml: '9ed3ef4cde07056c9c45c5d4dd4e41d989d91eeb250dee126d15047bdc4e334b',
  monthHtml: '4ba57ac56af54456368b5fe4e86d417c2ab7c43993fd30a79424870c6dfa67d5',
  csv: '5a67af438f3be7107c21d2c8c5ffec4eb96ca747b4a338fb877fc5b6759220a2',
  gaps: '57c13da3ded8fc0591b05e08d67307c54184e39c965dfdaff0cd9ca9b070357f',
  missed: 'cc8369dc2a3004454eeadb1a1731cda5ed05c55503ff26d30c2666934829cf62'
};
