'use strict';
/** 1 Dec 2026, medicines PR 2: the import logic in cdhub/meds-import.js (CSV, columns, dates, dogs, on file, saves).
 *  Invented rows only: Dog A, Dog B, Staff 1. */
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../../cdhub/meds-import.js');
const MedRows = require('../../cdhub/meds-rows.js');

function T0() {
  return {
    'BLD-subject.csv': [{ id: 'sub-a', name: 'Dog A' }, { id: 'sub-b', name: 'Dog B' }, { id: 'sub-c', name: 'Twin' }, { id: 'sub-d', name: 'twin' }],
    'BLD-microchip.csv': [{ subject_id: 'sub-a', chip_number: '900 000 000 000 042' }, { subject_id: 'sub-b', chip_number: '900000000000777' }],
    'BLD-dispense.csv': [
      { id: 'dsp-1', subject_id: 'sub-a', given_on: '2026-03-01', product: 'Pretend drops', dose_volume: '2 ml' },
      // replaced by dsp-3: only dsp-3 is on file for that dose
      { id: 'dsp-2', subject_id: 'sub-b', given_on: '2026-03-02', product: 'Pretend tab', dose_volume: '1' },
      { id: 'dsp-3', subject_id: 'sub-b', given_on: '2026-03-02', product: 'Pretend tab', dose_volume: '2', corrects_id: 'dsp-2', change_reason: 'wrong dose' },
      // removed: not on file
      { id: 'dsp-4', subject_id: 'sub-b', given_on: '2026-03-03', product: 'Pretend cream', dose_volume: 'thin' },
      { id: 'dsp-5', subject_id: 'sub-b', given_on: '2026-03-03', product: 'Pretend cream', dose_volume: 'thin', corrects_id: 'dsp-4', end_reason: 'Entered twice' }]
  };
}
const OPTS = { from: '', to: '', today: '2026-03-31' };
function run(csv, T, opts) { const p = I.parseCsv(csv); return I.preview(p.rows, I.mapColumns(p.headers), T || T0(), opts || OPTS); }

test('parseCsv: quotes, embedded delimiters, line breaks and quotes, CRLF, a BOM, and ; or , found by itself', () => {
  const p = I.parseCsv('﻿Date,Dog,Medicine,Note\r\n2026-03-01,Dog A,"Pretend, drops","line one\r\nsaid ""twice"""\r\n\r\n2026-03-02,Dog B,Pretend tab,\r\n');
  assert.equal(p.delimiter, ',');
  assert.deepEqual(p.headers, ['Date', 'Dog', 'Medicine', 'Note']);
  assert.deepEqual(p.rows, [{ n: 2, cells: ['2026-03-01', 'Dog A', 'Pretend, drops', 'line one\r\nsaid "twice"'] }, { n: 4, cells: ['2026-03-02', 'Dog B', 'Pretend tab', ''] }]);
  const s = I.parseCsv('Date;Dog;Medicine;Dose\n01/03/2026;Dog A;"Pretend; drops";2,5 ml\n');
  assert.equal(s.delimiter, ';');
  assert.deepEqual(s.rows[0].cells, ['01/03/2026', 'Dog A', 'Pretend; drops', '2,5 ml']);
});

test('mapColumns: common names, any case and spacing; the rest are listed as unmapped', () => {
  const m = I.mapColumns(['Date Given', 'DOG', 'Microchip', 'Drug', 'Amount', 'Route', 'Lot', 'Use by', 'Vet', 'Reason', 'Given By', 'Time', 'Notes', 'Colour', 'date']);
  assert.deepEqual(m.map, { given_on: 0, dog: 1, chip: 2, product: 3, dose_volume: 4, route: 5, batch: 6, batch_use_by: 7, prescriber: 8, reason: 9, given_by: 10, time: 11, note: 12 });
  assert.deepEqual(m.unmapped, ['Colour', 'date']);
});

