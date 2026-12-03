'use strict';
/**
 * 3 Dec 2026 (live 1.5.2: in_convert took 4.6-28.8 s, 85-94% of read_tail, on the 200 rows a reading save reads). Each
 * date cell was turned into London text by its own Utilities.formatDate call. store_isoOf_ now works out London's
 * offset itself; the text must be exactly what Google's formatDate gave, the form the hub and the staff page send.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

/** The expected text from Node's own Europe/London rules (independent of the script and the harness mock). */
function londonIso(ms) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const off = p.timeZoneName === 'GMT' ? '+00:00' : p.timeZoneName.replace('GMT', '');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off}`;
}

test('London dates read from a sheet are made without one Utilities.formatDate call per cell @regression', () => {
  const env = standardEnv();
  let calls = 0;
  const orig = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = function (d, tz, pattern) { if (/XXX/.test(pattern)) calls++; return orig.call(this, d, tz, pattern); };
  const start = Date.UTC(2026, 11, 3, 14, 0, 0);
  for (let i = 0; i < 600; i++) env.ctx.store_isoOf_(new Date(start - i * 3600000));   // 200 rows x 3 date columns
  assert.equal(calls, 0, 'a save reading 200 rows of dates must not call out to Google for each one');
});

test('the London text is exactly the UK rule: every hour 2024-2028, and each second around every clock change', () => {
  const env = standardEnv();
  const iso = (ms) => env.ctx.store_isoOf_(new Date(ms));
  for (let ms = Date.UTC(2024, 0, 1); ms < Date.UTC(2028, 0, 1); ms += 3600000 + 137) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString());
  const changes = [Date.UTC(2024, 2, 31, 1), Date.UTC(2024, 9, 27, 1), Date.UTC(2025, 2, 30, 1), Date.UTC(2025, 9, 26, 1),
    Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)];
  changes.forEach((c) => { for (let ms = c - 7200000; ms <= c + 7200000; ms += 1000) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString()); });
  assert.equal(iso(Date.UTC(2026, 11, 3, 14, 40, 22, 999)), '2026-12-03T14:40:22+00:00', 'milliseconds are dropped, never rounded up');
  assert.equal(iso(Date.UTC(2026, 6, 1, 23, 30)), '2026-07-02T00:30:00+01:00', 'a summer evening is the next London day');
});

test('another time zone, or a year outside the rule, still asks Utilities', () => {
  const env = standardEnv();
  let calls = 0;
  const orig = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = function (d, tz, pattern) { calls++; return orig.call(this, d, tz, pattern); };
  env.ctx.store_isoOf_(new Date(Date.UTC(1990, 5, 1)));
  assert.equal(calls, 1);
});
