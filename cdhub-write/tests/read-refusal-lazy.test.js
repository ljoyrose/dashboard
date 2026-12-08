'use strict';
/**
 * 4 Dec 2026 (script 1.5.29): a read builds its refusal message only when it refuses. Before, every allowed read
 * looked up the owner's name (rule row owner.display_name, a Drive change-time search) for a message it never sent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

function env1() {
  const env = standardEnv({ props: { READ_ENABLED: 'true' } });
  const f = env.file('BLD-field_visibility.csv')[0];
  f.content = f.content.replace(/\r?\n?$/, '\r\n') + ['*', 'id', 'name'].map((c) => `fv-x,${fx.TENANT},area,${c},aud-staff,yes,,,t,2026-11-12,t`).join('\r\n') + '\r\n';
  let asked = 0;
  const real = env.ctx.OwnerName_;
  env.ctx.OwnerName_ = function () { asked++; return real(); };
  return { env, asked: () => asked };
}

test('an allowed read does not look up the owner name; a refused read still names the owner @regression', () => {
  const { env, asked } = env1();
  const ok = env.ctx.sinkRead_({ v: 1, action: 'read', code: env.codes.staff, table: 'area' });
  assert.ok(Array.isArray(ok.rows));
  assert.equal(asked(), 0);
  assert.throws(() => env.ctx.sinkRead_({ v: 1, action: 'read', code: env.codes.staff, table: 'med_course' }),
    (e) => e.code === 'NOT_ALLOWED' && / has not allowed you to see this list\.$/.test(e.message));
  assert.equal(asked(), 1);
});
