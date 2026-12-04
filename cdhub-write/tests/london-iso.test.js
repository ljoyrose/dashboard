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

// 4 Dec 2026 (live 1.5.22: temperature saves 12-32 s, in_convert 5.7-23 s, holding the lock). BLD.TZ is worked out from the
// tenant's locale row, and each read of it asked the script properties for the tenant. store_isoOf_ checks BLD.TZ for
// every date cell, so a temperature save made about 600 slow property calls. Today's zone is now kept for a minute.
test('turning 600 sheet dates into London text asks the script properties at most once, not once per date @regression', () => {
  const env = standardEnv();
  let reads = 0;
  const realGet = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = () => { const p = realGet(); return { getProperty: (k) => { reads++; return p.getProperty(k); }, setProperty: p.setProperty }; };
  env.ctx.tzForget_();
  const start = Date.UTC(2026, 11, 3, 14, 0, 0);
  for (let i = 0; i < 600; i++) env.ctx.store_isoOf_(new Date(start - i * 3600000));
  assert.ok(reads <= 1, 'property reads for 600 dates: ' + reads);
});
test('the kept zone follows a locale change at once and is worked out again after a minute or on a new day', () => {
  const env = standardEnv();
  env.ctx.tzForget_();
  assert.equal(env.ctx.BLD.TZ, env.ctx.tzOn_());
  let calls = 0;
  const realOn = env.ctx.tzOn_;
  env.ctx.tzOn_ = function () { calls++; return realOn.apply(this, arguments); };
  env.ctx.BLD.TZ; env.ctx.BLD.TZ;
  assert.equal(calls, 0, 'kept within the minute');
  env.nowMs += 61000; env.ctx.BLD.TZ;
  assert.equal(calls, 1, 'asked again after a minute');
  env.ctx.tzForget_(); env.ctx.BLD.TZ;
  assert.equal(calls, 2, 'asked again at once after the locale is forgotten');
});
test('with the zone kept, every second around each clock change gives the same London text, from one property read', () => {
  const env = standardEnv();
  let reads = 0;
  const realGet = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = () => { const p = realGet(); return { getProperty: (k) => { reads++; return p.getProperty(k); }, setProperty: p.setProperty }; };
  env.ctx.tzForget_();
  const iso = (ms) => env.ctx.store_isoOf_(new Date(ms));
  [Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2027, 2, 28, 1), Date.UTC(2027, 9, 31, 1)].forEach((c) => {
    for (let ms = c - 3600000; ms <= c + 3600000; ms += 1000) assert.equal(iso(ms), londonIso(ms), new Date(ms).toISOString());
  });
  assert.ok(reads <= 1, 'property reads: ' + reads);
});
