'use strict';
// 1.5.89 NOT NEEDED (the owner 17 Dec 2026): anything due can be marked "not needed, so not done", by the owner AND staff,
// with an optional note. One plain value per marker, so each maps to a table column:
//   check_log.outcome = not_needed
//   BLD-requirement.need_type = <thing>.not_needed (work.not_needed, test.not_needed, credential.not_needed): staff may add
//     only these; every other need row stays owner only
//   BLD-vaccination.event_kind = next_dose_not_needed (its own dated row; refused, never dropped, without that column)
// Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const REQ_H = ['id', 'tenant_id', 'need_type', 'target_table', 'target_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'];
const VAX_H = 'id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,batch,batch_use_by,given_on,route,administered_by,practice,titre_result,titre_lab,titre_protective,next_due_on_card,next_due_source,certificate_media_id,source,ruling_needed,note,voided_on,voided_by';

function recs(env, name) {
  const [h, ...rows] = env.ctx.csvParse_(env.file(name)[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] || ''])));
}
let n = 0;
function post(env, action, fields, code) {
  n += 1;
  const body = { v: 1, request_id: 'req-nn-' + String(n).padStart(4, '0'), code: code || env.codes.staff, action, fields };
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}

test('@regression check_log: staff save a job as not needed, with no note; it is its own outcome', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'clean_kennel', label: 'Clean', target: 'area', effective_from: '2026-01-01' } }));
  assert.equal(t.ok, true, JSON.stringify(t));
  const area = recs(env, 'BLD-area.csv')[0].id;
  const r = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'not_needed', happened_at: '2026-11-23T09:00:00+00:00' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const [row] = recs(env, 'BLD-check_log.csv');
  assert.equal(row.outcome, 'not_needed');
  assert.equal(row.note, '');
  const owner = save(env, req(env, { code: env.codes.owner, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'not_needed', happened_at: '2026-11-24T09:00:00+00:00', note: 'Room closed' } }));
  assert.equal(owner.ok, true, JSON.stringify(owner));
  const bad = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'skipped', happened_at: '2026-11-25T09:00:00+00:00' } }));
  assert.equal(bad.ok, false);
});

test('@regression requirement: staff may add only *.not_needed rows (work, test, credential); every other need row stays owner only', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H));
  const need = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  assert.equal(need(env.codes.staff, { need_type: 'work.not_needed' }).ok, true);
  assert.equal(need(env.codes.staff, { need_type: 'test.not_needed', target_table: 'items', target_id: 'itm-a' }).ok, true);
  assert.equal(need(env.codes.staff, { need_type: 'credential.not_needed', target_table: 'credential', target_id: 'crd-a' }).ok, true);
  assert.equal(need(env.codes.staff, { need_type: 'room.in_use', target_table: 'area', target_id: 'area-a' }).code, 'NOT_ALLOWED');
  assert.equal(need(env.codes.staff, { need_type: 'not_needed' }).code, 'NOT_ALLOWED');   // only <thing>.not_needed
  assert.equal(need(env.codes.staff, { need_type: 'work.not_needed.extra' }).code, 'NOT_ALLOWED');
  assert.equal(need(env.codes.owner, { need_type: 'room.in_use', target_table: 'area', target_id: 'area-a' }).ok, true);
  assert.equal(need(env.ctx.adminAddGuestCode(), { need_type: 'work.not_needed', target_id: 'cty-y' }).code, 'NOT_ALLOWED');
  assert.deepEqual(recs(env, 'BLD-requirement.csv').map((r) => r.need_type), ['work.not_needed', 'test.not_needed', 'credential.not_needed', 'room.in_use']);
});

