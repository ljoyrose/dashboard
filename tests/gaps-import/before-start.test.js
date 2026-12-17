// Import missing records: a row dated before a job's first row (effective_from). The owner's historical import
// (v.ownerImport, set only by More > Import and export) uses the family's earliest row, so older records can be imported;
// anywhere else the same day is still refused. The job rows are not changed. Invented rows only.
// Run: node --test tests/gaps-import/before-start.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../cdhub/gaps-import.js');

const TODAY = '2026-11-17';
const types = [
  { id: 'TEST-JR', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2026-11-01', every_days: '1' },
  { id: 'TEST-JR-2', type_key: 'test_room_job', label: 'TEST room job', target: 'area', active: 'true', effective_from: '2026-11-10', every_days: '1' },
  { id: 'TEST-JD', type_key: 'test_dog_job', label: 'TEST dog job', target: 'dog', active: 'true', effective_from: '2026-11-01', every_days: '30' },
  { id: 'TEST-P1', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-11-01' }
];
const rooms = [{ id: 'TEST-R1', code: 'R1', name: 'R1' }];
const subjects = [{ id: 'TEST-S1', name: 'TEST subject one' }];
const presence = types.filter((t) => t.type_key === 'round.presence');
function v(ownerImport) {
  const out = {
    today: TODAY, types, logs: [], rules: [], esc: String, rooms, subjects, litterList: [], items: [],
    // as the hub's presenceType: the Present row in force on that day, else none
    presenceType: (iso) => presence.filter((r) => r.effective_from <= iso)[0] || null,
    presenceOn: () => false
  };
  if (ownerImport) { out.ownerImport = true; out.presenceFirst = () => presence[0]; }
  return out;
}
const DAILY = 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id\r\n';
const NONDAILY = 'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id\r\n';
const PRESENCE = 'date,room,dog,present,note,dog_id,room_id\r\n';
const daily = '15/10/2026,,R1,,,done,,test_room_job,,,\r\n';
const nondaily = '2026-10-15,,,,,done,,,,,test_dog_job,dog,TEST-S1\r\n';
const present = '2026-10-15,R1,TEST subject one,present,,,\r\n';
const sum = (p) => p.rows.map((x) => x.state + (x.why ? ' ' + x.why : ''));

test('outside the owner import, a day before the job or Present started is still refused @regression', () => {
  assert.deepEqual(sum(G.plan(v(false), DAILY + daily)), ['bad that job was not in force on that day']);
  assert.deepEqual(sum(G.plan(v(false), NONDAILY + nondaily)), ['bad that job was not in force on that day']);
  assert.deepEqual(sum(G.plan(v(false), PRESENCE + present)), ['bad Present is not set up for that day']);
});

test('the owner import takes a Daily jobs, Non-daily jobs and Present row dated before the start, on the earliest row @regression', () => {
  const d = G.plan(v(true), DAILY + daily);
  assert.deepEqual(sum(d), ['ready']);
  assert.deepEqual(d.rows[0].fields, { check_type_id: 'TEST-JR', outcome: 'ok', how_recorded: 'import', happened_at: '2026-10-15T12:00:00Z', area_id: 'TEST-R1', confirm_unusual: 'yes' });
  const n = G.plan(v(true), NONDAILY + nondaily);
  assert.deepEqual(sum(n), ['ready']);
  assert.equal(n.rows[0].fields.check_type_id, 'TEST-JD');
  assert.equal(n.rows[0].fields.subject_id, 'TEST-S1');
  const p = G.plan(v(true), PRESENCE + present);
  assert.deepEqual(sum(p), ['ready']);
  assert.deepEqual(p.rows[0].fields, { check_type_id: 'TEST-P1', subject_id: 'TEST-S1', item: 'present', outcome: 'recorded', happened_at: '2026-10-15T12:00:00Z', how_recorded: 'import', area_id: 'TEST-R1', confirm_unusual: 'yes' });
});

test('the owner import keeps the row in force once the job has started, and changes no job row @regression', () => {
  const before = JSON.stringify(types);
  const p = G.plan(v(true), DAILY + '12/11/2026,,R1,,,done,,test_room_job,,,\r\n');
  assert.equal(p.rows[0].fields.check_type_id, 'TEST-JR-2');   // the version in force that day, as before
  assert.equal(JSON.stringify(types), before);
});

test('a family whose rows are all switched off is still refused in the owner import', () => {
  const off = types.map((t) => (t.type_key === 'test_room_job' ? Object.assign({}, t, { active: 'false' }) : t));
  const p = G.plan(Object.assign(v(true), { types: off }), DAILY + daily);
  assert.deepEqual(sum(p), ['bad that job was not in force on that day']);
});

test('the owner import still refuses a Present day after its row ended, or in a gap between rows @regression', () => {
  const ended = [{ id: 'TEST-P1', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-09-01', to_date: '2026-09-30' },
    { id: 'TEST-P2', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-11-01' }];
  const vv = Object.assign(v(true), {
    presenceType: (iso) => ended.filter((r) => r.effective_from <= iso && (!r.to_date || r.to_date >= iso)).pop() || null,
    presenceFirst: () => ended[0]
  });
  assert.deepEqual(sum(G.plan(vv, PRESENCE + present)), ['bad Present is not set up for that day']);   // 15 Oct: in the gap
  const early = G.plan(vv, PRESENCE + '2026-08-15,R1,TEST subject one,present,,,\r\n');
  assert.deepEqual(sum(early), ['ready']);   // before the first row: taken on it
  assert.equal(early.rows[0].fields.check_type_id, 'TEST-P1');
});
