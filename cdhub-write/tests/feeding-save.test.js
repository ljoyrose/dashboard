'use strict';
/**
 * Feeding through the save script (4 Dec 2026): the BLOODLINE design's tables, plural and dated by the master's rules.
 * feed_products (the foods), feeding_plans (one animal's or birth group's plan from a date: feeds a day) and
 * feeding_plan_lines (food, amount, unit, meal). A change is a new plan from a later date; a fix is a new row with
 * corrects_id and a reason; an end is to_date + end_reason. tenant_id is stamped, set_on is UTC. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);
const KEYS = ['feed_products', 'feeding_plans', 'feeding_plan_lines'];
function world(on) {
  const props = {};
  if (on !== false) KEYS.forEach((k) => { props['TABLE_ON_' + k] = 'true'; });
  const env = standardEnv({ nowMs: NOW, props });
  KEYS.forEach((k) => env.addSheet(env.ctx.TABLES[k].file, [env.ctx.TABLES[k].columns.slice()]));
  return env;
}
const rows = (env, f) => { const r = env.rows(f); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };
const put = (env, table, fields) => save(env, req(env, { table, fields }));
const errs = (r) => (r && r.fields) || {};

function food(env) { const r = put(env, 'feed_products', { name: 'Pretend kibble', form: 'dry', from_date: '2026-12-01' }); assert.equal(r.ok, true, JSON.stringify(r)); return r.result.id; }
function plan(env, over) { return put(env, 'feeding_plans', Object.assign({ subject_id: 'sub-test-e', feeds_per_day: '2', from_date: '2026-12-01' }, over)); }

test('a food, a plan and its line each save one row; tenant stamped; set_on in UTC @regression', () => {
  const env = world();
  const f = food(env);
  const p = plan(env);
  assert.equal(p.ok, true, JSON.stringify(p));
  const l = put(env, 'feeding_plan_lines', { feeding_plan_id: p.result.id, feed_product_id: f, amount: '120', unit: 'g', meal_slot: 'morning' });
  assert.equal(l.ok, true, JSON.stringify(l));
  const pr = rows(env, 'BLD-feeding_plans.csv')[0];
  assert.equal(pr.feeds_per_day, '2'); assert.notEqual(pr.tenant_id, ''); assert.match(pr.set_on, /Z$/);
  assert.deepEqual(['amount', 'unit', 'meal_slot'].map((k) => rows(env, 'BLD-feeding_plan_lines.csv')[0][k]), ['120', 'g', 'morning']);
});

test('the checks: one of animal or birth group, feeds a day 1 to 12, a line needs food, amount and unit', () => {
  const env = world();
  const f = food(env);
  assert.ok(errs(plan(env, { subject_id: '' })).subject_id);
  assert.ok(errs(plan(env, { feeds_per_day: '0' })).feeds_per_day);
  assert.ok(errs(plan(env, { feeds_per_day: '13' })).feeds_per_day);
  const p = plan(env);
  assert.ok(errs(put(env, 'feeding_plan_lines', { feeding_plan_id: p.result.id, amount: '120', unit: 'g' })).feed_product_id);
  assert.ok(errs(put(env, 'feeding_plan_lines', { feeding_plan_id: p.result.id, feed_product_id: f, amount: '0', unit: 'g' })).amount);
  assert.ok(errs(put(env, 'feeding_plan_lines', { feeding_plan_id: p.result.id, feed_product_id: f, amount: '120' })).unit);
  assert.ok(errs(put(env, 'feeding_plan_lines', { feeding_plan_id: p.result.id, feed_product_id: f, amount: '120', unit: 'g', amount_max: '100' })).amount_max);
  assert.ok(errs(put(env, 'feed_products', { name: '', from_date: '2026-12-01' })).name);
  assert.ok(errs(put(env, 'feeding_plans', { subject_id: 'sub-test-e', feeds_per_day: '2', from_date: '2026-12-01', tenant_id: 'other' })).tenant_id);
});

test('a change is a new plan from a later date; the same date twice is refused; an end is to_date + reason', () => {
  const env = world();
  const a = plan(env);
  assert.equal(a.ok, true);
  assert.ok(errs(plan(env, { feeds_per_day: '3' })).from_date);
  assert.equal(plan(env, { feeds_per_day: '3', from_date: '2026-12-10' }).ok, true);
  assert.ok(errs(plan(env, { corrects_id: a.result.id, change_reason: 'moved on', end_reason: 'Ended' })).to_date);
  const end = plan(env, { corrects_id: a.result.id, change_reason: 'moved on', end_reason: 'Ended', to_date: '2026-12-09' });
  assert.equal(end.ok, true, JSON.stringify(end));
  assert.equal(rows(env, 'BLD-feeding_plans.csv').length, 3);
});

test('the three tables are OFF until their switches are set', () => {
  const env = world(false);
  assert.equal(put(env, 'feed_products', { name: 'Pretend kibble', from_date: '2026-12-01' }).ok, false);
  assert.equal(rows(env, 'BLD-feed_products.csv').length, 0);
});
