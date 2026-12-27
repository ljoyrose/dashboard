// Times people read (screens and print) are "6:42 PM", London time. A formatter that makes a 24-hour "14:05" for display
// fails here; date-part readers (formatToParts, for working out a London day) and the 24-hour helpers kept for data are
// listed by file and line text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');

const FILES = [];
(function walk(d) {
  for (const n of fs.readdirSync(path.join(ROOT, d))) {
    const rel = path.join(d, n), st = fs.statSync(path.join(ROOT, rel));
    if (st.isDirectory()) { if (!/node_modules|test/.test(n)) walk(rel); }
    else if (/\.(js|html)$/.test(n)) FILES.push(rel);
  }
})('cdhub');
FILES.push('breed-better/hub-view.js');

const HOUR24 = /(en-GB[^)]{0,160}hour: ?'2-digit'|hourCycle: ?'h23'|hour12: ?false|getHours\(\)[^;]{0,40}\+ ?':')/;
// a 24-hour formatter is allowed only where its parts are read (not shown) or the value is data
const DATA = /formatToParts|function (hhmm|hhmmOf|hhmmNow|londonNow|ldn)\b|var p = \{\}; new Intl|year: 'numeric', month: '2-digit', day: '2-digit'|function hm\(iso\)/;   // hm: the value of a time box   // full date parts: read with formatToParts, never shown

test('no on-screen or printed time is formatted as 24-hour', () => {
  const bad = [];
  for (const f of FILES) {
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      if (HOUR24.test(line) && !DATA.test(line)) bad.push(f + ':' + (i + 1) + ' ' + line.trim().slice(0, 120));
    });
  }
  assert.deepEqual(bad, []);
});

test('the hub clock helpers: clockOf gives h:mm AM/PM in London time; hhmmOf stays 24-hour for data', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cdhub/index.html'), 'utf8');
  const pick = (name) => src.split('\n').find((l) => l.startsWith('function ' + name + '('));
  const fn = new Function(pick('clockOf') + '\n' + pick('hhmmOf') + '\nreturn { clockOf: clockOf, hhmmOf: hhmmOf };')();
  assert.equal(fn.clockOf('2026-12-26T18:42:00Z'), '6:42 PM');
  assert.equal(fn.clockOf('2026-07-01T09:05:00Z'), '10:05 AM');   // summer time
  assert.equal(fn.clockOf('2026-12-26T00:30:00Z'), '12:30 AM');
  assert.equal(fn.hhmmOf('2026-12-26T18:42:00Z'), '18:42');
});

test('printed registers show h:mm AM/PM; their CSV keeps 24-hour', () => {
  const C = require('../../cdhub/checks-register.js');
  const l = { time: '14:05', date: '2026-12-26' };
  assert.equal(C.cell(l, 'time', false, true), '2:05 PM');
  assert.equal(C.cell(l, 'time', true, true), '14:05');
  const M = require('../../cdhub/meds-register.js');
  const m = { time: '09:30', date: '2026-12-26' };
  assert.equal(M.cell(m, 'time', false, true), '9:30 AM');
  assert.equal(M.cell(m, 'time', true, true), '09:30');
  assert.equal(M.cell(m, 'time', false, false, true), '09:30');   // the yearly CSV
});

test('register correction and later-note stamps: print and screen h:mm AM/PM, CSV 24-hour', () => {
  const C = require('../../cdhub/checks-register.js');
  const l = { action: 'At the time: x | Later, 3 Feb 2026 15:30, by B: y', correction: 'Corrected on 5 Feb 2026 08:00 by A' };
  assert.equal(C.cell(l, 'action', false, true), 'At the time: x | Later, 3 Feb 2026 3:30 PM, by B: y');
  assert.equal(C.cell(l, 'correction', false, true), 'Corrected on 5 Feb 2026 8:00 AM by A');
  assert.equal(C.cell(l, 'action', true, true), 'At the time: x | Later, 3 Feb 2026 15:30, by B: y');
  assert.equal(C.cell(l, 'correction', true, true), 'Corrected on 5 Feb 2026 08:00 by A');
});
