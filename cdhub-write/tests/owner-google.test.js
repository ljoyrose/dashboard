'use strict';
// the owner 16 Nov 2026, option A: owners save with their Google sign-in (no code); staff keep codes.
// FAKE accounts and tokens only. Google is a stand-in (harness UrlFetchApp): tokeninfo + Drive about.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const HUB = 'hub-client.apps.googleusercontent.test';
const OWNER_TOKEN = 'fake-token-owner-token-000000000001';
const GMAIL_TOKEN = 'fake-token-gmail-owner-token-0000002';
const STRANGER_TOKEN = 'fake-token-stranger-token-00000003';
const OTHER_APP_TOKEN = 'fake-token-other-app-token-0000004';
const google = { tokens: {
  [OWNER_TOKEN]: { aud: HUB, email: 'owner@example.test', name: 'Olive Owner' },
  [GMAIL_TOKEN]: { aud: HUB, email: 'second.owner@example.test', name: 'Second Owner' },
  [STRANGER_TOKEN]: { aud: HUB, email: 'stranger@example.test', name: 'Stranger' },
  [OTHER_APP_TOKEN]: { aud: 'some-other-app', email: 'owner@example.test', name: 'Olive Owner' }
} };
const env0 = (props = {}) => standardEnv({ google, props: Object.assign({ MODE_area_reading: 'direct', HUB_CLIENT_ID: HUB, ADMIN_EMAILS: 'owner@example.test, Second.Owner@example.test' }, props) });
const noCode = (env, over = {}) => { const r = req(env, over); delete r.code; return r; };
const lastRow = (env) => { const rs = env.ctx.csvRecords_(env.text('BLD-area_reading.csv')).records; return rs[rs.length - 1]; };

