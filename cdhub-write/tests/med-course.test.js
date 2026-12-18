'use strict';
/**
 * Medicine courses (owner 1 Dec 2026: "start today, give med A twice daily for 7 days"): a course is a plan, each planned
 * dose a slot; a slot is given, late or not given by a dispense row with the course id and the slot, or missed once it
 * is past the owner's meds.missed_after_minutes (default 120). Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../cdhub/med-course.js');

const course = { id: 'crs-1', subject_id: 'sub-a', product: 'Pretend tablet', times: '08:00|18:00', start_on: '2026-11-28', days: '7' };

test('twice a day for 7 days is 14 slots from the start date @regression', () => {
  const s = C.slots(course);
  assert.equal(s.length, 14);
  assert.equal(s[0], '2026-11-28T08:00');
  assert.equal(s[13], '2026-12-04T18:00');
  assert.equal(C.lastDay(course), '2026-12-04');
  assert.equal(C.slots({ times: '18:00|08:00', start_on: '2026-12-01', end_on: '2026-12-02' }).join(','), '2026-12-01T08:00,2026-12-01T18:00,2026-12-02T08:00,2026-12-02T18:00');
});

test('given, late, not given, missed after 2 hours, due today and later; progress counts them @regression', () => {
  const doses = [
    { course_id: 'crs-1', planned_at: '2026-11-28T08:00', outcome: 'given' },
    { course_id: 'crs-1', planned_at: '2026-11-28T18:00', outcome: 'late' },
    { course_id: 'crs-1', planned_at: '2026-11-29T08:00', outcome: 'not_given' },
    { course_id: 'other', planned_at: '2026-11-29T18:00', outcome: 'given' }
  ];
  const p = C.plan(course, doses, '2026-12-01T09:30', 120);
  const st = Object.fromEntries(p.map((x) => [x.at, x.st]));
  assert.equal(st['2026-11-28T08:00'], 'given');
  assert.equal(st['2026-11-28T18:00'], 'late');
  assert.equal(st['2026-11-29T08:00'], 'not_given');
  assert.equal(st['2026-11-29T18:00'], 'missed');       // another course's dose does not count
  assert.equal(st['2026-12-01T08:00'], 'due');          // 90 minutes past: not missed yet
  assert.equal(st['2026-12-01T18:00'], 'due');
  assert.equal(st['2026-12-02T08:00'], 'later');
  const g = C.progress(p);
  assert.equal(g.given, 2); assert.equal(g.total, 14); assert.equal(g.next, '2026-12-01T08:00');
  assert.equal(g.missed, 3);   // missed 29th 18:00 and both on the 30th; not given (29th 08:00) is not missed
  assert.equal(C.plan(course, doses, '2026-12-01T10:01', 120).find((x) => x.at === '2026-12-01T08:00').st, 'missed');
  assert.equal(C.plan(course, doses, '2026-12-01T10:01', 240).find((x) => x.at === '2026-12-01T08:00').st, 'due');
});

test('a dose recorded as not given was decided, so it is not counted as missed; only a slot with no record is @regression', () => {
  const doses = [{ course_id: 'crs-1', planned_at: '2026-11-29T08:00', outcome: 'not_given', outcome_reason: '' }];
  const g = C.progress(C.plan(course, doses, '2026-12-01T09:30', 120));
  assert.equal(g.missed, 5);   // nothing recorded: 28th 08:00 and 18:00, 29th 18:00, both on the 30th; the 29th 08:00 not given is not missed
});

test('a stopped course takes the slots not yet given off the list; the owner rule sets the missed time', () => {
  const stopped = Object.assign({}, course, { end_reason: 'Vet stopped it', end_on: '2026-12-01' });
  const p = C.plan(stopped, [], '2026-12-01T09:00', 120);
  assert.equal(p.find((x) => x.at === '2026-12-01T18:00').st, 'stopped');
  assert.equal(p.find((x) => x.at === '2026-12-03T08:00').st, 'stopped');
  assert.equal(p.find((x) => x.at === '2026-11-30T08:00').st, 'missed');
  assert.equal(C.progress(p).total, 6);   // 28th to 30th; from the stop on, nothing more is planned
  assert.equal(C.missedAfter([{ rule_key: 'meds.missed_after_minutes', value: '45', effective_from: '2026-11-01' }], '2026-12-01'), 45);
  assert.equal(C.missedAfter([{ rule_key: 'meds.missed_after_minutes', value: '45', effective_from: '2027-01-01' }], '2026-12-01'), 120);
  assert.equal(C.missedAfter([], '2026-12-01'), 120);
});

test('a changed course is the newest row; doses keep pointing at its first row', () => {
  const rows = [course, Object.assign({}, course, { id: 'crs-2', corrects_id: 'crs-1', days: '10' }), { id: 'crs-9', subject_id: 'sub-b', times: '08:00', start_on: '2026-12-01', days: '1' }];
  const cur = C.current(rows, 'sub-a');
  assert.deepEqual(cur.map((r) => r.id), ['crs-2']);
  assert.equal(C.rootId(rows, cur[0]), 'crs-1');
});

test('register and card: two course doses on one day are two doses; amended, removed and not-given rows are not doses @regression', () => {
  const R = require('../../cdhub/meds-rows.js');
  assert.notEqual(R.doseKey('sub-a', '2026-12-01', 'Pretend tablet', '2026-12-01T08:00'), R.doseKey('sub-a', '2026-12-01', 'Pretend tablet', '2026-12-01T18:00'));
  assert.equal(R.doseKey('sub-a', '2026-12-01', 'Pretend tablet'), R.doseKey('sub-a', '2026-12-01', 'pretend  TABLET'));
  const rows = [{ id: 'a' }, { id: 'b', corrects_id: 'a' }, { id: 'c', outcome: 'not_given' }, { id: 'd' }];
  const skip = R.notDoses(rows);
  assert.deepEqual(rows.filter((r) => !skip(r)).map((r) => r.id), ['b', 'd']);
});

test('medicines register: a removed dose and an amended original are not printed; the amendment prints once @regression', () => {
  const Reg = require('../../cdhub/meds-register.js');
  const d = (id, over) => Object.assign({ id, subject_id: 'sub-a', given_on: '2026-11-20', product: 'Pretend tablet', dose_volume: '1 tablet' }, over);
  const rows = [
    d('a1'), d('a2', { corrects_id: 'a1', dose_volume: '2 tablets', change_reason: 'wrong dose typed' }),   // amended: a2 replaces a1
    d('b1', { given_on: '2026-11-21', product: 'Pretend drops' }), d('b2', { given_on: '2026-11-21', product: 'Pretend drops', corrects_id: 'b1', end_reason: 'Entered twice' }),   // removed
    d('c1', { given_on: '2026-11-22', product: 'Other tablet', dose_volume: '1' })
  ];
  const out = Reg.combine(rows, [], [], '2026-12-01');
  assert.deepEqual(out.map((r) => r.id).sort(), ['a2', 'c1']);
});
