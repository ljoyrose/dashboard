'use strict';
/**
 * WARM-UP: ONE LISTING FIRST (1.5.61, 9 Dec 2026, overseer; live 12:03Z: lists_ms 29.2 s, about 220 Drive calls). The
 * warm-up checks every file in one Drive listing, which also gives each file's change time; the lists, settings and
 * files parts then make no per-file Drive call. Same keep-or-read rule. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

function counted() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const c = { asks: 0, searches: 0, changed: 0 };
  const g = env.ctx.DriveApp.getFileById, s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.getFileById = (id) => { c.asks++; const f = g(id); const lu = f.getLastUpdated; f.getLastUpdated = () => { c.changed++; return lu(); }; return f; };
  // a listing asks many titles at once; a single missing file's own search (settings: its two names) is not one
  env.ctx.DriveApp.searchFiles = (q) => { if ((String(q).match(/title = /g) || []).length > 2) c.searches++; return s(q); };
  return { env, c };
}

test('a second warm-up keeps every list with one listing and no per-file Drive call @regression', () => {
  const { env, c } = counted();
  const first = env.ctx.adminSaveWarmup();
  assert.equal(first.failed, 0, JSON.stringify(first));
  c.asks = 0; c.searches = 0; c.changed = 0;
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.failed, 0, JSON.stringify(w));
  assert.equal(w.read, 0, 'nothing changed: nothing read again');
  assert.ok(w.kept > 0);
  assert.ok(c.searches >= 1 && c.searches <= 3, 'the one listing (split by length): ' + c.searches);
  const present = env.ctx.trustTitles_().filter((t) => env.file(t).length).length;
  assert.equal(w.listed, present, 'every file there came from the listing');
  assert.equal(c.asks, 0, 'no single-file check, no change-time ask');
  assert.equal(typeof w.listed, 'number'); assert.equal(typeof w.list_ms, 'number'); assert.equal(typeof w.files_fallback, 'number');
  assert.equal(env.ctx.LKAT_, null, 'the change times are dropped when the run ends');
  assert.equal(env.ctx.FIND_FULL_CHECK_, false);
});

test('a list changed since the last run is still read again (same freshness)', () => {
  const { env } = counted();
  env.ctx.adminSaveWarmup();
  const f = env.file('BLD-area.csv')[0];
  f.content = f.content + 'area-new,' + 'x'.repeat(3) + '\r\n';   // its change time moves
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.read >= 1, JSON.stringify(w));
});

test('a file not where it was is checked on its own, and the rest still use the listing', () => {
  const { env, c } = counted();
  env.ctx.adminSaveWarmup();   // the first run remembers every file found
  const base = env.ctx.adminSaveWarmup().files_fallback;   // the files this pretend folder does not have
  env.cache['fileid:BLD-area.csv'] = 'file-gone-123';
  c.asks = 0;
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.files_fallback, base + 1);
  assert.equal(w.failed, 0);
  assert.ok(c.asks >= 1 && c.asks <= 3, 'only that file asked on its own: ' + c.asks);
});

test('a warm-up 6 hours after the last search (every remembered id lapsed) still needs no per-file check @regression', () => {
  const { env, c } = counted();
  env.ctx.adminSaveWarmup(); const base = env.ctx.adminSaveWarmup().files_fallback;   // the files this pretend folder lacks
  Object.keys(env.cache).filter((k) => k.indexOf('fileid:') === 0).forEach((k) => delete env.cache[k]);
  c.asks = 0;
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.files_fallback, base, JSON.stringify(w));
  assert.equal(w.failed, 0);
  assert.equal(c.asks, 0);
});
