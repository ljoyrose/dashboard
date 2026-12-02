'use strict';
/** 1 Dec 2026, medicines export PR 1: the pure logic in cdhub/meds-export.js (selection, labels, quick ranges, CSV, ZIP,
 *  names, about.txt). Invented rows only: Dog A, Dog B, Staff 1. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('../../cdhub/meds-export.js');

const DISP_COLS = ['id', 'tenant_id', 'subject_id', 'given_on', 'product', 'dose_volume', 'route', 'batch', 'batch_use_by', 'given_by', 'reason', 'source', 'note', 'end_reason', 'request_id', 'corrects_id', 'change_reason'];
const row = (o) => { const r = {}; DISP_COLS.forEach((c) => { r[c] = ''; }); return Object.assign(r, o); };
function T0() {
  return {
    'BLD-subject.csv': [{ id: 'sub-a', name: 'Dog A', chip: '900000000000001' }, { id: 'sub-b', name: 'Dog B' }],
    'BLD-dispense.csv': [
      row({ id: 'dsp-1', subject_id: 'sub-a', given_on: '2026-03-01', product: 'Pretend wormer', dose_volume: '1 tab', batch: 'B1', batch_use_by: '2027-01-31', given_by: 'Staff 1' }),
      row({ id: 'dsp-2', subject_id: 'sub-a', given_on: '2026-03-02', product: 'Pretend drops', dose_volume: '2 ml', given_by: 'Staff 1' }),
      row({ id: 'dsp-3', subject_id: 'sub-b', given_on: '2026-03-03', product: 'Pretend cream', dose_volume: 'thin', given_by: 'Staff 1', source: 'import' }),
      // dsp-2 amended (new row), dsp-1 removed (new row): nothing is edited
      row({ id: 'dsp-4', subject_id: 'sub-a', given_on: '2026-03-02', product: 'Pretend drops', dose_volume: '1 ml', given_by: 'Staff 1', corrects_id: 'dsp-2', change_reason: 'wrong dose typed', created_at: '2026-03-04T10:00:00Z' }),
      row({ id: 'dsp-5', subject_id: 'sub-a', given_on: '2026-03-01', product: 'Pretend wormer', dose_volume: '1 tab', given_by: 'Staff 1', corrects_id: 'dsp-1', end_reason: 'Entered on the wrong dog' })
    ],
    'BLD-files.csv': [{ id: 'fil-1', name: 'label.jpg', kind: 'photo', mime: 'image/jpeg', drive_file_id: 'DRIVEpretend0001' }],
    'BLD-links.csv': [
      { id: 'lnk-1', from_table: 'dispense', from_id: 'dsp-4', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-03-04', to_date: '' },
      { id: 'lnk-2', from_table: 'dispense', from_id: 'dsp-3', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-03-04', to_date: '2026-03-05' }]
  };
}
const ALL = { dogs: 'all', from: '', to: '' };

test('export must show removed doses as removed, not as given @regression', () => {
  const s = E.select(T0(), Object.assign({ includeRemoved: true, includeAmended: true }, ALL));
  const by = Object.fromEntries(s.doses.map((d) => [d.id, d]));
  assert.equal(by['dsp-1'].status, 'removed');
  assert.equal(by['dsp-1'].reason, 'Entered on the wrong dog');
  assert.equal(by['dsp-1'].replaced_by_id, 'dsp-5');
  assert.equal(by['dsp-1'].changed_by, 'Staff 1');
  assert.equal(by['dsp-5'], undefined);                         // the Remove row marks its original; it is not a dose
  assert.equal(by['dsp-2'].status, 'amended');
  assert.equal(by['dsp-2'].reason, 'wrong dose typed');
  assert.equal(by['dsp-2'].replaced_by_id, 'dsp-4');
  assert.equal(by['dsp-2'].changed_on, '2026-03-04');
  assert.equal(by['dsp-4'].status, 'given');                     // the dose as it now stands
  assert.equal(by['dsp-4'].corrects_id, 'dsp-2');
  assert.deepEqual(by['dsp-4'].amends, { date: '2026-03-02', product: 'Pretend drops', dose: '2 ml' });
  assert.equal(by['dsp-3'].status, 'imported');
  assert.deepEqual(s.counts, { given: 1, imported: 1, removed: 1, amended: 1, not_given: 0, late: 0, proof_files: 1 });
  // without the options: a removed dose is never listed as given, and the replaced version is left out
  const plain = E.select(T0(), ALL);
  assert.deepEqual(plain.doses.map((d) => [d.id, d.status]), [['dsp-4', 'given'], ['dsp-3', 'imported']]);
});

test('proof: open evidence links to files rows; an ended link is not proof', () => {
  const s = E.select(T0(), ALL);
  const d4 = s.doses.find((d) => d.id === 'dsp-4'), d3 = s.doses.find((d) => d.id === 'dsp-3');
  assert.deepEqual(d4.proof.map((f) => [f.file_id, f.name, f.drive_file_id]), [['fil-1', 'label.jpg', 'DRIVEpretend0001']]);
  assert.deepEqual(d3.proof, []);
});

test('range: from and to are inclusive London days; dogs filter by id', () => {
  const t = T0();
  assert.deepEqual(E.select(t, { dogs: 'all', from: '2026-03-02', to: '2026-03-02' }).doses.map((d) => d.id), ['dsp-4']);
  assert.deepEqual(E.select(t, { dogs: 'all', from: '2026-03-03', to: '' }).doses.map((d) => d.id), ['dsp-3']);
  assert.deepEqual(E.select(t, { dogs: ['sub-b'], from: '', to: '' }).doses.map((d) => d.dog), ['Dog B']);
  assert.deepEqual(E.select(t, { dogs: [], from: '', to: '' }).doses, []);
});

test('range across the clock changes: a late-evening UTC time is the next London day in summer, the same day in winter', () => {
  const t = { 'BLD-subject.csv': [{ id: 'sub-a', name: 'Dog A' }], 'BLD-dispense.csv': [
    row({ id: 'dsp-s', subject_id: 'sub-a', given_on: '2026-03-29T23:30:00Z', product: 'Pretend' }),   // BST from 29 Mar 01:00 UTC
    row({ id: 'dsp-w', subject_id: 'sub-a', given_on: '2026-10-25T23:30:00Z', product: 'Pretend' }),   // GMT again from 25 Oct
    row({ id: 'dsp-b', subject_id: 'sub-a', given_on: '2026-03-28T23:30:00Z', product: 'Pretend' })] };  // still GMT
  const s = E.select(t, ALL);
  assert.deepEqual(s.doses.map((d) => [d.id, d.date]), [['dsp-b', '2026-03-28'], ['dsp-s', '2026-03-30'], ['dsp-w', '2026-10-25']]);
  assert.deepEqual(E.select(t, { dogs: 'all', from: '2026-03-30', to: '2026-03-30' }).doses.map((d) => d.id), ['dsp-s']);
});

test('not_given from outcome, and the columns another change adds later are read only when present', () => {
  const t = T0();
  const s0 = E.select(t, ALL);
  assert.deepEqual(s0.columnsMissing.sort(), ['course', 'outcome', 'planned', 'prescription']);
  assert.equal(s0.doses[0].course_id, '');
  t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-9', subject_id: 'sub-b', given_on: '2026-03-05', product: 'Pretend tab' }),
    { outcome: 'not_given', outcome_reason: 'Dog refused', course_id: 'mcr-1', planned_at: '2026-03-05T08:00:00Z' }));
  t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-10', subject_id: 'sub-b', given_on: '2026-03-06', product: 'Pretend tab' }), { outcome: 'given' }));
  const s = E.select(t, ALL);
  const d9 = s.doses.find((d) => d.id === 'dsp-9'), d10 = s.doses.find((d) => d.id === 'dsp-10');
  assert.equal(d9.status, 'not_given'); assert.equal(d9.reason, 'Dog refused'); assert.equal(d9.course_id, 'mcr-1');
  assert.equal(d10.status, 'given'); assert.equal(d10.late, false);
  assert.equal(s.counts.not_given, 1);
  assert.deepEqual(s.warnings, []);
  // a sheet with none of the correction columns still exports (every dose is given)
  const bare = { 'BLD-dispense.csv': [{ id: 'dsp-1', subject_id: 'sub-a', given_on: '2026-03-01', product: 'Pretend' }] };
  assert.deepEqual(E.select(bare, ALL).doses.map((d) => [d.status, d.dog]), [['given', '']]);
});

test('prescriptions: from BLD-prescription when it exists, overlapping the range; else none', () => {
  assert.deepEqual(E.select(T0(), Object.assign({ includePrescriptions: true }, ALL)).prescriptions, []);
  const t = T0();
  t['BLD-prescription.csv'] = [
    { id: 'prs-1', subject_id: 'sub-a', product: 'Pretend drops', instructions: '2 ml daily', from_date: '2026-02-01', to_date: '2026-03-01' },
    { id: 'prs-2', subject_id: 'sub-a', product: 'Pretend old', from_date: '2025-01-01', to_date: '2025-02-01' },
    { id: 'prs-3', subject_id: 'sub-b', product: 'Pretend later', from_date: '2026-04-01', to_date: '' }];
  const p = E.select(t, { dogs: 'all', from: '2026-03-01', to: '2026-03-31', includePrescriptions: true }).prescriptions;
  assert.deepEqual(p.map((x) => x.id), ['prs-1']);
  assert.equal(p[0].dog, 'Dog A');
  assert.deepEqual(E.select(t, { dogs: 'all', from: '2026-03-01', to: '2026-03-31' }).prescriptions, []);
});

test('quick ranges are London days, including a moment that is already tomorrow in London', () => {
  assert.deepEqual(E.quickRange('this_month', '2026-03-15'), { from: '2026-03-01', to: '2026-03-15' });
  assert.deepEqual(E.quickRange('last_3_months', '2026-02-10'), { from: '2025-12-01', to: '2026-02-10' });
  assert.deepEqual(E.quickRange('last_3_months', '2026-05-31'), { from: '2026-03-01', to: '2026-05-31' });
  assert.deepEqual(E.quickRange('this_year', '2026-01-01'), { from: '2026-01-01', to: '2026-01-01' });
  assert.deepEqual(E.quickRange('all', '2026-07-04'), { from: '', to: '' });
  assert.equal(E.quickRange('next_week', '2026-07-04'), null);
  // 31 Mar 2026 23:30 UTC is 1 April 00:30 in London (BST): this month is April
  assert.deepEqual(E.quickRange('this_month', new Date('2026-03-31T23:30:00Z')), { from: '2026-04-01', to: '2026-04-01' });
  // 31 Dec 2026 23:30 UTC is still 31 December in London (GMT)
  assert.deepEqual(E.quickRange('this_year', new Date('2026-12-31T23:30:00Z')), { from: '2026-01-01', to: '2026-12-31' });
});

test('CSV: BOM, stable header, ISO dates, quoting and formula-safe cells', () => {
  const t = T0();
  t['BLD-dispense.csv'][1].note = '=HYPERLINK("x")';
  t['BLD-dispense.csv'][2].note = 'line one\nline "two", three';
  t['BLD-dispense.csv'][2].product = '+Pretend';
  t['BLD-dispense.csv'][2].given_by = '@Staff 1';
  t['BLD-dispense.csv'][2].route = '-oral';
  const csv = E.toCsv(E.select(t, Object.assign({ includeRemoved: true, includeAmended: true }, ALL)));
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Status,Late,Date,Dog,Microchip,Medicine,Dose,Route,Batch,Use by,Given by,Reason,Changed by,Changed on,Prescriber,Note,Proof files,Record id,Corrects record,Replaced by record,Course,Prescription');
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(lines.some((l) => l.startsWith('removed,,2026-03-01,Dog A,900000000000001,Pretend wormer,1 tab,,B1,2027-01-31,Staff 1,Entered on the wrong dog,Staff 1,')));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));                 // a formula is never run
  assert.ok(csv.includes(`'+Pretend`)); assert.ok(csv.includes(`'@Staff 1`)); assert.ok(csv.includes(`'-oral`));
  assert.ok(csv.includes('"line one\nline ""two"", three"'));
  assert.ok(lines.some((l) => l.startsWith('given,,2026-03-02,Dog A,') && l.includes(',label.jpg,dsp-4,dsp-2,')));
  // the ZIP's names for proof files can be used instead of the stored ones
  const named = E.toCsv(E.select(t, ALL), { proofName: (d, f, i) => 'photos/' + E.fileName(d.date, d.dog, d.product, 'jpg') });
  assert.ok(named.includes('photos/2026-03-02_Dog-A_Pretend-drops.jpg'));
});

/* A small reader for the test: walks the central directory and checks each entry against its local header and CRC. */
function readZip(buf) {
  const b = Buffer.from(buf), eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, 'end of central directory');
  const n = b.readUInt16LE(eocd + 10), cdSize = b.readUInt32LE(eocd + 12), cdOff = b.readUInt32LE(eocd + 16);
  assert.equal(cdOff + cdSize, eocd);
  const out = []; let p = cdOff;
  for (let i = 0; i < n; i++) {
    assert.equal(b.readUInt32LE(p), 0x02014b50);
    const flags = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), dtime = b.readUInt16LE(p + 12), ddate = b.readUInt16LE(p + 14);
    const crc = b.readUInt32LE(p + 16), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString('utf8');
    assert.equal(b.readUInt32LE(off), 0x04034b50);
    const lnl = b.readUInt16LE(off + 26), lel = b.readUInt16LE(off + 28), data = b.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + size);
    assert.equal(E.crc32(data), crc);
    out.push({ name, flags, method, data, dtime, ddate });
    p += 46 + nl + el + cl;
  }
  return out;
}