test('@regression vaccination: next dose not needed is its own dated row (event_kind next_dose_not_needed); the doses stay as they were', () => {
  const env = standardEnv({ props: { TABLE_ON_vaccination: 'true' } });
  const subj = env.file('BLD-subject.csv');
  const text = 'id,tenant_id,name\r\nsub-test-a,' + env.props.TENANT_ID + ',Test A\r\n';
  if (subj.length) { subj[0].content = text; subj[0].sheet = undefined; } else env.addFile('BLD-subject.csv', text);
  env.addFile('BLD-vaccination.csv', VAX_H + '\r\n');
  assert.equal(post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-01-15', product: 'L4' }).ok, true);
  const r = post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'next_dose_not_needed', next_due_on_card: '2026-01-15' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = recs(env, 'BLD-vaccination.csv');
  assert.equal(rows[1].next_due_on_card, '2026-01-15');   // the due date it covers
  assert.equal(post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'next_dose_not_needed', next_due_on_card: 'soon' }).code, 'INVALID');
  assert.deepEqual(rows.map((x) => [x.event_kind, x.product, x.given_on, x.voided_on]), [['vaccination', 'L4', '2025-01-15', ''], ['next_dose_not_needed', 'L4', '2025-06-01', '']]);
  assert.equal(post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'skipped' }).code, 'INVALID');
  // a sheet with no event_kind column refuses it plainly: never saved as if it were a dose
  const old = standardEnv({ props: { TABLE_ON_vaccination: 'true' } });
  const s2 = old.file('BLD-subject.csv');
  if (s2.length) { s2[0].content = text.replace(env.props.TENANT_ID, old.props.TENANT_ID); s2[0].sheet = undefined; } else old.addFile('BLD-subject.csv', text.replace(env.props.TENANT_ID, old.props.TENANT_ID));
  old.addFile('BLD-vaccination.csv', 'id,tenant_id,subject_id,product,given_on\r\n');
  const no = post(old, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'next_dose_not_needed' });
  assert.equal(no.code, 'HEADER_MISMATCH');
  assert.equal(old.file('BLD-vaccination.csv')[0].content.trim().split(/\r?\n/).length, 1);
});

const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
const errOf = (env, fn) => { try { return { ok: true, result: fn() }; } catch (e) { return env.ctx.errorBody_(e); } };

test('@regression Undo of not needed on check_log: a new row, outcome needed, pointing at it (note_for_id); staff may; only a not needed can be undone', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'clean_kennel', label: 'Clean', target: 'area', effective_from: '2026-01-01' } }));
  const area = recs(env, 'BLD-area.csv')[0].id, at = '2026-11-24T09:00:00+00:00';
  const nn = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'not_needed', happened_at: at } }));
  const ok = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'ok', happened_at: '2026-11-25T09:00:00+00:00' } }));
  const undo = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'needed', note_for_id: nn.result.id, happened_at: at } }));
  assert.equal(undo.ok, true, JSON.stringify(undo));
  const rows = recs(env, 'BLD-check_log.csv');
  assert.deepEqual(rows.map((r) => [r.outcome, r.note_for_id]), [['not_needed', ''], ['ok', ''], ['needed', nn.result.id]]);   // nothing deleted or changed
  const bad = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'needed', note_for_id: ok.result.id, happened_at: at } }));
  assert.equal(bad.ok, false);
  assert.ok(bad.fields && bad.fields.note_for_id, JSON.stringify(bad));
  assert.equal(save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: t.result.id, area_id: area, outcome: 'needed', happened_at: at } })).ok, false);
});

test('@regression built-in check kinds data_check and bb_check need no check_type row; they take a dog and an item', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const dog = recs(env, 'BLD-subject.csv')[0].id, at = '2026-11-24T09:00:00+00:00';
  for (const [k, item, outcome] of [['data_check', 'microchip', 'ok'], ['bb_check', 'hips', 'not_needed']]) {
    const r = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: k, subject_id: dog, item, outcome, happened_at: at } }));
    assert.equal(r.ok, true, k + ' ' + JSON.stringify(r));
  }
  assert.deepEqual(recs(env, 'BLD-check_log.csv').map((r) => [r.check_type_id, r.subject_id, r.item, r.outcome]), [['data_check', dog, 'microchip', 'ok'], ['bb_check', dog, 'hips', 'not_needed']]);
  assert.equal(save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: 'other_check', subject_id: dog, outcome: 'ok', happened_at: at } })).ok, false);   // any other id still needs its row
});

