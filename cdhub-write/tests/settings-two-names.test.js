'use strict';
/**
 * ONE SETTINGS FILE, TWO NAMES (8 Dec 2026, the owner: "rename"). The general settings list may be called BLD-setting.csv
 * (preferred) or BLD-breeding_rule.csv (until the owner renames it). The code keeps ONE name and every remembered key,
 * so a rename inside the trusted window keeps working with no extra Drive search. Both names = refused, never merged.
 * Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const OLD = 'BLD-breeding_rule.csv', NEW = 'BLD-setting.csv';
const env0 = (names) => {
  const env = standardEnv({ props: { TABLE_ON_breeding_rule: 'true' } });
  names.forEach((n) => env.addFile(n, fx.headerOnly(fx.BREEDING_RULE_HEADER)));
  return env;
};
let k = 0;
const rule = (env) => save(env, req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'test.key' + (k++), value: '1', effective_from: '2026-01-01', source: 'test' } }));
const rows = (env, name) => { const f = env.file(name)[0]; return f ? f.content.split(/\r?\n/).filter(Boolean).length - 1 : -1; };
/** counts Drive name searches (folder by name, and searchFiles) */
function probe(env) {
  const c = { byName: 0, search: 0 }, s = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { c.search++; return s(q); };
  const real = env.ctx.store_folder_;
  env.ctx.store_folder_ = () => { const f = real(); const g = Object.create(f); g.getFilesByName = (t) => { c.byName++; return f.getFilesByName(t); }; return g; };
  return c;
}

test('settings under the old name only: saves go to BLD-breeding_rule.csv as today @regression', () => {
  const env = env0([OLD]);
  const r = rule(env); assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(rows(env, OLD), 1);
  assert.equal(env.file(NEW).length, 0);
});

test('settings under the new name only: saves go to BLD-setting.csv, and no old-name file is made @regression', () => {
  const env = env0([NEW]);
  const r = rule(env); assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(rows(env, NEW), 1);
  assert.equal(env.file(OLD).length, 0);
  assert.ok(!env.created.includes(OLD) && !env.created.includes(NEW), 'nothing created');
});

test('both settings names in the folder: the save is refused, says keep one, and neither file is written @regression', () => {
  const env = env0([OLD, NEW]);
  const r = rule(env);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TWO_SETTINGS_FILES', JSON.stringify(r));
  assert.match(r.message || r.error || JSON.stringify(r), /two settings files[\s\S]*Keep one/);
  assert.equal(rows(env, OLD), 0); assert.equal(rows(env, NEW), 0);
});

test('no settings file at all: refused as a missing file, as before, and nothing is created @regression', () => {
  const env = env0([]);
  const r = rule(env);
  assert.equal(r.ok, false);
  assert.ok(!env.created.includes(OLD) && !env.created.includes(NEW));
});

test('the owner renames the file between two saves inside the trusted hour: same file, no folder search, no warning @regression', () => {
  const env = env0([OLD]);
  assert.equal(rule(env).ok, true);
  const c = probe(env);
  env.drive.find((f) => f.title === OLD).title = NEW;   // a Drive rename keeps the file id
  env.nowMs += 5 * 60000;
  const r = rule(env); assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(rows(env, NEW), 2, 'the second row is in the same, renamed file');
  assert.equal(c.byName + c.search, 0, 'no name search: the remembered file is trusted');
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(!JSON.stringify(st.sheetWarnings || []).includes('breeding_rule'), 'no renamed-file warning');
});

test('after the rename, a full check (the warm-up) still finds the file under its new name with one id check, no search @regression', () => {
  const env = env0([OLD]);
  assert.equal(rule(env).ok, true);
  env.drive.find((f) => f.title === OLD).title = NEW;
  const c = probe(env);
  env.ctx.FIND_FULL_CHECK_ = true;
  try { const f = env.ctx.store_findOne_(OLD); assert.ok(f, 'found'); assert.equal(f.getName(), NEW); } finally { env.ctx.FIND_FULL_CHECK_ = false; }
  assert.equal(c.byName + c.search, 0, 'the remembered id passed the name check');
});

test('a cold lookup of the settings file is ONE Drive search for both names, never two @regression', () => {
  const env = env0([NEW]);
  const c = probe(env);
  const f = env.ctx.store_findOne_(OLD);
  assert.ok(f); assert.equal(f.getName(), NEW);
  assert.equal(c.search, 1); assert.equal(c.byName, 0);
});
