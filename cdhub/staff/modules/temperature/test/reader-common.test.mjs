// node --test cdhub/staff/modules/temperature/test/
// The common black-framed min/max unit (29 Nov 2026: the owner's thermometer could not be read): big current value on
// the left, MAX small top right, MIN small bottom right, decimal points, a range label above the screen. Drawn screens
// only (test/synth.mjs common()), no photo. Every reading right, or "not read": never a wrong number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { common } from './synth.mjs';
const R = createRequire(import.meta.url)('../reader.js');

const PAIRS = [['23.9', '17.5'], ['21.4', '14.2'], ['19.8', '9.6'], ['28.0', '26.3'], ['30.7', '11.1'], ['24.6', '18.3'], ['12.0', '-2.4'], ['26.9', '23.7']];

test('the owner\'s layout: MAX 23.9 and MIN 17.5 are read; the big 20.2 and the -50~70 range label are not @regression', async () => {
  const s = common({ max: '23.9', min: '17.5', now: '20.2' });
  const live = R.readFrame(s.g, s.W, s.H);
  assert.equal(live.ok, true, live.reason);
  assert.equal(live.max.value, '23.9'); assert.equal(live.min.value, '17.5');
  const still = await R.readThermo({ gray: s.g, width: s.W, height: s.H });
  assert.equal(still.max, '23.9'); assert.equal(still.min, '17.5');
  assert.ok(still.confidence > 0 && still.confidence <= 1, 'confidence ' + still.confidence);
});

test('this layout, many pairs: each read right or not read, never a wrong number; most are read @regression', () => {
  let read = 0;
  PAIRS.forEach(([max, min], i) => {
    const s = common({ max, min, now: ['20.2', '18.1', '25.0', '9.9'][i % 4], seed: i + 3, slant: [0, 0.08, 0.15][i % 3] });
    const r = R.readFrame(s.g, s.W, s.H);
    if (r.max.ok) assert.equal(r.max.value, (+max).toFixed(1), `MAX of ${max}/${min}`);
    if (r.min.ok) assert.equal(r.min.value, (+min).toFixed(1), `MIN of ${max}/${min}`);
    if (r.ok) read++;
  });
  assert.ok(read >= 6, `only ${read} of ${PAIRS.length} read`);
});

test('glare and tilt: a still picture turned up to 8 degrees with a bright patch is read, or not read, never wrong', () => {
  let read = 0;
  [[-8, 0], [-4, 60], [0, 90], [5, 60], [8, 40]].forEach(([tilt, glare], i) => {
    const s = common({ max: '23.9', min: '17.5', tilt, glare, seed: 20 + i });
    const r = R.readThermoGray(s.g, s.W, s.H);
    if (r.max !== null) { assert.equal(r.max, '23.9', `tilt ${tilt}`); assert.equal(r.min, '17.5', `tilt ${tilt}`); read++; }
  });
  assert.ok(read >= 4, `only ${read} of 5 read`);
});

test('a dim room: a darker screen with less contrast is still read, or not read, never wrong', () => {
  // several dim screens: none wrong, and at least one read (each frame must agree at 3 tilts, so a dim one may be declined)
  let read = 0;
  for (const seed of [7, 8, 9, 10]) for (const slant of [0, 0.1]) {
    const s = common({ max: '22.3', min: '15.8', seed, slant, lcd: 120, ink: 55 });
    const r = R.readFrame(s.g, s.W, s.H);
    if (r.ok) { assert.deepEqual([r.max.value, r.min.value], ['22.3', '15.8'], 'seed ' + seed); read++; }
  }
  assert.ok(read >= 4, `only ${read} of 8 dim screens read`);
});

test('never a guess: a blank screen, dashes, MIN above MAX or a flat picture give no numbers', async () => {
  for (const [max, min] of [['', ''], ['--.-', '--.-'], ['15.0', '22.0']]) {
    const s = common({ max, min, seed: 5 });
    assert.equal(R.readFrame(s.g, s.W, s.H).ok, false, `${max}/${min}`);
    const st = R.readThermoGray(s.g, s.W, s.H);
    assert.equal(st.max, null); assert.equal(st.min, null); assert.equal(st.confidence, 0); assert.ok(st.reason);
  }
  const flat = await R.readThermo({ gray: new Uint8Array(300 * 200).fill(120), width: 300, height: 200 });
  assert.deepEqual([flat.max, flat.min, flat.confidence], [null, null, 0]);
});

test('readThermo takes RGBA pixels too (ImageData shape) and returns numbers as text only', async () => {
  const s = common({ max: '23.9', min: '17.5' });
  const rgba = new Uint8ClampedArray(s.W * s.H * 4);
  for (let i = 0; i < s.g.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = s.g[i]; rgba[i * 4 + 3] = 255; }
  const r = await R.readThermo({ data: rgba, width: s.W, height: s.H });
  assert.deepEqual(Object.keys(r).sort(), ['confidence', 'max', 'min']);
  assert.equal(r.max, '23.9'); assert.equal(r.min, '17.5');
});

// 29 Nov 2026 (TIDY's review of #930): at a 9 degree tilt MAX 12.0 / MIN -2.4 read as MIN 2.4 (the minus lost) and a
// still read 30.7 as 30.8 at several angles. Live frames now need two tilts to agree; stills need three and no rival pair.
test('the angles that once read wrong now read right or not at all, live and still @regression', () => {
  for (const [max, min] of [['12.0', '-2.4'], ['30.7', '11.1'], ['24.6', '18.3']]) {
    for (const tilt of [-9, -3, 3, 9]) for (const glare of [0, 70]) for (const slant of [0, 0.15]) {
      const s = common({ max, min, tilt, glare, slant, seed: 31 + tilt + 7 });
      const live = R.readFrame(s.g, s.W, s.H);
      if (live.ok) assert.deepEqual([live.max.value, live.min.value], [(+max).toFixed(1), (+min).toFixed(1)], `live ${max}/${min} tilt ${tilt}`);
      const still = R.readThermoGray(s.g, s.W, s.H);
      if (still.max !== null) assert.deepEqual([still.max, still.min], [(+max).toFixed(1), (+min).toFixed(1)], `still ${max}/${min} tilt ${tilt}`);
    }
  }
});
