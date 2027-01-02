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

test('a kept photo whose reading is not loaded is counted as unread, unless a loaded correction or an ended link accounts for it', () => {
  assert.equal(P.unread(opts([L('l1', 'rdg-1', 'evidence', 'fil-1')])), 0);
  const gone = opts([L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-old', 'evidence', 'fil-2')]);
  assert.equal(P.items(gone).length, 1);
  assert.equal(P.unread(gone), 1);
  assert.equal(P.unread(opts([L('l2', 'rdg-old', 'evidence', 'fil-2', { to_date: '2026-11-29' })])), 0);
  assert.equal(P.unread(opts([L('l2', 'rdg-old', 'evidence_checked', 'fil-2')])), 0);
  assert.equal(P.unread(opts([L('l2', 'rdg-old', 'evidence', 'fil-9')])), 0);
  assert.equal(P.unread(opts([L('l2', 'rdg-old', 'evidence', 'fil-2')], READINGS.concat([{ id: 'rdg-3', corrects_id: 'rdg-old' }]))), 0);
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

// 17 Dec 2026 (P1, the owner's live H5): an amended reading's original row was removed by the correction, so its kept photo
// (an evidence link from the removed reading) vanished from Temperature photos. The photo now shows under the reading in
// force that corrects it, as not checked; once that reading has its own evidence link, the photo is listed once.
test('@regression a kept photo whose reading was removed by a correction shows under the reading in force, once', () => {
  const now = [{ id: 'rdg-new', area_id: 'area-1', period_start: '2026-11-30T00:00:00Z', min_c: '16.8', max_c: '19.3', corrects_id: 'rdg-gone' }];
  const it = P.items(opts([L('l1', 'rdg-gone', 'evidence', 'fil-1')], now));
  assert.equal(it.length, 1);
  assert.deepEqual([it[0].reading, it[0].via, it[0].state, it[0].min, it[0].max, it[0].drive], ['rdg-new', 'rdg-gone', 'unchecked', '16.8', '19.3', 'drvA']);
  const later = [{ id: 'rdg-2nd', area_id: 'area-1', period_start: '2026-11-30T00:00:00Z', min_c: '17.0', max_c: '19.0', corrects_id: 'rdg-new' }];   // rdg-new amended again and removed
  assert.equal(P.items(opts([L('l1', 'rdg-new', 'evidence', 'fil-1')], later))[0].reading, 'rdg-2nd');   // follows on to the reading in force
  assert.deepEqual(P.items(opts([L('l1', 'rdg-gone', 'evidence', 'fil-1')], later)), []);   // no row left says it corrected rdg-gone: nothing to show it under, nothing guessed
  const own = P.items(opts([L('l1', 'rdg-gone', 'evidence', 'fil-1'), L('l2', 'rdg-new', 'evidence', 'fil-1')], now));
  assert.deepEqual(own.map((x) => [x.reading, x.via || '']), [['rdg-new', '']]);   // its own link now: listed once, not twice
  const g = opts([L('l1', 'rdg-gone', 'evidence', 'fil-1'), L('l2', 'rdg-new', 'evidence', 'fil-1'), L('l3', 'rdg-new', 'evidence_checked', 'fil-1'), L('l4', 'rdg-new', 'inspector_view', 'fil-1')], now);
  assert.deepEqual(P.viewable(g), { 'rdg-new': 'drvA' });   // gates on the reading in force, with its own evidence link: an inspector may see it
});