test('ZIP: store only, CRC32, UTF-8 names, DOS dates; a 0-byte file and a non-ASCII name open', () => {
  const when = new Date('2026-07-01T09:30:20Z');   // 10:30:20 in London (BST)
  const z = E.zipStore([
    { name: 'about.txt', string: 'Medicines export\r\n', date: when },
    { name: 'empty.txt', bytes: new Uint8Array(0), date: when },
    { name: 'photos/2026-07-01_Café-Dog_Pretend.jpg', bytes: new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]), date: when },
    { name: 'records.csv', string: '﻿Status\r\ngiven\r\n', date: when }]);
  assert.ok(z instanceof Uint8Array);
  const e = readZip(z);
  assert.deepEqual(e.map((x) => x.name), ['about.txt', 'empty.txt', 'photos/2026-07-01_Café-Dog_Pretend.jpg', 'records.csv']);
  e.forEach((x) => { assert.equal(x.method, 0); assert.equal(x.flags & 0x0800, 0x0800); });
  assert.equal(e[1].data.length, 0);
  assert.equal(e[0].data.toString('utf8'), 'Medicines export\r\n');
  assert.equal(e[0].ddate, ((2026 - 1980) << 9) | (7 << 5) | 1);
  assert.equal(e[0].dtime, (10 << 11) | (30 << 5) | 10);
  assert.equal(E.crc32(Buffer.from('123456789')), 0xCBF43926);   // the standard CRC-32 check value
  // the system's unzip agrees, when it is installed
  let unzip = ''; try { unzip = execFileSync('sh', ['-c', 'command -v unzip || true']).toString().trim(); } catch (x) { unzip = ''; }
  if (unzip) {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'medsx-')), 'x.zip');
    fs.writeFileSync(f, z);
    const res = execFileSync(unzip, ['-t', f]).toString();
    assert.match(res, /No errors detected/);
  }
});

