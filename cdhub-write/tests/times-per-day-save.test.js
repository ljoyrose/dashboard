'use strict';
/** A job done N times a day: each part (time_given part:<code>) is its own row, so a second part inside the repeat window
 *  is saved; the same part again is still a repeat. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const NOW = Date.UTC(2026, 10, 25, 16, 0, 0);

function world() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: { type_key: 'job_twice', label: 'Job twice', target: 'none', effective_from: '2026-01-01' } }));
  assert.equal(t.ok, true, JSON.stringify(t));
  return { env, typeId: t.result.id };
}
const f = (typeId, part) => Object.assign({ check_type_id: typeId, outcome: 'ok', how_recorded: 'site_tap', happened_at: new Date(NOW).toISOString() }, part ? { time_given: 'part:' + part } : {});

test('two parts of a job done twice a day inside 30 minutes are two rows; the same part again is a repeat @regression', () => {
  const { env, typeId } = world();
  assert.equal(save(env, req(env, { table: 'check_log', fields: f(typeId, '1') })).ok, true);
  env.nowMs += 5 * 60000;
  const second = save(env, req(env, { table: 'check_log', fields: f(typeId, '2') }));
  assert.equal(second.ok, true, JSON.stringify(second));
  env.nowMs += 5 * 60000;
  const again = save(env, req(env, { table: 'check_log', fields: f(typeId, '2') }));
  assert.equal(again.code, 'DUPLICATE', JSON.stringify(again));
  assert.deepEqual(env.ctx.csvRecords_(env.text('BLD-check_log.csv')).records.map((r) => r.time_given).join(','), 'part:1,part:2');
  env.nowMs += 5 * 60000;
  assert.equal(save(env, req(env, { table: 'check_log', fields: f(typeId, '') })).ok, true, 'a row with no part is its own row too');
  env.nowMs += 5 * 60000;
  assert.equal(save(env, req(env, { table: 'check_log', fields: f(typeId, '') })).code, 'DUPLICATE');
});

test('two appliances, or two medicines, the same job, outcome and minute are two rows; the same one again is a repeat @regression', () => {
  [['item', 'item_id', 'itm-a', 'itm-b', {}], ['none', 'item', 'Pretend one', 'Pretend two', { asks_item: 'yes', item_label: 'Pretend' }]].forEach(([target, k, a, b, more]) => {
    const { env } = world();
    env.addFile('BLD-items.csv', 'id,tenant_id,name,kind_key\r\nitm-a,' + fx.TENANT + ',A,pat\r\nitm-b,' + fx.TENANT + ',B,pat\r\n');
    const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: Object.assign({ type_key: 'job_thing', label: 'Job thing', target, effective_from: '2026-01-01' }, more) }));
    assert.equal(t.ok, true, JSON.stringify(t));
    const put = (v) => save(env, req(env, { table: 'check_log', fields: Object.assign(f(t.result.id), { [k]: v }) }));
    assert.equal(put(a).ok, true, k);
    const other = put(b); assert.equal(other.ok, true, JSON.stringify(other));
    env.nowMs += 60000;
    assert.equal(put(b).code, 'DUPLICATE');
    assert.equal(env.ctx.csvRecords_(env.text('BLD-check_log.csv')).records.map((r) => r[k]).join(','), a + ',' + b);
  });
});
