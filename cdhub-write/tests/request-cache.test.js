// How long the script remembers a request id (29 Nov 2026). Apps Script's CacheService keeps an entry 21600 s (6 h)
// at most and cuts a longer time without a word: the setting said 86400 (24 h), so the code read as if a resend up to
// 23 h old were answered from memory when it was not. The phone checks an entry against the records once it is as old
// as the script's memory (kept-check.js CHECK_AFTER_MS), so the two must agree.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const kept = require('../../cdhub/staff/lib/kept-check.js');

test('the request id memory is no longer than Apps Script keeps it, and the phone checks from that age on @regression', () => {
  const sec = standardEnv({}).ctx.BLD.LIMITS.REQUEST_CACHE_SEC;
  assert.ok(sec <= 21600, 'CacheService keeps an entry 21600 s at most; got ' + sec);
  assert.ok(kept.CHECK_AFTER_MS <= sec * 1000, 'the phone must check the records before the script forgets the id');
});