test('fileName: date, the stored dog name and the medicine, slugged; blanks left out; safe extension', () => {
  assert.equal(E.fileName('2026-03-02', 'Dog A', 'Pretend drops 2%', 'JPG'), '2026-03-02_Dog-A_Pretend-drops-2.jpg');
  assert.equal(E.fileName('2026-03-29T23:30:00Z', 'Chloé', '../../etc/passwd', 'pdf'), '2026-03-30_Chloe_etc-passwd.pdf');
  assert.equal(E.fileName('2026-03-02', '', '', 'exe; rm'), '2026-03-02.bin');
  assert.equal(E.fileName('', '', '', ''), 'file.bin');
  assert.ok(E.fileName('2026-03-02', 'x'.repeat(200), 'y'.repeat(200), 'jpg').length <= 10 + 1 + 40 + 1 + 40 + 4);
});

test('about.txt: filters, counts, made by and made at (UK time)', () => {
  const sel = E.select(T0(), { dogs: ['sub-a'], from: '2026-03-01', to: '2026-03-31', includeRemoved: true });
  const a = E.about(sel, 'Staff 1', new Date('2026-07-01T09:30:00Z'));
  assert.match(a, /^Medicines export\r\n/);
  assert.match(a, /Dogs: 1 chosen \(Dog A\)/);
  assert.match(a, /Dates: 2026-03-01 to 2026-03-31 \(inclusive\)/);
  assert.match(a, /Removed doses included: yes/);
  assert.match(a, /Amended doses \(the version before the change\) included: no/);
  assert.match(a, /  removed: 1\r\n/);
  assert.match(a, /Made by: Staff 1\r\n/);
  assert.match(a, /Made at: 2026-07-01 10:30 \(UK time\)/);
  assert.match(E.about(E.select(T0(), ALL), '', new Date('2026-01-01T00:00:00Z')), /Dates: the first record to the last record/);
});

