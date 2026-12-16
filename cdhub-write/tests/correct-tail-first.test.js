'use strict';
/**
 * CORRECTION, LAST ROWS FIRST (1.5.84, overseer; live 16 Dec 2026 14:44-14:48Z: re-ticking a whole site as dogs came
 * back is sent as a correction of the earlier tick, and each correction read id, tenant and corrects_id for every row of
 * the check log, 13,700 rows, in_full_cols 4.0 and 5.4 s, saves of 10.2 and 10.4 s). Rows are appended in taken_at
 * order, so a row correcting another always sits after it: when the row being corrected is in the last rows and those
 * rows are in order, the last rows answer both checks (found, not already corrected). Otherwise every row is read, as
 * before. Same checks, same refusals. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const LOG = 'BLD-check_log.csv';
const NOW = Date.UTC(2026, 10, 25, 16, 0, 0);
const OLD_N = 400;   // more than SAVE_TAIL_ROWS (200), so a read of every row shows

function iso(ms) { return new Date(ms).toISOString(); }
function row(over) {
  const o = Object.assign({ tenant_id: fx.TENANT, area_id: 'area-t1', outcome: 'recorded', item: 'present', taken_by: 'Staff' }, over);
  return LOG_H.map((c) => (o[c] == null ? '' : String(o[c])));
}
function bigLog(edit) {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile(LOG, fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'round.presence', label: 'Present', target: 'dog', effective_from: '2026-01-01' } }));
  assert.equal(t.ok, true, JSON.stringify(t));
  const typeId = t.result.id;
  const sheet = [LOG_H.slice()];
  for (let i = 0; i < OLD_N; i++) {
    const at = iso(NOW - (OLD_N - i) * 3600000);
    sheet.push(row({ id: 'clg-old' + i, check_type_id: typeId, subject_id: 'sub-test-e', happened_at: at, taken_at: at }));
  }
  if (edit) edit(sheet, typeId);
  const f = env.file(LOG)[0];
  f.sheet = sheet; f.fmt = {}; f.maxRows = sheet.length + 20; delete f.content;
  env.ranges.length = 0; env.sheetWrites.length = 0;
  return { env, typeId };
}
// a read that reaches past the last rows: whole columns of the check log
function everyRowReads(env) { return env.ranges.filter((r) => r[0] === LOG && r[3] > 250); }
function correct(env, typeId, target) {
  return save(env, req(env, { code: env.codes.owner, table: 'check_log', action: 'correct', corrects_id: target, reason: 'two came back',
    fields: { check_type_id: typeId, area_id: 'area-t1', subject_id: 'sub-test-e', item: 'present', outcome: 'recorded', happened_at: iso(NOW), how_recorded: 'tapped' } }));
}

test('a correction of a row in the last rows reads only the last rows @regression', () => {
  const { env, typeId } = bigLog();
  const r = correct(env, typeId, 'clg-old390');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(everyRowReads(env), [], 'read every row: ' + JSON.stringify(everyRowReads(env)));
});

test('a correction of a row above the last rows is still found (every row read, as before) @live', () => {
  const { env, typeId } = bigLog();
  const r = correct(env, typeId, 'clg-old10');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(everyRowReads(env).length > 0);
  const missing = correct(env, typeId, 'clg-nothere');
  assert.equal(missing.code, 'INVALID');
  assert.equal(missing.fields.corrects_id, 'That row was not found in ' + LOG + '.');
});

test('a row in the last rows that already has a correction is still refused, with the same words @live', () => {
  const { env, typeId } = bigLog((sheet, typeId) => {
    const at = iso(NOW - 3 * 3600000);
    sheet[398] = row({ id: 'clg-fix1', check_type_id: typeId, subject_id: 'sub-test-e', happened_at: at, taken_at: at, corrects_id: 'clg-old390' });
  });
  const r = correct(env, typeId, 'clg-old390');
  assert.equal(r.code, 'INVALID', JSON.stringify(r));
  assert.equal(r.fields.corrects_id, 'That row already has a correction saved or waiting. Correct the newer one instead.');
});

test('last rows out of time order (sorted by hand): every row is read, as before @live', () => {
  const { env, typeId } = bigLog((sheet) => {
    const t = sheet[395][LOG_H.indexOf('taken_at')]; sheet[395][LOG_H.indexOf('taken_at')] = sheet[205][LOG_H.indexOf('taken_at')]; sheet[205][LOG_H.indexOf('taken_at')] = t;
  });
  const r = correct(env, typeId, 'clg-old390');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(everyRowReads(env).length > 0, 'the out-of-order tail took the last-rows path');
});
