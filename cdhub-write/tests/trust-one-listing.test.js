'use strict';
/**
 * ONE LISTING RENEWS EVERY TRUST (1.5.60, 9 Dec 2026, overseer; live 1.5.59: the warm-up's file part took 12.8, 17.9 and
 * 21.2 s today, one Drive check per file). One Drive listing renews each file that is where it was; anything else takes
 * the full single-file check as before. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

function envL() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  env.ctx.adminSaveWarmup();   // every file found once, its id remembered
  Object.keys(env.cache).filter((k) => k.indexOf('filetrust:') === 0).forEach((k) => delete env.cache[k]);   // every trust lapsed
  const c = { asks: 0, searches: 0 };
  const g = env.ctx.DriveApp.getFileById, s = env.ctx.DriveApp.searchFiles, f = env.ctx.DriveApp.getFolderById;
  env.ctx.DriveApp.getFileById = (id) => { c.asks++; return g(id); };
  env.ctx.DriveApp.searchFiles = (q) => { c.searches++; return s(q); };
  return { env, c };
}
const present = (env, titles) => titles.filter((t) => env.file(t).length);

test('every file where it was: exactly one Drive listing, no per-file check, every trust renewed @regression', () => {
  const { env, c } = envL();
  const titles = present(env, env.ctx.trustTitles_());
  const r = env.ctx.store_trustRenewAll_(titles);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { listed: titles.length, renewed: titles.length, fallback: 0, missing: 0, failed: 0 });
  assert.equal(c.searches, 1, 'one listing');
  assert.equal(c.asks, 0, 'no single-file check');
  titles.forEach((t) => assert.equal(JSON.parse(env.cache['filetrust:' + t]).id, env.cache['fileid:' + t], t));
  assert.equal(env.ctx.FIND_TRUST_S_, 3900);
  assert.equal(env.ctx.FIND_FULL_CHECK_, false);
});

test('a binned file is not in the listing: it is never renewed from it, and takes the single-file check as before', () => {
  const { env, c } = envL();
  const titles = present(env, env.ctx.trustTitles_()), t = titles[0];
  env.file(t)[0].trashed = true;
  let seen = []; const real = env.ctx.store_findOne_;
  env.ctx.store_findOne_ = function (x) { seen.push(x); return real.apply(this, arguments); };
  const r = env.ctx.store_trustRenewAll_(titles);
  assert.equal(r.listed, titles.length - 1, 'the listing leaves out the bin');
  assert.equal(r.fallback, 1); assert.deepEqual(seen, [t], 'only that file went the single-file way');
  assert.ok(c.asks >= 1, 'the single-file check asked Drive (it sees the bin and searches again)');
});

test('a different id (replaced or renamed) takes the single-file check, which finds the new file', () => {
  const { env } = envL();
  const titles = present(env, env.ctx.trustTitles_()), t = titles[0];
  env.cache['fileid:' + t] = 'file-gone-123';
  const r = env.ctx.store_trustRenewAll_(titles);
  assert.equal(r.fallback, 1); assert.equal(r.renewed, titles.length);
  assert.equal(JSON.parse(env.cache['filetrust:' + t]).id, env.file(t)[0].id, 'trusted under the file really there');
});

test('two files under one name are never renewed from the listing: that title takes the single-file check', () => {
  const { env, c } = envL();
  const titles = present(env, env.ctx.trustTitles_()), t = titles[0];
  env.addFile(t, 'a,b\r\n');
  const r = env.ctx.store_trustRenewAll_(titles);
  assert.equal(r.listed, titles.length + 1);
  assert.equal(r.fallback, 1, 'only that one');
  assert.equal(c.asks, 1, 'one single-file check, for that title only');
});

test('a missing file and a failed listing both take the single-file check', () => {
  const { env, c } = envL();
  const titles = present(env, env.ctx.trustTitles_());
  let r = env.ctx.store_trustRenewAll_(titles.concat(['BLD-not_there.csv']));
  assert.equal(r.fallback, 1); assert.equal(r.missing, 1);
  env.breakSearch = true; c.asks = 0;
  r = env.ctx.store_trustRenewAll_(titles.slice(0, 3));
  assert.equal(r.listed, 0); assert.equal(r.fallback, 3); assert.equal(r.renewed, 3); assert.equal(c.asks, 3, 'each checked on its own');
});

test('the warm-up\'s file part uses the same one listing', () => {
  const { env, c } = envL();
  let used = 0; const real = env.ctx.store_trustRenewAll_;
  env.ctx.store_trustRenewAll_ = function () { used++; return real.apply(this, arguments); };
  const w = env.ctx.adminSaveWarmup();
  assert.equal(used, 1);
  assert.equal(typeof w.files_fallback, 'number');
  assert.ok(w.files > 0);
});

test('every title the job asks fits Drive\'s query length: at most 3 searches, each under the limit, none left out @regression', () => {
  const { env } = envL();
  const qs = []; const s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { qs.push(q); return s(q); };
  const titles = env.ctx.trustTitles_();
  env.ctx.store_trustRenewAll_(titles);
  assert.ok(qs.length >= 1 && qs.length <= 3, 'searches: ' + qs.length);
  qs.forEach((q) => assert.ok(q.length <= env.ctx.TRUST_Q_MAX_, 'query length ' + q.length));
  const all = qs.join(' ');
  titles.forEach((t) => assert.ok(all.indexOf("title = '" + t + "'") >= 0, 'asked: ' + t));
});

test('a title with an apostrophe or a backslash is escaped in the query and still renewed', () => {
  const { env } = envL();
  const odd = ["BLD-it's-test.csv", 'BLD-back\\slash.csv'];
  odd.forEach((t) => { const f = env.addFile(t, 'id\r\n'); env.cache['fileid:' + t] = f.id; });
  const qs = []; const s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { qs.push(q); return s(q); };
  const r = env.ctx.store_trustRenewAll_(odd);
  assert.equal(qs.length, 1);
  assert.ok(qs[0].indexOf("title = 'BLD-it\\'s-test.csv'") >= 0, qs[0]);
  assert.ok(qs[0].indexOf("title = 'BLD-back\\\\slash.csv'") >= 0, qs[0]);
  assert.equal(r.renewed, 2); assert.equal(r.fallback, 0);
});

test('titles that would need a fourth search take the single-file check', () => {
  const { env } = envL();
  const many = Array.from({ length: 160 }, (_, i) => 'BLD-extra_list_number_' + i + '.csv');
  const qs = []; const s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { qs.push(q); return s(q); };
  const r = env.ctx.store_trustRenewAll_(many);
  const listed = qs.filter((q) => q.indexOf('in parents and trashed = false and (') >= 0 && (q.match(/title = /g) || []).length > 1);
  assert.equal(listed.length, 3, 'never more than three listings');
  assert.equal(r.fallback, 160, 'none were there, so all took the single check');
});
