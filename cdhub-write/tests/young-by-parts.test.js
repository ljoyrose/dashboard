'use strict';
// YOUNG BY PARTS (1.5.81, overseer; live 15 Dec 2026 00:03Z: young_ms was 23.4 s at the new-day recount, ~10x the usual,
// for three files of 51-169 rows, and nothing said which step took it). The warm-up now shows the count's own steps as
// young_<step> in lastWarm (numbers only). A save is unchanged: no young_ keys, no new calls.
// LIVE STEP (LIVECHECK, after publish): the next warm-ups' lastWarm carries young_in_find_file, young_in_updated and the
// read steps; the midnight one shows which step takes the time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());

test('the warm-up shows the young count by its steps, numbers only @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  Object.keys(env.cache).filter((k) => /^tempyoung:/.test(k)).forEach((k) => { delete env.cache[k]; });   // a new day: recount
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.young, 1);
  const parts = Object.keys(w).filter((k) => /^young_/.test(k) && k !== 'young_ms');
  assert.ok(parts.length >= 1, 'young_ steps shown: ' + JSON.stringify(w));
  parts.forEach((k) => assert.equal(typeof w[k], 'number', k));
  assert.ok(!/BLD-|@|area-t|sub-/.test(JSON.stringify(parts.map((k) => [k, w[k]]))), 'numbers only');
  assert.equal(env.ctx.SAVE_TIMING_, null, 'the save timing is left as it was');
});

test('a save after the warm-up carries no young_ steps and its calls are unchanged @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.ctx.adminSaveWarmup();
  const r = post(env, { v: 1, request_id: 'r-young-parts1', code: env.codes.staff, action: 'add', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '12', max_c: '20' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  const t = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastSaveTimings[0];
  assert.deepEqual(Object.keys(t).filter((k) => /^young_/.test(k)), []);
});
