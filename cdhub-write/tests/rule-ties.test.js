'use strict';
/**
 * Two rows of one setting from the same date (owner 4 Dec 2026: a same-day correction). Every reader takes the LATER row
 * (rows are appended, so later in the file = saved later). Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../records/due.js');
const Staff = require('../../cdhub/staff/lib/due.js');
const Items = require('../../cdhub/items-view.js');

const rows = [
  { rule_key: 'job.times_per_day.feeding', value: '2', effective_from: '2026-12-04' },
  { rule_key: 'job.times_per_day.feeding', value: '3', effective_from: '2026-12-04' }
];
test('rule readers: two rows from the same day, the later one wins (due.js and the staff copy) @regression', () => {
  assert.equal(D.ruleValue(rows, 'job.times_per_day.feeding', '2026-12-04'), '3');
  assert.equal(Staff.ruleValue(rows, 'job.times_per_day.feeding', '2026-12-04'), '3');
  assert.equal(D.ruleValue(rows, 'job.times_per_day.feeding', '2026-12-03'), '', 'not in force the day before');
  const older = [{ rule_key: 'k.x', value: 'a', effective_from: '2026-12-05' }, { rule_key: 'k.x', value: 'b', effective_from: '2026-12-01' }];
  assert.equal(D.ruleValue(older, 'k.x', '2026-12-06'), 'a', 'a newer date still wins over a later row with an older date');
});
test('rule readers: Items due soon follows the later same-day row', () => {
  const T = {
    'BLD-items.csv': [{ id: 'itm-1', item_no: '1', name: 'Pretend', kind_key: 'k', expires_on: '2026-12-20', created_at: '2026-01-01T00:00:00Z' }],
    'BLD-check_type.csv': [], 'BLD-check_log.csv': [], 'BLD-requirement.csv': [],
    'BLD-breeding_rule.csv': [{ rule_key: 'items.due_soon_days', value: '30', effective_from: '2026-12-04' }, { rule_key: 'items.due_soon_days', value: '5', effective_from: '2026-12-04' }]
  };
  const it = Items.current(T)[0];
  assert.equal(Items.status(T, it, '2026-12-04').expiry, 'ok', 'expiry in 16 days: outside the later 5-day window');
});
