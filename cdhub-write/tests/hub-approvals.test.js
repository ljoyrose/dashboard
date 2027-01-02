'use strict';
// Owner-only hub approvals (pending_list, pending_decide): a Google sign-in on the owner list only, never a staff code.
// FAKE accounts and tokens only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const HUB = 'hub-client.apps.googleusercontent.test';
const OWNER_TOKEN = 'fake-token-owner-token-000000000001';
const STRANGER_TOKEN = 'fake-token-stranger-token-00000003';
const google = { tokens: {
  [OWNER_TOKEN]: { aud: HUB, email: 'owner@example.test', name: 'Olive Owner' },
  [STRANGER_TOKEN]: { aud: HUB, email: 'stranger@example.test', name: 'Stranger' }
} };
const env0 = (props = {}) => standardEnv({ google, props: Object.assign({ HUB_CLIENT_ID: HUB, ADMIN_EMAILS: 'owner@example.test' }, props) });
let n = 0;
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ v: 1, request_id: 'req-adm-' + (++n) }, body)) } }).getContent());
const queueOne = (env) => {
  const r = save(env, req(env));   // a staff reading; area_reading waits when its mode is pending
  assert.equal(r.ok && r.result.status, 'queued', JSON.stringify(r));
  return r.result.pending_id;
};
const written = (env) => env.drive.map((f) => f.title + '\n' + env.text(f.title)).join('\n');

test('@regression hub approvals: the owner Google sign-in lists the queue and approves; the decision is logged with name and public id, never the email', () => {
  const env = env0({ MODE_area_reading: 'pending' });
  const pid = queueOne(env);
  const list = post(env, { action: 'pending_list', google_token: OWNER_TOKEN });
  assert.equal(list.ok, true, JSON.stringify(list));
  assert.ok(list.result.items.some((i) => i.pending_id === pid));
  const d = post(env, { action: 'pending_decide', google_token: OWNER_TOKEN, pending_id: pid, decision: 'approve' });
  assert.equal(d.ok, true, JSON.stringify(d));
  const pend = env.text('BLD-_pending.csv');
  assert.match(pend, /approved/);
  assert.match(pend, /Olive Owner \(go-[0-9a-f]{6}\)/);
  assert.ok(!written(env).includes('owner@example.test'), 'the email is never written');
  assert.ok(!written(env).includes(OWNER_TOKEN), 'the token is never written');
  const again = post(env, { action: 'pending_decide', google_token: OWNER_TOKEN, pending_id: pid, decision: 'reject' });
  assert.equal(again.code, 'ALREADY_DECIDED');
});

test('@regression hub approvals refuse every staff code, even an owner code, and a Google account not on the owner list', () => {
  const env = env0({ MODE_area_reading: 'pending' });
  const pid = queueOne(env);
  assert.equal(post(env, { action: 'pending_list', code: env.codes.staff }).code, 'NOT_OWNER');
  assert.equal(post(env, { action: 'pending_list', code: env.codes.owner }).code, 'NOT_OWNER');
  assert.equal(post(env, { action: 'pending_decide', code: env.codes.owner, pending_id: pid, decision: 'approve' }).code, 'NOT_OWNER');
  assert.equal(post(env, { action: 'pending_list', google_token: STRANGER_TOKEN, code: env.codes.owner }).code, 'NOT_OWNER');
  assert.equal(post(env, { action: 'pending_decide', google_token: STRANGER_TOKEN, code: env.codes.owner, pending_id: pid, decision: 'approve' }).code, 'NOT_OWNER');
  assert.doesNotMatch(env.text('BLD-_pending.csv'), /approved/);
});

test('@regression hub approvals: a run-out sign-in, Google unreachable, or the route switched off never falls back to a code', () => {
  const env = env0({ MODE_area_reading: 'pending' });
  queueOne(env);
  assert.equal(post(env, { action: 'pending_list', google_token: 'fake-token-not-a-real-token-000005', code: env.codes.owner }).code, 'GOOGLE_SIGNIN_EXPIRED');
  env.google = null;
  assert.equal(post(env, { action: 'pending_list', google_token: OWNER_TOKEN, code: env.codes.owner }).code, 'GOOGLE_UNREACHABLE');
  const off = standardEnv({ google, props: { ADMIN_EMAILS: 'owner@example.test' } });
  assert.equal(post(off, { action: 'pending_list', google_token: OWNER_TOKEN, code: off.codes.owner }).code, 'NOT_OWNER');
});

test('hub approvals: a bad item id or decision is refused before anything is written', () => {
  const env = env0({ MODE_area_reading: 'pending' });
  const pid = queueOne(env);
  assert.equal(post(env, { action: 'pending_decide', google_token: OWNER_TOKEN, pending_id: '', decision: 'approve' }).code, 'BAD_REQUEST');
  assert.equal(post(env, { action: 'pending_decide', google_token: OWNER_TOKEN, pending_id: pid, decision: 'maybe' }).code, 'BAD_REQUEST');
  assert.doesNotMatch(env.text('BLD-_pending.csv'), /approved|rejected/);
});

test('hub approvals keep the owner answer at most 60 s, apart from the 5-minute save answer', () => {
  const env = env0({ MODE_area_reading: 'pending' });
  assert.equal(post(env, { action: 'pending_list', google_token: OWNER_TOKEN }).ok, true);
  const keys = Object.keys(env.cacheTtl || {}).filter((k) => k.startsWith('gadm:'));
  assert.equal(keys.length, 1);
  assert.ok(env.cacheTtl[keys[0]] <= 60, String(env.cacheTtl[keys[0]]));
  assert.equal(Object.keys(env.cache).filter((k) => k.startsWith('gtok:')).length, 0);
});
