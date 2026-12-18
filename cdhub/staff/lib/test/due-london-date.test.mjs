// node --test cdhub/staff/lib/test/
// COMPLIANCE OPENS SLOWLY (17 Dec 2026, the owner: "very slow opening compliance still"; profile on invented live-sized
// rows: the jobs-due count walks every log row for each of about 94 dogs, rooms and litters and turned each row's time
// into a London date with Intl every time, 55% of each pass). A date is worked out once per quarter hour (every time zone
// is a whole number of quarter hours from UTC, so every time in one quarter hour has the same local date). Same answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const RealDTF = Intl.DateTimeFormat;
let formats = 0;
function CountingDTF(...a) { const f = new RealDTF(...a); return { format: (d) => { formats++; return f.format(d); }, formatToParts: (d) => f.formatToParts(d), resolvedOptions: () => f.resolvedOptions() }; }
Intl.DateTimeFormat = CountingDTF;   // kept for this file: due.js makes its formatter on first use
const D = createRequire(import.meta.url)('../due.js');
const ref = new RealDTF('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const want = (v) => { const d = new Date(v); return isNaN(d.getTime()) ? '' : ref.format(d); };

test('a London date is the same as before, across both clock changes, midnight, date-only values and bad values @regression', () => {
  const vals = ['2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z', '2026-03-28T23:30:00Z', '2026-03-29T23:30:00Z',
    '2026-10-25T00:59:59Z', '2026-10-25T01:00:00Z', '2026-10-24T23:30:00Z', '2026-10-25T23:30:00Z',
    '2026-06-30T23:00:00Z', '2026-06-30T22:59:59.999Z', '2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z',
    '2026-12-17', '2026-07-01', '2026-07-01T00:30:00+01:00', 'not a date', '', null, undefined, 1797465600000];
  for (let i = 0; i < 2; i++) vals.forEach((v) => assert.equal(D.londonDate(v), want(v), String(v)));
  // every 7 minutes through a whole year, twice (the second pass from the remembered answers)
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  for (let p = 0; p < 2; p++) for (let t = t0; t < t0 + 366 * 864e5; t += 7 * 6e4) { const v = new Date(t).toISOString(); assert.equal(D.londonDate(v), want(v), v); }
});

test('a zone a half hour off UTC gives the same dates too', () => {
  globalThis.self = { BLD_TZ: 'Asia/Kolkata' };
  try {
    const k = new RealDTF('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }), t0 = Date.parse('2026-05-01T00:00:00Z');
    for (let p = 0; p < 2; p++) for (let t = t0; t < t0 + 3 * 864e5; t += 5 * 6e4) assert.equal(D.londonDate(t), k.format(new Date(t)), new Date(t).toISOString());
  } finally { delete globalThis.self; }
});

test('the jobs-due count works out each London date once per quarter hour, however many times rows are read @regression', () => {
  const rows = [], hours = new Set(), t0 = Date.parse('2026-11-01T06:00:00Z');
  for (let i = 0; i < 5400; i++) { const t = t0 + (i % 400) * 36e5 + (i * 37 % 3600) * 1000; rows.push(new Date(t).toISOString()); hours.add(Math.floor(t / 9e5)); }
  formats = 0;
  for (let pass = 0; pass < 20; pass++) rows.forEach((r) => D.londonDate(r));   // 20 targets reading the same log
  assert.ok(formats <= hours.size, 'Intl asked ' + formats + ' times for ' + hours.size + ' distinct quarter hours');
});
