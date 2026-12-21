// node --test tests/photo-review/  (npm run test:unit)
// Compliance > Temperature photos, one screen per round (20 Dec 2026): which cards need a look, and their order.
const test = require('node:test');
const assert = require('node:assert');
const V = require('../../cdhub/temp-photos.js');

const places = [{ area: 'a1', areaName: 'Room 1', thermos: [] }, { area: 'a2', areaName: 'Room 2', thermos: [{ id: 't1', name: 'End 1' }, { id: 't2', name: 'End 2' }] }];
const rd = (id, area, ps, min, max, th, extra) => Object.assign({ id, area_id: area, period_start: ps, taken_at: ps, min_c: min, max_c: max, thermometer_id: th || '' }, extra || {});
const item = (reading, state) => ({ reading, file: 'f-' + reading, drive: 'd-' + reading, state: state || 'unchecked', at: '' });

test('@regression one card per thermometer in round order; flagged cards first', () => {
  const readings = [rd('r1', 'a1', '2026-12-19T00:00:00Z', '18.0', '22.0'), rd('r2', 'a2', '2026-12-19T00:00:00Z', '18.0', '22.0', 't1'), rd('r3', 'a2', '2026-12-19T00:00:00Z', '', '', 't2')];
  const v = V.build({ items: [item('r1'), item('r2'), item('r3')], readings, places, day: '2026-12-19', half: 'am' });
  assert.deepStrictEqual(v.cards.map((c) => c.key), ['a2|t2', 'a1|', 'a2|t1']);
  assert.strictEqual(v.cards[0].noReading, true);
  assert.strictEqual(v.counts.todo, 3);
});

test('@regression same Max and Min as the last round is flagged (was CLR pressed?); the PM round looks back to AM, AM to the day before PM', () => {
  const readings = [rd('p0', 'a1', '2026-12-18T12:00:00Z', '18.0', '22.0'), rd('r1', 'a1', '2026-12-19T00:00:00Z', '18.0', '22.0'), rd('r2', 'a1', '2026-12-19T12:00:00Z', '18.5', '22.0')];
  const am = V.build({ items: [item('r1')], readings, places: places.slice(0, 1), day: '2026-12-19', half: 'am' });
  assert.strictEqual(am.cards[0].same, true);
  const pm = V.build({ items: [item('r2')], readings, places: places.slice(0, 1), day: '2026-12-19', half: 'pm' });
  assert.strictEqual(pm.cards[0].same, false);
});

test('out of the room range, no photo, and a corrected reading replaced by its correction', () => {
  const readings = [rd('r1', 'a1', '2026-12-19T00:00:00Z', '18.0', '26.0'), rd('r1b', 'a1', '2026-12-19T00:00:00Z', '18.0', '25.5', '', { corrects_id: 'r1', taken_at: '2026-12-19T10:00:00Z' })];
  const v = V.build({ items: [], readings, places: places.slice(0, 1), day: '2026-12-19', half: 'am', band: () => ({ min: 15, max: 24 }) });
  assert.strictEqual(v.cards[0].reading.id, 'r1b');
  assert.strictEqual(v.cards[0].high, true);
  assert.strictEqual(v.cards[0].noPhoto, true);
  assert.strictEqual(v.counts.out, 1);
});

test('the screen opens on the newest round with a photo still to check', () => {
  assert.deepStrictEqual(V.start([{ state: 'checked', at: '2026-12-19T12:00:00Z' }, { state: 'unchecked', at: '2026-12-18T12:00:00+00:00' }], '2026-12-20', 9), { day: '2026-12-18', half: 'pm' });
  assert.deepStrictEqual(V.start([], '2026-12-20', 14), { day: '2026-12-20', half: 'pm' });
});

test('@regression a second photo of one reading, or a photo of a reading that is not the card\'s, gets a card of its own', () => {
  const readings = [rd('r1', 'a1', '2026-12-19T00:00:00Z', '18.0', '22.0', '', { taken_at: '2026-12-19T09:00:00Z' }), rd('r0', 'a1', '2026-12-19T00:00:00Z', '18.1', '22.1', 'tx', { taken_at: '2026-12-19T08:00:00Z' })];
  const two = Object.assign(item('r1'), { file: 'f-r1b', drive: 'd-r1b' });
  const v = V.build({ items: [item('r1'), two, item('r0')], readings, places: places.slice(0, 1), day: '2026-12-19', half: 'am' });
  const shown = v.cards.filter((c) => c.item).map((c) => c.item.reading + '|' + c.item.file).sort();
  assert.deepStrictEqual(shown, ['r0|f-r0', 'r1|f-r1', 'r1|f-r1b']);
  assert.strictEqual(v.counts.photos, 3);
});
