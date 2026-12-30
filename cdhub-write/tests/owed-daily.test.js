const { test } = require('node:test');
const assert = require('node:assert/strict');
const Due = require('../records/due.js');

const T = [
  { id: 't1', type_key: 'room_strip', every_days: '', effective_from: '2026-01-01' },
  { id: 't2', type_key: 'room_strip', every_days: '1', effective_from: '2026-02-01' }
];

test('a blank interval is not daily; the row in force that day decides', () => {
  assert.equal(Due.owedDaily(T, [], '2026-01-20'), false);
  assert.equal(Due.owedDaily(T, [], '2026-02-01'), true);
  assert.equal(Due.owedDaily({ type_key: 'x', every_days: '7' }, [], '2026-02-01'), false);
  assert.equal(Due.everyOn(T, [], '2026-01-20'), null);
});

test('a setting in force that day wins; a blank setting keeps the job its own', () => {
  const S = [
    { type_key: 'room_strip', every_days: '3', from_date: '2026-02-10', to_date: '2026-02-20' },
    { type_key: 'room_strip', every_days: '', from_date: '2026-02-25' }
  ];
  assert.equal(Due.everyOn(T, S, '2026-02-09'), 1);
  assert.equal(Due.everyOn(T, S, '2026-02-15'), 3);
  assert.equal(Due.owedDaily(T, S, '2026-02-15'), false);
  assert.equal(Due.everyOn(T, S, '2026-02-21'), 1);
  assert.equal(Due.everyOn(T, S, '2026-02-26'), 1);
});

test('both copies of the due helper are the same file', () => {
  const fs = require('node:fs'), path = require('node:path');
  assert.equal(fs.readFileSync(path.join(__dirname, '../records/due.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../../cdhub/staff/lib/due.js'), 'utf8'));
});
