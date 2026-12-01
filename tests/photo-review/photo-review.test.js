// node --test tests/photo-review/  (npm run test:unit)
// The two gates before an inspector sees a kept temperature photo (the owner, 30 Nov 2026): the reading confirmed as
// matching the photo, then the owner's approval. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../cdhub/photo-review.js');

const DAY = '2026-11-30';
const READINGS = [
  { id: 'rdg-1', area_id: 'area-1', period_start: '2026-11-29T00:00:00Z', min_c: '17.5', max_c: '23.9', taken_by: 'Staff A' },
  { id: 'rdg-2', area_id: 'area-2', period_start: '2026-11-30T00:00:00Z', min_c: '12.0', max_c: '15.0' },
];
const FILES = [{ id: 'fil-1', drive_file_id: 'drvA' }, { id: 'fil-2', drive_file_id: 'drvB' }];
const L = (id, from, role, to, extra) => Object.assign({ id, from_table: 'area_reading', from_id: from, role, to_table: 'files', to_id: to, from_date: '2026-11-29', to_date: '' }, extra || {});
const opts = (links, readings) => ({ links, files: FILES, readings: readings || READINGS, day: DAY });

test('a kept photo with no gates is listed as not checked and never viewable @regression', () => {
  const o = opts([L('l1', 'rdg-1', 'evidence', 'fil-1')]);
  const it = P.items(o);
  assert.equal(it.length, 1); assert.equal(it[0].state, 'unchecked'); assert.equal(it[0].drive, 'drvA');
  assert.deepEqual(P.viewable(o), {});
});

test('checked but not approved: not viewable; approved without the check: not viewable either @regression', () => {
  const checkedOnly = opts([L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-1', 'evidence_checked', 'fil-1', { set_by: 'Owner' })]);
  assert.equal(P.items(checkedOnly)[0].state, 'checked'); assert.deepEqual(P.viewable(checkedOnly), {});
  const shownOnly = opts([L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l3', 'rdg-1', 'inspector_view', 'fil-1')]);
  assert.equal(P.items(shownOnly)[0].state, 'unchecked'); assert.deepEqual(P.viewable(shownOnly), {});
});

test('both gates open: viewable; Withdraw (to_date today) takes it away at once @regression', () => {
  const both = [L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-1', 'evidence_checked', 'fil-1'), L('l3', 'rdg-1', 'inspector_view', 'fil-1', { set_by: 'Owner' })];
  assert.deepEqual(P.viewable(opts(both)), { 'rdg-1': 'drvA' });
  assert.equal(P.items(opts(both))[0].shown.by, 'Owner');
  const withdrawn = both.map((l) => (l.id === 'l3' ? Object.assign({}, l, { to_date: DAY }) : l));
  assert.deepEqual(P.viewable(opts(withdrawn)), {});
  assert.equal(P.items(opts(withdrawn))[0].state, 'checked');
});

test('an amended reading drops its gates: the old reading is never viewable, the amendment is checked afresh @regression', () => {
  const links = [L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-1', 'evidence_checked', 'fil-1'), L('l3', 'rdg-1', 'inspector_view', 'fil-1')];
  const readings = READINGS.concat([{ id: 'rdg-9', area_id: 'area-1', corrects_id: 'rdg-1', period_start: '2026-11-29T00:00:00Z', min_c: '17.5', max_c: '23.8' }]);
  const o = opts(links, readings);
  assert.equal(P.items(o)[0].state, 'amended'); assert.deepEqual(P.viewable(o), {});
  const o2 = opts(links.concat([L('l4', 'rdg-9', 'evidence', 'fil-1'), L('l5', 'rdg-9', 'evidence_checked', 'fil-1')]), readings);
  assert.equal(P.items(o2).find((x) => x.reading === 'rdg-9').state, 'checked');
});

test('gates for another photo or another reading do not count; an ended evidence link hides the photo', () => {
  const o = opts([L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-1', 'evidence_checked', 'fil-2'), L('l3', 'rdg-2', 'inspector_view', 'fil-1')]);
  assert.equal(P.items(o)[0].state, 'unchecked');
  assert.equal(P.items(opts([L('l1', 'rdg-1', 'evidence', 'fil-1', { to_date: '2026-11-29' })])).length, 0);
});

test('set up only when both gate kinds have rule rows in force', () => {
  const row = (k, from) => ({ rule_key: k, value: 'x', effective_from: from || '2026-11-01' });
  assert.equal(P.setUp([], DAY).ready, false);
  assert.equal(P.setUp([row('link_kind.evidence_checked')], DAY).ready, false);
  assert.equal(P.setUp([row('link_kind.evidence_checked'), row('link_kind.inspector_view')], DAY).ready, true);
  assert.equal(P.setUp([row('link_kind.evidence_checked'), row('link_kind.inspector_view', '2026-12-01')], DAY).ready, false);
});
