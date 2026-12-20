'use strict';
// 1.5.91 WARM AFTER A PUBLISH (Admin.gs). TEST drill on 1.5.86 (17 Dec 2026): the first save after a publish took 23.6 s
// (find_file 5.7 s, pf_judge 5.0 s) against 4.1-4.3 s warm. The publish tool now asks ?warm=deploy once the new VERSION
// is live; the script sets a one-off timer for the same warm-up, once per VERSION, with no save lock.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const ask = (env) => JSON.parse(env.ctx.doGet({ parameter: { warm: 'deploy' } }).getContent());
const onceTimers = (env) => env.triggers.filter((t) => t.getHandlerFunction() === 'adminSaveWarmupOnce');

test('@regression ?warm=deploy sets one warm-up timer for a new VERSION and none on a repeat ask', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const a = ask(env);
  assert.equal(a.ok, true); assert.equal(a.warm, 'started'); assert.equal(a.version, env.ctx.BLD.VERSION);
  assert.equal(onceTimers(env).length, 1);
  assert.equal(env.props.WARM_DEPLOY_VERSION, env.ctx.BLD.VERSION);
  const b = ask(env);
  assert.equal(b.warm, 'done_before');
  assert.equal(onceTimers(env).length, 1, 'a second ask for the same VERSION starts nothing');
});

test('?warm=deploy takes no save lock and does not read any list itself', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.lockBusy = true;   // a save holds the lock: the ask must still answer
  const reads = [], real = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { reads.push(t); return real(t, m); };
  assert.equal(ask(env).warm, 'started');
  assert.deepEqual(reads, []);
});

test('a timer that cannot be set is reported, never thrown', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.ctx.ScriptApp.newTrigger = () => { throw new Error('too many triggers'); };
  const a = ask(env);
  assert.equal(a.ok, true); assert.equal(a.warm, 'not_started');
});

test('@regression the one-off run clears its own timer, warms the lists and shows deploy: 1 on ?status=1 lastWarm', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ask(env);
  const w = env.ctx.adminSaveWarmupOnce();
  assert.equal(onceTimers(env).length, 0, 'its timer is gone');
  assert.equal(w.deploy, 1); assert.equal(w.failed, 0, JSON.stringify(w)); assert.ok(w.read + w.kept >= 1);
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastWarm.deploy, 1);
  assert.equal(env.ctx.adminSaveWarmup().deploy, undefined, 'the 4-hourly run is not marked');
});

test('?status=1 stays side-effect free: it sets no timer', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const n = env.triggers.length;
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.sideEffectFree, true);
  assert.equal(env.triggers.length, n);
  assert.equal(env.props.WARM_DEPLOY_VERSION, undefined);
});

test('@regression a timer that could not be set is tried again on the next ask for the same VERSION', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const real = env.ctx.ScriptApp.newTrigger;
  env.ctx.ScriptApp.newTrigger = () => { throw new Error('too many triggers'); };
  assert.equal(ask(env).warm, 'not_started');
  assert.equal(env.props.WARM_DEPLOY_VERSION, undefined, 'not marked done');
  env.ctx.ScriptApp.newTrigger = real;
  assert.equal(ask(env).warm, 'started');
  assert.equal(onceTimers(env).length, 1);
});
