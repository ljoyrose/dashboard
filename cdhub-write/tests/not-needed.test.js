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
  const t = env.file(name)[0].content.trim().split(/\r?\n/), h = t[0].split(',');
  return t.slice(1).map((l) => { const v = l.split(','), o = {}; h.forEach((k, i) => { o[k] = v[i] || ''; }); return o; });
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

test('@regression vaccination: "next dose not needed" is its own dated row (event_kind next_dose_not_needed); the doses stay as they were', () => {
  const env = standardEnv({ props: { TABLE_ON_vaccination: 'true' } });
  const subj = env.file('BLD-subject.csv');
  const text = 'id,tenant_id,name\r\nsub-test-a,' + env.props.TENANT_ID + ',Test A\r\n';
  if (subj.length) { subj[0].content = text; subj[0].sheet = undefined; } else env.addFile('BLD-subject.csv', text);
  env.addFile('BLD-vaccination.csv', VAX_H + '\r\n');
  assert.equal(post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-01-15', product: 'L4' }).ok, true);
  const r = post(env, 'vaccination', { subject_id: 'sub-test-a', given_on: '2025-06-01', product: 'L4', event_kind: 'next_dose_not_needed' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = recs(env, 'BLD-vaccination.csv');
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
