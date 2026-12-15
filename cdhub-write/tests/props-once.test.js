'use strict';
/**
 * SWITCHES IN ONE CALL (8 Dec 2026, overseer; live 1.5.44: in_allowed median 442 ms on every save, six feature
 * switches asked one call apiece). A save asks every setting once and keeps only the switches; nothing else is kept.
 * Invented settings only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

const SECRET = 'pretend-secret-0123456789';
function counted() {
  const env = standardEnv({ props: { PEPPER_TEST: SECRET } });
  const c = { one: 0, oneSwitch: 0, all: 0 }, real = env.ctx.PropertiesService;
  env.ctx.PropertiesService = { getScriptProperties: () => { const p = real.getScriptProperties(); return Object.assign({}, p, {
    // a switch asked inside the save itself (the room-moves pass before it runs outside the save's memo, as before)
    getProperty: (k) => { c.one++; if (env.ctx.PROP_MEMO_ && /^(TABLE_ON_|MODE_)|^TENANT_ID$/.test(k)) c.oneSwitch++; return p.getProperty(k); },
    getProperties: () => { c.all++; return p.getProperties(); } }); } };
  return { env, c };
}
const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());

test('a save asks for its switches in one call, not one call per switch @regression', () => {
  const { env, c } = counted();
  const r = post(env, req(env, {}));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(c.all, 1, 'one call for every setting');
  assert.equal(c.oneSwitch, 0, 'no switch asked on its own');
  c.all = 0; c.oneSwitch = 0;
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t2', min_c: '21.4', max_c: '24.1' } })).ok, true);
  assert.equal(c.all, 1, 'the next save asks again: one call');
  assert.equal(c.oneSwitch, 0);
});

test('a switch changed between saves applies on the very next save', () => {
  const { env } = counted();
  assert.equal(post(env, req(env, {})).ok, true);
  env.props.TABLE_ON_area_reading = 'false';
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t2', min_c: '21.4', max_c: '24.1' } })).ok, false, 'off: refused');
  env.props.TABLE_ON_area_reading = 'true';
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t3-1', min_c: '21.4', max_c: '24.1' } })).ok, true, 'on again');
});

test('nothing but switches is kept from the one call: no salt, no secret, no register', () => {
  const { env } = counted();
  let seen = null;
  const real = env.ctx.store_append_;
  env.ctx.store_append_ = function () { seen = Object.assign({}, env.ctx.PROP_MEMO_); return real.apply(this, arguments); };
  assert.equal(post(env, req(env, {})).ok, true);
  assert.ok(seen, 'looked inside the save');
  Object.keys(seen).forEach((k) => assert.ok(/^(TABLE_ON_|MODE_)[A-Za-z0-9_]+$|^TENANT_ID$/.test(k) || k === ' all', 'kept only switches: ' + k));
  const text = JSON.stringify(seen);
  [SECRET, env.props.SALT, env.props.STAFF_REGISTRY].filter(Boolean).forEach((v) => assert.ok(text.indexOf(v) < 0, 'not kept'));
  assert.ok(!Object.prototype.hasOwnProperty.call(seen, 'SALT'));
  assert.equal(env.ctx.PROP_MEMO_, null, 'dropped when the save ends');
});

test('if the one call fails, each switch is asked on its own and the save still works', () => {
  const { env, c } = counted();
  const p = env.ctx.PropertiesService;
  env.ctx.PropertiesService = { getScriptProperties: () => Object.assign({}, p.getScriptProperties(), { getProperties: () => { throw new Error('pretend failure'); } }) };
  assert.equal(post(env, req(env, {})).ok, true);
  assert.ok(c.oneSwitch >= 1, 'asked one by one');
});

test('the warm-up times each of its parts, numbers only, on the status', () => {
  const env = standardEnv();
  const w = env.ctx.adminSaveWarmup();
  ['lists_ms', 'settings_ms', 'files_ms', 'words_ms', 'young_ms'].forEach((k) => assert.equal(typeof w[k], 'number', k));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  ['lists_ms', 'settings_ms', 'files_ms'].forEach((k) => assert.equal(typeof st.lastWarm[k], 'number', 'on ?status: ' + k));
});
