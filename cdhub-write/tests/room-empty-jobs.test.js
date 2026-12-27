'use strict';
/** A room marked empty (room.empty need rows): one open row from a day, ended by a later one-day row on the last empty day or
 *  by a placement there. While empty its room jobs are not due, never late and never a gap; afterwards they count from the
 *  last empty day. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../../cdhub/staff/lib/needs.js');
const O = require('../../cdhub/staff/lib/occupancy.js');
const D = require('../../cdhub/staff/lib/due.js');
const C = require('../../cdhub/job-calendar.js');
const Y = require('../../cdhub/yearly-print.js');

const ROOM = 'area-x';
const E = (from, to) => ({ need_type: 'room.empty', target_table: 'area', target_id: ROOM, from_date: from, to_date: to || '' });
const OPEN = [E('2025-01-01')];
const ENDED = [E('2025-01-01'), E('2026-03-09', '2026-03-09')];   // In use from the day after the one-day row

test('the newest row decides: an open row covers every later day, a later one-day row ends it, rows added out of order still read by date @regression', () => {
  assert.equal(N.latestSays(OPEN, 'room.empty', 'area', ROOM, '2024-12-31'), false);
  assert.equal(N.latestSays(OPEN, 'room.empty', 'area', ROOM, '2026-03-15'), true);
  assert.equal(N.latestSays(ENDED, 'room.empty', 'area', ROOM, '2026-03-08'), true);
  assert.equal(N.latestSays(ENDED, 'room.empty', 'area', ROOM, '2026-03-09'), true);
  assert.equal(N.latestSays(ENDED, 'room.empty', 'area', ROOM, '2026-03-10'), false);
  const later = ENDED.concat([E('2026-05-01')]);   // marked empty again
  assert.equal(N.latestSays(later, 'room.empty', 'area', ROOM, '2026-04-01'), false);
  assert.equal(N.latestSays(later, 'room.empty', 'area', ROOM, '2026-05-02'), true);
  const shuffled = [E('2026-05-01'), E('2026-01-01', '2026-01-31')];
  assert.equal(N.latestSays(shuffled, 'room.empty', 'area', ROOM, '2026-05-10'), true);
  assert.equal(N.latestSays(shuffled, 'room.empty', 'area', ROOM, '2026-02-10'), false);
  assert.equal(N.latestSays([], 'room.empty', 'area', ROOM, '2026-02-10'), false);
});

test('a placement wins over the row: the room is not empty from the day a subject is there, and the empty period ended the day before @regression', () => {
  const occ = [{ subject_id: 'sub-1', area_id: 'area-y', moved_in: '2024-06-01' }, { subject_id: 'sub-1', area_id: ROOM, moved_in: '2026-03-12' }];
  assert.equal(O.emptyOn(ROOM, '2026-03-11', OPEN, occ), true);
  assert.equal(O.emptyOn(ROOM, '2026-03-12', OPEN, occ), false);
  assert.equal(O.emptyEnded(ROOM, '2026-03-20', OPEN, occ), '2026-03-11');
  assert.equal(O.emptyEnded(ROOM, '2026-03-11', OPEN, occ), '');
  assert.equal(O.emptyEnded(ROOM, '2026-03-20', ENDED, []), '2026-03-09');
  assert.equal(O.emptyEnded(ROOM, '2026-03-20', [], []), '');
});

const TYPES = [
  { id: 'ct-dis', type_key: 'disinfected', label: 'Disinfected', target: 'area', every_days: '7', active: 'true', effective_from: '2024-01-01' },
  { id: 'ct-deep', type_key: 'deep_clean', label: 'Deep clean', target: 'area', every_days: '7', active: 'true', effective_from: '2024-01-01' },
  { id: 'ct-iso', type_key: 'iso_clean', label: 'Isolation clean', target: 'area', every_days: '1', active: 'true', effective_from: '2024-01-01', only_in_areas: ROOM }
];
const LOGS = [{ id: 'l1', check_type_id: 'ct-dis', area_id: ROOM, outcome: 'ok', taken_at: '2024-12-01T10:00:00Z', happened_at: '2024-12-01T10:00:00Z' }];

test('room jobs are not due while the room is empty, and count from the last empty day once it is in use @regression', () => {
  const before = D.forTarget(TYPES, LOGS, { area_id: ROOM, roomDogIds: [] }, '2026-03-15');
  assert.ok(before.some((j) => j.type_key === 'disinfected' && j.status === 'late'), 'without the row: late since 2024');
  assert.deepEqual(D.forTarget(TYPES, LOGS, { area_id: ROOM, roomDogIds: [], areaEmpty: true }, '2026-03-15'), []);
  const after = D.forTarget(TYPES, LOGS, { area_id: ROOM, roomDogIds: ['sub-1'], areaEmptyTo: '2026-03-09' }, '2026-03-12');
  const dis = after.find((j) => j.type_key === 'disinfected'), deep = after.find((j) => j.type_key === 'deep_clean');
  assert.equal(dis.status, 'ok');
  assert.equal(dis.next_due, '2026-03-16');
  assert.equal(deep.status, 'ok', 'never recorded: counts from the last empty day too');
  const late = D.forTarget(TYPES, LOGS, { area_id: ROOM, roomDogIds: ['sub-1'], areaEmptyTo: '2026-03-09' }, '2026-03-20');
  assert.equal(late.find((j) => j.type_key === 'disinfected').status, 'late');
  const t = D.dueTargets(TYPES, LOGS, { areas: [{ id: ROOM, dogIds: [], empty: true }] }, '2026-03-15');
  assert.deepEqual(t, []);
});

test('the daily calendar of a job limited to an empty room shows no missed day while empty, and missed days again once in use @regression', () => {
  const logs = [{ id: 'c1', check_type_id: 'ct-iso', outcome: 'ok', taken_at: '2024-11-01T10:00:00Z', happened_at: '2024-11-01T10:00:00Z' }];
  const v = (req) => ({ today: '2026-03-15', types: TYPES, dogs: [], logs: logs, rules: [], areas: [{ id: ROOM, use: 'isolation' }], req: req, occupancy: [], esc: String });
  const st = (req, iso) => C.month(v(req), 'iso_clean', '2026-03').cells.find((c) => c.iso === iso).state;
  assert.equal(st([], '2026-03-05'), 'missed', 'without the row');
  assert.equal(st(OPEN, '2026-03-05'), 'off');
  assert.equal(st(OPEN, '2026-03-15'), 'off');
  assert.equal(st(ENDED, '2026-03-05'), 'off');
  assert.equal(st(ENDED, '2026-03-12'), 'missed');
});

test('the yearly print and the Checks register leave an empty room out, and list it again once it is in use @regression', () => {
  const types = [{ id: 't-room', type_key: 'type_room', label: 'Type room', target: 'area', every_days: '1', effective_from: '2026-01-01' }];
  const logs = [{ id: 'l1', check_type_id: 't-room', area_id: ROOM, outcome: 'ok', taken_at: '2026-01-02T10:00:00Z', happened_at: '2026-01-02T10:00:00Z' }];
  const areas = [{ id: ROOM, name: 'Room X', onSite: true }];
  const ctx = (req) => ({ today: '2026-06-15', kennel: 'Sample', printed: '15 Jun 2026', types: types, logs: logs, dogs: [], areas: areas, tables: {},
    requirements: req, dogName: () => '', areaName: () => 'Room X' });
  const missed = (req, ym) => Y.missedFor(ctx(req), ym, '2026-06-15').filter((m) => m.area_id === ROOM).length;
  assert.ok(missed([], '2026-05') > 0, 'without the row: every day of May missed');
  assert.equal(missed(OPEN, '2026-05'), 0);
  const inUse = [E('2025-01-01'), E('2026-04-30', '2026-04-30')];
  assert.equal(missed(inUse, '2026-04'), 0);
  assert.ok(missed(inUse, '2026-05') > 0);
});

test('a room emptied part-way through the year: the print and the register owe its jobs before that day and none after, whatever today says @regression', () => {
  const types = [{ id: 't-room', type_key: 'type_room', label: 'Type room', target: 'area', every_days: '1', effective_from: '2026-01-01' }];
  const logs = [{ id: 'l1', check_type_id: 't-room', area_id: ROOM, outcome: 'ok', taken_at: '2026-01-02T10:00:00Z', happened_at: '2026-01-02T10:00:00Z' }];
  const areas = [{ id: ROOM, name: 'Room X', onSite: true, empty: true }];   // empty today
  const req = [E('2026-05-16')];
  const c = { today: '2026-06-15', kennel: 'Sample', printed: '15 Jun 2026', types: types, logs: logs, dogs: [], areas: areas, tables: {},
    requirements: req, dogName: () => '', areaName: () => 'Room X' };
  const missed = (ym) => Y.missedFor(c, ym, '2026-06-15').filter((m) => m.area_id === ROOM).map((m) => m.date);
  assert.equal(missed('2026-04').length, 30, 'in use all April: every day owed');
  const may = missed('2026-05');
  assert.equal(may.length, 15);
  assert.equal(may[may.length - 1], '2026-05-15');
  assert.deepEqual(missed('2026-06'), [], 'empty all June so far: left out');
  // without rows of its own, the room's flag still leaves it out
  const flagOnly = Object.assign({}, c, { requirements: [] });
  assert.deepEqual(Y.missedFor(flagOnly, '2026-04', '2026-06-15').filter((m) => m.area_id === ROOM), []);
});