test('@regression Undo of next dose not needed: staff archive that row (voided_on); a dose stays owner only', () => {
  const env = standardEnv({ props: { TABLE_ON_vaccination: 'true' } });
  const subj = env.file('BLD-subject.csv');
  const text = 'id,tenant_id,name\r\nsub-test-a,' + env.props.TENANT_ID + ',Test A\r\n';
  if (subj.length) { subj[0].content = text; subj[0].sheet = undefined; } else env.addFile('BLD-subject.csv', text);
  env.addFile('BLD-vaccination.csv', VAX_H + '\r\n');
  const dose = post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-01-15', product: 'L4' }).result.id;
  const nn = post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'next_dose_not_needed' }).result.id;
  assert.equal(post(env, 'vaccination_void', { subject_id: 'sub-test-a', id: dose }).code, 'NOT_ALLOWED');
  const u = post(env, 'vaccination_void', { subject_id: 'sub-test-a', id: nn });
  assert.equal(u.ok, true, JSON.stringify(u));
  const rows = recs(env, 'BLD-vaccination.csv');
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.id === dose).voided_on, '');
  assert.ok(rows.find((r) => r.id === nn).voided_on);
});

test('@regression Undo of a *.not_needed need row: staff archive it; to_date the day before from_date means withdrawn; other need rows stay owner only', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true', RECORD_EDIT_ON: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H));
  env.addFile('BLD-audit_log.csv', fx.headerOnly(AUDIT_H));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add(env.codes.staff, { need_type: 'work.not_needed' }).result.id;
  const room = add(env.codes.owner, { need_type: 'room.in_use', target_table: 'area', target_id: 'area-a' }).result.id;
  const arch = (code, id, to) => errOf(env, () => env.ctx.sinkRecordArchive_({ code, table: 'requirement', record_id: id, to_date: to }));
  assert.equal(arch(env.codes.staff, room, '2026-11-20').code, 'NOT_ALLOWED');
  assert.equal(arch(env.codes.staff, nn, '2026-11-09').ok, false);   // further back than the day before: still refused
  const u = arch(env.codes.staff, nn, '2026-11-10');
  assert.equal(u.ok, true, JSON.stringify(u));
  const rows = recs(env, 'BLD-requirement.csv');
  assert.equal(rows.length, 2);   // nothing deleted
  assert.deepEqual([rows[0].from_date, rows[0].to_date], ['2026-11-11', '2026-11-10']);
});

test('@regression with RECORD_EDIT_ON off, only ending a *.not_needed row works (owner or staff); every other archive, edit or delete stays off', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H));
  env.addFile('BLD-audit_log.csv', fx.headerOnly(AUDIT_H));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add(env.codes.staff, { need_type: 'work.not_needed' }).result.id;
  const nn2 = add(env.codes.owner, { need_type: 'test.not_needed', target_id: 'itm-1' }).result.id;
  const room = add(env.codes.owner, { need_type: 'room.in_use', target_table: 'area', target_id: 'area-a' }).result.id;
  const arch = (code, id, to) => errOf(env, () => env.ctx.sinkRecordArchive_({ code, table: 'requirement', record_id: id, to_date: to }));
  assert.equal(arch(env.codes.owner, room, '2026-11-20').code, 'NOT_ALLOWED');   // not a not-needed row: the switch is off for it
  assert.equal(errOf(env, () => env.ctx.sinkRecordEdit_({ code: env.codes.owner, table: 'requirement', record_id: nn, fields: { source: 'x' } })).code, 'EDIT_OFF');
  assert.equal(errOf(env, () => env.ctx.sinkRecordDelete_({ code: env.codes.owner, table: 'requirement', record_id: nn })).code, 'EDIT_OFF');
  assert.equal(arch(env.codes.staff, nn, '2026-11-10').ok, true);
  assert.equal(arch(env.codes.owner, nn2, '2026-11-12').ok, true);
  assert.equal(errOf(env, () => env.ctx.sinkRecordArchive_({ code: env.ctx.adminAddGuestCode(), table: 'requirement', record_id: room })).ok, false);
  const rows = recs(env, 'BLD-requirement.csv');
  assert.deepEqual(rows.map((r) => r.to_date), ['2026-11-10', '2026-11-12', '']);
});

