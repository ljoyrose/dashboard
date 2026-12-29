'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../cdhub/import-engine.js');
const S = require('../../cdhub/import-specs.json');

const find = new Proxy({}, { get: () => (id, name) => ({ hit: { id: id || name } }) });
const ROWS = {
  check_log: ['happened_at', { check_type_id: 'TEST-job', outcome: 'ok' }],
  area_reading: ['period_start', { area_id: 'TEST-room', min_c: '18', max_c: '21' }],
  readings: ['taken_at', { kind_id: 'TEST-kind', subject_id: 'TEST-one', value: '4' }],
  occupancy: ['moved_in', { subject_id: 'TEST-one', area_id: 'TEST-room' }],
  occupancy_out: ['moved_in', { subject_id: 'TEST-one', off_site_kind: 'temporary' }]
};
const row = (key, fields, existing) => {
  const h = E.headings(S.tables[key]);
  return E.check(S, key, h.join(',') + '\r\n' + h.map((c) => fields[c] || '').join(',') + '\r\n', { today: '2026-12-07', now: '2026-12-07T15:00:00Z', find, existing: existing || [] }).rows[0];
};

for (const [key, [day, fields]] of Object.entries(ROWS)) {
  test(`${key}: a row with no date is a problem that names the column, the same row with its date is ready, and line 1 of the template says it is needed @regression`, () => {
    assert.deepEqual([row(key, fields).state, row(key, fields).why], ['bad', 'needed: ' + day]);
    assert.equal(row(key, { ...fields, [day]: '17/11/2026' }).state, 'ready');
    assert.match(E.template(S, key).text.split('\r\n')[0], new RegExp('Needed: [^;]*' + day));
  });
}

test('a row on file with no date of its own still reads back as already on file', () => {
  assert.equal(row('occupancy', ROWS.occupancy[1], [{ id: 'TEST-stay', ...ROWS.occupancy[1], moved_in: '' }]).state, 'have');
});
