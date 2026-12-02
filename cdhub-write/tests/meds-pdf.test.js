'use strict';
/** 2 Dec 2026, medicines PR C: finding dose rows in the text of a vet PDF (cdhub/meds-pdf.js).
 *  Invented text only: Dog A, Dog B, Staff 1, made-up medicine names. */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../cdhub/meds-pdf.js');
const I = require('../../cdhub/meds-import.js');

const L = (...texts) => texts.map((text) => ({ page: 1, text }));

test('linesFromPages: items on one baseline join left to right, top line first, page by page', () => {
  const lines = P.linesFromPages([
    { page: 1, items: [{ str: '1 tab', x: 300, y: 600.6, h: 10 }, { str: '02/11/2026', x: 50, y: 600, h: 10 }, { str: 'Header', x: 50, y: 700, h: 10 }, { str: 'Wormer', x: 150, y: 599.5, h: 10 }, { str: ' ', x: 10, y: 10, h: 10 }] },
    { page: 2, items: [{ str: 'Next page', x: 50, y: 700, h: 10 }] }]);
  assert.deepEqual(lines, [{ page: 1, text: 'Header' }, { page: 1, text: '02/11/2026 Wormer 1 tab' }, { page: 2, text: 'Next page' }]);
});

test('isScan: a PDF with (next to) no text is a scan; one real line of text is not', () => {
  assert.equal(P.isScan([{ page: 1, items: [] }]), true);
  assert.equal(P.isScan([{ page: 1, items: [{ str: ' 1 ' }] }, { page: 2, items: [] }]), true);
  assert.equal(P.isScan([{ page: 1, items: [{ str: 'Invoice for treatment given' }] }]), false);
});

test('dates: ISO, day-first with / . or -, and d Mon yyyy; impossible dates are not dates', () => {
  assert.equal(P.dateIn('given 2026-11-02 ok').iso, '2026-11-02');
  assert.equal(P.dateIn('02/11/2026').iso, '2026-11-02');
  assert.equal(P.dateIn('2.11.2026').iso, '2026-11-02');
  assert.equal(P.dateIn('2-11-2026').iso, '2026-11-02');
  assert.equal(P.dateIn('2nd Nov 2026').iso, '2026-11-02');
  assert.equal(P.dateIn('15 September, 2026').iso, '2026-09-15');
  assert.equal(P.dateIn('31/02/2026'), null);
  assert.equal(P.dateIn('11/30/2026'), null);   // month first is never read as a date
  assert.equal(P.dateIn('Invoice 2026 total 30.00'), null);
});

test('candidates: a date AND (a known medicine or a dose); anything else is left out', () => {
  const c = P.candidates(L(
    'Vet: Staff 1',
    '02/11/2026 Wormer Plus 1 tablet oral',
    '15 Nov 2026 Flea spot-on 0.5 ml Batch AB123',
    '2026-11-20 Pretend Cream',
    '03/11/2026 Consultation 45.00',   // a date, but no medicine or dose
    'Pretend Cream 2 ml',              // a dose, but no date
    'Total 2 items 30.00'), { products: ['Wormer Plus', 'Pretend Cream', 'x'] });
  assert.deepEqual(c.map((r) => [r.date, r.medicine, r.dose, r.route, r.batch, r.vet]), [
    ['2026-11-02', 'Wormer Plus', '1 tablet', 'oral', '', 'Staff 1'],
    ['2026-11-15', 'Flea spot-on', '0.5 ml', 'spot-on', 'AB123', 'Staff 1'],
    ['2026-11-20', 'Pretend Cream', '', '', '', 'Staff 1']]);
  assert.equal(c[1].raw, '15 Nov 2026 Flea spot-on 0.5 ml Batch AB123');
  assert.equal(c[0].page, 1);
});

test('candidates: a known name matches whole words in any case, the longest name first', () => {
  const c = P.candidates(L('02/11/2026 wormer plus extra given'), { products: ['Wormer', 'Wormer Plus'] });
  assert.equal(c[0].medicine, 'Wormer Plus');
  assert.equal(P.candidates(L('02/11/2026 Wormers given'), { products: ['Wormer'] }).length, 0);
});

test('findDog: one registered microchip, else one stored name; none or several gives no dog', () => {
  const dogs = [{ id: 'sub-a', name: 'Dog A', chip: '900000000000001' }, { id: 'sub-b', name: 'Dog B', chip: '' }];
  assert.equal(P.findDog(L('Microchip: 900 000 000 000 001'), dogs).id, 'sub-a');
  assert.equal(P.findDog(L('Patient: dog b'), dogs).id, 'sub-b');
  assert.equal(P.findDog(L('Patients: Dog A and Dog B'), dogs), null);
  assert.equal(P.findDog(L('Microchip 900000000000999'), dogs), null);
  assert.equal(P.findDog(L('Patient: Dog AB'), dogs), null);
});

test('toRows: the same columns a CSV would have, read by the same import preview', () => {
  const c = P.candidates(L('Vet: Staff 1', '02/11/2026 Wormer Plus 1 tablet oral'), { products: ['Wormer Plus'] });
  const r = P.toRows(c, { id: 'sub-a', name: 'Dog A', chip: '900000000000001' });
  const m = I.mapColumns(r.headers);
  assert.deepEqual(m.unmapped, []);
  const T = { 'BLD-subject.csv': [{ id: 'sub-a', name: 'Dog A' }], 'BLD-microchip.csv': [{ subject_id: 'sub-a', chip_number: '900000000000001' }] };
  const it = I.preview(r.rows, m, T, { today: '2026-12-02' })[0];
  assert.equal(it.subject_id, 'sub-a');
  assert.deepEqual([it.fields.given_on, it.fields.product, it.fields.dose_volume, it.fields.route, it.fields.prescriber, it.fields.note],
    ['2026-11-02', 'Wormer Plus', '1 tablet', 'oral', 'Staff 1', 'PDF page 1: 02/11/2026 Wormer Plus 1 tablet oral']);
  // no dog found: the dog cells stay empty, so the preview asks for a dog on the row
  const none = I.preview(P.toRows(c, null).rows, m, T, { today: '2026-12-02' })[0];
  assert.equal(none.status, 'problem');
});
