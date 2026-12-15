'use strict';
// LOCK HELD TOO LONG (1.5.75, overseer; live 13 Dec 2026 17:29:37-17:36:01Z: one run held the save lock about 6 minutes,
// the script's run limit, and 9 saves were told "busy"; the run that held it left no timing because it never finished).
// Apps Script cannot stop a Google call that hangs, so: a list stops taking new items once it has held the lock past
// 60 s (the rest answer TIMEOUT, kept on the phone and sent again; nothing written twice, nothing lost), and a note on
// ?status=1 (lockHeld) names a run that held the lock and never let go. A normal save and a normal list make no extra call.
// LIVE STEP (LIVECHECK, after publish): ?status=1 has lockHeld (null when no run is stuck); a list that ever stops shows
// lock_budget_stop 1 in its timing. TEST drill: a list made slow on the TEST copy stops and its rest is saved on resend.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
const AREAS = ['area-t1', 'area-t2'];
const list = (env, tag) => ({ v: 1, request_id: 'r-lock-' + tag, code: env.codes.staff, action: 'add_many', items:
  AREAS.map((a, i) => ({ request_id: 'r-lockitem-' + tag + i, table: 'area_reading', fields: { area_id: a, min_c: String(10 + i), max_c: '21.0' } })) });
const rows = (env) => { const f = env.file('BLD-area_reading.csv')[0]; return env.ctx.csvParse_(f.content).filter((r) => r.length > 1).length - 1; };
function slowItems(env, stepMs) {   // each list item's set-up "takes" stepMs (the clock moves on, as a slow Google call would)
  const real = env.ctx.sinkSpecFor_;
  env.ctx.sinkSpecFor_ = function () { env.nowMs += stepMs; return real.apply(this, arguments); };
  return () => { env.ctx.sinkSpecFor_ = real; };
}
const lockPuts = (env) => {   // every cache the script asks for, watched for the note's key
  const seen = [], cs = env.ctx.CacheService, get = cs.getScriptCache;
  cs.getScriptCache = function () {
    const c = get.apply(this, arguments), put = c.put, rm = c.remove;
    c.put = function (k) { if (k === 'save:lock_held') seen.push('put'); return put.apply(this, arguments); };
    c.remove = function (k) { if (k === 'save:lock_held') seen.push('remove'); return rm.apply(this, arguments); };
    return c;
  };
  return seen;
};

test('a list that holds the lock past 60 s writes nothing more and answers the rest TIMEOUT, then saves them on resend, none twice @regression @live-lock-held-too-long', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const before = rows(env);
  const undo = slowItems(env, 70000);   // the second item comes after 70 s in the lock
  const r = post(env, list(env, 'a'));
  undo();
  assert.equal(r.ok, true, JSON.stringify(r));
  const codes = r.result.items.map((x) => (x.ok ? 'ok' : x.code));
  assert.ok(codes.includes('TIMEOUT'), JSON.stringify(codes));
  const saved = codes.filter((c) => c === 'ok').length;
  assert.equal(rows(env) - before, saved, 'only the items answered ok were written');
  assert.ok(codes.every((c) => c === 'ok' || c === 'TIMEOUT'), JSON.stringify(codes));
  r.result.items.filter((x) => !x.ok).forEach((x) => {
    assert.equal(env.ctx.CacheService.getScriptCache().get('rid:' + x.request_id), null, 'a TIMEOUT item is not remembered, so its resend is saved');
  });
  assert.equal(status(env).lastSaveTimings[0].lock_budget_stop, 1);
  assert.equal(status(env).lockHeld, null, 'the list let go of the lock: no note left');
  // the phone sends the same list again (same request ids): the rest is saved, the saved ones are repeats, nothing twice
  const again = post(env, list(env, 'a'));
  assert.ok(again.result.items.every((x) => x.ok), JSON.stringify(again.result.items));
  assert.equal(rows(env) - before, AREAS.length, 'every item saved exactly once');
});

test('a slow list that stays under 60 s saves every item; its note is left only while it holds the lock @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const seen = lockPuts(env);
  const undo = slowItems(env, 6000);   // 2 items x 6 s: past the 10 s note, under the 60 s stop
  const r = post(env, list(env, 'b'));
  undo();
  assert.ok(r.result.items.every((x) => x.ok), JSON.stringify(r.result.items));
  assert.deepEqual(seen, ['put', 'remove']);
  assert.equal(status(env).lockHeld, null);
  assert.equal(status(env).lastSaveTimings[0].lock_budget_stop, undefined);
});

test('a normal list and a normal single save make no call for the note (nothing added to a save) @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const seen = lockPuts(env);
  assert.ok(post(env, list(env, 'c')).result.items.every((x) => x.ok));
  assert.deepEqual(seen, []);
  const env2 = standardEnv({ props: { MODE_area_reading: 'direct' } }), seen2 = lockPuts(env2);
  const one = post(env2, { v: 1, request_id: 'r-lock-single1', code: env2.codes.staff, action: 'add', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '12', max_c: '20' } });
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.deepEqual(seen2, []);
});

test('a run that never lets go of the lock is named on ?status=1 lockHeld: a step word and numbers only @regression', () => {
  const env = standardEnv({});
  let during = null;
  env.ctx.withLock_(() => { env.nowMs += 90000; during = env.ctx.lockHeld_(); }, 'dog_photo');
  assert.equal(during.what, 'dog_photo');
  assert.equal(typeof during.held_ms, 'number');
  assert.equal(typeof during.age_min, 'number');
  assert.equal(during.ms_at, undefined);
  assert.deepEqual(Object.keys(during).sort(), ['age_min', 'at', 'held_ms', 'what']);
  assert.equal(env.ctx.lockHeld_(), null, 'let go normally: the note is removed');
  // killed: the note stays (the finally never ran), and ?status=1 shows it
  env.ctx.lockNote_('dog_photo', 0);
  const st = status(env).lockHeld;
  assert.equal(st.what, 'dog_photo');
  assert.ok(!/@|BLD-|area-t/.test(JSON.stringify(st)));
});
