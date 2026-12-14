'use strict';
// A COLD SAVE RENEWS ITS FILES WITH ONE LISTING (1.5.77, overseer; live 14 Dec 2026 13:39Z: the round's first save took
// 16.1 s, 8.9 s in in_find_file: the files' 65-minute trust had run out after the 12:03 warm-up, so each file the save
// uses was checked on its own, about 3-4 Drive calls each, ~20 calls on a slow Drive morning). Before the lock, a save
// whose files have lost their trust now renews them all with ONE folder listing; a warm save asks nothing new; a file that
// changed (two under one name, renamed, binned) and a failed listing take the single-file check, exactly as before.
// LIVE STEP (LIVECHECK, after publish): the first save after a quiet hour shows trust_bulk 1 with trust_bulk_ms and a far
// smaller in_find_file; warm saves show no trust_bulk.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
let n = 0;
const reading = (env, area) => post(env, { v: 1, request_id: 'r-cold-' + (++n) + '-' + area, code: env.codes.staff, action: 'add', table: 'area_reading',
  fields: { area_id: area, min_c: '12', max_c: '20' } });
const fastMark = (env, ms, agoMs) => { env.cache['trust:list_ms'] = JSON.stringify({ ms: ms == null ? 1200 : ms, ms_at: env.nowMs - (agoMs || 60000) }); };
const lapse = (env) => Object.keys(env.cache).filter((k) => /^filetrust:/.test(k)).forEach((k) => { delete env.cache[k]; });
const reset = (env) => { env.fileFetches = 0; env.driveSearches = []; };
const listings = (env) => (env.driveSearches || []).filter((q) => /in parents/.test(q)).length;
function setup(disable) {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  fastMark(env);   // 1.5.79: the last listing was quick, so a cold save may use it
  if (disable) env.ctx.TRUST_BULK_MIN_ = 1e9;   // the path before 1.5.77, for comparison
  assert.equal(reading(env, 'area-t1').ok, true);   // the files are found and remembered
  return env;
}

test('a save whose files lost their trust renews them with one listing, not one Drive check per file @regression', () => {
  const warm = setup(false); reset(warm);
  assert.equal(reading(warm, 'area-t2').ok, true);
  const base = warm.fileFetches;   // the save's own file reads (not checks)
  const before = setup(true); lapse(before); reset(before);
  assert.equal(reading(before, 'area-t2').ok, true);
  const perFile = before.fileFetches;
  assert.ok(perFile - base >= 2, 'before: each file checked on its own (' + perFile + ' vs ' + base + ')');

  const env = setup(false); lapse(env); reset(env);
  const r = reading(env, 'area-t2');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.fileFetches, base, 'no single-file check: the listing renewed them');
  assert.equal(listings(env), 1, 'one listing');
  const t = status(env).lastSaveTimings[0];
  assert.equal(t.trust_bulk, 1);
  assert.equal(typeof t.trust_bulk_ms, 'number');
  assert.ok(t.trust_bulk_files >= 2 && t.trust_bulk_renewed === t.trust_bulk_files && t.trust_bulk_fallback === 0, JSON.stringify(t));
});

test('a warm save (trust still current) asks for no listing and shows no trust_bulk @regression', () => {
  const env = setup(false); reset(env);
  assert.equal(reading(env, 'area-t2').ok, true);
  assert.equal(listings(env), 0);
  assert.equal(status(env).lastSaveTimings[0].trust_bulk, undefined);
});

test('if the listing fails, each file takes its own check as before: saved, no busy, no refusal @regression', () => {
  const env = setup(false); lapse(env); reset(env);
  env.breakSearch = true;
  const r = reading(env, 'area-t2');
  env.breakSearch = false;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(env.fileFetches >= 3, 'the single-file way (' + env.fileFetches + ')');
  const t = status(env).lastSaveTimings[0];
  assert.equal(t.trust_bulk, 1);
  assert.ok(t.trust_bulk_fallback >= 2, JSON.stringify(t));
});

test('a second file under one name gets the same answer as before (the remembered file still checked on its own) @regression', () => {
  const answers = [true, false].map((disable) => {
    const env = setup(disable); lapse(env); reset(env);
    const f = env.file('BLD-area_reading.csv')[0];
    env.addFile('BLD-area_reading.csv', f.content);   // a second file with the same title
    return reading(env, 'area-t2');
  });
  assert.deepEqual([answers[1].ok, answers[1].code], [answers[0].ok, answers[0].code], JSON.stringify(answers));
});

// LISTING SPEED (1.5.79, overseer; 14 Dec: the 16:03 warm-up's folder search took 22.1 s while single-file calls were
// ~0.1 s, so 1.5.78 switched the cold-save listing off). A cold save now uses the listing only when the last measured one
// was quick and recent; otherwise each file is checked on its own, exactly as on 1.5.76.
const coldSave = (env) => { assert.equal(reading(env, 'area-t1').ok, true); lapse(env); reset(env); const r = reading(env, 'area-t2'); assert.equal(r.ok, true, JSON.stringify(r)); return status(env).lastSaveTimings[0]; };
for (const [label, set] of [
  ['the last listing was slow (22.1 s, as at 16:03 on 14 Dec)', (env) => fastMark(env, 22110)],
  ['the last listing failed', (env) => fastMark(env, 999999)],
  ['the last listing is more than 2 hours old', (env) => fastMark(env, 1200, 3 * 3600000)],
  ['no listing has been measured yet', (env) => { delete env.cache['trust:list_ms']; }]
]) {
  test('1.5.79: ' + label + ': a cold save checks each file on its own, as 1.5.76 did, and makes no listing @regression', () => {
    const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
    set(env);
    const t = coldSave(env);
    assert.equal(listings(env), 0, 'no listing');
    assert.ok(env.fileFetches >= 3, 'each file on its own (' + env.fileFetches + ')');
    assert.equal(t.trust_bulk, undefined);
    assert.equal(t.trust_bulk_skip, 1);
  });
}

test('1.5.79: a quick recent listing lets a cold save use it, and a listing records its own speed for the next save @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  fastMark(env, 1400);
  const t = coldSave(env);
  assert.equal(t.trust_bulk, 1);
  assert.equal(listings(env), 1);
  const m = JSON.parse(env.cache['trust:list_ms']);
  assert.equal(typeof m.ms, 'number'); assert.ok(m.ms_at > 0);
});

test('1.5.79: the warm-up and hourly listing keep its speed; a failed listing is kept as slow @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  delete env.cache['trust:list_ms'];
  env.ctx.store_trustRenewAll_(['BLD-area_reading.csv', 'BLD-area.csv']);
  assert.equal(typeof JSON.parse(env.cache['trust:list_ms']).ms, 'number');
  env.breakSearch = true;
  env.ctx.store_trustRenewAll_(['BLD-area_reading.csv', 'BLD-area.csv']);
  env.breakSearch = false;
  assert.equal(JSON.parse(env.cache['trust:list_ms']).ms, 999999);
});

test('1.5.79: a warm save shows no trust_bulk and no trust_bulk_skip @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  fastMark(env, 22110);
  assert.equal(reading(env, 'area-t1').ok, true); reset(env);
  assert.equal(reading(env, 'area-t2').ok, true);
  const t = status(env).lastSaveTimings[0];
  assert.equal(t.trust_bulk, undefined); assert.equal(t.trust_bulk_skip, undefined);
});
