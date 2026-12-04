'use strict';
/**
 * The species words (Breed Better, 4 Dec 2026; owner rule: all set-up in the app). An owner fixes a word in place through
 * record_edit: only the seven word cells, old and new words in the audit log with who, when and why. Never id, code, the
 * numbers or active; nothing added. Shared reference rows (no tenant_id). Invented rows; the live column order.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);
const COLS = ['id', 'code', 'common_name', 'scientific_name', 'young_word', 'group_of_young_word', 'adult_female_word', 'adult_male_word',
  'birth_event_word', 'gestation_days_typical', 'added_by', 'added_on', 'active', 'notes', 'plural_word'];
const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
const fresh = (env, title, rows) => { for (let i = env.drive.length - 1; i >= 0; i--) if (env.drive[i].title === title) env.drive.splice(i, 1); env.addSheet(title, rows); };
function world(props) {
  const env = standardEnv({ nowMs: NOW, props: props === undefined ? { TABLE_ON_species: 'true', RECORD_EDIT_ON: 'true' } : props });
  fresh(env, 'BLD-species.csv', [COLS,
    ['sp-x', 'x', 'Example', 'Exempli gratia', 'kit', 'group', 'female', 'male', 'birth', '30', 'seed', '2026-09-24', 'yes', '', ''],
    ['sp-y', 'y', 'Other', '', 'young', '', 'f', 'm', '', '', 'seed', '2026-09-24', 'yes', '', '']]);
  env.addFile('BLD-audit_log.csv', fx.headerOnly(AUDIT_H));
  return env;
}
const rows = (env) => { const r = env.rows('BLD-species.csv'); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };
const call = (env, fn, r) => { try { return { ok: true, result: env.ctx[fn](r) }; } catch (e) { return env.ctx.errorBody_(e); } };
const edit = (env, fields, code, reason) => call(env, 'sinkRecordEdit_', { code: code || env.codes.owner, table: 'species', record_id: 'sp-x', fields, reason: reason === undefined ? 'her own word' : reason });
const audit = (env) => { const f = env.file('BLD-audit_log.csv')[0]; const [h, ...rs] = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === '')); return rs.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || '']))); };

test('the owner changes a species word in place: only that row\'s word cells change, and the audit log keeps old and new words and why @regression', () => {
  const env = world();
  const r = edit(env, { young_word: 'pup', plural_word: 'Examples' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const all = rows(env);
  assert.deepEqual([all[0].young_word, all[0].plural_word, all[0].id, all[0].code, all[0].gestation_days_typical, all[0].active], ['pup', 'Examples', 'sp-x', 'x', '30', 'yes']);
  assert.deepEqual(Object.values(all[1]), ['sp-y', 'y', 'Other', '', 'young', '', 'f', 'm', '', '', 'seed', '2026-09-24', 'yes', '', '']);
  const a = audit(env).pop();
  assert.deepEqual([a.action, a.table_name, a.record_id, a.reason], ['edit', 'species', 'sp-x', 'her own word']);
  assert.match(a.before, /kit/); assert.match(a.after, /pup/);
});

test('never the id, code, the numbers or active; staff cannot; nothing can be added; off until both switches are on @regression', () => {
  const env = world();
  for (const k of ['id', 'code', 'gestation_days_typical', 'active', 'added_by', 'added_on']) {
    const r = edit(env, { [k]: 'z' });
    assert.equal(r.ok, false, k);
    assert.match(((r.fields || {})[k]) || '', /cannot be changed here/, k);
  }
  assert.equal(edit(env, { young_word: 'pup' }, env.codes.staff).code, 'NOT_ALLOWED');
  assert.equal(save(env, req(env, { table: 'species', code: env.codes.owner, fields: { common_name: 'New' } })).ok, false);
  assert.equal(rows(env).length, 2);
  assert.equal(rows(env)[0].young_word, 'kit');
  assert.equal(edit(world({ RECORD_EDIT_ON: 'true' }), { young_word: 'pup' }).code, 'TABLE_OFF');
  assert.equal(edit(world({ TABLE_ON_species: 'true' }), { young_word: 'pup' }).code, 'EDIT_OFF');
});