test('@regression the withdrawn date (the day before the start) is only for an open *.not_needed row; any other archive still refuses an end before the start', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true', RECORD_EDIT_ON: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H));
  env.addFile('BLD-audit_log.csv', fx.headerOnly(AUDIT_H));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'area', target_id: 'area-a', from_date: '2026-11-11' }, f) }));
  const room = add(env.codes.owner, { need_type: 'room.in_use' }).result.id;
  const nn = add(env.codes.owner, { need_type: 'work.not_needed', target_table: 'check_type', target_id: 'cty-x' }).result.id;
  const arch = (id, to) => errOf(env, () => env.ctx.sinkRecordArchive_({ code: env.codes.owner, table: 'requirement', record_id: id, to_date: to }));
  assert.equal(arch(room, '2026-11-10').ok, false);   // an ordinary row: an end before the start is still refused
  assert.equal(arch(nn, '2026-11-20').ok, true);       // ended on a later day
  assert.equal(arch(nn, '2026-11-10').ok, false);      // already ended: cannot be moved back to "withdrawn"
});

// Undo of a requirement "not needed" with nothing archived (overseer 17 Dec 2026; the owner: "do not archive any data unless
// confirmed as duplicate"): a later <thing>.needed row whose note_for_id is the <thing>.not_needed row. Staff may add it.
test('@regression requirement Undo: staff add <thing>.needed naming the not_needed row (note_for_id); nothing is archived', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H.concat(['note_for_id'])));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add(env.codes.staff, { need_type: 'work.not_needed' });
  assert.equal(nn.ok, true, JSON.stringify(nn));
  const undo = add(env.codes.staff, { need_type: 'work.needed', note_for_id: nn.result.id, from_date: '2026-11-12' });
  assert.equal(undo.ok, true, JSON.stringify(undo));
  const rows = recs(env, 'BLD-requirement.csv');
  assert.equal(JSON.stringify(rows.map((r) => [r.need_type, r.note_for_id, r.to_date])), JSON.stringify([['work.not_needed', '', ''], ['work.needed', nn.result.id, '']]));
  // refused: no pointer; a pointer at a row that is not a not_needed of the same kind; a pointer on any other row
  assert.match(add(env.codes.staff, { need_type: 'work.needed', from_date: '2026-11-13' }).fields.note_for_id, /which "not needed"/);
  const other = add(env.codes.staff, { need_type: 'test.not_needed', from_date: '2026-11-13' });
  assert.match(add(env.codes.staff, { need_type: 'work.needed', note_for_id: other.result.id, from_date: '2026-11-14' }).fields.note_for_id, /same kind/);
  assert.match(add(env.codes.owner, { need_type: 'room.in_use', note_for_id: nn.result.id, from_date: '2026-11-14' }).fields.note_for_id, /Only an Undo/);
  // staff still may not add an ordinary need row
  assert.equal(add(env.codes.staff, { need_type: 'room.in_use', from_date: '2026-11-15' }).ok, false);
});

test('@regression requirement: a live header without note_for_id still saves not_needed rows; an Undo there names the missing column', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add(env.codes.staff, { need_type: 'work.not_needed' });
  assert.equal(nn.ok, true, JSON.stringify(nn));
  const undo = add(env.codes.staff, { need_type: 'work.needed', note_for_id: nn.result.id, from_date: '2026-11-12' });
  assert.equal(undo.ok, false);
  assert.match(JSON.stringify(undo), /note_for_id/);
});

