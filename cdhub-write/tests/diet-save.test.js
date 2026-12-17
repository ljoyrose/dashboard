'use strict';
/**
 * Diet per dog through the save script (feeding PR 1, 3 Dec 2026): food, grams per meal, meals a day, note, from date.
 * Append-only: a change is a new row from a later date; a removal is a new row with end_reason; a wrong row is hidden by
 * a new row with corrects_id and a reason. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 3, 10, 0, 0);
function world(on) {
  const env = standardEnv({ nowMs: NOW, props: on === false ? {} : { TABLE_ON_diet: 'true' } });
  env.addSheet('BLD-diet.csv', [env.ctx.TABLES.diet.columns.slice()]);
  return env;
}
const diet = (over) => Object.assign({ subject_id: 'sub-test-e', food: 'Pretend kibble', grams: '120', meals: '2', effective_from: '2026-12-03' }, over);
const rows = (env, f) => { const r = env.rows(f); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };

test('a diet is one row; no food, no grams or meals out of range are refused @regression', () => {
  const env = world();
  const a = save(env, req(env, { table: 'diet', fields: diet({ note: 'no chicken' }) }));
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.match(a.result.id, /^dit-/);
  const r = rows(env, 'BLD-diet.csv')[0];
  assert.equal(r.food, 'Pretend kibble'); assert.equal(r.grams, '120'); assert.equal(r.meals, '2'); assert.equal(r.note, 'no chicken');
  assert.notEqual(r.set_by, ''); assert.notEqual(r.set_at, '');
  assert.ok(save(env, req(env, { table: 'diet', fields: diet({ food: '' }) })).fields.food);
  assert.ok(save(env, req(env, { table: 'diet', fields: diet({ grams: '0' }) })).fields.grams);
  assert.ok(save(env, req(env, { table: 'diet', fields: diet({ meals: '0' }) })).fields.meals);
  assert.ok(save(env, req(env, { table: 'diet', fields: diet({ meals: '13' }) })).fields.meals);
  assert.ok(save(env, req(env, { table: 'diet', fields: diet({ effective_from: '' }) })).fields.effective_from);
  assert.equal(rows(env, 'BLD-diet.csv').length, 1);
});

test('a change is a new row; removal and hiding a wrong row are new rows; the first row stays', () => {
  const env = world();
  const a = save(env, req(env, { table: 'diet', fields: diet() }));
  const b = save(env, req(env, { table: 'diet', fields: diet({ grams: '140', effective_from: '2026-12-10' }) }));
  assert.equal(b.ok, true, JSON.stringify(b));
  const fix = save(env, req(env, { table: 'diet', fields: diet({ corrects_id: b.result.id, grams: '104', effective_from: '2026-12-10', change_reason: 'typed 140, meant 104' }) }));
  assert.equal(fix.ok, true, JSON.stringify(fix));
  const twice = save(env, req(env, { table: 'diet', fields: diet({ corrects_id: b.result.id, change_reason: 'second fix on the old row' }) }));
  assert.ok(twice.fields && twice.fields.corrects_id);
  const other = save(env, req(env, { table: 'diet', fields: diet({ subject_id: 'sub-test-f', corrects_id: a.result.id, change_reason: 'wrong dog' }) }));
  assert.ok(other.fields && other.fields.corrects_id);
  const rm = save(env, req(env, { table: 'diet', fields: { subject_id: 'sub-test-e', effective_from: '2026-12-20', end_reason: 'Removed' } }));
  assert.equal(rm.ok, true, JSON.stringify(rm));
  const all = rows(env, 'BLD-diet.csv');
  assert.equal(all.length, 4);
  assert.equal(all[0].grams, '120');
  assert.equal(all[3].end_reason, 'Removed'); assert.equal(all[3].food, '');
});

test('removing a diet a dog does not have is refused', () => {
  const env = world();
  const rm = save(env, req(env, { table: 'diet', fields: { subject_id: 'sub-test-e', effective_from: '2026-12-03', end_reason: 'Removed' } }));
  assert.ok(rm.fields && rm.fields.end_reason, JSON.stringify(rm));
});

test('the diet table is OFF until its switch is set', () => {
  const env = world(false);
  const r = save(env, req(env, { table: 'diet', fields: diet() }));
  assert.equal(r.ok, false);
  assert.equal(rows(env, 'BLD-diet.csv').length, 0);
});

// 1.5.87 (the owner 17 Dec 2026: "save is done without a reason")
test('1.5.87: a diet row amended with no reason saves a new row with corrects_id; the first row stays @regression', () => {
  const env = world();
  const b = save(env, req(env, { table: 'diet', fields: diet({ grams: '140', effective_from: '2026-12-10' }) }));
  assert.equal(b.ok, true, JSON.stringify(b));
  const before = JSON.stringify(rows(env, 'BLD-diet.csv')[0]);
  const fix = save(env, req(env, { table: 'diet', fields: diet({ corrects_id: b.result.id, grams: '104', effective_from: '2026-12-10', change_reason: '' }) }));
  assert.equal(fix.ok, true, JSON.stringify(fix));
  const all = rows(env, 'BLD-diet.csv');
  assert.equal(all[1].corrects_id, b.result.id);
  assert.equal(JSON.stringify(all[0]), before);
});
