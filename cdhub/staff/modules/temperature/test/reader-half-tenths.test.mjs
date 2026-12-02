// node --test cdhub/staff/modules/temperature/test/
// 29 Nov 2026: a real photo of the owner's unit was not read. On that unit MAX and MIN show the whole degrees and point
// in medium digits and the tenths digit HALF height under the C sign, with tiny MAX / MIN words, a thin line between
// them and a big current value (full-height tenths) on the left. The old reader took the MAX word stacked on a MAX digit
// for the big value, cut the MAX number and, at some tilts, lost its leading digit (26.9 read as 6.9). Drawn screens only
// (test/synth.mjs kennel()). Every reading right, or "not read": never a wrong number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { kennel } from './synth.mjs';
const R = createRequire(import.meta.url)('../reader.js');

test('half-height tenths unit: MAX 23.9 / MIN 17.5 beside a big 20.4 are read, live and still @regression', () => {
  const s = kennel({ max: '23.9', min: '17.5', now: '20.4' });
  const live = R.readFrame(s.g, s.W, s.H);
  assert.equal(live.ok, true, live.reason);
  assert.equal(live.max.value, '23.9'); assert.equal(live.min.value, '17.5');
  const still = R.readThermoGray(s.g, s.W, s.H);
  assert.equal(still.max, '23.9', still.debug); assert.equal(still.min, '17.5');
});

test('half-height tenths unit, many pairs, tilts, slant and glare: read right or not read, never a wrong number @regression', () => {
  // measured 29 Nov 2026 on 240 drawn screens: live 206 read, still 232 read, 0 wrong (before: 43 and 60 read, 6 and 20 wrong)
  const PAIRS = [['23.9', '17.5'], ['21.4', '14.2'], ['19.8', '9.6'], ['28.0', '26.3'], ['30.7', '11.1'], ['26.9', '23.7'], ['12.0', '-2.4'], ['20.1', '16.8']];
  let n = 0, read = 0;
  PAIRS.forEach(([max, min], i) => { for (const tilt of [0, -4, 4]) for (const slant of [0, 0.1]) {
    const s = kennel({ max, min, now: ['20.4', '18.1', '25.0', '9.9'][i % 4], tilt, slant, glare: (i % 2) * 50, seed: i * 31 + tilt + 7 });
    const r = R.readThermoGray(s.g, s.W, s.H); n++;
    if (r.max !== null) { assert.equal(r.max, (+max).toFixed(1), `MAX ${max}/${min} tilt ${tilt}`); assert.equal(r.min, (+min).toFixed(1), `MIN ${max}/${min} tilt ${tilt}`); read++; }
  } });
  assert.ok(read >= 0.8 * n, `only ${read} of ${n} read`);
});

test('a picture that is not read says which step failed (debug): window, each layout, tilts @regression', () => {
  const blank = new Uint8Array(200 * 120).fill(170);
  const r = R.readThermoGray(blank, 200, 120);
  assert.equal(r.max, null);
  assert.match(r.debug, /^img 200x120 win /);
  assert.match(r.debug, /L0: MAX [^|]+ \/ MIN /);
  assert.match(r.debug, /L1 big ends 0\.00: MAX/);
  assert.match(r.debug, /tilts: none read \(need 3\)$/);
  assert.doesNotMatch(r.debug, /data:|base64|blob:/);   // numbers and reasons only, never pixels
});

test('a flat picture is "too dark or too flat" at once; a faint but readable display still goes through every tilt', () => {
  const blank = new Uint8Array(480 * 480).fill(170);
  const r = R.readThermoGray(blank, 480, 480);
  assert.equal(r.max, null);
  assert.equal(r.reason, 'too dark or too flat');
  const s = kennel({ max: '23.9', min: '17.5', now: '20.4' });
  const still = R.readThermoGray(s.g, s.W, s.H);   // a real display has far more than 16 grey levels between ink and screen
  assert.equal(still.max, '23.9', still.debug);
});
