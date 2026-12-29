'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const OCC_H = ['id', 'tenant_id', 'subject_id', 'area_id', 'off_site_kind', 'moved_in', 'moved_out', 'classification', 'classification_note'];
const DAY = '2026-10-10T09:00:00Z', NEXT = '2026-10-11T09:00:00Z';
const HERE = [['o1', 'sub-test-a', 'area-t1', '', '2026-01-01'], ['o2', 'sub-test-b', 'area-t1', '', '2026-01-01'], ['o3', 'sub-test-c', 'area-t1', '', '2026-01-01']];

const setStays = (env, rows) => {
  env.file('BLD-occupancy.csv')[0].content = [OCC_H.join(',')].concat(rows.map((r) => [r[0], fx.TENANT, r[1], r[2], r[3], r[4], '', '', ''].join(','))).join('\r\n') + '\r\n';
};
const start = () => {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  setStays(env, HERE);
  return env;
};
const logRows = (env) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file('BLD-check_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};
const job = (env, key, extra) => {
  const r = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: Object.assign({ type_key: key, label: key, target: 'none', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1', effective_from: '2026-01-01' }, extra || {}) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.result.id;
};
const one = (env, action, fields, extra) => save(env, req(env, Object.assign({ code: env.codes.owner, table: 'check_log', action, fields: Object.assign({ outcome: 'recorded', confirm_unusual: 'yes' }, fields) }, extra || {})));
const list = (env, items, code) => save(env, { v: 1, request_id: 'r-list-' + Math.random().toString(36).slice(2, 12), code: env.codes[code || 'owner'], action: 'add_many', items });
const okId = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r.result.id; };

test('a list save keeps the link of every correction in it, wherever it sits @regression', () => {
  for (const at of [0, 1, 2]) {
    for (const shape of ['add with fields.corrects_id', 'correct with corrects_id']) {
      const env = start(), id = job(env, 'paw_check', { target: 'dog', site_scope: '', not_in_areas: '' });
      const old = okId(one(env, 'add', { check_type_id: id, subject_id: 'sub-test-a', happened_at: DAY }));
      const plain = (n, dog) => ({ request_id: 'r-plain-item-' + n, table: 'check_log', fields: { check_type_id: id, subject_id: dog, outcome: 'recorded', happened_at: NEXT, confirm_unusual: 'yes' } });
      const f = { check_type_id: id, subject_id: 'sub-test-a', outcome: 'not_needed', happened_at: DAY, confirm_unusual: 'yes' };
      const fix = shape[0] === 'a' ? { request_id: 'r-fix-item-001', table: 'check_log', fields: Object.assign({ corrects_id: old }, f) }
        : { request_id: 'r-fix-item-001', table: 'check_log', action: 'correct', corrects_id: old, fields: f };
      const items = [plain(1, 'sub-test-b'), plain(2, 'sub-test-c')]; items.splice(at, 0, fix);
      const r = list(env, items);
      assert.deepEqual(Array.from(r.result.items, (x) => x.ok), [true, true, true], shape + ' at ' + at + ' ' + JSON.stringify(r));
      const rows = logRows(env);
      assert.equal(rows.length, 4);
      assert.deepEqual(rows.filter((x) => x.outcome === 'not_needed').map((x) => x.corrects_id), [old], shape + ' at ' + at);
    }
  }
});

test('a correction in a list is the owner\'s only and a refused one writes nothing; the rest of the list saves @regression', () => {
  const env = start(), id = job(env, 'paw_check', { target: 'dog', site_scope: '', not_in_areas: '' });
  const old = okId(one(env, 'add', { check_type_id: id, subject_id: 'sub-test-a', happened_at: DAY }));
  const r = list(env, [
    { request_id: 'r-fix-item-001', table: 'check_log', fields: { check_type_id: id, subject_id: 'sub-test-a', outcome: 'not_needed', happened_at: DAY, confirm_unusual: 'yes', corrects_id: old } },
    { request_id: 'r-plain-item-1', table: 'check_log', fields: { check_type_id: id, subject_id: 'sub-test-b', outcome: 'recorded', happened_at: NEXT, confirm_unusual: 'yes' } }
  ], 'staff');
  assert.deepEqual(Array.from(r.result.items, (x) => [x.ok, x.code || '']), [[false, 'NOT_ALLOWED'], [true, '']]);
  assert.deepEqual(logRows(env).map((x) => x.subject_id), ['sub-test-a', 'sub-test-b']);
});

test('a whole-site correction keeps its link, alone and in a list @regression', () => {
  for (const action of ['add_site', 'add_session']) {
    const env = start(), id = job(env, 'round_presence');
    const a = okId(one(env, 'add_session', { check_type_id: id, dog_ids: 'sub-test-a|sub-test-b', happened_at: DAY }));
    const b = okId(one(env, 'add_session', { check_type_id: id, dog_ids: 'sub-test-a|sub-test-b', happened_at: NEXT }));
    okId(one(env, action, { check_type_id: id, dog_ids: 'sub-test-a', happened_at: DAY, corrects_id: a }));
    const r = list(env, [{ request_id: 'r-fix-item-001', table: 'check_log', action, fields: { check_type_id: id, outcome: 'recorded', dog_ids: 'sub-test-a', happened_at: NEXT, confirm_unusual: 'yes', corrects_id: b } }]);
    assert.equal(r.result.items[0].ok, true, JSON.stringify(r));
    assert.deepEqual(logRows(env).map((x) => x.corrects_id), ['', '', a, b], action);
  }
});

const recordsOf = (env, file) => env.ctx.csvRecords_(env.text(file)).records;
const CORRECTABLE = {
  area_reading: { props: { MODE_area_reading: 'direct' }, fields: { area_id: 'area-t1', min_c: '20.1', max_c: '22.2' }, fixed: { area_id: 'area-t1', min_c: '20.4', max_c: '22.6' }, other: { area_id: 'area-t2', min_c: '19.1', max_c: '21.2' } },
  finding: { needs: 'inspection', fields: { raised_on: '2026-10-01', wording_as_given: 'Invented wording' }, fixed: { raised_on: '2026-10-01', wording_as_given: 'Invented wording', closed_on: '2026-10-09' }, other: { raised_on: '2026-10-02', wording_as_given: 'Another invented wording' } }
};
const tableEnv = (key, t) => {
  const keys = [key].concat(t.needs || []), env = standardEnv({ props: Object.assign(Object.fromEntries(keys.map((k) => ['TABLE_ON_' + k, 'true'])), t.props || {}) });
  keys.forEach((k) => { const spec = env.ctx.TABLES[k]; if (!env.file(spec.file).length) env.addFile(spec.file, fx.headerOnly(spec.columns)); });
  env.more = t.needs ? { inspection_id: okId(save(env, req(env, { code: env.codes.owner, table: t.needs, action: 'add', fields: { kind: 'external', authority: 'Council A', inspection_date: '2026-10-01' } }))) } : {};
  return env;
};

test('every table the owner may correct at once is covered here: a new one must be added to these tests @regression', () => {
  const env = start(), direct = Object.keys(env.ctx.TABLES).filter((k) => env.ctx.TABLES[k].ownerCorrectDirect);
  assert.deepEqual(Array.from(direct).sort(), ['check_log'].concat(Object.keys(CORRECTABLE)).sort());
});

test('a correction in a list keeps its link in every table that takes one, first or last, both ways of sending it @regression', () => {
  for (const [key, t] of Object.entries(CORRECTABLE)) {
    for (const first of [true, false]) {
      for (const direct of [true, false]) {
        const env = tableEnv(key, t), file = env.ctx.TABLES[key].file, before = recordsOf(env, file).length;
        const old = okId(save(env, req(env, { code: env.codes.owner, table: key, action: 'add', fields: Object.assign({}, t.fields, env.more) })));
        const fix = direct ? { request_id: 'r-fix-item-001', table: key, action: 'correct', corrects_id: old, fields: Object.assign({}, t.fixed, env.more) }
          : { request_id: 'r-fix-item-001', table: key, fields: Object.assign({ corrects_id: old }, t.fixed, env.more) };
        const other = { request_id: 'r-plain-item-1', table: key, fields: Object.assign({}, t.other, env.more) };
        const r = list(env, first ? [fix, other] : [other, fix]), say = [key, first ? 'first' : 'last', direct ? 'correct' : 'add'].join(' ');
        assert.deepEqual(Array.from(r.result.items, (x) => x.ok), [true, true], say + ' ' + JSON.stringify(r));
        const added = recordsOf(env, file).slice(before);
        assert.equal(added.length, 3, say);
        assert.deepEqual(Array.from(added.filter((x) => x.corrects_id), (x) => x.corrects_id), [old], say);
      }
    }
  }
});

test('a correction in a list is refused, and nothing saved, by a table that takes none @regression', () => {
  const env = start(), n = recordsOf(env, 'BLD-check_type.csv').length;
  const r = list(env, [{ request_id: 'r-fix-item-001', table: 'check_type', action: 'correct', corrects_id: 'cty-old', fields: { type_key: 'k', label: 'K', target: 'dog', effective_from: '2026-01-01' } }]);
  assert.equal(r.result.items[0].code, 'CORRECT_NOT_SUPPORTED');
  assert.equal(recordsOf(env, 'BLD-check_type.csv').length, n);
});

test('a correction with form answers is treated the same in a list as on its own, never saved without them @regression', () => {
  const env = start(), id = job(env, 'paw_check', { target: 'dog', site_scope: '', not_in_areas: '' });
  const old = okId(one(env, 'add', { check_type_id: id, subject_id: 'sub-test-a', happened_at: DAY }));
  const fields = { check_type_id: id, subject_id: 'sub-test-a', outcome: 'ok', happened_at: DAY, confirm_unusual: 'yes' }, values = { weight: '12.5' };
  const alone = save(env, req(env, { code: env.codes.owner, table: 'check_log', action: 'correct', corrects_id: old, fields: Object.assign({}, fields), values }));
  const r = list(env, [{ request_id: 'r-fix-item-001', table: 'check_log', action: 'correct', corrects_id: old, fields: Object.assign({}, fields), values }]);
  assert.equal(alone.ok, false, JSON.stringify(alone));
  assert.deepEqual([r.result.items[0].ok, r.result.items[0].code], [alone.ok, alone.code]);
  assert.equal(logRows(env).length, 1);
});

test('a staff-table correction in a list waits for approval and keeps its link, sent either way, first or last @regression', () => {
  for (const direct of [true, false]) {
    for (const first of [true, false]) {
      const env = standardEnv({ props: { TABLE_ON_staff: 'true', MODE_staff: 'direct' } }), spec = env.ctx.PROPOSED_TABLES.staff, say = (direct ? 'correct' : 'add') + (first ? ' first' : ' last');
      env.ctx.TABLES.staff = spec;
      env.addFile(spec.file, fx.headerOnly(spec.columns));
      const f = { person_id: 'per-test-1', role: 'Assistant', employment: 'part_time', started_on: '2026-09-01' };
      const queued = save(env, req(env, { code: env.codes.owner, table: 'staff', action: 'add', fields: Object.assign({}, f) }));
      env.email = 'owner@example.test';
      assert.equal(env.ctx.ui_decide(queued.result.pending_id, 'approve', '').ok, true);
      const old = recordsOf(env, spec.file)[0].id, fixed = Object.assign({}, f, { role: 'Manager' });
      const fix = direct ? { request_id: 'r-fix-item-001', table: 'staff', action: 'correct', corrects_id: old, reason: 'New role', fields: fixed }
        : { request_id: 'r-fix-item-001', table: 'staff', fields: Object.assign({ corrects_id: old }, fixed) };
      const other = { request_id: 'r-plain-item-1', table: 'staff', fields: Object.assign({}, f, { started_on: '2026-10-01' }) };
      const r = list(env, first ? [fix, other] : [other, fix]), got = Array.from(r.result.items).find((x) => x.request_id === 'r-fix-item-001');
      assert.equal(recordsOf(env, spec.file).length, 1, say + ': nothing is written before approval');
      if (!direct) { assert.equal(got.ok, false, say + ' is refused, never saved as a new row ' + JSON.stringify(got)); continue; }
      assert.equal(got.ok, true, say + ' ' + JSON.stringify(got));
      assert.equal(got.result.status, 'queued', say);
      assert.equal(recordsOf(env, 'BLD-_pending.csv').filter((x) => x.pending_id === got.result.pending_id)[0].corrects_id, old, say);
      assert.equal(env.ctx.ui_decide(got.result.pending_id, 'approve', '').ok, true);
      assert.equal(recordsOf(env, spec.file).filter((x) => x.role === 'Manager')[0].corrects_id, old, say);
    }
  }
});
