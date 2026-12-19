'use strict';
/**
 * CHANGE TIMES SHARED FOR 60 SECONDS (1.5.63, 9 Dec 2026, overseer yes; live 1.5.58 11:49Z: six check saves in 20 s each
 * spent 580-770 ms on the same change-time search). Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { standardEnv } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
function env0() {
  const env = standardEnv({ props: { MODE_check_log: 'direct', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', 'id,tenant_id,name,kind,mode,applies_to_area_type,frequency,fields,active\r\ncty-round_presence-1,' + env.props.TENANT_ID + ',Pretend round,presence,per_area,,daily,,true\r\n');
  if (!env.file('BLD-check_log.csv').length) env.addFile('BLD-check_log.csv', 'id\r\n');
  return env;
}
const searchesOn = (env) => { const n = { c: 0 }, s = env.ctx.DriveApp.searchFiles; env.ctx.DriveApp.searchFiles = (q) => { n.c++; return s(q); }; return n; };
// the helper the change-time search uses, driven directly with the save's own memo (the save paths are covered by
// checklog-save-reads.test.js and the call-count pins in append-pre-timings / many-pre-timings)
function inSave(env, fn) { env.ctx.store_cacheStart_(); try { return fn(); } finally { env.ctx.store_cacheEnd_(); } }
const TITLES = ['BLD-area.csv', 'BLD-subject.csv', 'BLD-occupancy.csv'];

// 1.5.100: shared 10 minutes, not 60 s (change-times-10min.test.js); this test keeps its 30 s step and checks the end at 10 min.
test('a second save within the share uses the first save\'s change times: no Drive search @regression', () => {
  const env = env0(); const n = searchesOn(env);
  const a = inSave(env, () => { env.ctx.store_changeTimesFor_(TITLES); return Object.assign({}, env.ctx.LKAT_); });
  assert.equal(n.c, 1);
  env.nowMs += 30000;
  const b = inSave(env, () => { env.ctx.store_changeTimesFor_(TITLES); return Object.assign({}, env.ctx.LKAT_); });
  assert.equal(n.c, 1, 'no second search');
  assert.deepEqual(b, a, 'the same change times');
  env.nowMs += 31000;   // 61 s after the first: still shared since 1.5.100
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  assert.equal(n.c, 1, 'still shared after 61 s');
  env.nowMs += 540000;   // 10 min 1 s after the first
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  assert.equal(n.c, 2, 'after 10 minutes Drive is asked again');
});

test('a write by this script to a table: its shared time is never used again', () => {
  const env = env0(); const n = searchesOn(env);
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  env.ctx.store_lookupForget_('BLD-area.csv');   // what every write path does
  env.nowMs += 5000;
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  // only the area list is asked again; the others were shared (one left: asked of the file itself, not by search)
  assert.equal(n.c, 1, 'one file left to ask: asked on its own, no search');
});

test('a failed search shares nothing', () => {
  const env = env0();
  env.breakSearch = true;
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  assert.equal(Object.keys(env.cache).filter((k) => k.indexOf('chg:') === 0).length, 0);
});

test('shared per folder: a copy with another folder never uses it, and the key holds only ids and times', () => {
  const env = env0(); const n = searchesOn(env);
  inSave(env, () => env.ctx.store_changeTimesFor_(TITLES));
  const keys = Object.keys(env.cache).filter((k) => k.indexOf('chg:') === 0);
  assert.deepEqual(keys, ['chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID]]);
  const f = JSON.parse(env.cache[keys[0]]).f;
  Object.values(f).forEach((e) => assert.deepEqual(Object.keys(e).sort(), ['at', 'g', 'id', 't']));
  env.props[env.ctx.BLD.PROP.FOLDER_ID] = 'FOLDER-OTHER';
  env.nowMs += 5000;
  inSave(env, () => { try { env.ctx.store_changeTimesFor_(TITLES); } catch (e) { /* no such folder in the pretend Drive */ } });
  assert.equal(n.c, 2, 'the other folder searched for itself');
});

test('about 100 files fit well under 90,000 characters; a bigger share is not kept at all', () => {
  const env = env0();
  const c = env.ctx.CacheService.getScriptCache(), got = {}, ids = {};
  for (let i = 0; i < 100; i++) { const t = 'BLD-pretend_list_number_' + i + '.csv'; got[t] = '1765280000000'; ids[t] = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg'; }
  env.ctx.store_chgShare_(c, null, got, ids, env.nowMs);
  const text = env.cache['chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID]];
  assert.ok(text && text.length < 15000, 'size for 100 files: ' + (text && text.length));
  delete env.cache['chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID]];
  for (let i = 100; i < 1200; i++) { const t = 'BLD-pretend_list_number_' + i + '.csv'; got[t] = '1765280000000'; ids[t] = ids['BLD-pretend_list_number_0.csv']; }
  env.ctx.store_chgShare_(c, null, got, ids, env.nowMs);
  assert.equal(env.cache['chg:' + env.props[env.ctx.BLD.PROP.FOLDER_ID]], undefined, 'too big: not kept');
});

// Every function that writes to a file or sheet marks the table (store_lookupForget_), or is reached only from functions
// that do. A new write path without it fails here.
test('every write path marks its table, so no kept copy or shared change time outlives a write @regression', () => {
  const dir = path.join(__dirname, '..', 'apps-script');
  const W = /\.setContent\(|\.setValues?\(|\.appendRow\(|\.insertRows?(Before|After)?\(|\.deleteRows?\(|\.clear(Content)?\(|store_commit_\(|store_appendSheet_\(|store_appendManySheet_\(|store_replaceSheetRow_\(/;
  const fns = {};
  fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).forEach((f) => {
    fs.readFileSync(path.join(dir, f), 'utf8').split(/\n(?=function )/).forEach((p) => {
      const m = p.match(/^function ([A-Za-z0-9_]+)/); if (m) fns[m[1]] = { file: f, body: p };
    });
  });
  const marks = (name) => /store_lookupForget_\(/.test(fns[name].body);
  const callers = (name) => Object.keys(fns).filter((k) => k !== name && new RegExp('\\b' + name + '\\(').test(fns[k].body.replace(/^function [^\n]*/, '')));
  const ok = (name, seen = new Set()) => {
    if (marks(name)) return true;
    if (seen.has(name)) return true;
    seen.add(name);
    const cs = callers(name);
    return cs.length > 0 && cs.every((c) => ok(c, seen));
  };
  const writers = Object.keys(fns).filter((k) => W.test(fns[k].body.replace(/^function [^\n]*/, '')));
  assert.ok(writers.length >= 10, 'found the write paths: ' + writers.join(' '));
  const bad = writers.filter((w) => !ok(w));
  assert.deepEqual(bad, [], 'write paths that do not mark their table: ' + bad.map((b) => fns[b].file + ' ' + b).join(', '));
});
