'use strict';
/** 3 Dec 2026, per-dog health check PR 1: cdhub/health-check.js (points, the save for one dog, a line per dog), saved through
 *  the REAL save script (harness) so the exceptions rules in Specs.gs (checkExceptions_) are the ones checked.
 *  Invented dogs and rows only (sub-test-a, sub-test-b; Dog A, Dog B). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');
const H = require('../../cdhub/health-check.js');
const Rules = require('../../cdhub/check-rules.js');
const Register = require('../../cdhub/checks-register.js');
const JobCal = require('../../cdhub/job-calendar.js');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];

function env0() {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  const r = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'health_check_all', label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1', effective_from: '2026-01-01' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  env.typeId = r.result.id;
  return env;
}
const recs = (env, title) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file(title)[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};
const send = (env, s) => save(env, req(env, { code: env.codes.staff, table: 'check_log', action: s.action, fields: s.fields }));

test('points: the 12 defaults in order, each with a label and a hint', () => {
  const p = H.points([], '2026-12-03');
  assert.equal(p.length, 12);
  assert.deepEqual(p.map((x) => x.key), ['appetite', 'mobility', 'skin', 'eyes', 'ears', 'nose', 'mouth', 'breathing', 'poo', 'urine', 'behaviour', 'vocal']);
  assert.ok(p.every((x) => x.label && x.hint));
});

test('points: check_field rows for health_check_all change a label and the order, add a point, and an inactive one is hidden', () => {
  const rows = [
    { type_key: 'health_check_all', field_key: 'ears', label: 'Ears and head', sort: '1', active: 'true', effective_from: '2026-11-01' },
    { type_key: 'health_check_all', field_key: 'vocal', label: 'Vocal', active: 'true', effective_from: '2026-11-01' },
    { type_key: 'health_check_all', field_key: 'vocal', label: 'Vocal', active: 'false', effective_from: '2026-12-01' },   // the latest row: switched off
    { type_key: 'health_check_all', field_key: 'weight', label: 'Body condition', sort: '13', active: 'true', effective_from: '2026-11-01' },
    { type_key: 'health_check_all', field_key: 'nose', label: 'Not yet', active: 'true', effective_from: '2027-01-01' },   // not started
    { type_key: 'water_bowls', field_key: 'eyes', label: 'Other job', active: 'true', effective_from: '2026-01-01' }];
  const p = H.points(rows, '2026-12-03');
  assert.equal(p[0].key, 'ears');
  assert.equal(p[0].label, 'Ears and head');
  assert.equal(p.find((x) => x.key === 'vocal'), undefined);
  assert.equal(p.find((x) => x.key === 'nose').label, 'Nose');
  assert.equal(p.find((x) => x.key === 'eyes').label, 'Eyes');
  assert.deepEqual(p[p.length - 1], { key: 'weight', label: 'Body condition', hint: '' });
  assert.equal(p.length, 12);
  // before the switch-off day the point is still there
  assert.ok(H.points(rows, '2026-11-15').find((x) => x.key === 'vocal'));
});

test('all fine: the same add_site save as the one-tap round, for one dog, outcome ok, no exceptions; one session row covering the dog', () => {
  const env = env0();
  const s = H.buildSave({ dogId: 'sub-test-a', checkTypeId: env.typeId, notNormal: [], note: 'ignored when all fine', today: '2026-10-15', who: 'Staff 1' });
  assert.deepEqual(s, { action: 'add_site', fields: { check_type_id: env.typeId, outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-test-a' }, labels: [] });
  const r = send(env, s);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.session, true);
  const row = recs(env, 'BLD-check_log.csv')[0];
  assert.deepEqual([row.subject_id, row.covered_ids, row.exceptions, row.outcome, row.how_recorded], ['', 'sub-test-a', '', 'ok', 'tapped']);
  assert.equal(H.summary(row, 'sub-test-a'), '12 of 12 normal');
  assert.equal(H.summary(row, 'sub-test-b'), '');
});

test('flagged: a note is needed; with one, a dog concern exception naming the points; | and line breaks never split it', () => {
  const base = { dogId: 'sub-test-a', checkTypeId: 'cty-1', notNormal: ['ears', 'behaviour'] };
  assert.equal(H.buildSave(Object.assign({}, base, { note: '  ' })).error, 'Say what is not normal and what was done.');
  const s = H.buildSave(Object.assign({}, base, { note: 'Left ear red.\nVet | booked' }));
  assert.equal(s.fields.exceptions, 'sub-test-a:concern:Not normal: Ears, Behaviour. Left ear red. Vet / booked');
  assert.deepEqual(s.labels, ['Ears', 'Behaviour']);
  assert.equal(s.fields.outcome, 'ok');
  assert.equal(s.fields.dog_ids, 'sub-test-a');
  // a label changed by the owner is the one written
  const own = H.buildSave(Object.assign({}, base, { note: 'x', points: H.points([{ type_key: 'health_check_all', field_key: 'ears', label: 'Ears and head', effective_from: '2026-01-01' }], '2026-12-03') }));
  assert.match(own.fields.exceptions, /Not normal: Ears and head, Behaviour\. x$/);
  assert.equal(H.buildSave({ checkTypeId: 'cty-1' }).error, 'No dog.');
  assert.equal(H.buildSave({ dogId: 'sub-test-a' }).error, 'The health check is not set up.');
});

test('the exception passes the save script check (Specs.gs checkExceptions_) and reads back the same', () => {
  const env = env0();
  const s = H.buildSave({ dogId: 'sub-test-a', checkTypeId: env.typeId, notNormal: ['ears'], note: 'Shaking head: ear drops started' });
  const errors = {};
  const out = env.ctx.checkExceptions_(s.fields.exceptions, errors, null);
  assert.deepEqual(errors, {});
  assert.equal(out, s.fields.exceptions);
  const back = Rules.exceptions({ exceptions: out });
  assert.deepEqual(back, [{ id: 'sub-test-a', kind: 'concern', word: 'concern', text: 'Not normal: Ears. Shaking head: ear drops started' }]);
  assert.equal(H.summary({ exceptions: out }, 'sub-test-a'), '1 not normal: Ears');
  // the rules it relies on: one exception per dog (words are optional since 1.5.87, the owner 17 Dec 2026)
  const e1 = {}; assert.equal(env.ctx.checkExceptions_('sub-test-a:concern|sub-test-b:note', e1, null), 'sub-test-a:concern|sub-test-b:note'); assert.equal(e1.exceptions, undefined);
  const e2 = {}; env.ctx.checkExceptions_(s.fields.exceptions + '|' + s.fields.exceptions, e2, null); assert.ok(e2.exceptions);
});

test('summary: not here, a concern written another way, a whole-row concern, and a row about another dog', () => {
  assert.equal(H.summary({ exceptions: 'sub-test-a:not_here' }, 'sub-test-a'), 'Not here');
  assert.equal(H.summary({ exceptions: 'sub-test-a:concern:limping' }, 'sub-test-a'), 'Concern: limping');
  assert.equal(H.summary({ covered_ids: 'sub-test-a|sub-test-b', outcome: 'concern', note: 'all wet' }, 'sub-test-b'), 'Concern: all wet');
  assert.equal(H.summary({ subject_id: 'sub-test-a', outcome: 'ok' }, 'sub-test-a', { count: 11 }), '11 of 11 normal');
  assert.equal(H.summary({ covered_ids: 'sub-test-b' }, 'sub-test-a'), '');
});

test('a flagged per-dog health check saves a dog concern exception, so the dog card and register both show needs action @regression', () => {
  const env = env0();
  const s = H.buildSave({ dogId: 'sub-test-a', checkTypeId: env.typeId, notNormal: ['ears', 'behaviour'], note: 'Left ear red, vet booked' });
  const r = send(env, s);
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].covered_ids, rows[0].exceptions], ['', 'sub-test-a:concern:Not normal: Ears, Behaviour. Left ear red, vet booked']);
  const types = recs(env, 'BLD-check_type.csv');
  // register (as the page loads it, with the rules helper): the dog's line needs action
  global.BLDCheckRules = Rules;
  const day = rows[0].taken_at.slice(0, 7);
  const lines = Register.build(rows, { month: day, types, subject: (x) => (x.subject_id === 'sub-test-a' ? 'Dog A' : '') });
  const mine = lines.filter((l) => l.needsAction);
  assert.equal(mine.length, 1, JSON.stringify(lines));
  // dog card: the day is done, flagged, and the concern is under Recent notes
  const today = JobCal.dogSummary({ types, logs: rows, today: rows[0].taken_at.slice(0, 10), esc: String, dmy: String }, 'sub-test-a');
  assert.equal(today.lines.length, 1);
  assert.equal(today.lines[0].today, true);
  assert.equal(today.notes.length, 1);
  assert.equal(today.notes[0].word, 'concern');
  assert.match(today.notes[0].text, /Not normal: Ears, Behaviour\. Left ear red, vet booked/);
});
