'use strict';
/**
 * Breed Better set-up through the save script (S1, 4 Dec 2026): the owner's scheme, sections, checks and answers are
 * saved from Breed Better > More > My system. Owner only. Append-only: a change is a new dated row; a wrong row is hidden
 * by a new row with corrects_id and a reason; a removal is a new row with end_reason. Nothing is pre-filled: a blank
 * choice stays blank. Each table has its own switch, OFF by default. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);
const KEYS = ['score_scheme', 'score_band', 'score_criterion', 'score_point', 'viewer_level'];
function world(on) {
  const props = {};
  if (on !== false) KEYS.forEach((k) => { props['TABLE_ON_' + k] = 'true'; });
  const env = standardEnv({ nowMs: NOW, props });
  KEYS.forEach((k) => env.addSheet(env.ctx.TABLES[k].file, [env.ctx.TABLES[k].columns.slice()]));
  return env;
}
const rows = (env, f) => { const r = env.rows(f); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };
const owner = (env, table, fields) => save(env, req(env, { table, code: env.codes.owner, fields }));
const errs = (r) => (r && r.fields) || {};

function scheme(env) {
  const r = owner(env, 'score_scheme', { name: 'Pretend scheme', effective_from: '2026-12-01' });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.result.id;
}
function band(env, sch, over) {
  const r = owner(env, 'score_band', Object.assign({ scheme_id: sch, label: 'Pretend section', kind: 'points', from_date: '2026-12-01' }, over));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.result.id;
}
function check(env, sch, bnd, over) {
  return owner(env, 'score_criterion', Object.assign({ scheme_id: sch, band_id: bnd, key: 'pretend_check', label: 'Pretend check', from_date: '2026-12-01' }, over));
}

test('the four set-up tables are OFF until their switches are set, and only the owner can save @regression', () => {
  const off = world(false);
  off.addSheet('BLD-score_scheme.csv', [off.ctx.TABLES.score_scheme.columns.slice()]);
  const r = owner(off, 'score_scheme', { name: 'Pretend scheme', effective_from: '2026-12-01' });
  assert.equal(r.ok, false);
  assert.equal(rows(off, 'BLD-score_scheme.csv').length, 0);
  const env = world();
  const staff = save(env, req(env, { table: 'score_scheme', fields: { name: 'Pretend scheme', effective_from: '2026-12-01' } }));
  assert.equal(staff.ok, false, JSON.stringify(staff));
  assert.equal(rows(env, 'BLD-score_scheme.csv').length, 0);
});

test('a scheme, a section, a check and an answer each save one row, and a blank choice stays blank (nothing pre-filled) @regression', () => {
  const env = world();
  const sch = scheme(env);
  assert.match(sch, /^scs-/);
  const s = rows(env, 'BLD-score_scheme.csv')[0];
  assert.deepEqual([s.target_points, s.target_is, s.status], ['', '', '']);
  assert.notEqual(s.set_by, ''); assert.notEqual(s.set_on, '');
  assert.equal(s.tenant_id, env.ctx.PropertiesService.getScriptProperties().getProperty('TENANT_ID'));   // stamped by the script
  const bnd = band(env, sch);
  const c = check(env, sch, bnd);
  assert.equal(c.ok, true, JSON.stringify(c));
  const row = rows(env, 'BLD-score_criterion.csv')[0];
  assert.deepEqual([row.reads, row.when_missing, row.lapsed_affects_verdict, row.guidance, row.authority], ['', '', '', '', '']);
  assert.notEqual(row.tenant_id, '');
  const p = owner(env, 'score_point', { criterion_id: c.result.id, answer_match: 'in:yes|ok', points: '5', from_date: '2026-12-01' });
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.equal(rows(env, 'BLD-score_point.csv')[0].answer_match, 'in:yes|ok');
});

test('choices accept only the neutral options; answers, matches and age shares are checked', () => {
  const env = world();
  const sch = scheme(env), bnd = band(env, sch);
  assert.ok(errs(check(env, sch, bnd, { reads: 'oldest' })).reads);
  assert.ok(errs(check(env, sch, bnd, { when_missing: 'fail' })).when_missing);   // D7: a missing record is never a Fail
  assert.ok(errs(check(env, sch, bnd, { lapsed_affects_verdict: 'maybe' })).lapsed_affects_verdict);
  assert.ok(errs(check(env, sch, bnd, { evidence_match: 'test' })).evidence_match);
  assert.ok(errs(check(env, sch, bnd, { age_weight: '0-11:2' })).age_weight);
  assert.ok(errs(check(env, sch, bnd, { valid_months: '12' })).valid_months);   // lasting needs the record's date field
  assert.ok(errs(check(env, sch, bnd, { key: 'Not A Key' })).key);
  assert.ok(errs(check(env, sch, bnd, { label: '' })).label);
  const ok = check(env, sch, bnd, { reads: 'lowest', when_missing: 'skip', evidence_match: 'test=OFA Hips;certainty=final', date_field: 'tested_on', valid_months: '12', due_soon_days: '30', age_weight: '0-11:0.5' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const cid = ok.result.id;
  assert.ok(errs(owner(env, 'score_point', { criterion_id: cid, answer_match: 'good', points: '5', from_date: '2026-12-01' })).answer_match);
  assert.ok(errs(owner(env, 'score_point', { criterion_id: cid, answer_match: 'any', from_date: '2026-12-01' })).points);
  assert.ok(errs(owner(env, 'score_point', { criterion_id: cid, answer_match: 'range:0-18', gate_outcome: 'maybe', from_date: '2026-12-01' })).gate_outcome);
  assert.equal(owner(env, 'score_point', { criterion_id: cid, answer_match: 'range:0-18', gate_outcome: 'pass', from_date: '2026-12-01' }).ok, true);
  assert.ok(errs(owner(env, 'score_scheme', { name: 'X', effective_from: '2026-12-01', target_points: '65' })).target_is);
  assert.ok(errs(owner(env, 'score_scheme', { name: 'X', effective_from: '2026-12-01', target_points: '120', target_is: 'percent' })).target_points);
});

test('a section from another scheme is refused for a check', () => {
  const env = world();
  const a = scheme(env), b = scheme(env);
  const bndB = band(env, b);
  assert.ok(errs(check(env, a, bndB)).band_id);
});

test('a change is a new version from a later date; the same date twice, a hide without a reason and a second hide are refused', () => {
  const env = world();
  const sch = scheme(env), bnd = band(env, sch);
  const v1 = check(env, sch, bnd);
  assert.equal(v1.ok, true);
  assert.ok(errs(check(env, sch, bnd, { label: 'Same date again' })).from_date);
  const v2 = check(env, sch, bnd, { label: 'Pretend check, newer wording', from_date: '2026-12-10' });
  assert.equal(v2.ok, true, JSON.stringify(v2));
  assert.ok(errs(check(env, sch, bnd, { corrects_id: v2.result.id, label: 'Fixed' })).change_reason);
  const fix = check(env, sch, bnd, { corrects_id: v2.result.id, label: 'Fixed wording', from_date: '2026-12-10', change_reason: 'typo in the name' });
  assert.equal(fix.ok, true, JSON.stringify(fix));
  assert.ok(errs(check(env, sch, bnd, { corrects_id: v2.result.id, label: 'Again', from_date: '2026-12-10', change_reason: 'second fix' })).corrects_id);
  assert.ok(errs(check(env, sch, bnd, { key: 'other_check', corrects_id: v1.result.id, change_reason: 'wrong check' })).corrects_id);
  const all = rows(env, 'BLD-score_criterion.csv');
  assert.equal(all.length, 3);
  assert.equal(all[0].label, 'Pretend check');   // the first row is never changed
});

test('remove means end (R5): a new row naming the live row, with its last day and a reason @regression', () => {
  const env = world();
  const sch = scheme(env), bnd = band(env, sch);
  const c = check(env, sch, bnd);
  assert.equal(c.ok, true);
  assert.ok(errs(check(env, sch, bnd, { label: '', from_date: '2026-12-01', end_reason: 'Removed' })).corrects_id);
  assert.ok(errs(check(env, sch, bnd, { corrects_id: c.result.id, change_reason: 'no longer used', from_date: '2026-12-01', end_reason: 'Removed' })).to_date);
  const rm = check(env, sch, bnd, { corrects_id: c.result.id, change_reason: 'no longer used', from_date: '2026-12-01', to_date: '2026-12-19', end_reason: 'Removed' });
  assert.equal(rm.ok, true, JSON.stringify(rm));
  const all = rows(env, 'BLD-score_criterion.csv');
  assert.equal(all.length, 2);
  assert.deepEqual([all[1].to_date, all[1].end_reason, all[1].corrects_id], ['2026-12-19', 'Removed', c.result.id]);
  assert.equal(all[0].to_date, '');   // the first row is never changed
});

test('tenant_id is never taken from the page', () => {
  const env = world();
  const r = owner(env, 'score_scheme', { name: 'Pretend scheme', effective_from: '2026-12-01', tenant_id: 'someone-else' });
  assert.equal(r.ok, false);
  assert.ok(errs(r).tenant_id);
});

test('viewer levels: owner only, a dated row per viewer type; the never-shown things are refused @regression', () => {
  const env = world();
  const ok = owner(env, 'viewer_level', { viewer_type: 'inspector', viewer_label: 'Inspector', level_key: 'level_b', level_label: 'Records and must pass', shows: 'records;grades;must_pass', from_date: '2026-12-01' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const r = rows(env, 'BLD-viewer_level.csv')[0];
  assert.deepEqual([r.viewer_type, r.level_key, r.shows], ['inspector', 'level_b', 'records;grades;must_pass']);
  assert.notEqual(r.tenant_id, '');
  for (const never of ['points', 'target', 'ranking', 'notes', 'programme']) {
    assert.ok(errs(owner(env, 'viewer_level', { viewer_type: 'vet', level_key: 'level_a', shows: 'records;' + never, from_date: '2026-12-01' })).shows, never);
  }
  assert.ok(errs(owner(env, 'viewer_level', { viewer_type: 'Vet Type', level_key: 'level_a', from_date: '2026-12-01' })).viewer_type);
  const staff = save(env, req(env, { table: 'viewer_level', fields: { viewer_type: 'vet', level_key: 'level_a', from_date: '2026-12-01' } }));
  assert.equal(staff.ok, false);
  assert.equal(rows(env, 'BLD-viewer_level.csv').length, 1);
});
