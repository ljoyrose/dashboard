'use strict';
// STAFF WORDS (6 Dec 2026, cross-species): the words a staff screen shows for the animals ride on every read reply,
// from the script cache only. The warm-up and a species.* rule save fill the cache; a read never opens the species,
// rule or animal files; an ordinary save does no extra work. Invented species (sp-x) and placeholder words only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const SPECIES_H = 'id,code,common_name,young_word,group_of_young_word,adult_female_word,adult_male_word,birth_event_word,active';
const WORD_FILES = ['BLD-species.csv', 'BLD-breeding_rule.csv', 'BLD-subject.csv'];

function env0(opts = {}) {
  const env = standardEnv({ props: { READ_ENABLED: 'true', TABLE_ON_breeding_rule: 'true' } });
  const t = fx.TENANT;
  const subj = env.file('BLD-subject.csv')[0];
  subj.content = ['id,tenant_id,name,species', `sub-1,${t},Animal A,sp-x`, `sub-2,${t},Animal B,sp-x`, `sub-3,${t},Animal C,sp-y`].join('\r\n') + '\r\n';
  if (opts.species !== false) env.addFile('BLD-species.csv', [SPECIES_H, 'sp-x,xa,Xpet,xling,xgroup,xfem,xmale,xbirth,yes', 'sp-y,ya,Ypet,yling,,yfem,ymale,ybirth,yes'].join('\r\n') + '\r\n');
  env.addFile('BLD-breeding_rule.csv', fx.headerOnly(fx.BREEDING_RULE_HEADER));
  const f = env.file('BLD-field_visibility.csv')[0];
  f.content = f.content.replace(/\r?\n?$/, '\r\n') + ['aud-admin', 'aud-staff'].flatMap((a) => ['*', 'id', 'name'].map((c) => `fv-x,${t},area,${c},${a},yes,,,t,2026-11-12,t`)).join('\r\n') + '\r\n';
  return env;
}
function countReads(env) {
  const c = {}, orig = env.ctx.store_read_;
  env.ctx.store_read_ = (title, must) => { c[title] = (c[title] || 0) + 1; return orig(title, must); };
  return c;
}
const wordFileReads = (c) => WORD_FILES.reduce((n, t) => n + (c[t] || 0), 0);
const read = (env, code) => env.ctx.sinkRead_({ v: 1, action: 'read', code: code || env.codes.staff, table: 'area' });
const wordKeys = (env) => Object.keys(env.cache).filter((k) => /^words:/.test(k));

test('the words come from the site species row, an owner dated row wins, and a word not found is left out', () => {
  const env = env0();
  const rules = env.file('BLD-breeding_rule.csv')[0];
  rules.content += [`br-1,${fx.TENANT},species.sp-x.young_word,xbaby,2020-01-01,Owner,,,,`, `br-2,${fx.TENANT},species.sp-x.young_word,later,2099-01-01,Owner,,,,`].join('\r\n') + '\r\n';
  const w = env.ctx.speciesWords_('2026-10-15');
  assert.deepEqual(JSON.parse(JSON.stringify(w)), { n: 'Xpet', y: 'xbaby', g: 'xgroup', f: 'xfem', m: 'xmale', b: 'xbirth' });
});

test('with no species row the records give the name, and nothing else is guessed', () => {
  const env = env0({ species: false });
  assert.deepEqual(JSON.parse(JSON.stringify(env.ctx.speciesWords_('2026-10-15'))), { n: 'x' });
});

test('a read on a cache miss sends no words and opens no species, rule or animal file @regression', () => {
  const env = env0();
  const c = countReads(env);
  const r = read(env);
  assert.equal(r.words, undefined);
  assert.equal(wordFileReads(c), 0, JSON.stringify(c));
});

test('after the warm-up every read carries the words, still with no extra file read', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  const c = countReads(env);
  const r = read(env);
  assert.equal(r.words.n, 'Xpet');
  assert.equal(r.words.f, 'xfem');
  assert.equal(wordFileReads(c), 0, JSON.stringify(c));
});

test('an ordinary save (a reading) does no extra file read and writes no words to the cache @regression', () => {
  const env = env0();
  const c = countReads(env);
  let worked = 0; const orig = env.ctx.speciesWords_;
  env.ctx.speciesWords_ = (d) => { worked++; return orig(d); };
  const r = save(env, req(env));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(worked, 0);
  assert.equal((c['BLD-species.csv'] || 0) + (c['BLD-breeding_rule.csv'] || 0), 0, JSON.stringify(c));   // the reading save reads its own lists only
  assert.deepEqual(wordKeys(env), []);
});

test('a species word saved by the owner refreshes the words for the next read; another rule does not', () => {
  const env = env0();
  const other = save(env, req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'job.paper_default_time', value: '12:00', effective_from: '2026-10-01' } }));
  assert.equal(other.ok, true, JSON.stringify(other));
  assert.deepEqual(wordKeys(env), []);
  const r = save(env, req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'species.sp-x.common_name', value: 'Zpet', effective_from: '2026-10-01' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(read(env).words.n, 'Zpet');
});

// Through the real request path (doPost: the read-once and cache memos are on), so a refresh can never pick up the rules
// as they were before the save. The words are read fresh after the row is written.
function post(env, body) { return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()); }
const today = () => new Date(Date.UTC(2026, 9, 15)).toISOString().slice(0, 10);

test('a species name saved through doPost is the name the next read carries (one save) @regression', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  assert.equal(read(env).words.n, 'Xpet');
  const r = post(env, req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'species.sp-x.common_name', value: 'NEWWORD', effective_from: today() } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(read(env).words.n, 'NEWWORD');
});