test('outcome late is a dose given late, never not given; an unknown outcome is given and named in warnings', () => {
  const t = T0();
  t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-11', subject_id: 'sub-b', given_on: '2026-03-07', product: 'Pretend tab', given_by: 'Staff 1' }), { outcome: 'late', outcome_reason: 'Given at 11:00, due 08:00' }));
  t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-12', subject_id: 'sub-b', given_on: '2026-03-08', product: 'Pretend tab' }), { outcome: 'Partly' }));
  t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-13', subject_id: 'sub-b', given_on: '2026-03-09', product: 'Pretend tab' }), { outcome: '' }));
  const s = E.select(t, ALL);
  const by = Object.fromEntries(s.doses.map((d) => [d.id, d]));
  assert.equal(by['dsp-11'].status, 'given'); assert.equal(by['dsp-11'].late, true); assert.equal(by['dsp-11'].reason, 'Given at 11:00, due 08:00');
  assert.equal(by['dsp-12'].status, 'given'); assert.equal(by['dsp-12'].late, false);
  assert.equal(by['dsp-13'].status, 'given'); assert.equal(by['dsp-13'].late, false);
  assert.equal(s.counts.not_given, 0); assert.equal(s.counts.late, 1);
  assert.deepEqual(s.warnings, ['Record dsp-12: outcome "Partly" is not given, late or not_given; exported as given.']);
  const csv = E.toCsv(s);
  assert.ok(csv.split('\r\n').some((l) => l.startsWith('given,late,2026-03-07,Dog B,')));
  assert.ok(csv.split('\r\n').some((l) => l.startsWith('given,,2026-03-08,Dog B,')));
  assert.match(E.about(s, 'Staff 1', new Date('2026-07-01T09:30:00Z')), /  of the given, late: 1\r\n/);
});

