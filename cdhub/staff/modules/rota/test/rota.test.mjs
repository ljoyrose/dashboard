import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../../../rota-rules.js');
const M = require('../module.js');

const ME = 'sc-stf001', OTHER = 'sc-stf002';
const duties = [
  { id: 'd1', person_id: ME, shift_code: 'DAY', dow: '1', status: 'on' },
  { id: 'd2', person_id: ME, shift_code: 'OVERNIGHT', dow: '3', status: 'on' },
  { id: 'd3', person_id: OTHER, shift_code: 'DAY', dow: '2', status: 'on' },
  { id: 'd4', person_id: ME, shift_code: 'DAY', on_date: '2026-12-25', status: 'on' },
  { id: 'd5', person_id: ME, shift_code: 'OVERNIGHT', on_date: '2026-12-23', status: 'off' }
];

test('the week shows only this person: Day, Overnight (key holder), a one-day shift, and Off for a day-off row', () => {
  const w = M.week(R, ME, '2026-12-23', { rules: [], duties, leave: [] });
  assert.deepEqual(w.map((d) => d.text), ['Day', '', 'Off', '', 'Day', '', '']);
  assert.equal(w[0].date, '2026-12-21');
});

test('approved holiday shows as Holiday; a request does not change the day', () => {
  const leave = [{ id: 'l1', person_id: ME, leave_type: 'holiday', from_date: '2026-12-21', to_date: '2026-12-21', hours: '9', status: 'approved' },
    { id: 'l2', person_id: ME, leave_type: 'holiday', from_date: '2026-12-25', to_date: '2026-12-25', hours: '9', status: 'requested' }];
  const w = M.week(R, ME, '2026-12-21', { rules: [], duties, leave });
  assert.equal(w[0].text, 'Holiday');
  assert.equal(w[4].text, 'Day');
});

test('a request across 31 March is two requested holiday rows for this person, hours shared by days', () => {
  const rows = M.requestRows(R, ME, '2027-03-30', '2027-04-02', '32', []);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => [r.from_date, r.to_date, r.hours]), [['2027-03-30', '2027-03-31', '16'], ['2027-04-01', '2027-04-02', '16']]);
  assert.ok(rows.every((r) => r.person_id === ME && r.leave_type === 'holiday' && r.status === 'requested'));
});