test('dates: UK day first and ISO; a month-first date is flagged, never swapped; a file with one makes low dates unclear', () => {
  assert.deepEqual(I.parseDate('31/12/2025'), { iso: '2025-12-31', dayFirst: true, low: false });
  assert.equal(I.parseDate('01.03.2026').iso, '2026-03-01');
  assert.equal(I.parseDate('2026-03-01').iso, '2026-03-01');
  assert.equal(I.parseDate('2026-03-01T08:00').iso, '2026-03-01');
  assert.equal(I.parseDate('31/11/2026').why, "Date 31/11/2026 isn't a real date");
  assert.equal(I.parseDate('12/31/2026').why, 'Date 12/31/2026 reads month first; write it day first (31/12/2026)');
  assert.match(I.parseDate('01/03/26').why, /write the year in full/);
  const items = run('Date,Dog,Medicine,Dose\n12/31/2025,Dog A,Pretend,1\n03/04/2026,Dog A,Pretend,1\n13/03/2026,Dog A,Pretend,1\n');
  assert.deepEqual(items.map((i) => [i.status, i.fields.given_on]), [['problem', ''], ['problem', ''], ['new', '2026-03-13']]);
  assert.match(items[1].reasons[0], /month-first dates, so day and month cannot be told apart/);
  // a file with no month-first date reads 03/04/2026 as 3 April
  assert.equal(run('Date,Dog,Medicine,Dose\n03/04/2026,Dog A,Pretend,1\n', T0(), { today: '2026-12-31' })[0].fields.given_on, '2026-04-03');
});

test('dogs: by microchip first, then the exact stored name in any case; never a near match', () => {
  const items = run('Date,Dog,Microchip,Medicine,Dose\n' +
    '2026-03-05,,900000000000042,Pretend,1\n' +
    '2026-03-05,Dog B,900000000000042,Pretend two,1\n' +
    '2026-03-05,dog b,,Pretend,1\n' +
    '2026-03-05,Dog Bee,,Pretend,1\n' +
    '2026-03-05,,123450042,Pretend,1\n' +
    '2026-03-05,TWIN,,Pretend,1\n' +
    '2026-03-05,,,Pretend,1\n');
  assert.deepEqual(items.map((i) => [i.status, i.subject_id]), [['new', 'sub-a'], ['new', 'sub-a'], ['new', 'sub-b'], ['problem', ''], ['problem', ''], ['problem', ''], ['problem', '']]);
  assert.deepEqual(items[1].warnings, ["The microchip is Dog A's, not Dog B"]);
  assert.deepEqual(items[3].reasons, ['No match for the name Dog Bee']);
  assert.deepEqual(items[4].reasons, ['No match for microchip ending 0042']);
  assert.deepEqual(items[5].reasons, ['More than one is called TWIN; add the microchip']);
  assert.deepEqual(items[6].reasons, ['No match: no name or microchip']);
});

test('an imported row never overwrites or corrects an existing dose @regression', () => {
  // already on file (current doses only): left unticked; a replaced or removed dose is not on file
  const items = run('Date,Dog,Medicine,Dose\n' +
    '01/03/2026,Dog A,Pretend drops,2 ml\n' +    // dsp-1: on file
    '02/03/2026,Dog B,Pretend tab,2\n' +         // dsp-3 (the amendment): on file
    '03/03/2026,Dog B,Pretend cream,thin\n');    // dsp-4 was removed: new
  assert.deepEqual(items.map((i) => [i.status, i.ticked]), [['on_file', false], ['on_file', false], ['new', true]]);
  assert.equal(items[0].reasons[0], 'Already on file for Dog A on 2026-03-01');
  let n = 0;
  const out = I.toSaves(items.map((i) => Object.assign({}, i, { ticked: true })), { sourceName: 'paper.csv', rid: () => 'rid-' + (++n) });
  out.saves.forEach((s) => {
    assert.equal(s.table, 'dispense'); assert.equal(s.action, 'add');
    assert.equal('corrects_id' in s.fields, false); assert.equal('end_reason' in s.fields, false); assert.equal('change_reason' in s.fields, false);
    assert.equal('id' in s.fields, false);
  });
});

