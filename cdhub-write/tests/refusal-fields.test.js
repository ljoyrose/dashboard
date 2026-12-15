'use strict';
// REFUSAL FIELDS (1.5.80, overseer; live 14 Dec 2026 16:00Z: one session was refused 4 times "happened_at more than 7 days
// ago" and ?status=1 lastRefusals could not say whether the date was wrong or an old item was sent again). Each refusal
// now carries the entry's own day (date only), how many dogs or items it named, and resend 1 when the same request was
// refused before. A date and numbers only: no names, no codes, no other field's value.
// LIVE STEP (LIVECHECK, after publish): the next refusal on ?status=1 shows happened_on, n_items where it applies, and
// resend on a repeat.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());
const refusals = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastRefusals;

test('a refusal shows the entry day, the number of dogs it named, and resend when the same request is refused again @regression', () => {
  const env = standardEnv({});
  const req = { v: 1, request_id: 'r-refuse-0001', action: 'add_session', table: 'check_log',
    fields: { happened_at: '2026-12-01T12:00:00Z', dog_ids: ['sub-1', 'sub-2', 'sub-3'], check_type_id: 'cty-x' } };
  const out = { ok: false, code: 'INVALID', message: 'Please check', fields: { happened_at: 'more than 7 days ago' } };
  env.ctx.lastRefusal_(req, out);
  env.ctx.lastRefusal_(req, out);
  const r = refusals(env);
  assert.equal(r.length, 2);
  assert.equal(r[1].happened_on, '2026-12-01');
  assert.equal(r[1].n_items, 3);
  assert.equal(r[1].resend, undefined, 'the first is not a resend');
  assert.equal(r[0].resend, 1, 'the same request again is a resend');
  assert.ok(!/sub-1|cty-x|12:00/.test(JSON.stringify(r)), 'a date and numbers only');
});

test('a list refusal batch marks a request refused earlier in the same batch or before as a resend @regression', () => {
  const env = standardEnv({});
  const out = { ok: false, code: 'INVALID', message: 'x' };
  const a = { request_id: 'r-batch-a0001', action: 'add_many:add', table: 'check_log', fields: { happened_at: '2026-12-14' } };
  const b = { request_id: 'r-batch-b0001', action: 'add_many:add', table: 'check_log', fields: { subject_ids: 'x,y' } };
  env.ctx.lastRefusalsMany_([{ req: a, out }, { req: b, out }, { req: a, out }]);
  const r = refusals(env);
  assert.deepEqual(r.map((x) => [x.request_id, x.resend || 0]), [['r-batch-a0001', 1], ['r-batch-b0001', 0], ['r-batch-a0001', 0]]);
  assert.equal(r[1].n_items, 2);
  assert.equal(r[2].happened_on, '2026-12-14');
});

test('a real refused save carries the new fields through doPost @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const bad = { v: 1, request_id: 'r-refuse-real1', code: env.codes.staff, action: 'add', table: 'area_reading', fields: { area_id: 'no-such-room', min_c: '12', max_c: '20', period_start: '2026-10-15' } };
  const a = post(env, bad), b = post(env, bad);
  assert.equal(a.ok, false); assert.equal(b.ok, false);
  const r = refusals(env);
  assert.equal(r[0].happened_on, '2026-10-15');
  assert.equal(r[0].resend, 1);
  assert.equal(r[1].resend, undefined);
});
