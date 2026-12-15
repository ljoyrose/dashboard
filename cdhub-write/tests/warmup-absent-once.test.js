'use strict';
/**
 * WARM-UP: ABSENT ONCE (1.5.66, 10 Dec 2026, overseer yes; live 1.5.64 00:03Z: the 2 missing lists were searched for
 * in the listing's fallback, again in the lists part and again in the files part, 3-5 s). A title the warm-up's listing
 * finds absent, with no remembered id, is missing for the rest of that run: no search. Saves unchanged. Invented rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

function counted() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const c = { byName: 0, single: 0 };
  const f = env.ctx.store_folder_;
  env.ctx.store_folder_ = function () { const x = f.apply(this, arguments); const g = x.getFilesByName; x.getFilesByName = function () { c.byName++; return g.apply(this, arguments); }; return x; };
  const s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { if ((String(q).match(/title = /g) || []).length <= 2) c.single++; return s(q); };
  return { env, c };
}

test('a list the warm-up\'s listing finds absent is never searched for again in that run @regression', () => {
  const { env, c } = counted();
  env.ctx.adminSaveWarmup();
  c.byName = 0; c.single = 0;
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.failed, 0, JSON.stringify(w));
  assert.ok(w.missing > 0, 'this pretend folder lacks some lists: ' + w.missing);
  assert.equal(c.byName + c.single, 0, 'no per-file folder search: ' + JSON.stringify(c));
  assert.equal(env.ctx.FIND_ABSENT_, null, 'forgotten when the run ends');
});

test('after the run, a list added by hand is found by the next save as before', () => {
  const { env } = counted();
  env.ctx.adminSaveWarmup();
  assert.equal(env.ctx.store_findOne_('BLD-feed_products.csv'), null);
  env.addFile('BLD-feed_products.csv', 'id,tenant_id\r\n');
  assert.ok(env.ctx.store_findOne_('BLD-feed_products.csv'), 'found outside the run');
});

test('a remembered file that is now gone still takes the full check, not the absent shortcut', () => {
  const { env, c } = counted();
  env.ctx.adminSaveWarmup();
  const t = 'BLD-area.csv', f = env.file(t)[0];
  f.trashed = true;   // binned by hand; its id is still remembered
  c.byName = 0; c.single = 0;
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.files_fallback >= 1);
  assert.ok(c.byName + c.single >= 1, 'the full check searched for it');
});

// 1.5.66 (overseer yes; live 04:03Z words_ms 9.0 s): the staff words' dog-to-species set was only read by the words
// step, which never re-puts a set it finds, so it lapsed 6 hours after its last read and the whole dog list was read
// again every second warm-up. The warm-up now keeps it like the other sets, re-put every run.
test('the warm-up re-puts the dog-to-species set every run, so it never lapses between warm-ups @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.ctx.adminSaveWarmup();
  const isSpecies = (k) => /^lk:.*:id:species:/.test(k);
  assert.ok(Object.keys(env.cache).some(isSpecies), 'kept after the first run');
  const put = [];
  const raw = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = function () {
    const c = raw.apply(this, arguments);
    return Object.assign({}, c, {
      put: (k, v, t) => { put.push(k); return c.put(k, v, t); },
      putAll: (o, t) => { Object.keys(o).forEach((k) => put.push(k)); return c.putAll(o, t); }
    });
  };
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.failed, 0);
  assert.ok(put.some(isSpecies), 'the species set is put again in the second run: ' + put.filter((k) => k.indexOf('lk:') === 0).join(' '));
});

// 1.5.66 (overseer yes; live 08:03Z young_ms 5.1 s after 0.4 s at 04:03): today's rooms count was never put again on a
// hit, so it lapsed 6 hours after it was made and every second warm-up counted again. The warm-up now re-puts it.
test('the warm-up re-puts today\'s rooms count on a hit; a save never does @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.ctx.adminSaveWarmup();
  const isYoung = (k) => k.indexOf('tempyoung:') === 0;
  assert.ok(Object.keys(env.cache).some(isYoung), 'counted on the first run');
  const put = [];
  const raw = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = function () {
    const c = raw.apply(this, arguments);
    return Object.assign({}, c, { put: (k, v, t) => { put.push(k); return c.put(k, v, t); } });
  };
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.young, 1);
  assert.ok(put.some(isYoung), 'kept another 6 hours on the second run');
  put.length = 0;
  const day = Object.keys(env.cache).filter(isYoung)[0].slice('tempyoung:'.length);
  env.ctx.tempYoungest_(env.props.TENANT_ID, day);   // as a save asks it
  assert.equal(put.some(isYoung), false, 'a save never re-puts it');
});