test('on file through doseKey: with 3 arguments, twice a day is counted, not merged; with 4, the time tells doses apart', () => {
  const T = T0();
  T['BLD-dispense.csv'].push({ id: 'dsp-9', subject_id: 'sub-a', given_on: '2026-03-10', product: 'Pretend tab', dose_volume: '1', planned_at: '2026-03-10T08:00' });
  const csv = 'Date,Dog,Medicine,Dose,Time\n10/03/2026,Dog A,Pretend tab,1,08:00\n10/03/2026,Dog A,Pretend tab,1,20:00\n';
  const had = MedRows.doseKey;
  // the 3-argument doseKey (before course slots): doses on one day are counted, never merged
  MedRows.doseKey = function (dog, on, product) { return [dog, String(on).slice(0, 10), String(product).toLowerCase()].join('|'); };
  try { assert.deepEqual(run(csv, T).map((i) => i.status), ['on_file', 'new']); }   // one on file, the second dose that day is new
  finally { MedRows.doseKey = had; }
  // the real doseKey in meds-rows.js takes the slot as a 4th argument
  assert.equal(MedRows.doseKey.length, 4);
  MedRows.doseKey = function (dog, on, product, plannedAt) { return [dog, String(on).slice(0, 10), String(product).toLowerCase(), plannedAt || ''].join('|'); };
  try {
    // the 20:00 row comes first now: the time decides, not the order
    const items = run('Date,Dog,Medicine,Dose,Time\n10/03/2026,Dog A,Pretend tab,1,20:00\n10/03/2026,Dog A,Pretend tab,1,08:00\n', T);
    assert.deepEqual(items.map((i) => [i.status, i.fields.planned_at]), [['new', '2026-03-10T20:00'], ['on_file', '2026-03-10T08:00']]);
  } finally { MedRows.doseKey = had; }
});

test('a file row with a time matches a dose on file with no time, so it is not imported twice @regression', () => {
  // a dose saved by hand or by an earlier import has no planned time (an imported time goes in the note)
  const T = T0();
  T['BLD-dispense.csv'].push({ id: 'dsp-8', subject_id: 'sub-a', given_on: '2026-03-12', product: 'Pretend tab', dose_volume: '1', note: 'Imported from paper.csv, row 2. Time 08:00' });
  assert.equal(MedRows.doseKey.length, 4);   // the real doseKey: the time counts
  const items = run('Date,Dog,Medicine,Dose,Time\n12/03/2026,Dog A,Pretend tab,1,08:00\n12/03/2026,Dog A,Pretend tab,1,20:00\n', T);
  // one dose on file that day: the first row is it, the second dose that day is new
  assert.deepEqual(items.map((i) => [i.status, i.ticked]), [['on_file', false], ['new', true]]);
  // a dose on file with its time is used by that time first, then a dose with no time
  T['BLD-dispense.csv'].push({ id: 'dsp-7', subject_id: 'sub-a', given_on: '2026-03-12', product: 'Pretend tab', dose_volume: '1', planned_at: '2026-03-12T20:00' });
  const both = run('Date,Dog,Medicine,Dose,Time\n12/03/2026,Dog A,Pretend tab,1,20:00\n12/03/2026,Dog A,Pretend tab,1,08:00\n12/03/2026,Dog A,Pretend tab,1,14:00\n', T);
  assert.deepEqual(both.map((i) => i.status), ['on_file', 'on_file', 'new']);
});