test('MedRows.notDoses, when meds-rows.js has it: built once from the rows; it never drops a row or changes a label', () => {
  const MedRows = require('../../cdhub/meds-rows.js');
  const had = MedRows.notDoses;
  let built = 0;
  // the agreed shape: notDoses(rows) -> predicate; true for a row replaced by another's corrects_id, or outcome not_given
  MedRows.notDoses = (rows) => {
    built++;
    const replaced = new Set(rows.filter((r) => r.corrects_id).map((r) => r.corrects_id));
    return (r) => replaced.has(r.id) || r.outcome === 'not_given';
  };
  try {
    const t = T0();
    t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-9', subject_id: 'sub-b', given_on: '2026-03-05', product: 'Pretend tab' }), { outcome: 'not_given', outcome_reason: 'Dog refused' }));
    t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-11', subject_id: 'sub-b', given_on: '2026-03-07', product: 'Pretend tab' }), { outcome: 'late', note: 'Given at 11:00' }));
    t['BLD-dispense.csv'].push(Object.assign(row({ id: 'dsp-14', subject_id: 'sub-b', given_on: '2026-03-08', product: 'Pretend tab', planned_at: '2026-03-08T08:00' }), { outcome: 'given' }));
    const s = E.select(t, Object.assign({ includeRemoved: true, includeAmended: true }, ALL));
    assert.equal(built, 1);                                        // built once for the whole list
    const st = Object.fromEntries(s.doses.map((d) => [d.id, [d.status, d.current]]));
    assert.deepEqual(st, { 'dsp-1': ['removed', false], 'dsp-2': ['amended', false], 'dsp-3': ['imported', true], 'dsp-4': ['given', true],
      'dsp-9': ['not_given', false], 'dsp-11': ['given', true], 'dsp-14': ['given', true] });
    assert.deepEqual(s.warnings, []);                              // the predicate and the labels agree
    assert.equal(s.doses.find((d) => d.id === 'dsp-14').planned_at, '2026-03-08T08:00');
    // a predicate that disagrees is named, and the label stays
    MedRows.notDoses = () => (r) => r.id === 'dsp-4';
    const w = E.select(t, ALL);
    assert.equal(w.doses.find((d) => d.id === 'dsp-4').status, 'given');
    assert.ok(w.warnings.some((x) => /^Record dsp-4: shown as given, but the medicines list does not count it as a current dose\.$/.test(x)));
  } finally { if (had === undefined) delete MedRows.notDoses; else MedRows.notDoses = had; }
});

