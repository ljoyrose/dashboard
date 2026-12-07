'use strict';
// INSPECT WORDS (7 Dec 2026): an inspector link carries animal words only when every animal shared on it has the same
// species, from that species' row; mixed, none or no row sends no words key, and never the site's words. Invented data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const T = fx.TENANT;
const crlf = (lines) => lines.join('\r\n') + '\r\n';
const H = {
  link: 'id,tenant_id,code_id,label,ends,created_at,set_by,from_at,to_at,supersedes_id,grant_type_id,person_id,visitor_name,organisation,sign_in_id,card_tag_id,as_of_from,as_of_to,purpose_text,grant_basis,identity_assurance,id_checked_by,accompanied_by,retention_until,email_code,ended_at,ended_by,end_reason,tz,issued_by,delegation_id,updated_at',
  subj: 'id,tenant_id,link_id,subject_id,from_date,to_date',
  field: 'id,tenant_id,link_id,table_name,field_name,redaction',
  access: 'id,tenant_id,link_id,code_id,table_name,rows,at'
};
const SPECIES = crlf(['id,code,common_name,plural_word,young_word,group_of_young_word,adult_female_word,adult_male_word,birth_event_word,active',
  'sp-x,xa,Wordx,wordxs,xling,xgroup,xfem,xmale,xbirth,yes', 'sp-y,ya,Wordy,,yling,,,,,yes']);

function setup(opts = {}) {
  const env = standardEnv({ props: { READ_ENABLED: 'true' } });
  env.email = 'owner@example.test';
  env.addFile('BLD-inspect_link.csv', crlf([H.link]));
  env.addFile('BLD-inspect_link_subject.csv', crlf([H.subj]));
  env.addFile('BLD-inspect_link_field.csv', crlf([H.field]));
  env.addFile('BLD-inspect_access.csv', crlf([H.access]));
  const rules = crlf(['id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date',
    `brl-x1,${T},external.default_hours.inspector,168,2026-01-01,test,,,,`, `brl-x2,${T},external.max_hours.inspector,720,2026-01-01,test,,,,`]);
  const rf = env.file('BLD-breeding_rule.csv');
  if (rf.length) { rf[0].content = rules; rf[0].sheet = undefined; } else env.addFile('BLD-breeding_rule.csv', rules);
  const s = env.file('BLD-subject.csv')[0];
  s.content = crlf(['id,tenant_id,name,dob,sex,chip_number,species',
    `sub-test-a,${T},Test A,2020-01-01,Female,999000000000001,sp-x`, `sub-test-b,${T},Test B,2023-05-05,Male,999000000000002,SP-X`,
    `sub-test-c,${T},Test C,2022-02-02,Female,999000000000003,sp-y`, `sub-test-d,${T},Test D,2021-03-03,Male,999000000000004,`,
    `sub-test-e,${T},Test E,2019-04-04,Female,999000000000005,sp-z`]);
  if (opts.species !== false) env.addFile('BLD-species.csv', SPECIES);
  return env;
}
function link(env, subjects) {
  return env.ctx.sinkInspectMake_({ label: 'Visit', ends: '2026-10-20', subjects, fields: { subject: ['name', 'sex'] } }, 'owner@example.test').code;
}
const read = (env, code) => JSON.parse(JSON.stringify(env.ctx.sinkRead_({ v: 1, action: 'read', code, table: 'subject' })));
const withoutWords = (r) => { const o = Object.assign({}, r); delete o.words; return o; };
/** The same link read with the words step switched off: the reply as it was before this change. */
function before(subjects, opts) {
  const env = setup(opts), code = link(env, subjects);
  env.ctx.inspectWords_ = () => null;
  return read(env, code);
}

test('inspector words: when no words apply the reply is unchanged, with no words key @regression', () => {
  const cases = [[['sub-test-d'], {}], [['sub-test-e'], {}], [['sub-test-a'], { species: false }]];   // no species; no row; no species file
  cases.forEach(([subjects, opts]) => {
    const env = setup(opts), code = link(env, subjects);
    const r = read(env, code);
    assert.equal(Object.prototype.hasOwnProperty.call(r, 'words'), false, subjects.join());
    assert.deepEqual(r, before(subjects, opts));
  });
});

