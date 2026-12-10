'use strict';
/**
 * WARM-UP: ABSENT ONCE (1.5.65, 10 Dec 2026, overseer yes; live 1.5.64 00:03Z: the 2 missing lists were searched for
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
