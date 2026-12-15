'use strict';
/**
 * Owner 8 Dec 2026: staff saw "12 days late" because no field_visibility row let staff read check_log covered_ids and
 * exceptions, so every whole-site record looked like it named no dog. Script 1.5.46: a check_log read notes which
 * staff-needed check_log columns no staff row shows, in the script cache (one put, no file read), and ?status=1 lists them
 * as visibilityGaps: column names only. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,covered_ids,exceptions';
const BASE = ['*', 'id', 'check_type_id', 'subject_id', 'area_id', 'outcome', 'happened_at', 'taken_at'];

function env1(cols) {
  const env = standardEnv({ props: { READ_ENABLED: 'true' } });
  env.addFile('BLD-check_log.csv', LOG_H + '\r\n' + `clg-x1,${fx.TENANT},cty-1,,,,,ok,,,2026-11-12T09:00:00Z,Sam Staff,,,site_tap,sub-test-a|sub-test-b,\r\n`);
  const f = env.file('BLD-field_visibility.csv')[0];
  f.content = f.content.replace(/\r?\n?$/, '\r\n') + cols.map((c, i) => `fv-g${i},${fx.TENANT},check_log,${c},aud-staff,yes,,,t,2026-11-12,t`).join('\r\n') + '\r\n';
  return env;
}
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
const read = (env) => env.ctx.sinkRead_({ v: 1, action: 'read', code: env.codes.staff, table: 'check_log' });

test('?status=1 lists the staff-needed check_log columns no staff row shows, names only; [] once they are shown @regression', () => {
  const env = env1(BASE);
  assert.equal(status(env).visibilityGaps, null);                       // no check_log read yet: not known
  read(env);
  const st = status(env);
  assert.deepEqual(st.visibilityGaps, ['check_log.covered_ids', 'check_log.exceptions']);
  assert.ok(!/sub-test|Sam Staff|clg-x1/.test(JSON.stringify(st.visibilityGaps)), 'names only, no values');
  const ok = env1(BASE.concat(['covered_ids', 'exceptions']));
  read(ok);
  assert.deepEqual(status(ok).visibilityGaps, []);
});

test('the note costs a check_log read one cache put and no file read; ?status=1 still reads no file @regression', () => {
  const count = (withNote) => {
    const env = env1(BASE);
    let files = 0;
    const realRead = env.ctx.store_read_;
    env.ctx.store_read_ = function () { files++; return realRead.apply(this, arguments); };
    if (!withNote) env.ctx.visGapsNote_ = function () {};
    read(env);
    const out = { files, puts: env.cacheCalls.put, drive: env.drive.length };
    files = 0;
    status(env);
    out.statusFiles = files;
    return out;
  };
  const off = count(false), on = count(true);
  assert.equal(on.files, off.files, 'no extra file read');
  assert.equal(on.puts, off.puts + 1, 'one cache put');
  assert.equal(on.statusFiles, 0, '?status=1 reads no file');
});
