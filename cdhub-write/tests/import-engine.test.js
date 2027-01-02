'use strict';
/** Import and export engine (cdhub/import-engine.js): templates and checks driven by import-specs.json. TEST ids only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const E = require(path.join(__dirname, '..', '..', 'cdhub', 'import-engine.js'));
const S = require(path.join(__dirname, '..', '..', 'cdhub', 'import-specs.json'));

const TODAY = '2026-12-07';
const lookup = (rows) => (id, name) => {
  const hit = rows.find((r) => (id && r.id === id) || (!id && name && r.name.toLowerCase() === String(name).toLowerCase()));
  return hit ? { hit } : {};
};
const CTX = {
  today: TODAY,
  find: {
    check_type: lookup([{ id: 'TEST-ct-1', name: 'Test job' }]),
    area: lookup([{ id: 'TEST-area-1', name: 'Test room' }]),
    items: lookup([{ id: 'TEST-item-1', name: 'Test item' }]),
    subject: lookup([]), litter: lookup([]), check_log_item: lookup([])
  }
};
// the plain template (no example row), so the line numbers below stay the spreadsheet's; the example row has its own test
const fill = (key, lines) => E.template(S, key).base + lines.join('\r\n') + '\r\n';

test('every table in the specs is classified on purpose; the import list is pinned', () => {
  const all = [].concat(E.CLASS.IMPORT, E.CLASS.IMPORT_PENDING, E.CLASS.HOLD, E.CLASS.NEVER);
  assert.equal(new Set(all).size, all.length, 'a table is in one class only');
  const loose = Object.keys(S.tables).filter((k) => !all.includes(k));
  assert.deepEqual(loose, [], 'new table(s): classify as IMPORT, HOLD or NEVER in import-engine.js');
  assert.deepEqual(E.kinds(S), ['check_log', 'items', 'item_kinds',
    'diet', 'dispense', 'med_batch', 'med_course', 'prescription', 'feed_products', 'feeding_plans', 'feeding_plan_lines',
    'area_reading', 'readings', 'sensor_reading', 'area_access', 'occupancy', 'occupancy_check', 'fit_to_breed',
    'inspection', 'finding', 'person', 'household', 'household_member', 'subject_owner', 'sale', 'occupancy_out']);
  assert.deepEqual(E.CLASS.HOLD, []);   // sales and moves off site imported since 7 Dec 2026 (owner); each waits for approval
  for (const k of E.CLASS.IMPORT_PENDING) assert.ok(S.tables[k].pending && S.tables[k].add.includes('OWNER'), k + ' waits for approval');
  for (const k of E.CLASS.HOLD) assert.ok(S.tables[k].pending, k + ' waits for approval');
  for (const k of E.CLASS.IMPORT) assert.ok(!S.tables[k].pending && S.tables[k].add.includes('OWNER'), k);
});

test('a NEVER table gets no template and no check', () => {
  for (const k of E.CLASS.NEVER) {
    assert.equal(E.template(S, k), null, k);
    assert.match(E.check(S, k, 'a,b\r\n1,2\r\n', CTX).error, /Not a record type that can be imported/, k);
  }
});

test('every importable table has a template: rule line, then headings', () => {
  for (const key of E.kinds(S)) {
    const t = E.template(S, key);
    const rows = E.csvRows(t.text);
    // the download has one EXAMPLE row; the plain base has none
    assert.equal(rows.length, 3, key);
    assert.match(rows[2][0], /^EXAMPLE\b/, key);
    assert.equal(E.csvRows(t.base).length, 2, key);
    assert.match(rows[0][0], new RegExp('^' + key + ': one row per record'));
    assert.deepEqual(rows[1], E.headings(S.tables[key]), key);
    assert.ok(!rows[1].includes('corrects_id') && !rows[1].includes('id') && !rows[1].includes('tenant_id'), key);
  }
  assert.equal(E.template(S, 'no_such_table'), null);
});

test('a ref field gets a name column beside its id, unless a field already has that name', () => {
  const h = E.headings(S.tables.check_log);
  assert.ok(h.indexOf('area') === h.indexOf('area_id') - 1);
  assert.equal(h.filter((x) => x === 'item').length, 1, 'item is a field of its own: no second item column');
  assert.ok(!h.includes('how_recorded'), 'filled in as import');
});

test('an empty template checks to no rows and no error', () => {
  const p = E.check(S, 'check_log', E.template(S, 'check_log').text, CTX);
  assert.equal(p.error, undefined);
  assert.equal(p.rows.length, 0);
});

test('a file without the headings is refused with the reason', () => {
  const p = E.check(S, 'check_log', 'a,b,c\r\n1,2,3\r\n', CTX);
  assert.match(p.error, /heading row was not found/);
});

test('detect names the record type from the heading row, including a title line and a per-job template', () => {
  assert.equal(E.detect(S, E.template(S, 'items').text).key, 'items');
  assert.equal(E.detect(S, E.template(S, 'dispense').text).key, 'dispense');
  assert.equal(E.detect(S, E.template(S, 'check_log', { title: 'Job: Test', fixed: { check_type_id: 'TEST-ct-1' }, drop: ['subject_id'] }).text).key, 'check_log');
  assert.equal(E.detect(S, 'a,b,c\r\n1,2,3\r\n').key, '');
  assert.equal(E.detect(S, 'date,room,thermometer,slot,min,max\r\n').key, '');
});

test('rows are sorted: ready, already on file, not filled in, problems with reasons', () => {
  const h = E.headings(S.tables.check_log);
  const row = (o) => h.map((c) => o[c] || '').join(',');
  const text = fill('check_log', [
    row({ check_type: 'Test job', area: 'Test room', outcome: 'ok', happened_at: '17/11/2026' }),
    row({ check_type_id: 'TEST-ct-1', area_id: 'TEST-area-1', outcome: 'ok', happened_at: '2026-11-18' }),
    row({}),
    row({ litter_id: '', subject: ' ' }),
    row({ check_type: 'Test job', outcome: 'fine', happened_at: '2026-11-19' }),
    row({ check_type: 'Nope', outcome: 'ok', happened_at: '2026-11-19' }),
    row({ check_type: 'Test job', outcome: 'ok', happened_at: '31/02/2026' }),
    row({ check_type: 'Test job', outcome: 'ok', happened_at: '2027-01-01' }),
    row({ check_type: 'Test job', outcome: 'ok', note: '=SUM(A1)', happened_at: '2026-11-20' }),
    row({ check_type: 'Test job', area: 'Test room', outcome: 'ok', happened_at: '2026-11-17' }),
    row({ outcome: 'ok' })
  ]);
  const p = E.check(S, 'check_log', text, Object.assign({}, CTX, {
    existing: [{ check_type_id: 'TEST-ct-1', area_id: 'TEST-area-1', outcome: 'ok', happened_at: '2026-11-18T09:00:00Z' }]
  }));
  const s = p.rows.map((x) => x.state + (x.why ? ':' + x.why : ''));
  assert.equal(p.rows[0].line, 3);
  assert.deepEqual(p.rows[0].fields, { check_type_id: 'TEST-ct-1', area_id: 'TEST-area-1', outcome: 'ok', happened_at: '2026-11-17T12:00:00Z', how_recorded: 'import', confirm_unusual: 'yes' });
  assert.equal(s[0], 'ready');
  assert.equal(s[1], 'have:already on file');
  assert.match(s[2], /^bad:outcome: not one of/);
  assert.equal(p.rows[2].line, 7, 'empty lines are skipped but still counted, so the row number is the spreadsheet line');
  assert.equal(s[3], 'bad:check_type not found: Nope');
  assert.match(s[4], /^bad:happened_at: date not understood/);
  assert.equal(s[5], 'bad:happened_at: a future date');
  assert.match(s[6], /^bad:note: starts with =/);
  assert.equal(s[7], 'bad:repeated in this file (row 3)');
  assert.equal(s[8], 'bad:needed: check_type');
  assert.deepEqual(E.counts(p), { ready: 1, have: 1, blank: 0, bad: 7, held: 0 });
});

test('the id wins over the name; a bad id is not looked up', () => {
  const h = E.headings(S.tables.check_log);
  const row = (o) => h.map((c) => o[c] || '').join(',');
  const p = E.check(S, 'check_log', fill('check_log', [
    row({ check_type: 'Something else', check_type_id: 'TEST-ct-1', outcome: 'ok', happened_at: '2026-11-17' }),
    row({ check_type_id: '=bad', outcome: 'ok', happened_at: '2026-11-17' })
  ]), CTX);
  assert.equal(p.rows[0].state, 'ready');
  assert.equal(p.rows[1].why, 'check_type_id: not a valid id');
});

test('item rows: item_id by id or by name, like any other ref', () => {
  const h = E.headings(S.tables.check_log);
  const row = (o) => h.map((c) => o[c] || '').join(',');
  const p = E.check(S, 'check_log', fill('check_log', [
    row({ check_type_id: 'TEST-ct-1', item_id: 'TEST-item-1', outcome: 'ok', happened_at: '2026-11-17' }),
    row({ check_type_id: 'TEST-ct-1', item_id: 'TEST-item-9', outcome: 'ok', happened_at: '2026-11-18' })
  ]), CTX);
  assert.equal(p.rows[0].fields.item_id, 'TEST-item-1');
  assert.equal(p.rows[1].why, 'item_id not found: TEST-item-9');
});

test('type rules match the save script', () => {
  const t = { input: { n: { type: 'number' }, c: { type: 'count' }, b: { type: 'bool' }, tp: { type: 'temp' }, x: { type: 'text', max: 5 } }, dupKey: ['id'] };
  const spec = { tables: { readings: t } };   // any IMPORT key: the fields are made up
  const go = (o) => E.check(spec, 'readings', 'n,c,b,tp,x\r\n' + ['n', 'c', 'b', 'tp', 'x'].map((k) => o[k] || '').join(',') + '\r\n', { today: TODAY }).rows[0];
  assert.deepEqual(go({ n: '21.4', c: '007', b: 'Yes', tp: '21', x: 'abc' }).fields, { n: '21.4', c: '7', b: 'true', tp: '21.0', x: 'abc' });
  assert.match(go({ c: '1000' }).why, /^c: a whole number/);
  assert.match(go({ b: 'maybe' }).why, /^b: yes or no/);
  assert.match(go({ tp: '21.45' }).why, /^tp: degrees C/);
  assert.match(go({ tp: '75' }).why, /^tp: outside -30 to 60/);
  assert.match(go({ x: 'abcdef' }).why, /^x: too long/);
  assert.match(go({ n: '1e3' }).why, /^n: a number/);
});

test('dates: 17/11/2026, 17.11.26 and 2026-11-17 are the same day; impossible days are refused', () => {
  assert.equal(E.isoOf('17/11/2026'), '2026-11-17');
  assert.equal(E.isoOf('17.11.26'), '2026-11-17');
  assert.equal(E.isoOf('2026-11-17'), '2026-11-17');
  assert.equal(E.isoOf('29/02/2026'), '');
  assert.equal(E.isoOf('11/17/2026'), '');
});

test('a table that waits for approval but is not classed to import that way is never imported: every row is held, with the reason', () => {
  const key = 'items', S2 = JSON.parse(JSON.stringify(S)); S2.tables[key].pending = true;
  const h = E.headings(S2.tables[key]);
  const p = E.check(S2, key, E.template(S2, key).text + h.map(() => 'x').join(',') + '\r\n', CTX);
  assert.match(p.error, /wait for approval.*Nothing was saved/);
  assert.equal(p.rows.filter((x) => x.state === 'ready').length, 0);
});

test('a table whose switch is off: checked, but nothing will be saved, and it says so', () => {
  const h = E.headings(S.tables.item_kinds);
  const row = h.map((c) => (c === 'kind_key' ? 'test_kind' : c === 'label' ? 'Test kind' : '')).join(',');
  const on = E.check(S, 'item_kinds', fill('item_kinds', [row]), Object.assign({}, CTX, { isOn: () => true }));
  assert.equal(on.rows[0].state, 'ready', on.rows[0].why);
  const off = E.check(S, 'item_kinds', fill('item_kinds', [row]), Object.assign({}, CTX, { isOn: (k) => k !== 'item_kinds' }));
  assert.equal(off.off, 'Not switched on yet: nothing will be saved.');
  assert.deepEqual([off.rows[0].state, off.rows[0].why], ['held', 'not switched on yet']);
});

test('quoted cells, commas, line breaks inside quotes and a byte order mark read correctly', () => {
  assert.deepEqual(E.csvRows('﻿a,"b,1","c ""q"""\r\n,,\r\n"x\ny",z'), [['a', 'b,1', 'c "q"'], ['', '', ''], ['x\ny', 'z']]);
});

test('too many rows is refused before any row is checked', () => {
  const h = E.headings(S.tables.item_kinds).join(',');
  const p = E.check(S, 'item_kinds', h + '\r\n' + 'a,b\r\n'.repeat(E.MAX_ROWS + 1), CTX);
  assert.match(p.error, /Too many rows/);
});

const PEOPLE = { person: lookup([{ id: 'TEST-per-a', name: 'TEST person A' }]), household: lookup([{ id: 'TEST-hh-1', name: 'TEST household' }]) };
const PCTX = Object.assign({}, CTX, { find: Object.assign({}, CTX.find, PEOPLE) });
const rowOf = (key, o) => E.headings(S.tables[key]).map((c) => o[c] || '').join(',');

test('people: ready rows are marked to wait for approval, and the check says how many', () => {
  const p = E.check(S, 'person', fill('person', [rowOf('person', { full_name: 'TEST person A' }), rowOf('person', { full_name: 'TEST person B', known_as: 'B' })]), PCTX);
  assert.equal(p.error, undefined);
  assert.deepEqual(p.rows.map((x) => [x.state, x.pending]), [['ready', true], ['ready', true]]);
  assert.equal(p.note, '2 rows will wait for your approval.');
  const one = E.check(S, 'person', fill('person', [rowOf('person', { full_name: 'TEST person A' })]), PCTX);
  assert.equal(one.note, '1 row will wait for your approval.');
});

test('households and owners match approved people only; anything else says approve the people first', () => {
  const ok = E.check(S, 'household', fill('household', [rowOf('household', { name: 'TEST household', primary_person: 'TEST person A', stage: 'enquiry' })]), PCTX);
  assert.equal(ok.rows[0].state, 'ready', ok.rows[0].why);
  assert.equal(ok.rows[0].fields.primary_person_id, 'TEST-per-a');
  const notYet = E.check(S, 'household_member', fill('household_member', [rowOf('household_member', { household: 'TEST household', person: 'TEST person B' })]), PCTX);
  assert.equal(notYet.rows[0].why, 'person not found among approved records: approve the people first: TEST person B');
  const noHh = E.check(S, 'household_member', fill('household_member', [rowOf('household_member', { household: 'Other', person: 'TEST person A' })]), PCTX);
  assert.match(noHh.rows[0].why, /approve the households first/);
  assert.equal(noHh.note, undefined, 'no ready rows, no approval note');
});

test('people with the switch off: nothing will be saved, and no approval note', () => {
  const p = E.check(S, 'person', fill('person', [rowOf('person', { full_name: 'TEST person A' })]), Object.assign({}, PCTX, { isOn: () => false }));
  assert.equal(p.off, 'Not switched on yet: nothing will be saved.');
  assert.equal(p.note, undefined);
  assert.equal(p.rows[0].state, 'held');
});

test('a per-job template: the job id rides in line 1, only the asked columns, and the check fills the job in', () => {
  const o = { title: 'Job: Test job', fixed: { check_type_id: 'TEST-ct-1' }, drop: ['subject_id', 'litter_id', 'item_id', 'item', 'amount', 'covered_ids', 'exceptions', 'time_given', 'note_for_id', 'photo'], file: 'import-job-test-job.csv' };
  const t = E.template(S, 'check_log', o);
  assert.equal(t.file, 'import-job-test-job.csv');
  const rows = E.csvRows(t.text);
  assert.match(rows[0].join(','), /^Job: Test job: one row per record\..*\[fixed: check_type_id=TEST-ct-1\]$/);
  assert.deepEqual(rows[1], ['area', 'area_id', 'outcome', 'happened_at', 'note']);
  const p = E.check(S, 'check_log', t.text + 'Test room,,ok,17/11/2026,\r\n', CTX);
  assert.deepEqual(p.fixed, { check_type_id: 'TEST-ct-1' });
  assert.equal(p.rows[0].state, 'ready', p.rows[0].why);
  assert.equal(p.rows[0].fields.check_type_id, 'TEST-ct-1');
  assert.equal(p.rows[0].fields.area_id, 'TEST-area-1');
});

test('a fixed id is still checked, and a bad marker is ignored', () => {
  const t = E.template(S, 'check_log', { fixed: { check_type_id: 'TEST-ct-9' }, drop: [] });
  const h = E.headings(S.tables.check_log, { fixed: { check_type_id: 'TEST-ct-9' } });
  const p = E.check(S, 'check_log', t.text + h.map((c) => (c === 'outcome' ? 'ok' : c === 'happened_at' ? '2026-11-17' : '')).join(',') + '\r\n', CTX);
  assert.equal(p.rows[0].why, 'check_type not found: TEST-ct-9');
  const q = E.check(S, 'check_log', '"x [fixed: check_type_id==bad; note=TEST]"\r\n' + E.headings(S.tables.check_log).join(',') + '\r\n', CTX);
  assert.equal(q.fixed, undefined);
});

test('a time within the last 7 days is sent as it is; older ones carry the save script\'s confirm', () => {
  const h = E.headings(S.tables.check_log);
  const row = (d) => h.map((c) => (c === 'check_type_id' ? 'TEST-ct-1' : c === 'outcome' ? 'ok' : c === 'happened_at' ? d : '')).join(',');
  const p = E.check(S, 'check_log', fill('check_log', [row('2026-12-01'), row('2026-11-29')]), CTX);
  assert.equal(p.rows[0].fields.confirm_unusual, undefined);
  assert.equal(p.rows[1].fields.confirm_unusual, 'yes');
});

test('export: records in the template layout, names beside ids, corrected rows left out, formulas made safe, reads back as on file', () => {
  const rows = [
    { id: 'i1', item_no: 'T-001', name: 'TEST item A', kind_key: 'k1', made_on: '2025-01-01' },
    { id: 'i2', item_no: 'T-002', name: '=bad', kind_key: 'k1', made_on: '2025-01-02' },
    { id: 'i3', item_no: 'T-002', name: 'TEST item B', kind_key: 'k1', made_on: '2025-01-02', corrects_id: 'i2' }
  ];
  const x = E.exportCsv(S, 'items', rows, null);
  assert.equal(x.file, 'export-items.csv');
  assert.equal(x.count, 2);
  const lines = x.text.trim().split('\r\n');
  assert.equal(lines[1], E.headings(S.tables.items).join(','));
  assert.ok(!x.text.includes('=bad'));
  const back = E.check(S, 'items', x.text, { today: TODAY, existing: rows, find: {}, isOn: () => true });
  assert.deepEqual(E.counts(back), { ready: 0, have: 2, blank: 0, bad: 0, held: 0 });
  const unsafe = E.exportCsv(S, 'items', [{ id: 'i9', item_no: '+1', name: 'x', kind_key: 'k1' }], null);
  assert.match(unsafe.text, /\r\n'\+1,/);
  const names = E.exportCsv(S, 'check_log', [{ id: 'c1', check_type_id: 'TEST-ct-1', area_id: 'TEST-area-1', outcome: 'ok', happened_at: '2026-11-01T12:00:00Z' }], (lk, id) => lk + ':' + id);
  assert.match(names.text, /check_type:TEST-ct-1,TEST-ct-1,area:TEST-area-1,TEST-area-1/);
  assert.equal(E.exportCsv(S, 'secrets', [], null), null);
});

const ANIMALS = { subject: lookup([{ id: 'TEST-sub-a', name: 'TEST animal A' }]) };
const SCTX = Object.assign({}, PCTX, { find: Object.assign({}, PCTX.find, ANIMALS) });
test('sales: an existing animal and approved people only; unknown people refused with a clear line; rows wait for approval', () => {
  const ok = E.check(S, 'sale', fill('sale', [rowOf('sale', { subject: 'TEST animal A', person: 'TEST person A', household: 'TEST household', price: '£1500', sold_on: '01/11/2026' })]), SCTX);
  assert.equal(ok.rows[0].state, 'ready', ok.rows[0].why);
  assert.equal(ok.rows[0].pending, true);
  assert.deepEqual(ok.rows[0].fields, { subject_id: 'TEST-sub-a', person_id: 'TEST-per-a', household_id: 'TEST-hh-1', price: '£1500', sold_on: '2026-11-01' });
  assert.equal(ok.note, '1 row will wait for your approval.');
  const who = E.check(S, 'sale', fill('sale', [rowOf('sale', { subject: 'TEST animal A', person: 'TEST person B', household: 'TEST household' })]), SCTX);
  assert.equal(who.rows[0].state, 'bad');
  assert.equal(who.rows[0].why, 'person not found among approved records: approve the people first: TEST person B');
  const dog = E.check(S, 'sale', fill('sale', [rowOf('sale', { subject: 'TEST animal B', person: 'TEST person A', household: 'TEST household' })]), SCTX);
  assert.equal(dog.rows[0].state, 'bad');
  assert.match(dog.rows[0].why, /TEST animal B/);
  const sum = E.check(S, 'sale', fill('sale', [rowOf('sale', { subject: 'TEST animal A', person: 'TEST person A', household: 'TEST household', price: '=1+1' })]), SCTX);
  assert.match(sum.rows[0].why, /formula/);
});

test('moves off site: an existing animal, a date-only day it left, and an export that reads back with 0 to save', () => {
  const h = E.headings(S.tables.occupancy_out);
  assert.deepEqual(h, ['subject', 'subject_id', 'off_site_kind', 'classification', 'classification_note', 'moved_in']);
  const p = E.check(S, 'occupancy_out', fill('occupancy_out', [rowOf('occupancy_out', { subject: 'TEST animal A', off_site_kind: 'sold', moved_in: '2026-10-03' }), rowOf('occupancy_out', { subject: 'TEST animal A', off_site_kind: 'sold', moved_in: '2026-10-03T09:00:00Z' })]), SCTX);
  assert.deepEqual(p.rows[0].fields, { subject_id: 'TEST-sub-a', off_site_kind: 'sold', moved_in: '2026-10-03' });
  assert.equal(p.rows[0].pending, true);
  assert.equal(p.rows[1].state, 'bad');   // a date and time is not a day
  const onFile = [{ id: 'TEST-occ-1', subject_id: 'TEST-sub-a', area_id: '', off_site_kind: 'sold', moved_in: '2026-10-03' }];
  const x = E.exportCsv(S, 'occupancy_out', onFile, (lk, id) => (lk === 'subject' && id === 'TEST-sub-a' ? 'TEST animal A' : ''));
  assert.equal(x.text.split('\r\n')[2], 'TEST animal A,TEST-sub-a,sold,,,2026-10-03');
  const back = E.check(S, 'occupancy_out', x.text, Object.assign({}, SCTX, { existing: onFile }));
  assert.deepEqual(E.counts(back), { ready: 0, have: 1, blank: 0, bad: 0, held: 0 });
});

test('sales export reads back with 0 to save', () => {
  const onFile = [{ id: 'TEST-sal-1', subject_id: 'TEST-sub-a', person_id: 'TEST-per-a', household_id: 'TEST-hh-1', sold_on: '2026-11-01', price: '1500' }];
  const x = E.exportCsv(S, 'sale', onFile, null);
  const back = E.check(S, 'sale', x.text, Object.assign({}, SCTX, { existing: onFile }));
  assert.deepEqual(E.counts(back), { ready: 0, have: 1, blank: 0, bad: 0, held: 0 });
});


// data_check and bb_check need no check_type row in the save script; the import check agrees.
test('@regression import: a built-in check kind (data_check, bb_check) is accepted with no check_type row; any other unknown id is still not found', () => {
  const p = E.check(S, 'check_log', fill('check_log', [
    rowOf('check_log', { check_type_id: 'data_check', item: 'microchip', outcome: 'not_needed', happened_at: '2026-12-01' }),
    rowOf('check_log', { check_type_id: 'bb_check', item: 'scc-a1b2c3d4', outcome: 'ok', happened_at: '2026-12-01' }),
    rowOf('check_log', { check_type_id: 'other_check', outcome: 'ok', happened_at: '2026-12-01' })
  ]), CTX);
  assert.deepEqual(p.rows.map((r) => r.state === 'bad' ? 'bad' : 'ok'), ['ok', 'ok', 'bad']);
  assert.equal(p.rows[0].fields.check_type_id, 'data_check');
  assert.match(p.rows[2].why, /not found/);
});

// The check_type name column, with the id blank, is the usual way to fill a check_log template.
test('@regression import: a built-in check kind named in the check_type column (id blank) is accepted as its id', () => {
  const p = E.check(S, 'check_log', fill('check_log', [
    rowOf('check_log', { check_type: 'bb_check', item: 'hips', outcome: 'not_needed', happened_at: '2026-12-01' }),
    rowOf('check_log', { check_type: 'no_such_check', outcome: 'ok', happened_at: '2026-12-01' })
  ]), CTX);
  assert.deepEqual(p.rows.map((r) => r.state === 'bad' ? 'bad' : 'ok'), ['ok', 'bad']);
  assert.equal(p.rows[0].fields.check_type_id, 'bb_check');
});

test('a time on today never goes ahead of now: a day alone before noon goes at now; a full time still to come is a problem @regression', () => {
  // live 19 Dec 2026: rows dated today, imported at 11:04, went at 12:00 and were refused "That time is in the future."
  const h = E.headings(S.tables.check_log);
  const row = (at) => h.map((c) => ({ check_type_id: 'TEST-ct-1', area_id: 'TEST-area-1', outcome: 'ok', happened_at: at })[c] || '').join(',');
  const go = (now, ats) => E.check(S, 'check_log', fill('check_log', ats.map(row)), Object.assign({}, CTX, { today: '2026-12-19', now })).rows;
  const one = (now, at) => { const x = go(now, [at])[0]; return x.state === 'ready' ? x.fields.happened_at : x.state + ':' + x.why; };
  const now = '2026-12-19T11:04:50.000Z';
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-19T10:30:00Z', '2026-12-19T13:00:00Z'].map((at) => one(now, at)),
    ['2026-12-18T12:00:00Z', now, '2026-12-19T10:30:00Z', 'bad:happened_at: a time still to come']);
  assert.equal(go('2026-12-19T15:00:00.000Z', ['2026-12-19'])[0].fields.happened_at, '2026-12-19T12:00:00Z');   // after noon: noon, as before
  // a room reading's period_start names its slot: a day alone stays noon, never moved to now (Bugbot, PR 1517)
  const r = E.check(S, 'area_reading', fill('area_reading', ['Test room,,temperature,18.0,21.0,,2026-12-19,,,,,,,']), Object.assign({}, CTX, { today: '2026-12-19', now: '2026-12-19T09:30:00.000Z', find: Object.assign({}, CTX.find, { thermometer: lookup([]) }) })).rows[0];
  assert.equal(r.state, 'bad');   // this afternoon's slot has not started: a problem on the check, never sent to be refused (Bugbot, PR 1517)
  assert.equal(r.why, 'period_start: a time still to come');
  const r2 = E.check(S, 'area_reading', fill('area_reading', ['Test room,,temperature,18.0,21.0,,2026-12-19,,,,,,,']), Object.assign({}, CTX, { today: '2026-12-19', now: '2026-12-19T15:00:00.000Z', find: Object.assign({}, CTX.find, { thermometer: lookup([]) }) })).rows[0];
  assert.equal(r2.fields.period_start, '2026-12-19T12:00:00Z', r2.why);   // after noon: the slot as before
});

test('an exported job file is already on file: a list of animals in any order, and a time not given written FALSE @regression', () => {
  const row = (o) => Object.assign({ id: 'TEST-l1', check_type_id: 'TEST-ct-1', outcome: 'ok', happened_at: '2026-11-10T09:00:00Z' }, o);
  const any = (id) => ({ hit: { id } }), ctx = (existing) => Object.assign({}, CTX, { existing, find: { check_type: any, area: any, subject: any } });
  const state = (from, existing) => { const x = E.check(S, 'check_log', E.exportCsv(S, 'check_log', [from], () => '').text, ctx(existing)).rows[0]; return x.state + (x.state === 'bad' ? ' ' + x.why : ''); };
  const round = row({ covered_ids: 'TEST-D3|TEST-D1|TEST-D2' }), clean = row({ area_id: 'TEST-area-1', time_given: 'FALSE' });
  assert.equal(state(round, [round]), 'have');
  assert.equal(state(clean, [clean]), 'have');
  assert.equal(state(round, [row({ covered_ids: 'TEST-D3|TEST-D1' })]), 'ready');
  assert.equal(state(clean, [row({ area_id: 'TEST-area-2', time_given: 'FALSE' })]), 'ready');
  assert.equal(state(clean, [row({ area_id: 'TEST-area-1', time_given: 'part:1' })]), 'ready');
});
