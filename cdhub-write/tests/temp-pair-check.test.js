'use strict';
/** 3 Dec 2026: the second-look check on a typed temperature (cdhub/staff/lib/temp-pair.js odd / checkWords), one set of limits. */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../cdhub/staff/lib/temp-pair.js');

test('odd: outside 5-35 °C, or 8 °C or more from another reading of the room that day; blank or unread never asks', () => {
  assert.deepEqual([P.CHECK_LOW, P.CHECK_HIGH, P.CHECK_JUMP], [5, 35, 8]);
  assert.equal(P.odd('1.0', []), true);
  assert.equal(P.odd('4.9', []), true);
  assert.equal(P.odd('5.0', []), false);
  assert.equal(P.odd('35.0', []), false);
  assert.equal(P.odd('35.1', []), true);
  assert.equal(P.odd('18.0', ['10.0']), true);
  assert.equal(P.odd('18.0', ['10.1']), false);
  assert.equal(P.odd('18.0', ['', undefined, 'x']), false);
  assert.equal(P.odd('', ['1.0']), false);
  assert.equal(P.checkWords('1.0'), 'Check this reading: 1.0 °C?');
});