test('inspector words: mixed species on one link sends no words, and never the site words', () => {
  const env = setup(), code = link(env, ['sub-test-a', 'sub-test-c']);
  env.cache['words:' + T] = JSON.stringify({ n: 'Sitewide' });   // the staff site words, kept: never used here
  const r = read(env, code);
  assert.equal(r.words, undefined);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r, before(['sub-test-a', 'sub-test-c']));
  const env2 = setup(), code2 = link(env2, ['sub-test-a', 'sub-test-d']);   // one of a species, one with none: mixed
  assert.equal(read(env2, code2).words, undefined);
});

test('inspector words: one species on the link sends that species words only; the rest of the reply is unchanged', () => {
  const env = setup(), code = link(env, ['sub-test-a', 'sub-test-b']);   // sp-x and SP-X: the same species
  env.cache['words:' + T] = JSON.stringify({ n: 'Sitewide' });
  const r = read(env, code);
  assert.deepEqual(r.words, { n: 'Wordx', p: 'wordxs', y: 'xling', g: 'xgroup', f: 'xfem', m: 'xmale', b: 'xbirth' });
  assert.deepEqual(withoutWords(r), before(['sub-test-a', 'sub-test-b']));
  const env3 = setup(), code3 = link(env3, ['sub-test-c']);   // a row with only some words: only those
  assert.deepEqual(read(env3, code3).words, { n: 'Wordy', y: 'yling' });
});

test('inspector words: the owner dated word in force wins, as on the staff screens', () => {
  const env = setup(), code = link(env, ['sub-test-a']);
  env.file('BLD-breeding_rule.csv')[0].content += crlf([`br-1,${T},species.sp-x.young_word,xbaby,2020-01-01,Owner,,,,`, `br-2,${T},species.sp-x.young_word,later,2099-01-01,Owner,,,,`]);
  assert.equal(read(env, code).words.y, 'xbaby');
});

test('inspector words: a second inspector open reads no file the read without words does not @regression', () => {
  const opens = (off) => {
    const env = setup(), code = link(env, ['sub-test-a', 'sub-test-b']);
    if (off) env.ctx.inspectWords_ = () => null;
    read(env, code);   // the first open keeps the copies
    const c = {}, orig = env.ctx.store_read_;
    env.ctx.store_read_ = (title, must) => { c[title] = (c[title] || 0) + 1; return orig(title, must); };
    const r = read(env, code);
    return { c, words: r.words };
  };
  const on = opens(false), off = opens(true);
  assert.equal(on.words.n, 'Wordx');
  assert.deepEqual(on.c, off.c);
  assert.equal((on.c['BLD-species.csv'] || 0) + (on.c['BLD-breeding_rule.csv'] || 0), 0, JSON.stringify(on.c));
});

test('inspector words: on a kept-copy hit an open costs one change-time check per list and no file read, and lists the size of the live ones stay kept @regression', () => {
  const env = setup();
  // pad both lists to about their measured live sizes (rules about 7.6 KB, species about 1.2 KB, 7 Dec), still invented rows
  const rf = env.file('BLD-breeding_rule.csv')[0];
  const pad = Array.from({ length: 80 }, (_, i) => `brl-p${i},${T},note.padding_${i},${'v'.repeat(40)},2026-01-01,test,,,,`);
  rf.content = rf.content + crlf(pad);
  const sf = env.file('BLD-species.csv')[0];
  sf.content = sf.content + crlf(Array.from({ length: 30 }, (_, i) => `sp-p${i},p${i},Pad${i},,,,,,,yes`));
  assert.ok(rf.content.length >= 7000 && sf.content.length >= 1000, rf.content.length + ' ' + sf.content.length);
  const code = link(env, ['sub-test-a', 'sub-test-b']);
  read(env, code);   // the first open keeps the copies
  for (const f of [rf, sf]) assert.ok(env.cache['small:' + f.id], 'kept copy for ' + f.title + ' (under the 90 KB put limit)');
  const reads = {}, checks = {}, oR = env.ctx.store_read_, oC = env.ctx.store_changeTime_;
  env.ctx.store_read_ = (title, must) => { reads[title] = (reads[title] || 0) + 1; return oR(title, must); };
  env.ctx.store_changeTime_ = (title, file) => { checks[title] = (checks[title] || 0) + 1; return oC(title, file); };
  const r = read(env, code);
  assert.equal(r.words.n, 'Wordx');
  assert.equal((reads['BLD-species.csv'] || 0) + (reads['BLD-breeding_rule.csv'] || 0), 0, JSON.stringify(reads));
  assert.equal(checks['BLD-species.csv'], 1, JSON.stringify(checks));
  assert.equal(checks['BLD-breeding_rule.csv'] || 0, 1, JSON.stringify(checks));
});
