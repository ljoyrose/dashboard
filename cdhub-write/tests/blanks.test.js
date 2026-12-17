'use strict';
/** 17 Dec 2026: records saved with no reason (cdhub/blanks.js): which are listed, and the rows Fill, Remove and Undo send.
 *  Invented rows only: Dog A, Dog B. */
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../cdhub/blanks.js');

function T0() {
  return {
    'BLD-dispense.csv': [
      { id: 'dsp-1', subject_id: 'sub-a', given_on: '2026-12-10', product: 'Pretend tab', dose_volume: '1', course_id: 'mcr-1', planned_at: '2026-12-10T08:00', outcome: 'not_given', outcome_reason: '' },
      { id: 'dsp-2', subject_id: 'sub-a', given_on: '2026-12-11', product: 'Pretend tab', dose_volume: '1', course_id: 'mcr-1', planned_at: '2026-12-11T08:00', outcome: 'not_given', outcome_reason: 'Dog was sick' },
      { id: 'dsp-3', subject_id: 'sub-a', given_on: '2026-12-09', product: 'Pretend drops', dose_volume: '2 ml' },
      { id: 'dsp-4', subject_id: 'sub-a', given_on: '2026-12-09', product: 'Pretend drops', dose_volume: '2 ml', corrects_id: 'dsp-3', end_reason: 'No reason given' },
      { id: 'dsp-5', subject_id: 'sub-a', given_on: '2026-12-08', product: 'Pretend cream', dose_volume: 'thin', corrects_id: 'dsp-0', change_reason: '' },
      { id: 'dsp-6', subject_id: 'sub-b', given_on: '2026-12-10', product: 'Pretend tab', dose_volume: '1', course_id: 'mcr-2', planned_at: '2026-12-10T08:00', outcome: 'not_given' }],
    'BLD-med_course.csv': [
      { id: 'mcr-1', subject_id: 'sub-a', product: 'Pretend tab', dose_volume: '1', times: '08:00', start_on: '2026-12-10', days: '7' },
      { id: 'mcr-3', subject_id: 'sub-a', product: 'Pretend tab', dose_volume: '1', times: '08:00', start_on: '2026-12-10', days: '7', end_on: '2026-12-12', corrects_id: 'mcr-1', end_reason: 'No reason given' }],
    'BLD-prescription.csv': [{ id: 'rx-1', subject_id: 'sub-a', product: 'Pretend tab', issued_on: '2026-12-01', corrects_id: 'rx-0', end_reason: 'Vet withdrew it' }]
  };
}

test('listed: a dose not given with no reason and a Remove or Stop with "No reason given"; not an Amend with no reason, not a reason given, not another dog @regression', () => {
  const got = B.list(T0(), 'sub-a').map((b) => [b.table, b.row.id, b.kind]);
  assert.deepEqual(got, [['med_course', 'mcr-3', 'ended'], ['dispense', 'dsp-1', 'not_given'], ['dispense', 'dsp-4', 'ended']]);
});

test('Fill sends a new row correcting the blank, with the reason in its own field; nothing else changes', () => {
  const [stop, ng, rm] = B.list(T0(), 'sub-a');
  assert.deepEqual(B.fillFields(ng, ' Vet said skip '), { subject_id: 'sub-a', given_on: '2026-12-10', product: 'Pretend tab', dose_volume: '1', course_id: 'mcr-1', planned_at: '2026-12-10T08:00', outcome: 'not_given', outcome_reason: 'Vet said skip', corrects_id: 'dsp-1' });
  assert.equal(B.fillFields(rm, 'Entered twice').end_reason, 'Entered twice');
  assert.equal(B.fillFields(stop, 'Vet stopped it').corrects_id, 'mcr-3');
});

test('Remove ends a dose not given (no delete); with no reason picked it says "No reason given" and does not come back to the list @regression', () => {
  const T = T0();
  const ng = B.list(T, 'sub-a').find((b) => b.row.id === 'dsp-1');
  const f = B.removeFields(ng, '');
  assert.equal(f.end_reason, 'No reason given'); assert.equal(f.corrects_id, 'dsp-1');
  T['BLD-dispense.csv'].push(Object.assign({ id: 'dsp-9' }, f));
  assert.deepEqual(B.list(T, 'sub-a').map((b) => b.row.id), ['mcr-3', 'dsp-4']);
  // Undo: a new row restoring the dose, correcting the Remove; the blank is back
  const u = B.undoFields(Object.assign({ id: 'dsp-9' }, f), ng.row);
  assert.equal(u.corrects_id, 'dsp-9'); assert.equal(u.end_reason, undefined); assert.equal(u.outcome, 'not_given');
  T['BLD-dispense.csv'].push(Object.assign({ id: 'dsp-10' }, u));
  assert.ok(B.list(T, 'sub-a').some((b) => b.row.id === 'dsp-10'));
});

test('the answer: Saved only when the script says saved; waiting for approval and kept on this device are not Saved; a refusal is said @regression', () => {
  assert.equal(B.answer({ ok: true, result: { status: 'saved', id: 'dsp-9' } }).text, 'Saved');
  assert.deepEqual(B.answer({ ok: true, result: { status: 'queued', id: 'dsp-9', pending_id: 'p1' } }), { wait: true, text: 'Sent: waiting for approval' });
  assert.equal(B.answer({ ok: false, kept: true }).wait, true);
  assert.equal(B.answer({ ok: false, message: 'That dose has already been amended or removed.' }).text, 'Not saved: That dose has already been amended or removed.');
  assert.equal(B.answer({ ok: false, code: 'X' }, (r) => 'Not saved: ' + r.code).text, 'Not saved: X');
});

test('list with no dog id gives batches closed with no reason only (a batch belongs to no dog)', () => {
  const T = {
    'BLD-med_batch.csv': [
      { id: 'mbt-1', product: 'Pretend drops', batch: 'B2', received_on: '2026-10-01' },
      { id: 'mbt-2', product: 'Pretend drops', batch: 'B2', received_on: '2026-10-01', corrects_id: 'mbt-1', end_reason: 'No reason given' },
      { id: 'mbt-3', product: 'Pretend paste', batch: 'B3', corrects_id: 'mbt-9', end_reason: 'Used up' }],
    'BLD-dispense.csv': [{ id: 'd1', subject_id: 'sub-1', outcome: 'not_given' }]
  };
  const out = B.list(T, '');
  assert.deepEqual(out.map((b) => [b.table, b.row.id, b.kind, b.what]), [['med_batch', 'mbt-2', 'ended', 'Batch closed: batch B2']]);
  assert.equal(B.list(T, 'sub-1').some((b) => b.table === 'med_batch'), false);
});
