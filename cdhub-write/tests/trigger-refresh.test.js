'use strict';
// TIMED JOBS FOLLOW A PUBLISH (overseer 19 Dec 2026; live 18-19 Dec on 1.5.100 and 1.5.101: the hourly file check kept
// running the code it was created with, skipping on the old 55-minute rule after each publish, while a timer made after the
// publish ran new code). The one-off warm-up timer each publish sets (Admin.gs adminSaveWarmupOnce) re-creates the timed
// jobs that are on, once per VERSION: the new trigger is made first, then the old ones go, so a job that is on never ends
// off. A job that could not be re-created stays on (old code) and ?status=1 sheetWarnings says so. Numbers only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const HANDLERS = { trust: 'adminTrustRenew', warm: 'adminSaveWarmup', backup: 'adminDailyBackup' };
const of = (env, fn) => env.triggers.filter((t) => t.getHandlerFunction() === fn);
const ids = (env, fn) => of(env, fn).map((t) => t.getUniqueId());
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
function setUp(on) {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  if (on.trust) env.ctx.adminInstallTrustRenew();
  if (on.warm) env.ctx.adminInstallSaveWarmup();
  if (on.backup) env.ctx.adminInstallDailyBackup();
  env.ctx.ScriptApp.newTrigger('adminSaveWarmupOnce').timeBased().after(1000).create();   // the publish's one-off timer
  return env;
}

test('@regression after a publish each timed job that was on has exactly one trigger, and it is a new one', () => {
  const env = setUp({ trust: true, warm: true, backup: true });
  const before = { trust: ids(env, HANDLERS.trust), warm: ids(env, HANDLERS.warm), backup: ids(env, HANDLERS.backup) };
  env.ctx.adminSaveWarmupOnce();
  Object.keys(HANDLERS).forEach((k) => {
    const now = ids(env, HANDLERS[k]);
    assert.equal(now.length, 1, k + ': ' + JSON.stringify(now));
    assert.ok(!before[k].includes(now[0]), k + ' is a new trigger');
  });
  assert.equal(of(env, 'adminSaveWarmupOnce').length, 0, 'the one-off timer cleared itself');
});

test('@regression each job that is on is re-created once per VERSION, and its old trigger goes only after the new one exists', () => {
  const env = setUp({ trust: true, warm: true, backup: true });
  const firstRun = () => { env.triggerLog = []; env.ctx.adminSaveWarmupOnce(); return env.triggerLog.slice(); };
  const check = (log) => Object.keys(HANDLERS).forEach((k) => {
    const fn = HANDLERS[k];
    const made = log.filter((e) => e === 'create:' + fn).length;
    assert.equal(made, 1, k + ' made once: ' + JSON.stringify(log));
    assert.ok(log.indexOf('create:' + fn) < log.indexOf('delete:' + fn), k + ' new before old goes: ' + JSON.stringify(log));
    assert.equal(of(env, fn).length, 1, k + ' has one trigger');
  });
  check(firstRun());
  env.ctx.ScriptApp.newTrigger('adminSaveWarmupOnce').timeBased().after(1000).create();
  const again = firstRun();
  Object.values(HANDLERS).forEach((fn) => assert.ok(!again.includes('create:' + fn), 'same VERSION: ' + fn + ' not made again'));
  env.ctx.BLD.VERSION = env.ctx.BLD.VERSION + '-next';   // the next publish
  env.ctx.ScriptApp.newTrigger('adminSaveWarmupOnce').timeBased().after(1000).create();
  check(firstRun());
});

test('a timed job that was off stays off', () => {
  const env = setUp({ trust: true });
  env.ctx.adminSaveWarmupOnce();
  assert.equal(of(env, HANDLERS.trust).length, 1);
  assert.equal(of(env, HANDLERS.warm).length, 0);
  assert.equal(of(env, HANDLERS.backup).length, 0);
});

test('two old triggers for one job become exactly one', () => {
  const env = setUp({ trust: true });
  env.ctx.ScriptApp.newTrigger(HANDLERS.trust).timeBased().everyHours(1).create();   // an old duplicate
  assert.equal(of(env, HANDLERS.trust).length, 2);
  env.ctx.adminSaveWarmupOnce();
  assert.equal(of(env, HANDLERS.trust).length, 1);
});

test('@regression a job that cannot be re-created keeps its old trigger, and ?status sheetWarnings says so', () => {
  const env = setUp({ trust: true, warm: true });
  const old = ids(env, HANDLERS.trust);
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();
  assert.deepEqual(ids(env, HANDLERS.trust), old, 'the old trigger is still there: the job stays on');
  assert.equal(of(env, HANDLERS.warm).length, 1, 'the others are still re-created');
  const st = status(env);
  assert.equal(st.lastTriggerRefresh.failed, 1, JSON.stringify(st.lastTriggerRefresh));
  assert.ok(st.sheetWarnings.some((w) => w.file === 'timed jobs' && /could not be re-created/.test(w.message)), JSON.stringify(st.sheetWarnings));
});

test('a second run for the same VERSION changes nothing, and each job still has exactly one trigger', () => {
  const env = setUp({ trust: true, warm: true });
  env.ctx.adminSaveWarmupOnce();
  const after1 = { trust: ids(env, HANDLERS.trust), warm: ids(env, HANDLERS.warm) };
  env.ctx.ScriptApp.newTrigger('adminSaveWarmupOnce').timeBased().after(1000).create();
  env.ctx.adminSaveWarmupOnce();
  assert.deepEqual(ids(env, HANDLERS.trust), after1.trust);
  assert.deepEqual(ids(env, HANDLERS.warm), after1.warm);
});

test('after a failed run the next run for the same VERSION tries again', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();
  env.breakNewTrigger = null;
  env.ctx.ScriptApp.newTrigger('adminSaveWarmupOnce').timeBased().after(1000).create();
  env.ctx.adminSaveWarmupOnce();
  assert.equal(of(env, HANDLERS.trust).length, 1);
  const st = status(env);
  assert.equal(st.lastTriggerRefresh.failed, 0);
  assert.ok(!st.sheetWarnings.some((w) => w.file === 'timed jobs'));
});

test('the one-off run still warms (deploy: 1) after re-creating the jobs', () => {
  const env = setUp({ trust: true });
  env.ctx.adminSaveWarmupOnce();
  const st = status(env);
  assert.equal(st.lastWarm && st.lastWarm.deploy, 1, JSON.stringify(st.lastWarm));
});

test('?status lastTriggerRefresh holds numbers, the version and a time only', () => {
  const env = setUp({ trust: true, warm: true, backup: true });
  env.ctx.adminSaveWarmupOnce();
  const r = status(env).lastTriggerRefresh;
  assert.deepEqual(Object.keys(r).sort(), ['at', 'count', 'failed', 'kept_old', 'refreshed', 'version']);
  assert.equal(r.version, env.ctx.BLD.VERSION);
  assert.match(r.at, /^\d{4}-\d\d-\d\dT/);
  ['failed', 'kept_old', 'refreshed'].forEach((k) => assert.equal(typeof r[k], 'number'));
  assert.deepEqual(r.count, { trust: 1, warm: 1, backup: 1 });
  assert.equal(r.refreshed, 3);
});