test('an owner signed in with Google saves with no code, recorded under their name, never their email', () => {
  const env = env0();
  const r = save(env, noCode(env, { google_token: OWNER_TOKEN }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.status, 'saved');
  const row = lastRow(env);
  assert.ok(JSON.stringify(row).includes('Olive Owner'));
  assert.ok(!JSON.stringify(row).includes('owner@example.test'), 'the email is never written into a record');
});

test('a personal Gmail on the owner list works the same (owner list is case-insensitive)', () => {
  const env = env0();
  const r = save(env, noCode(env, { google_token: GMAIL_TOKEN }));
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('a Google account not on the owner list, with no code, is refused and nothing is saved', () => {
  const env = env0();
  const before = env.text('BLD-area_reading.csv');
  const r = save(env, noCode(env, { google_token: STRANGER_TOKEN }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'GOOGLE_NOT_OWNER');
  assert.equal(env.text('BLD-area_reading.csv'), before);
});

test('a token issued to another app is refused, even for an owner email (no replay)', () => {
  const env = env0();
  const r = save(env, noCode(env, { google_token: OTHER_APP_TOKEN }));
  assert.equal(r.code, 'GOOGLE_NOT_OWNER');
  assert.equal(env.fetches.filter((f) => f.url.includes('drive/v3/about')).length, 0, 'Drive is not even asked');
});

// 3 Dec 2026 (the owner's correction at 15:35 was answered "not on the owner list. Enter your staff code" when her sign-in
// had run out): a token Google no longer accepts, or one that has run out, means "sign in again", never "not an owner".
test('a run-out or no-longer-valid Google sign-in is answered "sign in again", never "not an owner, enter your staff code" @regression', () => {
  const env = env0();
  const a = save(env, noCode(env, { google_token: 'fake-token-not-a-real-token-000005' }));
  assert.equal(a.code, 'GOOGLE_SIGNIN_EXPIRED');
  assert.match(a.message, /Sign in again/);
  assert.doesNotMatch(a.message, /staff code/);
  const env2 = standardEnv({ google: { tokens: { [OWNER_TOKEN]: { aud: HUB, email: 'owner@example.test', name: 'O', expires_in: 0 } } },
    props: { MODE_area_reading: 'direct', HUB_CLIENT_ID: HUB } });
  assert.equal(save(env2, noCode(env2, { google_token: OWNER_TOKEN })).code, 'GOOGLE_SIGNIN_EXPIRED');
  // the same answer for a correction and an add (one owner check, authSaver_)
  const c = save(env2, noCode(env2, { google_token: OWNER_TOKEN, action: 'correct', corrects_id: 'rdg-whatever', reason: 'typed it wrong' }));
  assert.equal(c.code, 'GOOGLE_SIGNIN_EXPIRED');
  // a sign-in that has ended is not remembered as "not an owner": the next fresh sign-in is checked again
  assert.ok(!Object.keys(env2.cache).some((k) => k.indexOf('gtok:') === 0), 'nothing kept for a run-out sign-in');
});

test('a run-out Google sign-in sent with a staff code never saves under that code: sign in again, nothing saved', () => {
  const env = env0();
  const before = env.text('BLD-area_reading.csv');
  const r = save(env, req(env, { google_token: 'fake-token-not-a-real-token-000006' }));   // req carries the staff code
  assert.equal(r.code, 'GOOGLE_SIGNIN_EXPIRED');
  assert.equal(env.text('BLD-area_reading.csv'), before, 'nothing saved under the staff code');
});

test('a Google account that is really not an owner is still "not on the owner list"', () => {
  const env = env0();
  assert.equal(save(env, noCode(env, { google_token: STRANGER_TOKEN })).code, 'GOOGLE_NOT_OWNER');
});

test('a staff code still works, with or without a non-owner Google token alongside', () => {
  const env = env0();
  assert.equal(save(env, req(env)).ok, true);
  const r = save(env, req(env, { google_token: STRANGER_TOKEN, fields: { area_id: 'area-t2', min_c: '20.0', max_c: '22.0' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(JSON.stringify(lastRow(env)).includes('Sam Staff'));
});

test('HUB_CLIENT_ID not set: the Google route is off, Google is never asked, codes work as before', () => {
  const env = env0({ HUB_CLIENT_ID: '' });
  const r = save(env, noCode(env, { google_token: OWNER_TOKEN }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NO_CODE');
  assert.equal(env.fetches.length, 0);
  assert.equal(save(env, req(env)).ok, true);
});

// 1 Dec 2026: the owner, signed in, found her readings saved under the remembered staff code. An unanswered Google
// check no longer falls back to the code: nothing is saved, the page keeps the save and sends it again.
test('Google unreachable: plain message and nothing saved, with or without a code (never saved under the code) @regression', () => {
  const env = env0(); env.google = null;
  const before = env.text('BLD-area_reading.csv');
  assert.equal(save(env, noCode(env, { google_token: OWNER_TOKEN })).code, 'GOOGLE_UNREACHABLE');
  assert.equal(save(env, req(env, { google_token: OWNER_TOKEN })).code, 'GOOGLE_UNREACHABLE');
  assert.equal(env.text('BLD-area_reading.csv'), before);
});

test('a busy Google answer is not remembered: the next save checks again and goes under the owner @regression', () => {
  const env = env0();
  env.googleBusy = true;
  assert.equal(save(env, req(env, { google_token: OWNER_TOKEN })).code, 'GOOGLE_UNREACHABLE');
  env.googleBusy = false;
  const r = save(env, req(env, { google_token: OWNER_TOKEN }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(JSON.stringify(lastRow(env)).includes('Olive Owner'), 'saved under the owner, not the code');
  assert.equal(r.result.saved_via, undefined);
});

test('a Google account that is not an owner, with a code: saved under the code and the answer says so (saved_via) @regression', () => {
  const env = env0();
  const out = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { google_token: STRANGER_TOKEN })) } }).getContent());
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(out.result.saved_via, 'code');
  const owner = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { google_token: OWNER_TOKEN, fields: { area_id: 'area-t2', min_c: '20.0', max_c: '22.0' } })) } }).getContent());
  assert.equal(owner.ok, true, JSON.stringify(owner));
  assert.equal(owner.result.saved_via, undefined, 'an owner save is not marked');
});

test('the check is cached briefly: a second save does not ask Google again', () => {
  const env = env0();
  save(env, noCode(env, { google_token: OWNER_TOKEN }));
  const n = env.fetches.length;
  save(env, noCode(env, { google_token: OWNER_TOKEN, fields: { area_id: 'area-t2', min_c: '20.0', max_c: '22.0' } }));
  assert.equal(env.fetches.length, n);
  assert.ok(Object.keys(env.cache).every((k) => !k.includes(OWNER_TOKEN)), 'the token itself is never a cache key');
});

test('an owner Google sign-in reads lists as the owner (aud-admin rows)', () => {
  const env = env0({ READ_ENABLED: 'true' });
  let r; try { r = { ok: true, result: env.ctx.sinkRead_(noCode(env, { v: 1, action: 'read', table: 'area_reading', google_token: OWNER_TOKEN })) }; } catch (e) { r = env.ctx.errorBody_(e); }
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.role, 'OWNER');
});
