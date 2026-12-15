'use strict';
/**
 * Repeating courses (1.5.54 site part): a course repeats every day (blank, as before), every N days, or on the Nth
 * weekday of each month (5 = the last); doses, when set, is the most slots there are. An imported course (how_recorded
 * import) is a series that began before it was entered: unrecorded slots on days before it was entered are history,
 * not missed. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../cdhub/med-course.js');

const base = { id: 'crs-1', subject_id: 'sub-a', product: 'Pretend tablet', times: '08:00|18:00', start_on: '2026-11-28', days: '7' };

test('blank repeat plans exactly as before: every day, no slot cap on a long course', () => {
  const plain = C.slots(base);
  assert.deepEqual(C.slots(Object.assign({}, base, { repeat: '' })), plain);
  assert.deepEqual(C.slots(Object.assign({}, base, { repeat: 'daily' })), plain);
  assert.equal(plain.length, 14);
  assert.equal(C.slots({ times: '08:00|18:00', start_on: '2026-01-01', days: '365' }).length, 730);   // 2 a day for a year: not cut to 400
  assert.equal(C.lastDay(base), '2026-12-04');
  const doses = [{ course_id: 'crs-1', planned_at: '2026-11-28T08:00', outcome: 'given' }];
  assert.deepEqual(C.plan(Object.assign({}, base, { repeat: '' }), doses, '2026-12-01T09:30', 120), C.plan(base, doses, '2026-12-01T09:30', 120));
});

test('1st Saturday of the month, 4 doses: from the first match on or after the start, and stops at 4', () => {
  const c = { times: '09:00', start_on: '2026-01-10', repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat', doses: '4' };
  assert.deepEqual(C.slots(c), ['2026-02-07T09:00', '2026-03-07T09:00', '2026-04-04T09:00', '2026-05-02T09:00']);
  assert.equal(C.lastDay(c), '2026-05-02');
  assert.deepEqual(C.slots(Object.assign({}, c, { start_on: '2026-01-03' })).slice(0, 1), ['2026-01-03T09:00']);   // the start day itself counts
});

test('last Saturday (5) is the 5th in a five-Saturday month and the 4th otherwise; 4th is never the last there', () => {
  const c = { times: '09:00', start_on: '2026-01-01', end_on: '2026-02-28', repeat: 'monthly_nth_weekday', repeat_n: '5', repeat_weekday: 'sat' };
  assert.deepEqual(C.slots(c), ['2026-01-31T09:00', '2026-02-28T09:00']);   // January 2026 has five Saturdays, February four
  assert.deepEqual(C.slots(Object.assign({}, c, { repeat_n: '4' })), ['2026-01-24T09:00', '2026-02-28T09:00']);
  assert.deepEqual(C.slots(Object.assign({}, c, { start_on: '2026-12-01', end_on: '2027-01-31' })), ['2026-12-26T09:00', '2027-01-30T09:00']);   // across a new year
});

test('every 28 days keeps its time of day across both clock changes', () => {
  const spring = C.slots({ times: '09:00', start_on: '2026-03-01', end_on: '2026-04-30', repeat: 'every_n_days', repeat_n: '28' });
  assert.deepEqual(spring, ['2026-03-01T09:00', '2026-03-29T09:00', '2026-04-26T09:00']);   // 29 Mar: the clocks go forward
  const autumn = C.slots({ times: '09:00', start_on: '2026-09-27', end_on: '2026-11-30', repeat: 'every_n_days', repeat_n: '28' });
  assert.deepEqual(autumn, ['2026-09-27T09:00', '2026-10-25T09:00', '2026-11-22T09:00']);   // 25 Oct: the clocks go back
});

test('doses stops the series before its end date; days and an end date still end it when they come first', () => {
  const c = { times: '08:00|18:00', start_on: '2026-12-01', days: '7', doses: '3' };
  assert.deepEqual(C.slots(c), ['2026-12-01T08:00', '2026-12-01T18:00', '2026-12-02T08:00']);
  assert.equal(C.slots(Object.assign({}, c, { doses: '40' })).length, 14);
  assert.equal(C.slots({ times: '09:00', start_on: '2026-12-01', doses: '5', repeat: 'every_n_days', repeat_n: '3' }).pop(), '2026-12-13T09:00');
});

test('an imported series: slots before the day it was entered are history, later ones are planned as usual', () => {
  const c = { id: 'crs-i', times: '09:00', start_on: '2026-10-01', repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat', doses: '4', how_recorded: 'import', set_at: '2026-12-01T10:00:00.000Z' };
  const doses = [{ course_id: 'crs-i', planned_at: '2026-10-03T09:00', outcome: 'given' }];
  const p = C.plan(c, doses, '2026-12-20T12:00', 120);
  assert.deepEqual(p.map((x) => x.st), ['given', 'history', 'missed', 'later']);   // 3 Oct given, 7 Nov history (before 1 Dec), 5 Dec missed, 2 Jan later
  const p2 = C.plan(c, doses, '2027-01-02T09:30', 120);
  assert.equal(p2[3].st, 'due');
  const g = C.progress(p2);
  assert.equal(g.total, 3); assert.equal(g.given, 1); assert.equal(g.missed, 1);   // history is not counted
  assert.equal(C.plan(Object.assign({}, c, { how_recorded: '' }), doses, '2027-01-02T12:00', 120)[1].st, 'missed');   // entered in the app: missed as before
});

test('a changed imported course keeps its history: importedAt finds the imported row its chain began from', () => {
  const rows = [
    { id: 'r1', how_recorded: 'import', set_at: '2026-12-01T10:00:00.000Z' },
    { id: 'r2', corrects_id: 'r1', set_at: '2026-12-05T10:00:00.000Z' },
    { id: 'x1', set_at: '2026-12-05T10:00:00.000Z' }
  ];
  assert.equal(C.importedAt(rows, rows[1]), '2026-12-01T10:00:00.000Z');
  assert.equal(C.importedAt(rows, rows[2]), '');
  const c = { times: '09:00', start_on: '2026-11-01', days: '10' };
  assert.equal(C.plan(c, [], '2026-12-02T12:00', 120, 'r1', '2026-12-01')[0].st, 'history');
  assert.equal(C.plan(c, [], '2026-12-02T12:00', 120, 'r1', '')[0].st, 'missed');
});

test('a stop row with no length of its own still shows its doses up to the stop', () => {
  const stopRow = { times: '08:00|18:00', start_on: '2026-11-28', end_on: '2026-12-01', end_reason: 'Vet stopped it' };
  const p = C.plan(stopRow, [{ course_id: 'r', planned_at: '2026-11-28T08:00', outcome: 'given' }], '2026-12-01T09:00', 120, 'r');
  assert.equal(p.length, 8);
  assert.equal(C.progress(p).given, 1);
});

test('repeat words', () => {
  assert.equal(C.repeatWords({}), '');
  assert.equal(C.repeatWords({ repeat: 'every_n_days', repeat_n: '28' }), 'every 28 days');
  assert.equal(C.repeatWords({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat' }), '1st Saturday of the month');
  assert.equal(C.repeatWords({ repeat: 'monthly_nth_weekday', repeat_n: '5', repeat_weekday: 'mon' }), 'last Monday of the month');
});
