'use strict';
// 14 Nov 2026: one readings record (the owner READINGS = B). Item test steps (PAT) are readings rows. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const R_H = ['id', 'tenant_id', 'kind_id', 'area_id', 'item_id', 'subject_id', 'check_log_id', 'value_min', 'value_max', 'value',
  'unit_id', 'precision_dp', 'period_start', 'taken_at', 'taken_by', 'source', 'how_entered', 'read_method', 'samples',
  'device_label', 'area_empty', 'limit_id', 'in_range', 'corrects_id', 'note', 'mitigation_note', 'sign_in_id',
  'import_batch_id', 'camera_value_changed', 'reset_after_reading', 'set_by', 'created_at', 'updated_at'];
const NOW = Date.UTC(2026, 10, 14, 10, 0, 0);

function env0(props) {
  const env = standardEnv({ nowMs: NOW, props: Object.assign({ TABLE_ON_readings: 'true' }, props || {}) });
  const t = env.props.TENANT_ID;
  env.addFile('BLD-readings.csv', fx.headerOnly(R_H));
  env.addFile('BLD-reading_kinds.csv', `id,tenant_id,kind_key,label,unit_id,value_shape,precision_dp,source,set_by,set_on\r\nrk-earth,${t},earth_bond,Earth bond,ohm,single,2,test,,\r\nrk-ins,${t},insulation,Insulation,megohm,single,1,test,,\r\n`);
  env.addFile('BLD-reading_limits.csv', `id,tenant_id,kind_id,scope_table,scope_id,low,high,label,from_date,to_date,source,set_by,set_on\r\nrl-earth,${t},rk-earth,,,,0.1,,2025-01-01,,test,,\r\nrl-ins,${t},rk-ins,,,1,,,2025-01-01,,test,,\r\nrl-old,${t},rk-earth,,,,0.5,,2020-01-01,2024-12-31,test,,\r\n`);
  env.addFile('BLD-items.csv', `id,tenant_id,item_no,name\r\nitm-1,${t},01,Kettle\r\nitm-2,${t},02,Lamp\r\n`);
  env.addFile('BLD-check_log.csv', `id,tenant_id,check_type_id,item_id\r\nclg-1,${t},ct-pat,itm-1\r\n`);
  return env;
}
const add = (env, fields, code) => save(env, req(env, { code: code || env.codes.staff, table: 'readings', fields }));
const recs = (env) => { const f = env.file('BLD-readings.csv')[0];
  const [h, ...rows] = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === '')); return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || '']))); };
const step = (extra) => Object.assign({ kind_id: 'rk-earth', item_id: 'itm-1', check_log_id: 'clg-1', value: '0.05', limit_id: 'rl-earth', taken_at: '2026-11-14T09:30:00+00:00', how_entered: 'typed', source: 'staff' }, extra || {});

test('readings: off until its switch; a PAT step saves with the kind\'s unit, UTC time and in_range worked out here', () => {
  assert.equal(add(env0({ TABLE_ON_readings: '' }), step()).ok, false);
  const env = env0();
  const r = add(env, step({ in_range: 'false' }));   // the page's in_range is ignored
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = recs(env)[0];
  assert.equal(row.unit_id, 'ohm');
  assert.equal(row.in_range, 'true');
  assert.equal(row.taken_at, '2026-11-14T09:30:00Z');
  assert.match(row.created_at, /Z$/);
  assert.equal(row.item_id, 'itm-1');
});

test('readings: out of limit is saved (evidence), never refused; one-sided limits; a resend is a DUPLICATE', () => {
  const env = env0();
  const hi = add(env, step({ value: '0.4' }));
  assert.equal(hi.ok, true, JSON.stringify(hi));
  assert.equal(recs(env)[0].in_range, 'false');
  assert.equal(add(env, step({ kind_id: 'rk-ins', value: '0.5', limit_id: 'rl-ins' })).ok, true);
  assert.equal(recs(env)[1].in_range, 'false');
  assert.equal(add(env, step({ value: '0.4' })).code, 'DUPLICATE');
});