test('prescriptions from the BLD-prescription columns (issued_on, vet, dose, course_days, valid_until); a changed or ended one shows only as it stands; the microchip from BLD-microchip', () => {
  const t = T0();
  t['BLD-subject.csv'] = [{ id: 'sub-a', name: 'Dog A' }, { id: 'sub-b', name: 'Dog B' }];
  t['BLD-microchip.csv'] = [{ subject_id: 'sub-a', chip_number: '900000000000009' }];
  t['BLD-prescription.csv'] = [
    { id: 'rx-1', subject_id: 'sub-a', vet: 'Pretend Vets', issued_on: '2026-02-20', product: 'Pretend drops', dose: '2 ml daily', course_days: '14', repeats: '0', valid_until: '' },
    { id: 'rx-2', subject_id: 'sub-a', vet: 'Pretend Vets', issued_on: '2026-02-20', product: 'Pretend drops', dose: '1 ml daily', course_days: '14', corrects_id: 'rx-1', change_reason: 'vet changed the dose' },
    { id: 'rx-3', subject_id: 'sub-b', vet: 'Pretend Vets', issued_on: '2026-03-01', product: 'Pretend tab', dose: '1', valid_until: '2026-03-10' },
    { id: 'rx-4', subject_id: 'sub-b', vet: 'Pretend Vets', issued_on: '2026-03-01', product: 'Pretend tab', dose: '1', corrects_id: 'rx-3', end_reason: 'Vet stopped it' },
    { id: 'rx-5', subject_id: 'sub-a', vet: 'Pretend Vets', issued_on: '2026-01-01', product: 'Pretend old', dose: '1', course_days: '5' }];
  t['BLD-links.csv'].push({ id: 'lnk-9', from_table: 'prescription', from_id: 'rx-2', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-02-20', to_date: '' });
  const s = E.select(t, { dogs: 'all', from: '2026-03-01', to: '2026-03-31', includePrescriptions: true });
  assert.deepEqual(s.prescriptions.map((p) => [p.id, p.dog, p.prescriber, p.dose, p.days, p.from_date, p.to_date]),
    [['rx-2', 'Dog A', 'Pretend Vets', '1 ml daily', '14', '2026-02-20', '2026-03-05']]);   // rx-1 replaced, rx-3 ended, rx-5 over before the range
  assert.deepEqual(s.prescriptions[0].proof.map((f) => f.name), ['label.jpg']);
  assert.equal(s.doses.find((d) => d.subject_id === 'sub-a').chip, '900000000000009');
});
