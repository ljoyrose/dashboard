'use strict';
// CHANGE SEARCH PROBE (7 Dec 2026, overseer): a TEST-copy-only timing of the one change-time search. On live (no
// DRILL_PROPS_) the probe route is refused and does nothing; on the test copy it returns numbers only and writes nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { standardEnv } = require('./harness');

const sums = (env) => env.drive.map((f) => f.title + ':' + crypto.createHash('sha256').update(f.sheet ? JSON.stringify(f.sheet) : String(f.content)).digest('hex')).sort().join('|');
const get = (env, p) => JSON.parse(env.ctx.doGet({ parameter: p }).getContent());

test('live, with no DRILL_PROPS_: the change search probe is refused and touches nothing @regression', () => {
  const env = standardEnv();
  assert.equal(typeof env.ctx.DRILL_PROPS_, 'undefined');
  // the refusal comes before any Drive, Sheets, cache or property call and before any sign-in work: the route costs nothing
  const touched = [];
  const spy = (obj, name) => { Object.keys(obj).forEach((k) => { if (typeof obj[k] === 'function') { const f = obj[k]; obj[k] = function () { touched.push(name + '.' + k); return f.apply(this, arguments); }; } }); };
  ['DriveApp', 'SpreadsheetApp', 'CacheService', 'PropertiesService', 'LockService', 'Session', 'ScriptApp', 'UrlFetchApp'].forEach((n) => { if (env.ctx[n]) spy(env.ctx[n], n); });
  const s0 = sums(env), w0 = env.writes.length, c0 = JSON.stringify(env.cacheCalls);
  const r = get(env, { probe: 'change_search' });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NOT_TEST');
  assert.deepEqual(touched, [], 'no service called on live: ' + touched.join(', '));
  assert.equal(JSON.stringify(env.cacheCalls), c0);
  get(env, { status: '1' });
  assert.ok(touched.length > 0, 'the spies do see an ordinary status read');
  assert.equal(sums(env), s0); assert.equal(env.writes.length, w0);
});

test('test copy: the probe returns numbers only, says when the advanced service is missing, and writes nothing', () => {
  const env = standardEnv();
  env.ctx.DRILL_PROPS_ = { BLD_FOLDER_ID: env.props.BLD_FOLDER_ID || 'FOLDER-TEST' };
  const s0 = sums(env), w0 = env.writes.length;
  const r = get(env, { probe: 'change_search' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.runs, 10);
  assert.equal(r.a.length, 10);
  r.a.forEach((n) => assert.equal(typeof n, 'number'));
  assert.equal(r.b_error, 'no_advanced_service');
  assert.equal(sums(env), s0); assert.equal(env.writes.length, w0);
  assert.ok(!/BLD-|@|FOLDER/.test(JSON.stringify(r)), 'numbers only: ' + JSON.stringify(r));
});