test('readings: wrong unit, wrong limit kind, limit not in force, test on another item, not a number: refused', () => {
  const env = env0();
  assert.equal(add(env, step({ unit_id: 'megohm' })).code, 'INVALID');
  assert.equal(add(env, step({ limit_id: 'rl-ins' })).code, 'INVALID');
  assert.equal(add(env, step({ limit_id: 'rl-old' })).code, 'INVALID');
  assert.equal(add(env, step({ item_id: 'itm-2' })).code, 'INVALID');
  assert.equal(add(env, step({ value: '1,2' })).code, 'INVALID');
  assert.equal(add(env, step({ value: '' })).code, 'INVALID');
  assert.equal(recs(env).length, 0);
});

// 1.5.71 (overseer; live: 0 readings saves in 7 days): the warm-up no longer keeps the check_log_item set ahead (built
// from the whole check log, stale after every check save). A reading still checks its test is on the same item.
test('after the warm-up a reading still checks its linked test: same item saves, another item is refused', () => {
  const env = env0();
  assert.ok(!env.ctx.warmLookups_().some((lk) => lk.name === 'check_log_item'));
  env.ctx.adminSaveWarmup();
  assert.equal(add(env, step({ item_id: 'itm-2' })).code, 'INVALID');
  const ok = add(env, step());
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(recs(env).length, 1);
});

// TAIL FIRST (1.5.72, overseer): an equipment test's value names the test saved a moment before. Its check_log row is
// looked for in the check log's last rows first; the full log is read only when it is not there. Invented rows only.
function envSheet(nOld) {
  const env = env0();
  const t = env.props.TENANT_ID;
  const f = env.file('BLD-check_log.csv')[0];
  env.drive.splice(env.drive.indexOf(f), 1);   // the log as a sheet, as on live
  const rows = [['id', 'tenant_id', 'check_type_id', 'item_id']];
  for (let i = 0; i < nOld; i++) rows.push(['clg-old' + i, t, 'ct-pat', i === 0 ? 'itm-2' : 'itm-1']);
  rows.push(['clg-1', t, 'ct-pat', 'itm-1']);   // the test just saved: the last row
  env.addSheet('BLD-check_log.csv', rows);
  const full = { n: 0 }, read = env.ctx.store_read_;
  env.ctx.store_read_ = (title, m) => { if (title === 'BLD-check_log.csv') full.n++; return read(title, m); };
  return { env, full };
}
test('a value linked to the test just saved finds it in the last rows: no full read of the check log @regression', () => {
  const { env, full } = envSheet(400);
  const r = add(env, step());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(full.n, 0, 'the whole check log was not read');
});
test('a value on an old test (beyond the last rows) falls back to the full log and saves; another item is still refused', () => {
  const { env, full } = envSheet(400);
  const ok = add(env, step({ check_log_id: 'clg-old5' }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.ok(full.n >= 1, 'read in full');
  const wrong = add(env, step({ check_log_id: 'clg-old0' }));   // clg-old0 is a test on itm-2
  assert.equal(wrong.code, 'INVALID'); assert.match(wrong.fields.check_log_id, /different item/);
});
test('a value naming a test that does not exist is refused, as before', () => {
  const { env } = envSheet(10);
  const r = add(env, step({ check_log_id: 'clg-nothere' }));
  assert.equal(r.code, 'INVALID', JSON.stringify(r));
  assert.equal(recs(env).length, 0);
});
test('a list of two values, one on the test just saved and one on an old test, saves both: the last-rows answer is not shared', () => {
  const { env } = envSheet(400);
  const r = env.ctx.sinkHandle_({ v: 1, request_id: 'many-rdg-0001', code: env.codes.staff, action: 'add_many', items: [
    { request_id: 'many-rdg-0001-a', table: 'readings', fields: step() },
    { request_id: 'many-rdg-0001-b', table: 'readings', fields: step({ check_log_id: 'clg-old5', kind_id: 'rk-ins', limit_id: 'rl-ins', value: '5' }) }] });
  assert.ok(r.items.every((x) => x.ok), JSON.stringify(r.items));
  assert.equal(recs(env).length, 2);
});
test('callers with no fields (edits, the warm-up) still get the full set from the whole log', () => {
  const { env } = envSheet(400);
  const s = env.ctx.store_lookups_({ lookups: env.ctx.TABLES.readings.lookups.filter((lk) => lk.name === 'check_log_item') }, env.props.TENANT_ID).check_log_item;
  assert.equal(s['clg-old5'], 'itm-1'); assert.equal(s['clg-1'], 'itm-1'); assert.equal(Object.keys(s).length, 401);
});
