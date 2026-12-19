// Import missing records: a row dated today goes at noon, or at now while noon is still to come (the save script refuses
// a time more than 5 minutes ahead: live 19 Dec 2026, 32 rows imported at 11:04 were refused "That time is in the future.").
// Earlier days keep noon. Invented rows only.
// Run: node --test tests/gaps-import/noon-or-now.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');

const TODAY = '2026-12-19';
const types = [
  { id: 'TEST-JR', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2026-11-01', every_days: '1' },
  { id: 'TEST-WS', type_key: 'test_site_job', label: 'TEST site job', target: 'none', active: 'true', effective_from: '2026-11-01', every_days: '1' },
  { id: 'TEST-P1', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-11-01' }
];
const rooms = [{ id: 'TEST-R1', code: 'R1', name: 'R1' }];
const subjects = [{ id: 'TEST-S1', name: 'TEST subject one' }];
const v = (nowIso) => ({
  today: TODAY, nowIso, types, logs: [], rules: [], esc: String, rooms, subjects, dogs: [], litterList: [], items: [],
  presenceType: (iso) => types.filter((t) => t.type_key === 'round.presence' && t.effective_from <= iso)[0] || null,
  presenceOn: () => false
});
const DAILY = 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\r\n';
const PRESENCE = 'date,room,dog,present,note,dog_id,room_id\r\n';
const at = (p) => p.rows.map((x) => (x.fields ? x.fields.happened_at : x.state + ' ' + x.why));

test('Daily jobs: a row dated today before noon goes at now; yesterday keeps noon @regression', () => {
  const p = G.plan(v('2026-12-19T11:04:50.000Z'), DAILY + '2026-12-18,,R1,,,done,,test_room_job,,,\r\n2026-12-19,,R1,,,done,,test_room_job,,,\r\n');
  assert.deepEqual(at(p), ['2026-12-18T12:00:00Z', '2026-12-19T11:04:50.000Z']);
});

test('Daily jobs: after noon, a row dated today keeps noon', () => {
  const p = G.plan(v('2026-12-19T15:00:00.000Z'), DAILY + '2026-12-19,,R1,,,done,,test_room_job,,,\r\n');
  assert.deepEqual(at(p), ['2026-12-19T12:00:00Z']);
});

test('Presence and whole-site jobs: today before noon goes at now, never a time still to come', () => {
  const now = '2026-12-19T09:30:00.000Z';
  assert.deepEqual(at(G.plan(v(now), PRESENCE + '2026-12-19,R1,TEST subject one,present,,,\r\n')), [now]);
  assert.deepEqual(at(G.plan(v(now), DAILY + '2026-12-19,,,,,done,,test_site_job,,,\r\n')), [now]);
});
