'use strict';
/**
 * COMPLIANCE OPENS FASTER (19 Dec 2026). On a year of records a warm Compliance open took 15.9 s at 4x CPU: the Items
 * card read the whole job log twice for every item (12.9 s), and the socialisation needs count built a new London date
 * formatter for every log row of every litter (3.4 s a count). Now the job log is grouped by item once per change of its
 * tables, and one formatter is kept with each stamp worked out once. Output must be exactly what it was: each test here
 * keeps a copy of the old code, runs it beside the new on the same year of invented rows, and compares the two.
 * Invented rows only (ids like sub-test-a, itm-test-1; no names, no Drive ids).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ITEMS_JS = path.join(__dirname, '../../cdhub/items-view.js');
const SOC_JS = path.join(__dirname, '../../cdhub/soc-plan.js');

/* Load a browser/Node module from its source text, with one part of the text swapped for the old code. */
function loadWith(file, from, to, oldText) {
  const src = fs.readFileSync(file, 'utf8');
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a > 0 && b > a, 'the changed part of ' + path.basename(file) + ' is where this test expects it');
  const m = { exports: {} };
  new Function('module', 'self', src.slice(0, a) + oldText + src.slice(b + to.length))(m, undefined);
  return m.exports;
}

/* The Items code before 19 Dec 2026: records() read the job log twice and every other table once, for every item. */
const OLD_RECORDS = `  /** Records for one item, newest first; a corrected record gives way to its correction. Each record's values are its
      check_value answers and its readings rows, as {key, label, value, unit, inr} (inr false = outside the limit). */
  function records(T, id, kindKey) {
    var byType = {}, replaced = {}, vals = {}, rds = {}, rkind = {}, it = { id: id, kind_key: kindKey || '' };
    rows(T, 'BLD-check_type.csv').forEach(function (r) { byType[r.id] = r; });
    rows(T, 'BLD-check_log.csv').forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = true; });
    rows(T, 'BLD-check_value.csv').forEach(function (v) { (vals[v.check_log_id] = vals[v.check_log_id] || []).push(v); });
    rows(T, 'BLD-reading_kinds.csv').forEach(function (k) { rkind[k.id] = k; });
    var rrep = {}; rows(T, 'BLD-readings.csv').forEach(function (r) { if (r.corrects_id) rrep[r.corrects_id] = true; });
    rows(T, 'BLD-readings.csv').forEach(function (r) { if (t(r.check_log_id) && !rrep[r.id]) (rds[r.check_log_id] = rds[r.check_log_id] || []).push(r); });
    return rows(T, 'BLD-check_log.csv').filter(function (l) { return l.item_id === id && !replaced[l.id] && byType[l.check_type_id]; })
`;
const oldItems = () => loadWith(ITEMS_JS, '  /* 19 Dec 2026 (Compliance open): the job log', "    return (X.byItem[id] || []).filter(function (l) { return l.item_id === id && !replaced[l.id] && byType[l.check_type_id]; })\n", OLD_RECORDS);

/* The socialisation London day before 19 Dec 2026: a new formatter for every stamp. */
const OLD_LONDON_DAY = `  function londonDay(v) {
    var s = str(v);
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(s) && s.length === 10) return s;
    var t = Date.parse(s);
    if (isNaN(t)) return ymd(s);
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(t));
`;
const oldSoc = () => loadWith(SOC_JS, '  /* 19 Dec 2026 (Compliance open): one London', ".formatToParts(new Date(t));\n", OLD_LONDON_DAY);

