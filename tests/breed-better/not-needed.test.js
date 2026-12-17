'use strict';
// Breed Better calendar: Not needed (the owner 17 Dec 2026: every missed or due item gets Complete and Not needed; Not needed
// never counts as missing). check_log rows, check_type_id bb_check: item '<criterion id>' closes the due date in happened_at;
// '<criterion id>:all' says the check does not apply to this animal at all; a later row, outcome needed, note_for_id = the marker, undoes
// it. Invented rows only.
const test = require('node:test');
const assert = require('node:assert');
const View = require('../../breed-better/hub-view.js');

const esc = (s) => String(s).replace(/[&<>"]/g, '');
/** An invented scheme: target 60% of points available, a must-pass band with a female-only line, a judged points line. */
function T(extra) {
  return Object.assign({
    'BLD-score_scheme.csv': [{ id: 's1', name: 'Invented', species_id: 'dog', status: 'active', effective_from: '2026-01-01', target_points: '60', target_is: 'percent' }],
    'BLD-score_band.csv': [
      { id: 'g', scheme_id: 's1', kind: 'gate', label: 'Section G', colour: 'red', sort_order: '1', icon_key: 'star', line_colour: '#ee4035', icon_light: '#ca362d', icon_dark: '#f0625a' },
      { id: 'a', scheme_id: 's1', kind: 'points', label: 'Section A', colour: 'purple', sort_order: '2', icon_key: 'target' },
      { id: 'h', scheme_id: 's1', kind: 'points', label: 'Section B', colour: 'orange', sort_order: '3', icon_key: 'no-such-icon' },
      { id: 's', scheme_id: 's1', kind: 'status', label: 'Status', colour: 'black', sort_order: '4' }],
    'BLD-score_criterion.csv': [
      { id: 'c1', scheme_id: 's1', band_id: 'g', key: 'k1', label: 'Check One', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on', valid_months: '12', due_soon_days: '30', lapsed_affects_verdict: 'FALSE', proof_label: 'a signed certificate' },
      { id: 'c2', scheme_id: 's1', band_id: 'g', key: 'k2', label: 'Check Two', evidence_source: 'BLD-exam2', answer_field: 'r', date_field: 'on', applies_to: 'sex=F' },
      { id: 'j1', scheme_id: 's1', band_id: 'a', key: 'look', label: 'Looks answer', evidence_source: 'judged' },
      { id: 'p1', scheme_id: 's1', band_id: 'h', key: 'pk', label: 'Points check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [
      { id: 'x1', criterion_id: 'c1', answer_match: 'is:ok', gate_outcome: 'pass' }, { id: 'x2', criterion_id: 'c1', answer_match: 'any', gate_outcome: 'fail' },
      { id: 'x3', criterion_id: 'c2', answer_match: 'is:ok', gate_outcome: 'pass' }, { id: 'x4', criterion_id: 'c2', answer_match: 'any', gate_outcome: 'fail' },
      { id: 'x5', criterion_id: 'j1', answer_match: 'is:Yes', points: '5' }, { id: 'x6', criterion_id: 'j1', answer_match: 'any', points: '0' },
      { id: 'x7', criterion_id: 'p1', answer_match: 'is:ok', points: '10' }, { id: 'x8', criterion_id: 'p1', answer_match: 'any', points: '0' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'f1' }, { id: 'e2', scheme_id: 's1', subject_id: 'm1' }],
    'BLD-subject.csv': [{ id: 'f1', name: 'Test Dog A', sex: 'F', dob: '2022-01-01' }, { id: 'm1', name: 'Test Dog B', sex: 'M', dob: '2022-01-01' }],
    'BLD-exam.csv': [
      { id: 'r1', subject_id: 'f1', r: 'ok', on: '2025-11-20' }, { id: 'r0', subject_id: 'f1', r: 'old', on: '2024-01-02' },
      { id: 'r2', subject_id: 'm1', r: 'ok', on: '2025-11-07' }],
    'BLD-exam2.csv': [{ id: 'q1', subject_id: 'f1', r: 'ok', on: '2026-02-03', document_id: 'FAKE-DOC' }],
    'BLD-score_judgement.csv': [{ id: 'jd1', subject_id: 'f1', criterion_id: 'look', answer: 'Yes', judged_on: '2026-09-01', judged_by: 'Owner' }]
  }, extra);
}
const TODAY = '2026-11-13';
const v = (t, more) => Object.assign({ T: t || T(), today: TODAY, esc }, more);
const mark = (o) => Object.assign({ check_type_id: 'bb_check', outcome: 'not_needed', taken_by: 'Staff', taken_at: '2026-11-10T09:00:00Z' }, o);
const kindOf = (t, dog, check) => View.calItems(View.compute(v(t)), TODAY, t).filter((x) => x.id === dog && x.check === check && x.kind !== 'done').map((x) => [x.kind, x.date]);

test('@regression Not needed for the due date it covers closes that overdue item and it is never counted as due', () => {
  const plain = T();
  assert.deepEqual(kindOf(plain, 'm1', 'Check One'), [['overdue', '2026-11-07']]);
  const t = T({ 'BLD-check_log.csv': [mark({ id: 'nn1', subject_id: 'm1', item: 'c1', happened_at: '2026-11-07T12:00:00+00:00' })] });
  assert.deepEqual(kindOf(t, 'm1', 'Check One'), [['notneeded', '2026-11-07']]);
  const n0 = View.calCounts(View.calItems(View.compute(v(plain)), TODAY, plain)), n1 = View.calCounts(View.calItems(View.compute(v(t)), TODAY, t));
  assert.equal(n1.due, n0.due - 1);
  assert.equal(n1.done, n0.done + 1);
});

test('a Not needed for another due date leaves this one due', () => {
  const t = T({ 'BLD-check_log.csv': [mark({ id: 'nn1', subject_id: 'f1', item: 'c1', happened_at: '2025-11-20T12:00:00+00:00' })] });
  assert.deepEqual(kindOf(t, 'f1', 'Check One'), [['due', '2026-11-20']]);
});

test('@regression does not apply to this animal (<criterion>:all) closes a never-recorded line; an Undo row brings it back', () => {
  const base = { 'BLD-score_judgement.csv': [] };
  assert.deepEqual(kindOf(T(base), 'm1', 'Looks answer'), [['missing', '']]);
  const marked = [mark({ id: 'nn2', subject_id: 'm1', item: 'j1:all', happened_at: '2026-11-12T10:00:00+00:00' })];
  assert.deepEqual(kindOf(T(Object.assign({ 'BLD-check_log.csv': marked }, base)), 'm1', 'Looks answer'), [['notneeded', '2026-11-12']]);
  const undone = marked.concat([{ id: 'nn3', check_type_id: 'bb_check', subject_id: 'm1', item: 'j1:all', outcome: 'needed', note_for_id: 'nn2' }]);
  assert.deepEqual(kindOf(T(Object.assign({ 'BLD-check_log.csv': undone }, base)), 'm1', 'Looks answer'), [['missing', '']]);
});

test('@regression the Calendar offers Not needed on due items only when the host can save it, and Done shows who and Undo', () => {
  View.setTab('cal');
  const without = View.page(v());
  const t = T({ 'BLD-check_log.csv': [mark({ id: 'nn1', subject_id: 'm1', item: 'c1', happened_at: '2026-11-07T12:00:00+00:00', note: 'Retired' })] });
  View.setState({ cal: 'due' });
  const due = View.page(v(T(), { nn: () => Promise.resolve({}) }));
  View.setState({ cal: 'done', month: '2026-11' });
  const done = View.page(v(t, { nn: () => Promise.resolve({}) }));
  View.setState({ cal: 'due', month: '' });
  View.setTab('dogs');
  assert.doesNotMatch(without, /data-bb-nn/);
  assert.match(due, /data-bb-nn="m1\|c1\|2026-11-07">Not needed</);
  assert.match(done, /Not needed[\s\S]*Staff[\s\S]*Retired/);
  assert.match(done, /data-bb-nn-undo="m1\|c1\|nn1">Undo</);
});
