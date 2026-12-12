'use strict';
/**
 * One site tap covers the jobs it includes (the owner, 3 Dec 2026). A whole-site row (no dog, room or list of dogs), or a
 * session row with covered_ids, of a job whose includes lists K counts as done for K on every dog present that day:
 * the dog card's daily lines and 14-day strip (BLDJobCal.dogSummary), repeating jobs and room jobs (BLDDue.forTarget).
 * A dog marked not here stays not here. A later check_type row dated back fills past days. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../records/due.js');
const C = require('../../cdhub/job-calendar.js');

const T = (id, key, target, every, extra) => Object.assign({ id, type_key: key, label: key, target, every_days: every, active: 'true', effective_from: '2026-11-01' }, extra);
const TYPES = [
  T('cty-exercise_all-1', 'exercise_all', 'none', '1', { site_scope: 'per_dog', includes: 'exercise|enrichment' }),
  T('cty-exercise-1', 'exercise', 'area', '1', { site_scope: 'per_dog' }),
  T('cty-enrichment-1', 'enrichment', 'area', '7', { site_scope: 'per_dog' }),
  T('cty-fresh_food-1', 'fresh_food', 'none', '1', { site_scope: 'one_line' }),
  T('cty-feeding-1', 'feeding', 'either', '1')
];
let n = 0;
const L = (type, day, extra) => Object.assign({ id: 'l' + (++n), check_type_id: type, subject_id: '', area_id: '', outcome: 'ok', taken_at: day + 'T15:24:00Z', taken_by: 'Pretend' }, extra);
const one = (rows, key) => rows.filter((r) => r.type_key === key)[0];
const dogT = (id, extra) => Object.assign({ subject_id: id, everyDog: true, dogArea: 'a1' }, extra);
const line = (s, key) => s.lines.filter((l) => l.key === D.canonKey(key))[0];
const v = (logs, today, since) => ({ types: TYPES, logs, today, esc: String, dmy: String, since: since || {} });

test('a site exercise row makes a present dog\'s exercise line done today; a dog marked not here stays not here @regression', () => {
  const logs = [L('cty-exercise_all-1', '2026-12-03', { covered_ids: 'dog-a', exceptions: 'dog-b:not_here:' })];
  const a = C.dogSummary(v(logs, '2026-12-03'), 'dog-a');
  assert.equal(line(a, 'exercise').today, true);
  const b = C.dogSummary(v(logs, '2026-12-03'), 'dog-b');
  assert.equal(line(b, 'exercise').today, false);
  assert.equal(line(b, 'exercise').away, 1);
});

test('a whole-site row with no list of dogs covers every dog that day, except one not here or not yet come @regression', () => {
  const types = TYPES.concat([T('cty-fresh_food-2', 'fresh_food', 'none', '1', { site_scope: 'one_line', includes: 'feeding', effective_from: '2026-11-09' })]);
  const logs = [L('cty-fresh_food-1', '2026-12-02'), L('cty-fresh_food-1', '2026-12-03'),
    L('cty-round-1', '2026-12-03', { exceptions: 'dog-b:not_here:' })];
  const vv = { types: types.concat([T('cty-round-1', 'round.presence', 'none', '')]), logs, today: '2026-12-03', esc: String, dmy: String, since: { 'dog-c': '2026-12-03' } };
  const a = line(C.dogSummary(vv, 'dog-a'), 'feeding');
  assert.equal(a.today, true);
  assert.equal(a.done, 2);                       // the -2 row dated 9 Nov fills the days saved under -1
  assert.deepEqual(a.strip.slice(-2).map((c) => c.st), ['done', 'done']);
  assert.equal(line(C.dogSummary(vv, 'dog-b'), 'feeding').today, false);   // not here today
  const c = line(C.dogSummary(vv, 'dog-c'), 'feeding');
  assert.equal(c.today, true); assert.equal(c.done, 1);                    // came today: yesterday is not counted
  // the same rows through due.js: the feeding job on the dog is done today
  assert.equal(one(D.forTarget(types, logs, dogT('dog-a'), '2026-12-03'), 'feeding').status, 'ok');
  assert.notEqual(one(D.forTarget(types, logs, dogT('dog-b'), '2026-12-03'), 'feeding').status, 'ok');
  assert.notEqual(one(D.forTarget(types, logs, dogT('dog-c', { since: '2026-12-04' }), '2026-12-03'), 'feeding').status, 'ok');
});

test('one exercise_all row keeps enrichment up to date for every present dog for 7 days @regression', () => {
  const logs = [L('cty-exercise_all-1', '2026-12-03', { covered_ids: 'dog-a|dog-b' })];
  ['2026-12-03', '2026-12-06', '2026-12-09'].forEach((day) => {
    ['dog-a', 'dog-b'].forEach((dog) => {
      const e = one(D.forTarget(TYPES, logs, dogT(dog), day), 'enrichment');
      assert.equal(e.status, 'ok', dog + ' on ' + day + ': ' + e.status);
      assert.equal(e.next_due, '2026-12-10');
    });
  });
  assert.notEqual(one(D.forTarget(TYPES, logs, dogT('dog-a'), '2026-12-11'), 'enrichment').status, 'ok');   // a week on, due again
});

test('a whole-site row (no list of dogs) also keeps enrichment up to date on the dog card', () => {
  const logs = [L('cty-exercise_all-1', '2026-12-03')];
  assert.equal(one(D.forTarget(TYPES, logs, dogT('dog-a'), '2026-12-05'), 'enrichment').status, 'ok');
});

test('a site session row restarts the room jobs it includes in each room (staff room QR Jobs)', () => {
  const logs = [L('cty-exercise_all-1', '2026-12-03', { covered_ids: 'dog-a' })];
  const room = D.forTarget(TYPES, logs, { area_id: 'a1' }, '2026-12-05');
  assert.equal(one(room, 'enrichment').status, 'ok');
  assert.equal(one(room, 'enrichment').last_done, '2026-12-03');
});

test('a not done site row covers nothing', () => {
  const logs = [L('cty-exercise_all-1', '2026-12-03', { outcome: 'not_done' })];
  assert.notEqual(one(D.forTarget(TYPES, logs, dogT('dog-a'), '2026-12-03'), 'exercise').status, 'ok');
  assert.equal(line(C.dogSummary(v(logs, '2026-12-03'), 'dog-a'), 'exercise'), undefined);
});

test('a later row with the same effective_from as the first wins (the live rows were added that way) @regression', () => {
  const types = [T('cty-fresh_food-1', 'fresh_food', 'none', '1', { site_scope: 'one_line', effective_from: '2026-11-09' }), T('cty-feeding-1', 'feeding', 'either', '1'),
    T('cty-fresh_food-2', 'fresh_food', 'none', '1', { site_scope: 'one_line', includes: 'feeding', effective_from: '2026-11-09' })];
  const logs = [L('cty-fresh_food-1', '2026-12-03')];
  assert.equal(one(D.forTarget(types, logs, dogT('dog-a'), '2026-12-03'), 'feeding').status, 'ok');
  const vv = { types, logs, today: '2026-12-03', esc: String, dmy: String, since: {} };
  assert.equal(line(C.dogSummary(vv, 'dog-a'), 'feeding').today, true);
});

test('the dog card does not list an all-dogs job beside the per-dog line it covers; the line says via; a health check stays @regression', () => {
  const types = TYPES.concat([T('cty-hc-1', 'health_check_all', 'none', '1', { site_scope: 'per_dog', label: 'Health check: all dogs' })]);
  const logs = [L('cty-exercise_all-1', '2026-12-04', { covered_ids: 'dog-a' }), L('cty-hc-1', '2026-12-04', { covered_ids: 'dog-a' })];
  const s = C.dogSummary({ types, logs, today: '2026-12-04', esc: String, dmy: String, since: {} }, 'dog-a');
  const keys = s.lines.map((l) => l.key);
  assert.ok(!keys.includes(D.canonKey('exercise_all')), keys.join(','));
  assert.ok(keys.includes(D.canonKey('health_check_all')));
  const ex = line(s, 'exercise');
  assert.equal(ex.today, true);
  assert.equal(ex.via, 'exercise_all');
  // its own record wins: no "via" when the dog was done on its own today
  const own = C.dogSummary({ types, logs: logs.concat([L('cty-exercise-1', '2026-12-04', { subject_id: 'dog-a', area_id: 'a1' })]), today: '2026-12-04', esc: String, dmy: String, since: {} }, 'dog-a');
  assert.equal(line(own, 'exercise').via, '');
});
