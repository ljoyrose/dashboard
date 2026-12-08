'use strict';
/**
 * Check settings (owner) and one session row per round.
 * The live check_type row is the floor. No setting row leaves today's save behaviour unchanged.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');
const Due = require('../records/due.js');
const Rules = require('../../cdhub/check-rules.js');
const Register = require('../../cdhub/checks-register.js');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const RET_H = ['id', 'tenant_id', 'section', 'keep_years', 'basis', 'set_by', 'set_on', 'from_date', 'to_date'];

const env0 = () => {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true', TABLE_ON_retention_setting: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  env.addFile('BLD-retention_setting.csv', fx.headerOnly(RET_H));
  return env;
};
const recs = (env, title) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file(title)[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};
const addType = (env, key, extra) => {
  const r = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: Object.assign({ type_key: key, label: key, target: 'dog', effective_from: '2026-01-01' }, extra || {}) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.result.id;
};
const set = (env, fields) => save(env, req(env, { code: env.codes.owner, table: 'check_setting', fields }));
const site = (env, fields, action) => save(env, req(env, { code: env.codes.staff, table: 'check_log', action: action || 'add_site', fields }));

test('no setting row: a per-dog check that is not a round still writes one line per dog', () => {
  const env = env0();
  const id = addType(env, 'walk', { label: 'Walk', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const r = site(env, { check_type_id: id, outcome: 'ok', dog_ids: 'sub-test-b' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.saved, 1);
  assert.equal(r.result.session, undefined);
  assert.equal(recs(env, 'BLD-check_log.csv')[0].subject_id, 'sub-test-b');
  assert.equal(recs(env, 'BLD-check_log.csv')[0].covered_ids, '');
});

test('Exercise all and Health check all save one session row when no setting has been saved', () => {
  const env = env0();
  const exercise = addType(env, 'exercise_all', { label: 'Exercise and play: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const health = addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const ex = site(env, { check_type_id: exercise, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b', exceptions: 'sub-test-a:not_here' });
  assert.equal(ex.ok, true, JSON.stringify(ex));
  assert.equal(ex.result.session, true);
  assert.equal(ex.result.saved, 1);
  assert.equal(ex.result.covered_ids, 'sub-test-b');
  const healthRow = site(env, { check_type_id: health, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b' });
  assert.equal(healthRow.result.session, true);
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].subject_id, '');
  assert.equal(rows[0].covered_ids, 'sub-test-b');
  assert.equal(rows[0].exceptions, 'sub-test-a:not_here');
  assert.equal(rows[1].covered_ids, 'sub-test-a|sub-test-b');
});

test('how one tap is stored follows the setting; with no setting it stays one line per dog', () => {
  const env = env0();
  const id = addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  assert.equal(set(env, { type_key: 'health_check_all', record_as: 'logged', every_days: '1', site_scope: 'one_line', session_row: 'false', from_date: '2026-01-01', to_date: '2026-12-31', source: 'owner' }).ok, true);
  const r = site(env, { check_type_id: id, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].subject_id, '');
  assert.equal(rows[0].covered_ids, '');
  const saved = recs(env, 'BLD-check_setting.csv')[0];
  assert.equal(saved.site_scope, 'one_line');
  assert.equal(saved.to_date, '2026-12-31');
  assert.equal(saved.set_by.length > 0, true);
});

test('floors: less often is refused, more often is kept, print only is refused for medicines, incidents and required evidence', () => {
  const env = env0();
  addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1', evidence: 'optional', sop: 'Health' });
  addType(env, 'medicine', { label: 'Medicine given', every_days: '1', evidence: 'optional' });
  addType(env, 'incident', { label: 'Incident or near miss', target: 'optional' });
  addType(env, 'fit_to_breed', { label: 'Vet check: fit to breed', every_days: '365', frequency: 'Yearly' });
  addType(env, 'photo', { label: 'Photo', evidence: 'required', every_days: '7' });
  const base = { record_as: 'logged', from_date: '2026-11-01', source: 'owner' };
  const ask = (extra) => set(env, Object.assign({}, base, extra));
  assert.match(ask({ type_key: 'health_check_all', every_days: '2' }).fields.every_days, /more often, not less/);
  assert.match(ask({ type_key: 'health_check_all', every_days: '' }).fields.every_days, /more often, not less/);
  const ok = ask({ type_key: 'health_check_all', every_days: '1', frequency: 'Daily', site_scope: 'per_dog', session_row: 'false' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const row = recs(env, 'BLD-check_setting.csv')[0];
  assert.equal(row.record_as, 'logged');
  assert.equal(row.set_by.length > 0, true);
  assert.ok(row.from_date);
  assert.match(ask({ type_key: 'medicine', every_days: '1', record_as: 'print' }).fields.record_as, /Medicines/);
  assert.match(ask({ type_key: 'incident', record_as: 'print' }).fields.record_as, /Incidents/);
  assert.match(ask({ type_key: 'fit_to_breed', every_days: '365', record_as: 'print' }).fields.record_as, /yearly vet/i);
  assert.match(ask({ type_key: 'photo', every_days: '7', record_as: 'print' }).fields.record_as, /Evidence is required/);
  assert.match(ask({ type_key: 'bowls', every_days: '1' }).fields.type_key, /in force/);
});

test('one line for the round is only offered for the three checks, and a change must start after the last one', () => {
  const env = env0();
  addType(env, 'nails', { every_days: '28' });
  const bad = set(env, { type_key: 'nails', record_as: 'logged', every_days: '28', session_row: 'true', from_date: '2026-11-01', source: 'owner' });
  assert.match(bad.fields.session_row, /Present, Health check/);
  addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  assert.equal(set(env, { type_key: 'health_check_all', record_as: 'both', every_days: '1', session_row: 'true', from_date: '2026-11-01', source: 'owner' }).ok, true);
  const again = set(env, { type_key: 'health_check_all', record_as: 'logged', every_days: '1', session_row: 'true', from_date: '2026-11-01', source: 'owner' });
  assert.match(again.fields.from_date, /after that date/);
});

test('session switch off writes one line per dog and refuses a session save; the default is one session row', () => {
  const env = env0();
  const id = addType(env, 'exercise_all', { label: 'Exercise and play: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  assert.equal(set(env, { type_key: 'exercise_all', record_as: 'logged', every_days: '1', session_row: 'false', from_date: '2026-01-01', source: 'owner' }).ok, true);
  const off = site(env, { check_type_id: id, outcome: 'ok', dog_ids: 'sub-test-b' }, 'add_session');
  assert.equal(off.ok, false, JSON.stringify(off));
  assert.match((off.fields && off.fields.check_type_id) || off.message || '', /one line per dog|one line for the round/i);
  const per = site(env, { check_type_id: id, outcome: 'ok', dog_ids: 'sub-test-b' });
  assert.equal(per.result.session, undefined);
  assert.equal(recs(env, 'BLD-check_log.csv')[0].subject_id, 'sub-test-b');
  const health = addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const r = site(env, { check_type_id: health, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b', exceptions: 'sub-test-a:not_here' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.session, true);
  assert.equal(r.result.saved, 1);
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].subject_id, '');
  assert.equal(rows[1].covered_ids, 'sub-test-b');
  assert.equal(rows[1].exceptions, 'sub-test-a:not_here');
});

test('print only refuses a log row; logged and both still save', () => {
  const env = env0();
  const id = addType(env, 'bowls', { label: 'Bowls', target: 'none', site_scope: 'one_line', every_days: '1' });
  assert.equal(set(env, { type_key: 'bowls', record_as: 'print', every_days: '1', from_date: '2026-01-01', source: 'owner' }).ok, true);
  const refused = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: id, outcome: 'ok' } }));
  assert.match(refused.fields.check_type_id, /print sheet only/i);
  assert.equal(recs(env, 'BLD-check_log.csv').length, 0);
});

test('check records cannot be kept for fewer than 6 years', () => {
  const env = env0();
  const low = save(env, req(env, { code: env.codes.owner, table: 'retention_setting', fields: { section: 'checks', keep_years: '5', from_date: '2026-11-01', basis: 'owner' } }));
  assert.match(low.fields.keep_years, /6 years/);
  const ok = save(env, req(env, { code: env.codes.owner, table: 'retention_setting', fields: { section: 'checks', keep_years: '7', from_date: '2026-11-01', basis: 'owner' } }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(recs(env, 'BLD-retention_setting.csv')[0].keep_years, '7');
});

test('a session row counts as done for each listed dog, an exception stays outstanding, and an old per-dog row still counts', () => {
  const types = [{ id: 'ct', type_key: 'health_check_all', label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', every_days: '1', active: 'true', effective_from: '2026-01-01', not_in_areas: 'none' }];
  const dogs = [{ id: 'a', area_id: 'r1' }, { id: 'b', area_id: 'r1' }, { id: 'c', area_id: 'r1' }];
  const logs = [
    { id: 'old', check_type_id: 'ct', subject_id: 'c', outcome: 'ok', happened_at: '2026-11-24T10:00:00Z', taken_at: '2026-11-24T10:00:00Z' },
    { id: 's1', check_type_id: 'ct', covered_ids: 'a|b', exceptions: 'b:concern:limping', outcome: 'ok', happened_at: '2026-11-25T09:00:00Z', taken_at: '2026-11-25T09:00:00Z' },
    { id: 's0', check_type_id: 'ct', covered_ids: 'a|b|c', outcome: 'ok', happened_at: '2026-11-25T08:00:00Z', taken_at: '2026-11-25T08:00:00Z' }
  ];
  const dog = (id) => [{ id, area_id: 'r1' }];
  const all = Due.forTarget(types, logs, { dogs }, '2026-11-25');
  assert.equal(all.find((j) => j.type_key === 'health_check_all').status, 'never');   // b is an exception, so the round is not done for every dog
  assert.equal(Due.forTarget(types, logs, { dogs: dog('a') }, '2026-11-25')[0].last_done, '2026-11-25');
  assert.equal(Due.forTarget(types, logs, { dogs: dog('b') }, '2026-11-25')[0].status, 'never');
  assert.equal(Due.forTarget(types, logs, { dogs: dog('c') }, '2026-11-25')[0].last_done, '2026-11-24');
  const oneLine = Due.forTarget(types, [{ id: 'one', check_type_id: 'ct', outcome: 'ok', happened_at: '2026-11-25T09:00:00Z' }], { dogs }, '2026-11-25', [], { settings: [{ type_key: 'health_check_all', site_scope: 'one_line', every_days: '1', from_date: '2026-01-01' }] });
  assert.equal(oneLine[0].status, 'ok');
});

test('the register and the rules helper name every dog on a session row and mark the exception', () => {
  global.BLDCheckRules = Rules;
  const log = { id: 's', check_type_id: 'ct', outcome: 'ok', happened_at: '2026-11-25T09:00:00Z', covered_ids: 'a|b', exceptions: 'b:not_here', how_recorded: 'site_tap' };
  const lines = Register.build([log], { month: '2026-11', types: [{ id: 'ct', label: 'Present' }], dogName: (id) => (id === 'a' ? 'Dog A' : 'Dog B') });
  assert.deepEqual(lines.map((l) => [l.subject, l.result]), [['Dog A', 'done'], ['Dog B', 'not here']]);
  const card = Rules.dogLine({ id: 'a' }, { 'BLD-check_log.csv': [log], 'BLD-check_type.csv': [{ id: 'ct', label: 'Present' }] }, (s) => s);
  assert.match(card, /included in the round/);
  const ex = Rules.dogLine({ id: 'b' }, { 'BLD-check_log.csv': [log], 'BLD-check_type.csv': [{ id: 'ct', label: 'Present' }] }, (s) => s);
  assert.match(ex, /included in the round/);
  assert.match(ex, /not here/);
});

test('a past day uses the setting in force that day, not a later one', () => {
  const type = { type_key: 'bowls', every_days: '1', evidence: 'none', label: 'Bowls' };
  const rows = [
    { type_key: 'bowls', every_days: '1', record_as: 'logged', from_date: '2026-01-01', to_date: '2026-10-31' },
    { type_key: 'bowls', every_days: '1', record_as: 'both', from_date: '2026-11-01' }
  ];
  assert.equal(Rules.effective(type, Rules.settingFor(rows, 'bowls', '2026-06-01')).record_as, 'logged');
  assert.equal(Rules.effective(type, Rules.settingFor(rows, 'bowls', '2026-11-25')).record_as, 'both');
  assert.equal(Rules.keepYears([], '2026-11-25'), 6);
  assert.equal(Rules.keepYears([{ section: 'checks', keep_years: '8', from_date: '2026-01-01' }], '2026-11-25'), 8);
});

test('a whole-site tap keeps time_given on its rows: one line, per dog, and a session row (save audit 29 Nov 2026) @regression', () => {
  // sinkSiteProcess_ rebuilt the fields from a fixed list and dropped time_given (and litter_id, note_for_id, item_id), so a
  // staff Earlier grid row saved with "time not given" showed a real time on the registers.
  const env = env0();
  const one = addType(env, 'bowls', { label: 'Bowls', target: 'none', site_scope: 'one_line', every_days: '1' });
  const walk = addType(env, 'walk', { label: 'Walk', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const ex = addType(env, 'exercise_all', { label: 'Exercise all', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const at = '2026-10-10T12:00:00Z';   // the harness clock is 15 Oct 2026
  [site(env, { check_type_id: one, outcome: 'ok', happened_at: at, how_recorded: 'bulk', time_given: 'false', confirm_unusual: 'yes' }),
   site(env, { check_type_id: walk, outcome: 'ok', dog_ids: 'sub-test-b', happened_at: at, how_recorded: 'bulk', time_given: 'false', confirm_unusual: 'yes' }),
   site(env, { check_type_id: ex, outcome: 'ok', dog_ids: 'sub-test-b', happened_at: at, how_recorded: 'bulk', time_given: 'false', confirm_unusual: 'yes' }, 'add_session')
  ].forEach((r) => assert.equal(r.ok, true, JSON.stringify(r)));
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((x) => x.time_given), ['false', 'false', 'false']);
  assert.equal(rows[2].covered_ids, 'sub-test-b');
});

// Owner decision 29 Nov 2026 (save audit): an owner correction saves at once; staff cannot correct; a row is corrected once.
const logAs = (env, code, fields, action) => save(env, req(env, { code, table: 'check_log', action: action || 'add', fields }));

test('owner Present Correct, one row per dog: the correction saves at once and points at the row it corrects @regression', () => {
  // The hub sends fields.corrects_id on a plain add; check_log had no such input, so every owner correction was INVALID.
  const env = env0();
  const id = addType(env, 'round.presence', { label: 'Present', target: 'dog' });
  const first = logAs(env, env.codes.owner, { check_type_id: id, subject_id: 'sub-test-a', item: 'present', outcome: 'recorded', how_recorded: 'tapped' });
  assert.equal(first.ok, true, JSON.stringify(first));
  const fix = logAs(env, env.codes.owner, { check_type_id: id, subject_id: 'sub-test-a', item: 'not here', outcome: 'recorded', how_recorded: 'tapped', corrects_id: first.result.id });
  assert.equal(fix.ok, true, JSON.stringify(fix));
  assert.equal(fix.result.status, 'saved');
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].corrects_id, first.result.id);
  assert.equal(rows[1].item, 'not here');
  assert.equal(recs(env, 'BLD-_pending.csv').filter((e) => e.event === 'queued').length, 0);
});

test('owner Present Correct on a session row: the new session row keeps corrects_id and saves at once @regression', () => {
  // add_session rebuilt its fields and dropped corrects_id, so the old session row still counted.
  const env = env0();
  const id = addType(env, 'round_presence', { label: 'Present', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const first = site(env, { check_type_id: id, outcome: 'recorded', dog_ids: 'sub-test-b' }, 'add_session');
  assert.equal(first.ok, true, JSON.stringify(first));
  const fix = save(env, req(env, { code: env.codes.owner, table: 'check_log', action: 'add_session', fields: { check_type_id: id, outcome: 'recorded', dog_ids: 'sub-test-b', exceptions: 'sub-test-b:not_here', corrects_id: first.result.id } }));
  assert.equal(fix.ok, true, JSON.stringify(fix));
  assert.equal(fix.result.status, 'saved');
  const rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].corrects_id, first.result.id);
  assert.equal(rows[1].exceptions, 'sub-test-b:not_here');
});

test('a staff correction sent as a session is checked against the correct permission and the refusal names no one in the code @regression', () => {
  // Two permission lines were left by a merge: the first had a literal name in its message, the second re-checked add.
  const env = env0();
  const id = addType(env, 'round_presence', { label: 'Present', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const first = site(env, { check_type_id: id, outcome: 'recorded', dog_ids: 'sub-test-b' }, 'add_session');
  assert.equal(first.ok, true, JSON.stringify(first));
  const staff = save(env, req(env, { code: env.codes.staff, table: 'check_log', action: 'add_session', fields: { check_type_id: id, outcome: 'recorded', dog_ids: 'sub-test-b', exceptions: 'sub-test-b:not_here', corrects_id: first.result.id } }));
  assert.equal(staff.code, 'NOT_ALLOWED');
  assert.match(staff.message, /Ask the owner\.$/);
  assert.equal(recs(env, 'BLD-check_log.csv').length, 1);
});

test('a staff code cannot correct a job row, and a row already corrected cannot be corrected again @regression', () => {
  const env = env0();
  const id = addType(env, 'round.presence', { label: 'Present', target: 'dog' });
  const first = logAs(env, env.codes.staff, { check_type_id: id, subject_id: 'sub-test-a', item: 'present', outcome: 'recorded' });
  assert.equal(first.ok, true, JSON.stringify(first));
  const staff = logAs(env, env.codes.staff, { check_type_id: id, subject_id: 'sub-test-a', item: 'not here', outcome: 'recorded', corrects_id: first.result.id });
  assert.equal(staff.code, 'NOT_ALLOWED');
  const fix = logAs(env, env.codes.owner, { check_type_id: id, subject_id: 'sub-test-a', item: 'not here', outcome: 'recorded', corrects_id: first.result.id });
  assert.equal(fix.ok, true, JSON.stringify(fix));
  const again = logAs(env, env.codes.owner, { check_type_id: id, subject_id: 'sub-test-a', item: 'present', outcome: 'recorded', corrects_id: first.result.id });
  assert.equal(again.ok, false);
  assert.match(again.fields.corrects_id, /already has a correction/);
  assert.equal(recs(env, 'BLD-check_log.csv').length, 2);
});

// the owner 29 Nov 2026: the daily records import sent one whole-site save per row (17-37 s each live). add_many now
// carries add_site items: each is checked and written exactly as a single add_site (per-dog rows or one round row), keeps
// its own request id, and one refused item does not stop the rest. Before, add_many turned every item into a plain add.
test('add_many carries add_site items: a per-dog job writes a row per dog, a round job one session row; a bad item alone is refused; a resend writes nothing twice @regression', () => {
  const env = env0();
  const walk = addType(env, 'walk', { label: 'Walk', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const health = addType(env, 'health_check_all', { label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' });
  const items = [
    { request_id: 'r-site-item-01', table: 'check_log', action: 'add_site', fields: { check_type_id: walk, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b' } },
    { request_id: 'r-site-item-02', table: 'check_log', action: 'add_site', fields: { check_type_id: walk, outcome: 'ok' } },   // no dogs: refused
    { request_id: 'r-site-item-03', table: 'check_log', action: 'add_site', fields: { check_type_id: health, outcome: 'ok', dog_ids: 'sub-test-a|sub-test-b' } }
  ];
  const r = save(env, { v: 1, request_id: 'r-batch-site01', code: env.codes.staff, action: 'add_many', items });
  assert.equal(r.ok, true, JSON.stringify(r));
  const out = r.result.items;
  assert.deepEqual(Array.from(out, (x) => x.request_id), ['r-site-item-01', 'r-site-item-02', 'r-site-item-03']);
  assert.deepEqual(Array.from(out, (x) => x.ok), [true, false, true]);
  assert.equal(out[0].result.saved, 2);
  assert.equal(out[2].result.session, true);
  let rows = recs(env, 'BLD-check_log.csv');
  assert.deepEqual(rows.map((x) => x.subject_id), ['sub-test-a', 'sub-test-b', '']);
  assert.equal(rows[2].covered_ids, 'sub-test-a|sub-test-b');
  // the same list sent again (a lost answer): saved items get their first answers, nothing is written twice
  const again = save(env, { v: 1, request_id: 'r-batch-site02', code: env.codes.staff, action: 'add_many', items });
  assert.equal(again.result.items[0].result.repeat, true);
  rows = recs(env, 'BLD-check_log.csv');
  assert.equal(rows.length, 3);
});

// Owner 8 Dec 2026 (live): the staff Today screen said "12 days late" on Health check and Exercise (all dogs) although
// a 6 Dec import row and a 7 Dec whole-site tap existed. Those rows name no dog and no list of dogs; each dog's own
// screen already counts such a row, but the whole-site view (target.dogs) dropped it. Invented ids only.
test('a whole-site row with no dog and no list counts for every dog on site that day in the whole-site view @regression', () => {
  const types = [{ id: 'ct', type_key: 'health_check_all', label: 'Health check: all dogs', target: 'none', site_scope: 'per_dog', every_days: '1', active: 'true', effective_from: '2026-01-01', not_in_areas: 'none' }];
  const dogs = [{ id: 'a', area_id: 'r1' }, { id: 'b', area_id: 'r1' }, { id: 'c', area_id: 'r1', since: '2026-11-01' }];
  const row = (id, day, extra) => Object.assign({ id, check_type_id: 'ct', subject_id: '', area_id: '', outcome: 'ok', happened_at: day + 'T12:00:00Z', taken_at: day + 'T12:00:00Z' }, extra);
  const old = [row('o-a', '2026-11-26', { subject_id: 'a' }), row('o-b', '2026-11-26', { subject_id: 'b' }), row('o-c', '2026-11-26', { subject_id: 'c' })];
  const job = (logs, day) => Due.forTarget(types, logs, { dogs }, day).find((j) => j.type_key === 'health_check_all');
  assert.equal(job(old, '2026-12-08').status, 'late');                                         // only the old per-dog lines
  const imp = row('imp', '2026-12-06', { how_recorded: 'import' });
  assert.equal(job(old.concat([imp]), '2026-12-06').status, 'ok');                               // an import row covers a, b and c
  const tap = row('tap', '2026-12-07', { how_recorded: 'site_tap', happened_at: '' });          // blank happened_at: taken_at is the time
  const j = job(old.concat([imp, tap]), '2026-12-07');
  assert.equal(j.status, 'ok'); assert.equal(j.last_done, '2026-12-07');
  // a dog marked not here that day, or not come yet, is not covered: it keeps its own last line
  assert.equal(Due.forTarget(types, old.concat([row('pre', '2026-11-28')]), { dogs: dogs.map((d) => d.id === 'c' ? Object.assign({}, d, { since: '2026-11-29' }) : d) }, '2026-11-28')[0].last_done, '2026-11-26');
  const away = row('round', '2026-12-07', { check_type_id: 'cty-round', exceptions: 'b:not_here:' });
  assert.equal(job(old.concat([tap, away]), '2026-12-07').last_done, '2026-11-26');
});
