'use strict';
/**
 * Adults only, per job (owner decision 4 Dec 2026). A check_type row with adults_only on leaves young dogs (pups not yet
 * grown) out of that job: dog jobs and per-dog site jobs, in the lists and the due and late counts. Health checks keep
 * every dog. A row without the column behaves as before. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../records/due.js');

const DAY = '2026-12-04';
const T = (id, key, target, every, extra) => Object.assign({ id, type_key: key, label: key, target, every_days: every, active: 'true', effective_from: '2026-11-01' }, extra);
const PUP = { id: 'dog-pup', dob: '2026-10-01', birth_litter_id: 'lit-1' };     // 2 months old
const ADULT = { id: 'dog-adult', dob: '2022-03-01' };
const dogT = (d) => ({ subject_id: d.id, everyDog: true, dogArea: 'a1', dob: d.dob });
const one = (rows, key) => rows.filter((r) => r.type_key === key)[0];

test('adults_only: a pup is not given enrichment but keeps the all-dogs health check; an adult has both @regression', () => {
  const types = [
    T('cty-enr-1', 'enrichment', 'dog', '7', { adults_only: 'TRUE' }),
    T('cty-hc-1', 'health_check_all', 'none', '1', { site_scope: 'per_dog' })
  ];
  assert.equal(one(D.forTarget(types, [], dogT(PUP), DAY), 'enrichment'), undefined, 'pup: no enrichment job');
  assert.ok(one(D.forTarget(types, [], dogT(ADULT), DAY), 'enrichment'), 'adult: enrichment due');
  const all = D.subjectsFor(types[1], [PUP, ADULT], DAY, { rules: [], settings: [] }).map((d) => d.id).sort();
  assert.deepEqual(all, ['dog-adult', 'dog-pup'], 'health check: every dog');
});

test('adults_only on a per-dog site job: the pup is left out of its list and its count @regression', () => {
  const ex = T('cty-ex-1', 'exercise_all', 'none', '1', { site_scope: 'per_dog', adults_only: 'yes' });
  const list = D.subjectsFor(ex, [PUP, ADULT], DAY, { rules: [], settings: [] }).map((d) => d.id);
  assert.deepEqual(list, ['dog-adult']);
  // the adult's line done today: the job is done for everyone it covers (the pup is not waited for)
  const logs = [{ id: 'l1', check_type_id: 'cty-ex-1', subject_id: 'dog-adult', outcome: 'ok', happened_at: DAY + 'T09:00:00Z', taken_at: DAY + 'T09:00:00Z' }];
  const site = D.forTarget([ex], logs, { dogs: [PUP, ADULT] }, DAY);
  assert.equal(one(site, 'exercise_all').status, 'ok');
});

test('no adults_only column (or off): a pup keeps the job as before; the row in force decides @regression', () => {
  const plain = [T('cty-enr-1', 'enrichment', 'dog', '7')];
  assert.ok(one(D.forTarget(plain, [], dogT(PUP), DAY), 'enrichment'), 'no column: pup keeps it');
  const off = [T('cty-enr-1', 'enrichment', 'dog', '7', { adults_only: 'FALSE' })];
  assert.ok(one(D.forTarget(off, [], dogT(PUP), DAY), 'enrichment'), 'off: pup keeps it');
  const later = [T('cty-enr-1', 'enrichment', 'dog', '7'), T('cty-enr-2', 'enrichment', 'dog', '7', { adults_only: 'TRUE', effective_from: '2026-12-10' })];
  assert.ok(one(D.forTarget(later, [], dogT(PUP), DAY), 'enrichment'), 'a row from 10 Dec is not in force on 4 Dec');
  assert.equal(one(D.forTarget(later, [], dogT(PUP), '2026-12-11'), 'enrichment'), undefined, 'from 10 Dec it is');
});