test('a species name saved in a list through doPost is the name the next read carries (add_many)', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  const one = req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'species.sp-x.common_name', value: 'NEWWORD', effective_from: today() } });
  const r = post(env, { v: 1, action: 'add_many', code: env.codes.owner, items: [{ request_id: one.request_id, table: 'breeding_rule', fields: one.fields }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.items[0].ok, true, JSON.stringify(r.result.items[0]));
  assert.equal(read(env).words.n, 'NEWWORD');
});

// 6 Dec 2026 (live warm-up 44-77 s -> 94.6 s after 1.5.35): the words step read the whole dog list on every warm-up.
// The old way, kept here as the reference: every dog row of this tenant in file order, the first species to the top wins.
function oldBest(env) {
  const t = fx.TENANT, n = {}; let best = '', top = 0;
  env.ctx.store_read_('BLD-subject.csv', false).records.filter((x) => !x.tenant_id || x.tenant_id === t).forEach((r) => {
    const k = String(r.species || '').trim(); if (k && (n[k] = (n[k] || 0) + 1) > top) { top = n[k]; best = k; }
  });
  return best;
}
test('the warm-up words step counts species from the kept dog list set and does no full read of the dog list once it is kept @regression', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();                       // the first run reads it once and keeps the id -> species set
  const c = countReads(env);
  const w = env.ctx.adminSaveWarmup();
  assert.equal(c['BLD-subject.csv'] || 0, 0, JSON.stringify(c));
  assert.equal(w.words, 1);
  assert.equal(typeof w.words_ms, 'number');
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(typeof st.lastWarm.words_ms, 'number');
});
test('the species chosen is the same as the old full read, ties included, blanks and other tenants left out', () => {
  const t = fx.TENANT;
  const cases = [
    ['id,tenant_id,name,species', `sub-1,${t},A,sp-x`, `sub-2,${t},B,sp-x`, `sub-3,${t},C,sp-y`],
    ['id,tenant_id,name,species', `sub-1,${t},A,sp-y`, `sub-2,${t},B,sp-x`],                                  // a tie: the first to the top
    ['id,tenant_id,name,species', `sub-1,${t},A,`, `sub-2,${t},B, sp-y `, `sub-3,other-tenant,C,sp-x`, `sub-4,other-tenant,D,sp-x`, 'sub-5,,E,sp-x'],
    ['id,tenant_id,name,species', `sub-1,${t},A,`]
  ];
  cases.forEach((rows, i) => {
    const env = env0();
    env.file('BLD-subject.csv')[0].content = rows.join('\r\n') + '\r\n';
    const want = oldBest(env);
    const got = env.ctx.speciesWords_('2026-10-15');
    const wantN = want ? (want === 'sp-x' ? 'Xpet' : want === 'sp-y' ? 'Ypet' : want) : undefined;
    assert.equal(got.n, wantN, 'case ' + i + ': ' + JSON.stringify(got));
  });
});

// WORDS FROM KEPT COPIES (1.5.70, overseer; live warm-ups: words_ms 7.0-9.0 s): the warm-up keeps whole-records copies of
// the species rows and the breeding rules, and its words step reads them from those copies, not the files.
const SP_RULE_FILES = ['BLD-species.csv', 'BLD-breeding_rule.csv'];
test('the warm-up words step reads no species or rule file in full once their copies are kept @regression', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();   // keeps the copies
  const c = countReads(env);
  env.ctx.adminSaveWarmup();
  assert.equal(SP_RULE_FILES.reduce((n, t) => n + (c[t] || 0), 0), 0, JSON.stringify(c));
  const w = JSON.parse(env.cache['save:warm']);
  assert.equal(w.words_species_kept, 1);
  assert.equal(w.words_rules_kept, 1);
  ['words_lk_ms', 'words_species_ms', 'words_rules_ms', 'words_species_bytes', 'words_rules_bytes'].forEach((k) => assert.equal(typeof w[k], 'number', k));
  assert.equal(read(env).words.n, 'Xpet');
});

test('a species rule saved after the copies are kept is used: the save marks the file and the refresh reads it again', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  const r = post(env, req(env, { code: env.codes.owner, table: 'breeding_rule', fields: { rule_key: 'species.sp-x.young_word', value: 'newling', effective_from: today() } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(read(env).words.y, 'newling');
  env.ctx.adminSaveWarmup();   // and the next warm-up keeps it
  assert.equal(read(env).words.y, 'newling');
});

test('a species row changed by hand after the copies are kept is read in full on the next warm-up (the copy is stale)', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  const sp = env.file('BLD-species.csv')[0];
  sp.content = sp.content.replace('sp-x,xa,Xpet,', 'sp-x,xa,Wpet,');   // Drive's change time moves with the content
  const c = countReads(env);
  env.ctx.adminSaveWarmup();
  assert.ok((c['BLD-species.csv'] || 0) >= 1, 'read again: ' + JSON.stringify(c));
  assert.equal(read(env).words.n, 'Wpet');
});

// 1.5.70 (overseer; live 12:03Z lists_ms 17.5 s): lastWarm gives the slowest kept set by its place in warmLookups_(),
// a number, so ?status stays numbers only.
test('the warm-up times each kept set: slowest set (its place, a number), sets over 1 s, sets read', () => {
  const env = env0();
  env.ctx.adminSaveWarmup();
  const w = JSON.parse(env.cache['save:warm']);
  ['lists_set_max_ms', 'lists_sets_over_1s', 'lists_read', 'lists_slowest_at'].forEach((k) => assert.equal(typeof w[k], 'number', k));
  assert.ok(w.lists_slowest_at >= 0 && w.lists_slowest_at < env.ctx.warmLookups_().length);
});