/* ---- a year of invented records ---- */
const ON = '2026-12-19';
function rnd(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function dayBack(n) { return new Date(Date.UTC(2026, 11, 19) - n * 864e5).toISOString().slice(0, 10); }
function stamp(n, h) { return dayBack(n) + 'T' + String(h).padStart(2, '0') + ':' + String((n * 7) % 60).padStart(2, '0') + ':00Z'; }

function itemYear(nItems, nLogs) {
  const r = rnd(7), kinds = ['appliance_class_1', 'extinguisher_co2', 'smoke_alarm', 'thermometer'];
  const T = {
    'BLD-item_kinds.csv': kinds.map((k, i) => ({ kind_key: k, label: 'Kind ' + i })),
    'BLD-check_type.csv': [
      { id: 'cty-test-1', type_key: 'pat_test', label: 'PAT', target: 'item', item_kind: 'appliance_class_1', every_days: '365', effective_from: '2025-01-01', sop: 'Electrical safety' },
      { id: 'cty-test-2', type_key: 'ext_service', label: 'Service', target: 'item', item_kind: 'extinguisher_co2', every_days: '365', due_soon_days: '30', effective_from: '2025-01-01' },
      { id: 'cty-test-3', type_key: 'alarm_test', label: 'Alarm test', target: 'item', item_kind: 'smoke_alarm', every_days: '30', effective_from: '2025-01-01' },
      { id: 'cty-test-4', type_key: 'thermo_check', label: 'Check', target: 'item', item_kind: 'thermometer', every_days: '90', effective_from: '2025-01-01' },
      { id: 'cty-test-5', type_key: 'bowls', label: 'Bowls', target: 'none', every_days: '1', effective_from: '2025-01-01' },
      { id: 'cty-test-6', type_key: 'walk', label: 'Walk', target: 'dog', every_days: '1', effective_from: '2025-01-01' }
    ],
    'BLD-check_field.csv': [{ type_key: 'pat_test', field_key: 'visual', label: 'Visual', kind: 'choice', choices: 'Pass|Fail', effective_from: '2025-01-01' }],
    'BLD-reading_kinds.csv': [{ id: 'rkd-test-1', kind_key: 'earth_bond', label: 'Earth bond', unit_id: 'ohm' }, { id: 'rkd-test-2', kind_key: 'insulation', label: 'Insulation', unit_id: 'Mohm' }],
    'BLD-reading_limits.csv': [{ kind_id: 'rkd-test-1', scope_table: '', scope_id: '', high: '0.1', from_date: '2025-01-01' }, { kind_id: 'rkd-test-2', scope_table: '', scope_id: '', low: '1', from_date: '2025-01-01' }],
    'BLD-breeding_rule.csv': [{ rule_key: 'items.due_soon_days', value: '14', effective_from: '2025-01-01' }],
    'BLD-area.csv': [{ id: 'area-test-a', code: 'Room A' }, { id: 'area-test-b', code: 'Room B' }],
    'BLD-items.csv': [], 'BLD-links.csv': [], 'BLD-files.csv': [], 'BLD-requirement.csv': [],
    'BLD-check_log.csv': [], 'BLD-check_value.csv': [], 'BLD-readings.csv': []
  };
  for (let i = 0; i < nItems; i++) {
    T['BLD-items.csv'].push({ id: 'itm-test-' + i, item_no: 'T' + (100 + i), name: 'Test item ' + i, kind_key: kinds[i % 4], expires_on: i % 9 ? '' : dayBack(-40 + i % 80), created_at: stamp(400, 9) });
    T['BLD-links.csv'].push({ id: 'lnk-test-' + i, from_table: 'items', from_id: 'itm-test-' + i, role: 'placed_in', to_table: 'area', to_id: i % 2 ? 'area-test-a' : 'area-test-b', from_date: dayBack(400) });
    if (i % 23 === 0) T['BLD-requirement.csv'].push({ id: 'req-test-' + i, target_table: 'items', target_id: 'itm-test-' + i, need_type: 'item.in_use', from_date: dayBack(400), to_date: dayBack(10) });
  }
  T['BLD-items.csv'].push({ id: 'itm-test-c', item_no: 'T100', name: 'Test item 0 renamed', kind_key: kinds[0], corrects_id: 'itm-test-0', created_at: stamp(300, 9) });
  let n = 0;
  const log = (row) => { row.id = 'clg-test-' + (n++); T['BLD-check_log.csv'].push(row); return row; };
  while (n < nLogs) {
    const back = Math.floor(r() * 365), x = r();
    if (x < 0.06) {   // a test on an item, with answers and readings
      const i = Math.floor(r() * nItems), ty = 'cty-test-' + (1 + i % 4);
      const l = log({ check_type_id: ty, item_id: 'itm-test-' + i, outcome: r() < 0.3 ? 'fail' : 'ok', happened_at: stamp(back, 10), taken_by: 'Staff ' + (i % 3), note: r() < 0.2 ? 'note ' + n : '', photo: r() < 0.05 ? 'https://example.invalid/p' + n + '.jpg' : '' });
      if (ty === 'cty-test-1') {
        T['BLD-check_value.csv'].push({ check_log_id: l.id, field_key: 'visual', value: r() < 0.9 ? 'Pass' : 'Fail' });
        T['BLD-readings.csv'].push({ id: 'rdg-test-' + n, kind_id: 'rkd-test-1', item_id: l.item_id, check_log_id: l.id, value: (r() * 0.2).toFixed(2), unit_id: 'ohm' });
        T['BLD-readings.csv'].push({ id: 'rdg-test-i' + n, kind_id: 'rkd-test-2', item_id: l.item_id, check_log_id: l.id, value: (r() * 5).toFixed(1), in_range: r() < 0.5 ? '' : 'true' });
        if (r() < 0.1) T['BLD-readings.csv'].push({ id: 'rdg-test-c' + n, kind_id: 'rkd-test-1', item_id: l.item_id, check_log_id: l.id, value: '0.05', corrects_id: 'rdg-test-' + n });
      }
      if (r() < 0.08) log({ check_type_id: ty, item_id: l.item_id, outcome: 'ok', happened_at: l.happened_at, corrects_id: l.id, note: 'corrected' });
    } else {   // the daily jobs that fill a year of the log
      log({ check_type_id: x < 0.5 ? 'cty-test-5' : 'cty-test-6', subject_id: x < 0.5 ? '' : 'sub-test-' + 'abcdefgh'[Math.floor(r() * 8)], outcome: 'ok', happened_at: stamp(back, 8 + Math.floor(r() * 10)), taken_by: 'Staff 1' });
    }
  }
  return T;
}

const html = (T, V) => V.complianceHtml({ T, esc: (x) => String(x), dmy: (x) => x }, null, ON);

test('Items on a year of records: every item record, status, list, Compliance fold and test history match the old code exactly', () => {
  const T = itemYear(300, 20000), Old = oldItems(), New = require(ITEMS_JS);
  assert.ok(T['BLD-check_log.csv'].length >= 20000);
  for (const it of New.current(T)) assert.deepEqual(New.records(T, it.id, it.kind_key), Old.records(T, it.id, it.kind_key), it.id);
  assert.deepEqual(New.records(T, 'itm-test-none', ''), Old.records(T, 'itm-test-none', ''));
  assert.deepEqual(New.records(T, '', ''), Old.records(T, '', ''));
  assert.deepEqual(New.list(T, ON), Old.list(T, ON));
  assert.equal(html(T, New), html(T, Old));
  assert.equal(New.history(T, ON), Old.history(T, ON));
  assert.equal(New.csv(T, ON), Old.csv(T, ON));
  // a new test saved (rows added to the same lists) and a fresh read (new lists): both seen at once, as before
  T['BLD-check_log.csv'].push({ id: 'clg-test-new', check_type_id: 'cty-test-1', item_id: 'itm-test-4', outcome: 'fail', happened_at: stamp(0, 9) });
  T['BLD-readings.csv'].push({ id: 'rdg-test-new', kind_id: 'rkd-test-1', item_id: 'itm-test-4', check_log_id: 'clg-test-new', value: '0.5' });
  assert.deepEqual(New.records(T, 'itm-test-4', 'appliance_class_1'), Old.records(T, 'itm-test-4', 'appliance_class_1'));
  assert.equal(New.records(T, 'itm-test-4', 'appliance_class_1')[0].id, 'clg-test-new');
  const T2 = Object.assign({}, T, { 'BLD-check_log.csv': T['BLD-check_log.csv'].slice(0, 1000), 'BLD-readings.csv': undefined, 'BLD-check_value.csv': [] });
  assert.deepEqual(New.list(T2, ON), Old.list(T2, ON));
  assert.equal(html(T2, New), html(T2, Old));
});

function counted(rowsIn, n) {
  const a = rowsIn.slice();
  for (const m of ['forEach', 'filter', 'map', 'some', 'every', 'reduce', 'find', 'indexOf']) {
    const f = Array.prototype[m];
    Object.defineProperty(a, m, { value: function () { n.reads++; return f.apply(this, arguments); } });
  }
  return a;
}

test('Items reads the job log a bounded number of times, not once or twice per item @regression', () => {
  const reads = (nItems, without) => {
    const T = itemYear(nItems, 3000), n = { reads: 0 };
    (without || []).forEach((f) => { delete T[f]; });
    T['BLD-check_log.csv'] = counted(T['BLD-check_log.csv'], n);
    const New = require(ITEMS_JS);
    html(T, New);
    New.list(T, ON);
    return n.reads;
  };
  const few = reads(20), many = reads(300);
  assert.ok(many <= 2, 'job log read ' + many + ' times for 300 items');
  assert.equal(many, few, 'the same number of reads for 20 items and 300 items');
  const bare = reads(300, ['BLD-readings.csv', 'BLD-reading_kinds.csv', 'BLD-check_value.csv']);
  assert.ok(bare <= 2, 'job log read ' + bare + ' times for 300 items when the readings tables are missing');
});

/* ---- socialisation on a year of records ---- */
function socYear() {
  const r = rnd(11);
  const types = [
    { id: 'cty-test-soc', type_key: 'socialisation', label: 'Socialisation', active: 'true', effective_from: '2020-01-01' },
    { id: 'cty-test-enr', type_key: 'enrichment', label: 'Enrichment', active: 'true', effective_from: '2020-01-01' },
    { id: 'cty-test-ex', type_key: 'exercise_all', label: 'Exercise and play', active: 'true', effective_from: '2020-01-01' },
    { id: 'cty-test-toy', type_key: 'toys', label: 'Toys', active: 'true', effective_from: '2020-01-01' },
    { id: 'cty-test-bowl', type_key: 'bowls', label: 'Bowls', active: 'true', effective_from: '2020-01-01' }
  ];
  const litters = [
    { id: 'lit-test-a', name: 'Litter A', dob: '2026-10-01' },
    { id: 'lit-test-b', name: 'Litter B', dob: '2026-11-10' },
    { id: 'lit-test-c', name: 'Litter C', dob: '2026-08-20' },
    { id: 'lit-test-d', name: '' }
  ];
  const dogs = [];
  litters.forEach((l, j) => { for (let i = 0; i < 5; i++) dogs.push({ id: 'sub-test-' + 'abcd'[j] + i, name: 'Pup ' + j + i, litter_id: l.id, dob: l.dob || '' }); });
  const S = require(SOC_JS), goals = ['SG1', 'SG2', 'SG3', 'SG4', 'SG5', 'SG6', 'SG7', 'SG8', 'EG2'], logs = [];
  for (let n = 0; n < 20000; n++) {
    const back = Math.floor(r() * 365), x = r(), hour = Math.floor(r() * 24);
    const at = x < 0.02 ? dayBack(back) : (x < 0.03 ? 'not a date' : stamp(back, hour).replace('Z', r() < 0.5 ? 'Z' : '+01:00'));
    if (x < 0.15) {
      const p = dogs[Math.floor(r() * dogs.length)], g = goals.filter(() => r() < 0.2);
      logs.push({ id: 'clg-test-' + n, check_type_id: 'cty-test-soc', subject_id: p.id, item: S.MARK + 'Visitors', outcome: 'ok', note: S.encodeNote(g, r() < 0.3 ? 'calm' : '', r() < 0.2 ? 'confident' : ''), happened_at: at, taken_at: r() < 0.3 ? stamp(back, 12) : '' });
    } else if (x < 0.2) logs.push({ id: 'clg-test-' + n, check_type_id: 'cty-test-soc', litter_id: litters[Math.floor(r() * 3)].id, outcome: 'ok', note: S.encodeNote(goals.filter(() => r() < 0.3), '', ''), happened_at: at });
    else if (x < 0.21) logs.push({ id: 'clg-test-' + n, outcome: 'note', note_for_id: 'clg-test-' + Math.max(0, n - 7), note: 'SG4 | later note', happened_at: at });
    else if (x < 0.5) logs.push({ id: 'clg-test-' + n, check_type_id: r() < 0.5 ? 'cty-test-ex' : 'cty-test-toy', outcome: 'ok', happened_at: r() < 0.1 ? '' : at, taken_at: stamp(back, 18) });
    else logs.push({ id: 'clg-test-' + n, check_type_id: 'cty-test-bowl', subject_id: 'sub-test-a0', outcome: 'ok', happened_at: at });
  }
  logs.push({ id: 'clg-test-fix', check_type_id: 'cty-test-soc', litter_id: 'lit-test-a', outcome: 'ok', corrects_id: 'clg-test-3', happened_at: stamp(30, 9) });
  return { today: ON, litters, dogs, pups: dogs, types, logs, rules: [], files: [], links: [] };
}

test('socialisation on a year of records: needs lines, the pack and the export match the old code exactly', () => {
  const ctx = socYear(), Old = oldSoc(), New = require(SOC_JS);
  const newLines = New.homeLines(ctx);
  assert.ok(newLines.length > 0, 'the year has overdue goals to count');
  assert.deepEqual(newLines, Old.homeLines(ctx));
  assert.deepEqual(New.homeLines(ctx), newLines, 'a second count (remembered days) is the same');
  for (const l of ctx.litters) {
    const pups = ctx.dogs.filter((d) => d.litter_id === l.id);
    if (l.id === 'lit-test-a' || l.id === 'lit-test-d') assert.deepEqual(New.packModel(l, pups, ctx), Old.packModel(l, pups, ctx), l.id);
  }
  assert.equal(New.exportCsv(ctx), Old.exportCsv(ctx));
});

test('socialisation needs count builds at most one London date formatter, not one per log row per litter @regression', () => {
  const ctx = socYear(), New = require(SOC_JS), Real = Intl.DateTimeFormat;
  let made = 0;
  Intl.DateTimeFormat = function (...a) { made++; return new Real(...a); };
  Intl.DateTimeFormat.prototype = Real.prototype;
  try {
    New.homeLines(ctx);
    New.homeLines(ctx);
  } finally { Intl.DateTimeFormat = Real; }
  assert.ok(made <= 1, made + ' formatters built for ' + ctx.logs.length + ' log rows');
});
