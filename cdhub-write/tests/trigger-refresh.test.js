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
  assert.equal(st.lastTriggerRefresh.kept_old, 0, 'a job left on its old trigger is not a spare');
  assert.ok(!st.sheetWarnings.some((w) => /spare/.test(w.message)));
  assert.ok(st.sheetWarnings.some((w) => w.file === 'timed jobs' && /could not be re-created/.test(w.message)), JSON.stringify(st.sheetWarnings));
});

// 20 Dec 2026 (review on #1542): only the publish's one-off timer runs the new code, and it clears itself first, so a failed
// refresh was never tried again for that VERSION. A failed or unfinished run now sets one more one-off timer (at most 3
// tries per VERSION); a spare old trigger counts as unfinished and is warned about; the warning names remove-then-install.
const RETRY = 'adminTriggerRefreshRetry';
// a time-driven run gets the event with the id of the timer that started it (triggerUid), as in Apps Script
const runOnce = (env) => { const t = of(env, RETRY); assert.equal(t.length, 1, 'one retry timer set'); env.ctx[RETRY]({ triggerUid: t[0].getUniqueId() }); };
test('@regression a failed refresh sets its own retry timer, and the retry re-creates the job on the new code', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();
  env.breakNewTrigger = null;
  runOnce(env);   // the retry timer the failed run set (no publish, no hand step)
  assert.equal(of(env, HANDLERS.trust).length, 1);
  const st = status(env);
  assert.equal(st.lastTriggerRefresh.failed, 0, JSON.stringify(st.lastTriggerRefresh));
  assert.equal(st.lastTriggerRefresh.tries, 2);
  assert.equal(of(env, RETRY).length, 0, 'no retry timer left once it worked');
});

test('@regression the retries stop after 3 tries for one VERSION, and the warning stays', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();
  runOnce(env); runOnce(env);
  assert.equal(of(env, RETRY).length, 0, 'no fourth try');
  const st = status(env);
  assert.equal(st.lastTriggerRefresh.tries, 3);
  assert.ok(st.sheetWarnings.some((w) => w.file === 'timed jobs'));
});

test('@regression a spare old trigger that could not be deleted is tried again and warned about', () => {
  const env = setUp({ warm: true });
  env.breakDeleteTrigger = HANDLERS.warm;
  env.ctx.adminSaveWarmupOnce();
  assert.equal(of(env, HANDLERS.warm).length, 2, 'new made, old could not go');
  let st = status(env);
  assert.equal(st.lastTriggerRefresh.kept_old, 1);
  assert.ok(st.sheetWarnings.some((w) => w.file === 'timed jobs' && /spare/.test(w.message)), JSON.stringify(st.sheetWarnings));
  env.breakDeleteTrigger = null;
  runOnce(env);
  assert.equal(of(env, HANDLERS.warm).length, 1, 'the retry leaves exactly one');
  st = status(env);
  assert.equal(st.lastTriggerRefresh.kept_old, 0);
  assert.ok(!st.sheetWarnings.some((w) => w.file === 'timed jobs'));
});

// 20 Dec 2026 (second review on #1542): a retry made by one version can fire after the next publish. It runs the code it
// was made with, so it must not touch the new version's one-off timer, nor re-create the jobs on its older code.
test('@regression a retry left from an older version does nothing after a newer publish, and leaves its timer alone', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();   // fails, sets a retry for this VERSION
  env.breakNewTrigger = null;
  const was = env.ctx.BLD.VERSION;
  // the next version is published: its web app notes it and sets its own one-off timer
  env.ctx.BLD.VERSION = was + '-next';
  env.ctx.doGet({ parameter: { warm: 'deploy' } });
  assert.equal(of(env, 'adminSaveWarmupOnce').length, 1, 'the new one-off timer is set');
  // the old retry fires, running the OLD code
  env.ctx.BLD.VERSION = was;
  const before = ids(env, HANDLERS.trust);
  env.ctx[RETRY]({ triggerUid: ids(env, RETRY)[0] });
  assert.deepEqual(ids(env, HANDLERS.trust), before, 'the old code made and deleted nothing');
  assert.equal(of(env, 'adminSaveWarmupOnce').length, 1, 'the new version\'s timer is still there');
  assert.equal(of(env, RETRY).length, 0, 'the stale retry cleared itself');
});

// 20 Dec 2026 (third review on #1542): a stale retry removed every retry timer before it saw it was stale, including the
// newer version's own retry. It now removes only the timer that started it (the event's triggerUid).
test('@regression a stale retry removes only itself, and the newer version keeps its own retry', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();   // old VERSION fails: retry R1
  const r1 = ids(env, RETRY)[0];
  const was = env.ctx.BLD.VERSION;
  env.ctx.BLD.VERSION = was + '-next';
  env.ctx.doGet({ parameter: { warm: 'deploy' } });
  env.ctx.adminSaveWarmupOnce();   // new VERSION also fails: retry R2
  const r2 = ids(env, RETRY).find((u) => u !== r1);
  assert.ok(r2, 'the newer version set its own retry');
  env.ctx.BLD.VERSION = was;   // the old retry R1 fires, on the old code
  env.ctx[RETRY]({ triggerUid: r1 });
  assert.deepEqual(ids(env, RETRY), [r2], 'only the stale retry went');
});

test('@regression the warning tells the remove step first, then the install step', () => {
  const env = setUp({ trust: true });
  env.breakNewTrigger = HANDLERS.trust;
  env.ctx.adminSaveWarmupOnce();
  const w = status(env).sheetWarnings.find((x) => x.file === 'timed jobs');
  assert.ok(w, 'warned');
  assert.match(w.message, /adminRemoveTrustRenew[^]*then[^]*adminInstallTrustRenew/);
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
  runOnce(env);   // 20 Dec 2026: the failed run sets this timer itself (it was set by hand here before)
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
  assert.deepEqual(Object.keys(r).sort(), ['at', 'count', 'failed', 'kept_old', 'refreshed', 'retry', 'tries', 'version']);
  ['retry', 'tries'].forEach((k) => assert.equal(typeof r[k], 'number'));
  assert.equal(r.version, env.ctx.BLD.VERSION);
  assert.match(r.at, /^\d{4}-\d\d-\d\dT/);
  ['failed', 'kept_old', 'refreshed'].forEach((k) => assert.equal(typeof r[k], 'number'));
  assert.deepEqual(r.count, { trust: 1, warm: 1, backup: 1 });
  assert.equal(r.refreshed, 3);
});
