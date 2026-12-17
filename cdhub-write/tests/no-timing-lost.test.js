'use strict';
/**
 * NO TIMING LOST (1.5.97, 17 Dec 2026, overseer; live 1.5.88 18:20Z: an owner correction and its resend finished 0.1 s
 * apart, and the resend's write of the ten-entry timings list replaced the correction's entry, so a 23 s correction left
 * no numbers on ?status=1). A save that held the lock takes its place in the index inside the lock and writes its numbers
 * to its own key afterwards. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

test('two saves that finish back to back both keep their timing entry, even when the first writes its numbers last @regression', () => {
  const env = standardEnv({});
  const x = env.ctx, now = () => x.Date.now();
  // save A has done its work and is leaving the lock
  const t0a = now() - 23000;
  x.SAVE_TIMING_ = { table: 'area_reading', work: 22000 }; x.TIMING_T0_ = t0a; x.TIMING_KEY_ = null;
  x.timingInLock_();
  const a = { timing: x.SAVE_TIMING_, key: x.TIMING_KEY_ };
  // save B (the resend) takes the lock at once and finishes first
  const t0b = now() - 7800;
  x.SAVE_TIMING_ = { table: 'area_reading', lock_wait: 6718, work: 102 }; x.TIMING_T0_ = t0b; x.TIMING_KEY_ = null;
  x.timingInLock_(); x.lastTiming_(t0b);
  // save A writes its numbers only now
  x.SAVE_TIMING_ = a.timing; x.TIMING_KEY_ = a.key; x.lastTiming_(t0a);
  const st = JSON.parse(x.doGet({ parameter: { status: '1' } }).getContent());
  const totals = st.lastSaveTimings.map((t) => t.total).sort((p, q) => p - q);
  assert.deepEqual(totals, [7800, 23000], JSON.stringify(st.lastSaveTimings));
  assert.equal(st.slowestSave.total, 23000, 'the slow one is the slowest save');
  assert.ok(st.lastSaveTimings.every((t) => t.ms_at === undefined));
});

test('a save that takes the lock gets its timing place before the lock is let go @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const order = [];
  const lk = env.ctx.LockService.getScriptLock;
  env.ctx.LockService.getScriptLock = () => { const l = lk(); return { waitLock: l.waitLock, releaseLock() { order.push('release'); return l.releaseLock(); } }; };
  const c = env.ctx.CacheService.getScriptCache(), pa = c.putAll.bind(c);
  c.putAll = (o, s) => { if (o['save:timings_idx']) order.push('index'); return pa(o, s); };
  env.ctx.CacheService.getScriptCache = () => c;
  const r = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } })) } }).getContent());
  assert.equal(r.ok, true, JSON.stringify(r));
  const i = order.indexOf('index');
  // Bugbot 17 Dec: a plain add named its table only after the lock, so its place was taken after the release
  assert.ok(i >= 0 && i < order.indexOf('release'), order.join(','));
});
