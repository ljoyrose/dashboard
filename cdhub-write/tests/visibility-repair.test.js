'use strict';
/**
 * One-off repair of the live BLD-field_visibility.csv (overseer ruling A, 4 Dec 2026). The file is a plain CSV no
 * connector can edit, so the save script repairs it once, by itself: 8 rows (fv-demo245 … 252) whose unquoted reason
 * spilled into the 2 blank cells get it joined back and quoted, and the header gains row_id … source after the blanks.
 * The test file has the live SHAPE (LF, no final line ending, quoted reasons, 13 cells); its rows are invented.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

const F = 'BLD-field_visibility.csv';
const HEAD = 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason,,';
const SPILL = (n, f) => 'fv-demo' + n + ',ten-test,subject,' + f + ',aud-admin,yes,,,owner,2026-11-22,Owner print: example cards (one, two, three)';
const LINES = [HEAD,
  'fv-0001,ten-test,subject,name,aud-public,yes,,,seed,2026-09-24,shop window,,',
  'fv-0002,ten-test,subject,dob,aud-public,yes,,month and year only,seed,2026-09-24,"a reason, with a comma",,',
  'fv-0003,ten-test,document,file,aud-matched,yes,"shelf in (a, b)",,seed,2026-09-24,,,',
  'fv-demo001,ten-test,area,*,aud-staff,yes,,,owner,2026-11-22,Board: rooms,,',
  'fv-demo002,ten-test,area,id,aud-admin,yes,,,owner,2026-11-22,Board: rooms,,',
  'fv-demo003,ten-test,area,*,aud-platform,yes,,,owner,2026-11-22,Platform view,,']
  .concat(['*', 'id', 'name', 'sex', 'dob', 'size_band', 'photo', 'birth_litter_id'].map((f, i) => SPILL(245 + i, f)))
  .concat(['fv-demo253,ten-test,subject,*,aud-staff,yes,,,owner,2026-11-22,Board: dogs,,']);
const LIVE = LINES.join('\n');   // no final line ending, as live
const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);

function world(content) {
  const env = standardEnv({ nowMs: NOW });
  env.file(F)[0].content = content === undefined ? LIVE : content;
  return env;
}
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
const text = (env) => env.file(F)[0].content;
const AUD = /,(aud-staff|aud-admin|aud-platform),/;

test('the repair: a copy first, then exactly the 8 spilled rows rejoined and quoted, the header gains row_id to source, every other byte the same @regression', () => {
  const env = world();
  assert.equal(env.ctx.visRepair_(), 'repaired');
  assert.deepEqual(env.copies.map((c) => c.name), ['BAK_RR_BLD-field_visibility_2026-12-04_pre-repair']);
  assert.equal(env.subfolders['BLD-backups'].files[0].content, LIVE);            // the copy is the old text, made before the write
  const after = text(env).split('\n');
  assert.equal(after.length, LINES.length);
  assert.equal(after[0], HEAD + ',row_id,role_code,from_date,to_date,source');
  const changed = after.map((l, i) => (l === LINES[i] ? null : i)).filter((i) => i !== null);
  assert.deepEqual(changed.map((i) => after[i].split(',')[0]), ['id', 'fv-demo245', 'fv-demo246', 'fv-demo247', 'fv-demo248', 'fv-demo249', 'fv-demo250', 'fv-demo251', 'fv-demo252']);
  changed.slice(1).forEach((i) => assert.equal(after[i], LINES[i].replace('Owner print: example cards (one, two, three)', '"Owner print: example cards (one, two, three)",,'), LINES[i]));
  assert.ok(!text(env).endsWith('\n'));                                           // the ending is kept as it was
  // every staff, admin and platform row other than the 8 is byte-identical
  LINES.forEach((l, i) => { if (i && AUD.test(l) && !/^fv-demo2(4[5-9]|5[0-2]),/.test(l)) assert.equal(after[i], l); });
  // read as the read system reads it: 18 cells, the reason whole, the 2 cells blank
  const parsed = env.ctx.csvRecords_(text(env));
  assert.equal(parsed.header.length, 18);
  const r = parsed.records.find((x) => x.id === 'fv-demo250');
  assert.deepEqual([r.audience_id, r.reason, r.row_id, r.source], ['aud-admin', 'Owner print: example cards (one, two, three)', '', '']);
  assert.match(env.props.VIS_REPAIR_DONE, /^repaired 2026-12-04: header \+ 8 rows/);
});

test('the repair runs once: a second run, and a run on a header that already has row_id to source, change nothing @regression', () => {
  const env = world();
  env.ctx.visRepair_();
  const once = text(env), writes = env.writes.length, copies = env.copies.length;
  assert.equal(env.ctx.visRepairOnce_(), 'done before');
  delete env.props.VIS_REPAIR_DONE;                                              // even with the flag gone
  assert.match(env.ctx.visRepair_(), /^skipped: the header already has row_id to source/);
  assert.equal(text(env), once);
  assert.equal(env.writes.length, writes);
  assert.equal(env.copies.length, copies);
});

test('anything unexpected changes nothing: another header, other spilled rows, fewer spilled rows', () => {
  const other = world(LIVE.replace(HEAD, HEAD.slice(0, -2)));
  assert.match(other.ctx.visRepair_(), /^skipped: the header is not the expected 13 cells/);
  const extra = world(LIVE + '\nfv-x,ten-test,subject,x,aud-vet,yes,,,o,2026-11-22,a, b,');
  assert.match(extra.ctx.visRepair_(), /^skipped: the spilled rows are not exactly/);
  const fewer = world(LINES.filter((l) => !l.startsWith('fv-demo252')).join('\n'));
  assert.match(fewer.ctx.visRepair_(), /^skipped: the spilled rows are not exactly/);
  for (const env of [other, extra, fewer]) { assert.equal(env.writes.length, 0); assert.equal(env.copies.length, 0); }
});

test('it runs by itself after a save that worked, once; a refused request does not run it @regression', () => {
  const env = world();
  assert.equal(post(env, req(env, { code: 'not-a-code' })).ok, false);
  assert.equal(text(env), LIVE);
  assert.equal(env.props.VIS_REPAIR_DONE, undefined);
  assert.equal(post(env, req(env)).ok, true);
  assert.match(env.props.VIS_REPAIR_DONE, /^repaired/);
  const once = text(env);
  env.nowMs += 3600000;                                                           // a second save, an hour on
  assert.equal(post(env, req(env)).ok, true);
  assert.equal(text(env), once);
});
