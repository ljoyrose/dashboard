// BLDAreaTempLine: today's temperature line for a room card (DOGCARD, 12 Nov 2026). Invented rows only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const N = req('../needs.js');
globalThis.self = { BLDNeeds: N };
const { lineFor, limitFor } = req('../area-temp-line.js');

const BANDS = [{ id: 'tb-1', min_temp: '10', max_temp: '26' }];
const T = [{ id: 'th-h5', name: 'H5', area_id: 'h' }, { id: 'th-h6', name: 'H6', area_id: 'h' }, { id: 'th-s', name: 'S1', area_id: 's' }];
const at = (h) => '2026-11-12T' + (h === 'am' ? '00' : '12') + ':00:00+00:00';

test('one thermometer: no label, "AM 12.0–15.0 ✓ · PM due" before noon', () => {
  const r = lineFor('s', [{ area_id: 's', period_start: at('am'), min_c: '12.0', max_c: '15.0' }], T, [], BANDS, '2026-11-12', { hour: 9, today: '2026-11-12' });
  assert.deepEqual(r.lines.map((l) => [l.label, l.text, l.ok]), [['', 'AM 12.0–15.0 ✓ · PM due', true]]);
  assert.deepEqual(r.limit, { lo: 10, hi: 26, source: 'tb-1' });
});

test('two thermometers: a line each, by name; outside uses the round\'s word; today\'s AM with no reading is still due after noon (owner 19 Dec 2026)', () => {
  const rd = [{ area_id: 'h', thermometer_id: 'th-h6', period_start: at('am'), min_c: '8.5', max_c: '15.0' }];
  const r = lineFor('h', rd, T, [], BANDS, '2026-11-12', { hour: 14, today: '2026-11-12' });
  assert.deepEqual(r.lines.map((l) => [l.label, l.text, l.ok]), [
    ['H5', 'AM due · PM due', true], ['H6', 'AM Outside 8.5–15.0 · PM due', false]]);
  assert.equal(r.lines[1].am.state, 'out');
});

test('room empty; a room with no thermometer has no line; before thermometer rows exist the room is one line', () => {
  const e = lineFor('s', [{ area_id: 's', period_start: at('pm'), room_empty: 'yes' }], T, [], BANDS, '2026-11-12', { hour: 15, today: '2026-11-12' });
  assert.equal(e.lines[0].pm.text, 'PM empty');
  assert.deepEqual(lineFor('field', [], T, [], BANDS, '2026-11-12', { hour: 9, today: '2026-11-12' }).lines, []);
  assert.equal(lineFor('x', [], [], [], BANDS, '2026-11-12', { hour: 9, today: '2026-11-12' }).lines.length, 1);
});

test('a linked old room\'s reading counts; the room\'s own reading wins', () => {
  const links = [{ from_area_id: 'old', to_area_id: 's', from_date: '2026-01-01', to_date: '2026-12-31' }];
  const rd = [{ area_id: 'old', period_start: at('am'), min_c: '11.0', max_c: '14.0' }];
  assert.equal(lineFor('s', rd, T, links, BANDS, '2026-11-12', { hour: 9, today: '2026-11-12' }).lines[0].am.text, 'AM 11.0–14.0 ✓');
  rd.push({ area_id: 's', period_start: at('am'), min_c: '12.0', max_c: '13.0' });
  assert.equal(lineFor('s', rd, T, links, BANDS, '2026-11-12', { hour: 9, today: '2026-11-12' }).lines[0].am.text, 'AM 12.0–13.0 ✓');
});

test('limit: by the youngest dog when rows have ages; unknown age says "by age"; the room\'s own rows first', () => {
  const aged = [{ id: 'p', age_from_days: '0', age_to_days: '28', min_temp: '26', max_temp: '28' }, { id: 'a', age_from_days: '29', min_temp: '10', max_temp: '26' }];
  assert.deepEqual(limitFor('s', aged, 10), { lo: 26, hi: 28, source: 'p' });
  assert.deepEqual(limitFor('s', aged, 400), { lo: 10, hi: 26, source: 'a' });
  assert.deepEqual(limitFor('s', aged), { lo: null, hi: null, source: 'by age' });
  assert.deepEqual(limitFor('s', BANDS.concat([{ id: 'own', area_id: 's', min_c: '15', max_c: '20' }])), { lo: 15, hi: 20, source: 'own' });
  assert.equal(limitFor('s', []), null);
});

test('limit: only rows in force on the day count; the later from_date wins (owner 12 Nov: every limit is a dated row)', () => {
  const dated = [{ id: 'old', min_temp: '10', max_temp: '20', to_date: '2026-11-11' }, { id: 'new', min_temp: '10', max_temp: '26', from_date: '2026-11-12' },
    { id: 'open', min_temp: '5', max_temp: '30' }];
  assert.equal(limitFor('s', dated, null, '2026-11-11').source, 'old');
  assert.equal(limitFor('s', dated, null, '2026-11-12').source, 'new');
  assert.equal(limitFor('s', dated.slice(0, 2), null, '2027-01-01').source, 'new');
  assert.equal(limitFor('s', [{ id: 'x', min_temp: '10', max_temp: '20', from_date: '2026-12-01' }], null, '2026-11-12'), null);
  const r = lineFor('s', [{ area_id: 's', period_start: at('am'), min_c: '12.0', max_c: '22.0' }], T, [], dated.slice(0, 2), '2026-11-12', { hour: 9, today: '2026-11-12' });
  assert.equal(r.lines[0].am.state, 'in');   // 22.0 is inside 10-26 in force on 12 Nov, though outside the old 10-20
});

test('19 Dec 2026 (owner): today, a slot with no reading is due at any hour; a past day with none is blank, never missed', () => {
  const T1 = [{ id: 't1', name: 'S', area_id: 's' }];
  for (const hour of [9, 14, 20]) {
    const r = lineFor('s', [], T1, [], BANDS, '2026-11-12', { hour, today: '2026-11-12' });
    assert.deepEqual([r.lines[0].am.state, r.lines[0].pm.state, r.lines[0].text], ['due', 'due', 'AM due · PM due']);
  }
  const past = lineFor('s', [], T1, [], BANDS, '2026-11-11', { today: '2026-11-12' });
  assert.deepEqual([past.lines[0].am.state, past.lines[0].pm.state], ['none', 'none']);
  assert.ok(!/missed|due/.test(past.lines[0].text), past.lines[0].text);
  const e = lineFor('s', [{ area_id: 's', period_start: '2026-11-12T00:00:00+00:00', room_empty: 'yes' }], T1, [], BANDS, '2026-11-12', { today: '2026-11-12' });
  assert.equal(e.lines[0].am.state, 'empty');
});