// Bugbot on #1458 (four findings, 19 Dec 2026).
test('@regression a need-row file with the optional note_for_id column can still be archived and edited (no HEADER_MISMATCH)', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true', RECORD_EDIT_ON: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H.concat(['note_for_id'])));
  env.addFile('BLD-audit_log.csv', fx.headerOnly(AUDIT_H));
  const add = (code, f) => save(env, req(env, { code, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add(env.codes.staff, { need_type: 'work.not_needed' }).result.id;
  const room = add(env.codes.owner, { need_type: 'room.in_use', target_table: 'area', target_id: 'area-a' }).result.id;
  const u = errOf(env, () => env.ctx.sinkRecordArchive_({ code: env.codes.staff, table: 'requirement', record_id: nn, to_date: '2026-11-10' }));
  assert.equal(u.ok, true, JSON.stringify(u));
  const ed = errOf(env, () => env.ctx.sinkRecordEdit_({ code: env.codes.owner, table: 'requirement', record_id: room, fields: { source: 'Licence' } }));
  assert.equal(ed.ok, true, JSON.stringify(ed));
  const [h] = env.ctx.csvParse_(env.file('BLD-requirement.csv')[0].content);
  assert.equal(JSON.stringify(h), JSON.stringify(REQ_H.concat(['note_for_id'])));   // the optional column is kept
  assert.deepEqual(recs(env, 'BLD-requirement.csv').map((r) => [r.to_date, r.source]), [['2026-11-10', ''], ['', 'Licence']]);
});

test('@regression two check_log Undos for the same job, saved together, are not repeats when they undo different rows', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'clean_kennel', label: 'Clean', target: 'area', effective_from: '2026-01-01' } }));
  const area = recs(env, 'BLD-area.csv')[0].id;
  const log = (f) => save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: Object.assign({ check_type_id: t.result.id, area_id: area }, f) }));
  const nn1 = log({ outcome: 'not_needed', happened_at: '2026-11-23T09:00:00+00:00' });
  const nn2 = log({ outcome: 'not_needed', happened_at: '2026-11-24T09:00:00+00:00' });
  const at = '2026-11-25T10:00:00+00:00';
  const u1 = log({ outcome: 'needed', note_for_id: nn1.result.id, happened_at: at });
  const u2 = log({ outcome: 'needed', note_for_id: nn2.result.id, happened_at: at });
  assert.equal(u1.ok, true, JSON.stringify(u1));
  assert.equal(u2.ok, true, JSON.stringify(u2));
  assert.equal(log({ outcome: 'needed', note_for_id: nn2.result.id, happened_at: at }).code, 'DUPLICATE');   // the same Undo again is still a repeat
});

test('@regression a check_log Undo must name a not_needed row of the same job; a row of another job is refused', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const mk = (k) => save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: k, label: k, target: 'area', effective_from: '2026-01-01' } })).result.id;
  const a = mk('clean_kennel'), b = mk('mop_floor');
  const area = recs(env, 'BLD-area.csv')[0].id, at = '2026-11-24T09:00:00+00:00';
  const log = (f) => save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: Object.assign({ area_id: area, happened_at: at }, f) }));
  const nnB = log({ check_type_id: b, outcome: 'not_needed' });
  const bad = log({ check_type_id: a, outcome: 'needed', note_for_id: nnB.result.id });
  assert.equal(bad.ok, false);
  assert.match(bad.fields.note_for_id, /another job/);
  assert.equal(log({ check_type_id: b, outcome: 'needed', note_for_id: nnB.result.id }).ok, true);
});

test('@regression a need-row Undo must name the not_needed row of the same target; a row of another target is refused', () => {
  const env = standardEnv({ props: { TABLE_ON_requirement: 'true' } });
  env.addFile('BLD-requirement.csv', fx.headerOnly(REQ_H.concat(['note_for_id'])));
  const add = (f) => save(env, req(env, { code: env.codes.staff, table: 'requirement', fields: Object.assign({ target_table: 'check_type', target_id: 'cty-x', from_date: '2026-11-11' }, f) }));
  const nn = add({ need_type: 'work.not_needed' });
  const bad = add({ need_type: 'work.needed', target_id: 'cty-y', note_for_id: nn.result.id, from_date: '2026-11-12' });
  assert.equal(bad.ok, false);
  assert.match(bad.fields.note_for_id, /something else/);
  assert.match(add({ need_type: 'work.needed', target_table: 'items', note_for_id: nn.result.id, from_date: '2026-11-12' }).fields.note_for_id, /something else/);
  assert.equal(add({ need_type: 'work.needed', note_for_id: nn.result.id, from_date: '2026-11-12' }).ok, true);
});

test('@regression a queued built-in check (data_check, bb_check) can be approved: it needs no check_type row there either', () => {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 16, 0, 0), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', MODE_check_log: 'pending' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const dog = recs(env, 'BLD-subject.csv')[0].id;
  const q = save(env, req(env, { code: env.codes.staff, table: 'check_log', fields: { check_type_id: 'bb_check', subject_id: dog, item: 'hips', outcome: 'not_needed', happened_at: '2026-11-24T09:00:00+00:00' } }));
  assert.equal(q.ok, true, JSON.stringify(q));
  assert.ok(q.result.pending_id, JSON.stringify(q));
  const out = env.ctx.sinkDecide_(q.result.pending_id, 'approve', '', 'owner@example.test');
  assert.equal(out.status, 'applied');
  assert.deepEqual(recs(env, 'BLD-check_log.csv').map((r) => [r.check_type_id, r.outcome]), [['bb_check', 'not_needed']]);
});
