'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 11, 29, 10, 0, 0);
const FILE = 'BLD-breeding_rule.csv';

function envWith(rows) {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_breeding_rule: 'true' } });
  const lines = rows.map((r, i) => fx.BREEDING_RULE_HEADER.map((c) => {
    const v = c === 'id' ? 'brl-t' + i : c === 'tenant_id' ? (r.tenant_id === undefined ? fx.TENANT : r.tenant_id) : (r[c] || '');
    return v;
  }).join(','));
  env.addFile(FILE, fx.headerOnly(fx.BREEDING_RULE_HEADER) + lines.map((l) => l + '\r\n').join(''));
  return env;
}

const OPEN = 'occupancy_plans.confirm_on_day.temporary';

test('settings registry: every entry is whole and its default is allowed @regression', () => {
  const env = envWith([]);
  const reg = env.ctx.SETTING_KEYS_;
  assert.ok(Array.isArray(reg) && reg.length > 0);
  const seen = {};
  reg.forEach((k) => {
    assert.ok(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/.test(k.key), k.key);
    assert.ok(!seen[k.key], 'once: ' + k.key); seen[k.key] = 1;
    assert.equal(k.key.split('.')[0], k.record_type, k.key);
    assert.ok(['enum', 'bool', 'number', 'text'].indexOf(k.value_type) >= 0, k.key);
    assert.equal(typeof k.is_locked, 'boolean', k.key);
    assert.ok(Array.isArray(k.who_may_change), k.key);
    if (k.is_locked) assert.equal(k.who_may_change.length, 0, k.key);
    if (k.allowed) assert.ok(k.allowed.indexOf(k['default']) >= 0, k.key);
  });
});

test('settings registry: the locked keys are listed and locked @regression', () => {
  const env = envWith([]);
  const by = {};
  env.ctx.SETTING_KEYS_.forEach((k) => { by[k.key] = k; });
  ['save.owner_direct', 'record.delete_on_correct', 'record.future_dated_facts', 'record.who_saved_stamp',
    'visibility.inspector_guest', 'retention.legal_floor', 'licence.labels',
    'occupancy_plans.confirm_on_day.sold', 'occupancy_plans.confirm_on_day.deceased', 'occupancy_plans.confirm_on_day.collected'
  ].forEach((key) => { assert.ok(by[key], key); assert.equal(by[key].is_locked, true, key); });
  assert.equal(by[OPEN].is_locked, false);
  assert.equal(by['record.delete_on_correct']['default'], 'no');
  assert.equal(by['record.future_dated_facts']['default'], 'no');
  assert.equal(by['save.owner_direct']['default'], 'yes');
});

test('setting_: no row gives the default @regression', () => {
  const env = envWith([]);
  assert.equal(env.ctx.setting_(OPEN, '2026-12-29'), 'yes');
});

test('setting_: no settings file gives the default', () => {
  const env = standardEnv({ nowMs: NOW });
  assert.equal(env.ctx.setting_(OPEN, '2026-12-29'), 'yes');
});

test('setting_: a dated row is in force from its date, newest in force wins @regression', () => {
  const env = envWith([
    { rule_key: OPEN, value: 'no', effective_from: '2026-12-10' },
    { rule_key: OPEN, value: 'yes', effective_from: '2026-12-20', to_date: '2026-12-25' }
  ]);
  const s = env.ctx.setting_;
  assert.equal(s(OPEN, '2026-12-09'), 'yes');
  assert.equal(s(OPEN, '2026-12-10'), 'no');
  assert.equal(s(OPEN, '2026-12-22'), 'yes');
  assert.equal(s(OPEN, '2026-12-26'), 'no');
});

test('setting_: same-day rows, the later one wins', () => {
  const env = envWith([
    { rule_key: OPEN, value: 'no', effective_from: '2026-12-10' },
    { rule_key: OPEN, value: 'yes', effective_from: '2026-12-10' }
  ]);
  assert.equal(env.ctx.setting_(OPEN, '2026-12-11'), 'yes');
});

test('setting_: day left out uses today (pinned clock)', () => {
  const env = envWith([{ rule_key: OPEN, value: 'no', effective_from: '2026-12-29' }]);
  assert.equal(env.ctx.setting_(OPEN), 'no');
  const later = envWith([{ rule_key: OPEN, value: 'no', effective_from: '2026-12-30' }]);
  assert.equal(later.ctx.setting_(OPEN), 'yes');
});

test('setting_: a value outside the allowed list or another tenant is ignored', () => {
  const env = envWith([
    { rule_key: OPEN, value: 'no', effective_from: '2026-12-01' },
    { rule_key: OPEN, value: 'maybe', effective_from: '2026-12-05' },
    { rule_key: OPEN, value: 'yes', effective_from: '2026-12-06', tenant_id: 'ten-other' }
  ]);
  assert.equal(env.ctx.setting_(OPEN, '2026-12-29'), 'no');
});

test('setting_: a locked key ignores every row @regression', () => {
  const env = envWith([
    { rule_key: 'record.delete_on_correct', value: 'yes', effective_from: '2026-01-01' },
    { rule_key: 'save.owner_direct', value: 'no', effective_from: '2026-01-01' },
    { rule_key: 'occupancy_plans.confirm_on_day.sold', value: 'no', effective_from: '2026-01-01' }
  ]);
  const s = env.ctx.setting_;
  assert.equal(s('record.delete_on_correct', '2026-12-29'), 'no');
  assert.equal(s('save.owner_direct', '2026-12-29'), 'yes');
  assert.equal(s('occupancy_plans.confirm_on_day.sold', '2026-12-29'), 'yes');
});

test('setting_: a key not in the registry gives null', () => {
  const env = envWith([{ rule_key: 'nope.unknown', value: 'x', effective_from: '2026-01-01' }]);
  assert.equal(env.ctx.setting_('nope.unknown', '2026-12-29'), null);
});
