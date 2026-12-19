'use strict';
/**
 * 8 Dec 2026 (TEST drill on 1.5.45: in_updated stayed 170-210 ms above in_updated_search on every warm room reading;
 * traced to BLD-retention_setting.csv, asked on its own through the age cap's retention years). A room or visitor
 * reading now asks every change time it needs in the one search. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

function envR() {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const t = env.props.TENANT_ID;
  env.addFile('BLD-thermometer.csv', 'id,tenant_id,area_id,label\r\nth-test-1,' + t + ',area-t1,T1\r\n');
  env.addFile('BLD-temperature_band.csv', 'id,tenant_id,band,age_from_days,age_to_days,min_temp,max_temp,area_id,from_date,to_date\r\ntb-a,' + t + ',A,29,,10,26,,2026-01-01,\r\n');
  if (!env.file(env.ctx.BLD.RETENTION_FILE).length) env.addFile(env.ctx.BLD.RETENTION_FILE, 'id,tenant_id,section,keep_years,from_date,basis\r\nret-test-1,' + t + ',temperature,2,2026-01-01,test\r\n');
  return env;
}
const post = (env, b) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(b) } }).getContent());

test('a warm room reading asks no file\'s change time on its own @regression', () => {
  const env = envR();
  assert.equal(post(env, req(env, {})).ok, true);
  const real = env.ctx.store_changeTime_, own = [];
  env.ctx.store_changeTime_ = function (t) { if (!(env.ctx.LKAT_ && Object.prototype.hasOwnProperty.call(env.ctx.LKAT_, t))) own.push(t); return real.apply(this, arguments); };
  [[1, 'area-t2'], [11, 'area-t3-1']].forEach(([m, area]) => {
    env.nowMs += m * 60000; own.length = 0;
    const r = post(env, req(env, { fields: { area_id: area, min_c: '21.4', max_c: '24.1' } }));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(own, [], m + ' min after: every change time from the one search');
  });
});

test('the reading uses a retention period edited by hand within 10 minutes (1.5.100: change times shared 10 minutes)', () => {
  const env = envR();
  assert.equal(post(env, req(env, {})).ok, true);
  const got = [], real = env.ctx.retentionYears_;
  env.ctx.retentionYears_ = function () { const y = real.apply(this, arguments); got.push(y); return y; };
  const f = env.file(env.ctx.BLD.RETENTION_FILE)[0];
  f.content = f.content.replace(',temperature,2,', ',temperature,1,');
  env.nowMs += 600000;
  assert.equal(post(env, req(env, { fields: { area_id: 'area-t2', min_c: '21.4', max_c: '24.1' } })).ok, true);
  assert.ok(got.length >= 1 && got.every((y) => y === 1), 'the edited period within 10 minutes: ' + got.join(','));
});
