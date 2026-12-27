'use strict';
/** Due groups (BLDDueGroups.group): Today, This week, Needed now, When needed. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../cdhub/due-groups.js');

const TODAY = '2027-03-10';   // a Wednesday
const job = (o) => Object.assign({ type_key: 'k', label: 'Job', every_days: 7, status: 'ok', next_due: '', last_done: '', days_late: 0 }, o);
const keys = (list) => list.map((r) => r.key);

test('a daily job not done today is in Today; done today it is not listed @regression', () => {
  const g = L.group([
    job({ type_key: 'd1', label: 'Daily one', every_days: 1, status: 'today', next_due: TODAY, last_done: '2027-03-09' }),
    job({ type_key: 'd2', label: 'Daily two', every_days: 1, status: 'ok', next_due: '2027-03-11', last_done: TODAY })
  ], { today: TODAY });
  assert.deepEqual(keys(g.today), ['d1']);
  assert.equal(g.today[0].daily, true);
  assert.equal(g.today[0].text, 'Due today');
  assert.deepEqual(keys(g.week), []);
});

test('late, never and due today weekly jobs are in Today with their words, daily jobs first @regression', () => {
  const g = L.group([
    job({ type_key: 'w1', label: 'Weekly late', status: 'late', next_due: '2027-03-07', last_done: '2027-02-28', days_late: 3 }),
    job({ type_key: 'w2', label: 'Weekly never', status: 'never', never: true }),
    job({ type_key: 'w3', label: 'Weekly today', status: 'today', next_due: TODAY, last_done: '2027-03-03' }),
    job({ type_key: 'd1', label: 'Daily', every_days: 1, status: 'today', next_due: TODAY })
  ], { today: TODAY });
  assert.deepEqual(keys(g.today), ['d1', 'w1', 'w2', 'w3']);
  assert.deepEqual(g.today.map((r) => r.text), ['Due today', 'Late by 3 days', 'Never recorded', 'Due today']);
});

test('a job due within the next 6 days is in This week as "due by <Day d Mon>"; later ones are not listed @regression', () => {
  const g = L.group([
    job({ type_key: 'w1', label: 'Soon', next_due: '2027-03-12', last_done: '2027-03-05' }),
    job({ type_key: 'w2', label: 'Edge', next_due: '2027-03-16', last_done: '2027-03-09' }),
    job({ type_key: 'w3', label: 'Later', next_due: '2027-03-17', last_done: '2027-03-10' }),
    job({ type_key: 'w4', label: 'Next year', next_due: '2028-01-04', last_done: '2027-12-28' })
  ], { today: TODAY });
  assert.deepEqual(keys(g.week), ['w1', 'w2']);
  assert.deepEqual(g.week.map((r) => r.text), ['due by Fri 12 Mar', 'due by Tue 16 Mar']);
  assert.equal(L.weekDay('2028-01-04', TODAY), 'Tue 4 Jan 2028');
});

test('an as-needed job with no trigger sits in When needed with its last date', () => {
  const g = L.group([
    job({ type_key: 'a1', label: 'Bravo', every_days: null, status: 'as_needed', last_done: '2027-02-01' }),
    job({ type_key: 'a2', label: 'Alpha', every_days: null, status: 'as_needed' })
  ], { today: TODAY });
  assert.deepEqual(keys(g.whenNeeded), ['a2', 'a1']);
  assert.deepEqual(g.whenNeeded.map((r) => r.text), ['none recorded', 'last 1 Feb']);
  assert.deepEqual(keys(g.needed), []);
});

test('a room_left trigger puts an as-needed job in Needed now once a dog leaves after its last record @regression', () => {
  const rules = [{ rule_key: 'job.needed_when.room_emptied', value: 'room_left', effective_from: '2027-01-01' }];
  const occupancy = [
    { subject_id: 'sub-1', area_id: 'area-1', moved_in: '2027-01-02', moved_out: '2027-03-08' },
    { subject_id: 'sub-2', area_id: 'area-2', moved_in: '2027-01-02', moved_out: '2027-03-11' }   // after today: not yet
  ];
  const jobs = [job({ type_key: 'room_emptied', label: 'Room emptied', every_days: null, status: 'as_needed', last_done: '2027-03-01' })];
  const g = L.group(jobs, { today: TODAY, rules, occupancy });
  assert.deepEqual(keys(g.needed), ['room_emptied']);
  assert.equal(g.needed[0].text, 'room left 8 Mar');
  assert.deepEqual(keys(g.whenNeeded), []);

  const done = L.group([Object.assign({}, jobs[0], { last_done: '2027-03-09' })], { today: TODAY, rules, occupancy });
  assert.deepEqual(keys(done.needed), [], 'recorded after the dog left: not needed');
  assert.deepEqual(keys(done.whenNeeded), ['room_emptied']);

  const other = L.group(jobs, { today: TODAY, rules, occupancy, areaId: 'area-2' });
  assert.deepEqual(keys(other.needed), [], 'another room: its dog has not left yet');
});

test('room_left reads real move and leaving rows: the next stay row elsewhere is the day the area was left @regression', () => {
  const rules = [{ rule_key: 'job.needed_when.room_reset', value: 'room_left', effective_from: '2027-01-01' }];
  const occupancy = [
    // a move: a new row in the new area, moved_out left blank on the old one
    { subject_id: 'sub-1', area_id: 'area-1', moved_in: '2027-01-02', moved_out: '', off_site_kind: '' },
    { subject_id: 'sub-1', area_id: 'area-2', moved_in: '2027-03-05', moved_out: '', off_site_kind: '' },
    // leaving the site: a row with no area, off_site_kind set
    { subject_id: 'sub-2', area_id: 'area-3', moved_in: '2027-01-02', moved_out: '', off_site_kind: '' },
    { subject_id: 'sub-2', area_id: '', moved_in: '2027-03-08', moved_out: '', off_site_kind: 'sold', classification: 'Collected' },
    // still in its area: no later row
    { subject_id: 'sub-3', area_id: 'area-4', moved_in: '2027-01-02', moved_out: '', off_site_kind: '' },
    // a move booked after today does not count yet
    { subject_id: 'sub-3', area_id: 'area-5', moved_in: '2027-03-12', moved_out: '', off_site_kind: '' }
  ];
  const jobs = [job({ type_key: 'room_reset', label: 'Area reset', every_days: null, status: 'as_needed', last_done: '2027-03-01' })];
  assert.equal(L.roomLeft(occupancy, TODAY), '2027-03-08');
  assert.equal(L.roomLeft(occupancy, TODAY, 'area-1'), '2027-03-05', 'moved to another area');
  assert.equal(L.roomLeft(occupancy, TODAY, 'area-3'), '2027-03-08', 'left the site');
  assert.equal(L.roomLeft(occupancy, TODAY, 'area-2'), '', 'still there');
  assert.equal(L.roomLeft(occupancy, TODAY, 'area-4'), '', 'its move is after today');
  const g = L.group(jobs, { today: TODAY, rules, occupancy });
  assert.deepEqual(keys(g.needed), ['room_reset']);
  assert.equal(g.needed[0].text, 'room left 8 Mar');
  const done = L.group([Object.assign({}, jobs[0], { last_done: '2027-03-09' })], { today: TODAY, rules, occupancy });
  assert.deepEqual(keys(done.needed), [], 'recorded after the last area was left');
});

test('a rule row not yet in force, or an unknown trigger, leaves the job in When needed', () => {
  const occupancy = [{ subject_id: 'sub-1', area_id: 'area-1', moved_out: '2027-03-08' }];
  const jobs = [job({ type_key: 'room_emptied', every_days: null, status: 'as_needed' })];
  const later = [{ rule_key: 'job.needed_when.room_emptied', value: 'room_left', effective_from: '2027-04-01' }];
  const odd = [{ rule_key: 'job.needed_when.room_emptied', value: 'something_else', effective_from: '2027-01-01' }];
  assert.deepEqual(keys(L.group(jobs, { today: TODAY, rules: later, occupancy }).whenNeeded), ['room_emptied']);
  assert.deepEqual(keys(L.group(jobs, { today: TODAY, rules: odd, occupancy }).whenNeeded), ['room_emptied']);
});
