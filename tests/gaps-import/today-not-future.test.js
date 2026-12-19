// Import missing records: a row for today was stamped at noon, so before noon it was refused by the save script as
// "That time is in the future" (live 19 Dec 2026, 11:04Z: 32 rows, nothing saved). A row for today now takes the time
// now when that is earlier than noon; any earlier day keeps noon. Invented rows only.
// Run: node --test tests/gaps-import/today-not-future.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Cal = require('../../cdhub/job-calendar.js');
const G = require('../../cdhub/gaps-import.js');

const TODAY = '2026-11-17';
const types = [
  { id: 'TEST-JR', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2026-11-01', every_days: '1' },
  { id: 'TEST-P1', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-11-01' }
];
const rooms = [{ id: 'TEST-R1', code: 'R1', name: 'R1' }];
const subjects = [{ id: 'TEST-S1', name: 'TEST subject one' }];
function v(nowIso) {
  return { today: TODAY, nowMs: Date.parse(nowIso), types, logs: [], rules: [], esc: String, rooms, subjects, litterList: [], items: [],
    presenceType: () => types[1], presenceOn: () => false };
}
const DAILY = 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\r\n';
const PRESENCE = 'date,room,dog,present,note,dog_id,room_id\r\n';

test('@regression an imported row for today before noon is never stamped later than now', () => {
  const d = G.plan(v('2026-11-17T11:04:50Z'), DAILY + '17/11/2026,,R1,,,done,,test_room_job,,,\r\n');
  assert.equal(d.rows[0].state, 'ready');
  assert.equal(d.rows[0].fields.happened_at, '2026-11-17T11:04:50Z');
  const p = G.plan(v('2026-11-17T11:04:50Z'), PRESENCE + '2026-11-17,R1,TEST subject one,present,,,\r\n');
  assert.equal(p.rows[0].fields.happened_at, '2026-11-17T11:04:50Z');
});

test('an imported row for today after noon, or for an earlier day, keeps noon', () => {
  assert.equal(G.plan(v('2026-11-17T15:00:00Z'), DAILY + '17/11/2026,,R1,,,done,,test_room_job,,,\r\n').rows[0].fields.happened_at, '2026-11-17T12:00:00Z');
  assert.equal(G.plan(v('2026-11-17T09:00:00Z'), DAILY + '16/11/2026,,R1,,,done,,test_room_job,,,\r\n').rows[0].fields.happened_at, '2026-11-16T12:00:00Z');
});

test('@regression the calendar import of a whole-site job for today before noon is never stamped later than now', () => {
  assert.equal(Cal.noonOrNow({ nowMs: Date.parse('2026-11-17T08:30:00Z') }, '2026-11-17'), '2026-11-17T08:30:00Z');
  assert.equal(Cal.noonOrNow({ nowMs: Date.parse('2026-11-17T08:30:00Z') }, '2026-11-16'), '2026-11-16T12:00:00Z');
});