test('a dose on file goes to the file row that matches it best, whatever the row order, and an earlier import\'s time counts @regression', () => {
  // an earlier import keeps its time only in the note: the 20:00 row is that dose, the 08:00 row before it is new
  const T = T0();
  T['BLD-dispense.csv'].push({ id: 'dsp-8', subject_id: 'sub-a', given_on: '2026-03-12', product: 'Pretend tab', dose_volume: '1', source: 'import: paper.csv', note: 'Imported from paper.csv, row 3. Time 20:00' });
  const imp = run('Date,Dog,Medicine,Dose,Time\n12/03/2026,Dog A,Pretend tab,1,08:00\n12/03/2026,Dog A,Pretend tab,1,20:00\n', T);
  assert.deepEqual(imp.map((i) => [i.status, i.ticked]), [['new', true], ['on_file', false]]);
  // a dose on file with no time goes to the row with no time, not to an earlier row with a time
  const U = T0();
  U['BLD-dispense.csv'].push({ id: 'dsp-9', subject_id: 'sub-a', given_on: '2026-03-13', product: 'Pretend tab', dose_volume: '1' });
  assert.deepEqual(run('Date,Dog,Medicine,Dose,Time\n13/03/2026,Dog A,Pretend tab,1,08:00\n13/03/2026,Dog A,Pretend tab,1,\n', U).map((i) => i.status), ['new', 'on_file']);
  // a dose on file at 20:00 goes to the 20:00 row, not to an earlier row with no time
  const V = T0();
  V['BLD-dispense.csv'].push({ id: 'dsp-10', subject_id: 'sub-a', given_on: '2026-03-14', product: 'Pretend tab', dose_volume: '1', planned_at: '2026-03-14T20:00' });
  assert.deepEqual(run('Date,Dog,Medicine,Dose,Time\n14/03/2026,Dog A,Pretend tab,1,\n14/03/2026,Dog A,Pretend tab,1,20:00\n', V).map((i) => i.status), ['new', 'on_file']);
});

test('an amended import keeps its time: the time is read from the first row of its amend chain @regression', () => {
  // Amend saves the note as shown on the card, without "Imported from ..., row N. Time HH:MM"
  const T = T0();
  T['BLD-dispense.csv'].push(
    { id: 'dsp-11', subject_id: 'sub-a', given_on: '2026-03-15', product: 'Pretend tab', dose_volume: '1', source: 'import: paper.csv', note: 'Imported from paper.csv, row 3. Time 20:00' },
    { id: 'dsp-12', subject_id: 'sub-a', given_on: '2026-03-15', product: 'Pretend tab', dose_volume: '2', source: 'App, Medicines', note: '', corrects_id: 'dsp-11', change_reason: '' });
  const items = run('Date,Dog,Medicine,Dose,Time\n15/03/2026,Dog A,Pretend tab,1,08:00\n15/03/2026,Dog A,Pretend tab,1,20:00\n', T);
  assert.deepEqual(items.map((i) => i.status), ['new', 'on_file']);
});

test('notDoses, when meds-rows.js has it, decides which doses are current', () => {
  const T = T0();
  const had = MedRows.notDoses;
  MedRows.notDoses = (rows) => (r) => r.id === 'dsp-1';   // a predicate in the agreed shape
  try { assert.equal(run('Date,Dog,Medicine,Dose\n01/03/2026,Dog A,Pretend drops,2 ml\n', T)[0].status, 'new'); }
  finally { if (had === undefined) delete MedRows.notDoses; else MedRows.notDoses = had; }
});

test('the same row twice in the file: the second is a problem and unticked', () => {
  const items = run('Date,Dog,Medicine,Dose\n05/03/2026,Dog A,Pretend,1\n05/03/2026,Dog A,Pretend,1\n05/03/2026,Dog A,Pretend,1,\n');
  assert.deepEqual(items.map((i) => [i.status, i.ticked]), [['new', true], ['problem', false], ['problem', false]]);
  assert.equal(items[1].reasons[0], 'Same as row 2 in this file (a second dose that day needs its time)');
});

test('range, future date, required details and a use-by before the date (a warning only)', () => {
  const items = run('Date,Dog,Medicine,Dose,Use by\n' +
    '28/02/2026,Dog A,Pretend,1,\n' +
    '01/03/2026,Dog A,Pretend,1,2026-02-01\n' +
    '31/03/2026,Dog A,Pretend X,1,31/12/2027\n' +
    '01/04/2026,Dog A,Pretend,1,\n' +
    '05/03/2026,Dog A,,,\n', T0(), { from: '2026-03-01', to: '2026-03-31', today: '2026-03-31' });
  assert.deepEqual(items.map((i) => [i.status, i.ticked]), [['out_of_range', false], ['new', true], ['new', true], ['problem', false], ['problem', false]]);
  assert.equal(items[0].reasons[0], 'Date 2026-02-28 is outside 2026-03-01 to 2026-03-31');
  assert.deepEqual(items[1].warnings, ['Use-by 2026-02-01 is before the date given']);
  assert.equal(items[2].fields.batch_use_by, '2027-12-31');
  assert.deepEqual(items[3].reasons, ['Date 01/04/2026 is in the future']);
  assert.deepEqual(items[4].reasons, ['No medicine', 'No dose']);
});

test('toSaves: ticked only, a request id each, source and note keep the file and row, proof plan per dose', () => {
  const items = run('Date,Dog,Medicine,Dose,Route,Batch,Given by,Time,Note\n' +
    '05/03/2026,Dog A,Pretend tab,1,oral,B7,Staff 1,08:00,with food\n' +
    '05/03/2026,Dog A,Pretend tab,1,oral,B7,Staff 1,20:00,\n' +
    '06/03/2026,Nobody,Pretend tab,1,,,,,\n');
  let n = 0;
  const out = I.toSaves(items, { sourceName: 'paper.csv', sourceFileId: 'fil-src', rid: () => 'rid-' + (++n) });
  assert.equal(out.saves.length, 2);
  assert.deepEqual(out.saves.map((s) => s.request_id), ['rid-1', 'rid-2']);
  assert.deepEqual(out.saves[0], { table: 'dispense', action: 'add', request_id: 'rid-1', fields: {
    subject_id: 'sub-a', given_on: '2026-03-05', product: 'Pretend tab', dose_volume: '1', route: 'oral', batch: 'B7', given_by: 'Staff 1',
    source: 'import: paper.csv', note: 'Imported from paper.csv, row 2. Time 08:00. with food' } });   // given_by is sent, not put in the note
  assert.equal('planned_at' in out.saves[0].fields, false);    // only once the sheet has that column
  assert.equal(I.toSaves(items, { sourceName: 'paper.csv', rid: () => 'x' + (++n), plannedAt: true }).saves[1].fields.planned_at, '2026-03-05T20:00');
  assert.deepEqual(out.proof[0], { request_id: 'rid-1', from_table: 'dispense', role: 'evidence', to_table: 'files', file_id: 'fil-src', name: 'paper.csv', row: 2 });
  assert.equal(I.toSaves(items, { sourceName: 'paper.csv', rid: () => 'y' }).proof.length, 0);   // no source file, no plan
  assert.throws(() => I.toSaves(items, {}), /rid/);
});

test('summary: counts by status, ticked and the date span', () => {
  const items = run('Date,Dog,Medicine,Dose\n01/03/2026,Dog A,Pretend drops,2 ml\n05/03/2026,Dog A,Pretend,1\n09/03/2026,Nobody,Pretend,1\n',
    T0(), { from: '2026-03-02', to: '2026-03-31', today: '2026-03-31' });
  assert.deepEqual(I.summary(items), { total: 3, new: 1, on_file: 0, problem: 1, out_of_range: 1, ticked: 1, from: '2026-03-01', to: '2026-03-09' });
});
