'use strict';
/**
 * 3 Dec 2026, owner request 3 ("out-of-range temps trigger no action"): every room reading is judged as it is saved, by
 * the same rule the staff page shows (staff/lib/temp-judge.js and the temperature module's limitFor), and the computed
 * columns are filled: applied_limit_id, in_range Y/N, compliant Y/N (a breach only: below, or a puppy bed spot out;
 * over the maximum is cooling action), mitigation_required Y when out of range. A room-empty row stays blank.
 * Invented rows only. The fixture clock is 15 Oct 2026; dog A (adult) is in T2, dog B (adult) in T1.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');
const J = require(path.join(__dirname, '..', '..', 'cdhub', 'staff', 'lib', 'temp-judge.js'));

const BAND_H = 'id,tenant_id,band,age_from_days,age_to_days,min_temp,max_temp,area_id,from_date,to_date';
function envT(o = {}) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct', RECORD_EDIT_ON: 'true' }, o.props || {}) });
  if (o.bands !== false) {
    env.addFile('BLD-temperature_band.csv', [BAND_H,
      `tb-adult,${fx.TENANT},Four weeks and over,29,,10,26,,2026-01-01,`,
      `tb-pup,${fx.TENANT},Under 4 weeks,0,28,26,28,,2026-01-01,`,
      `tb-old,${fx.TENANT},Old adult,29,,12,24,,2025-01-01,2025-12-31`].join('\r\n') + '\r\n');
  }
  // a puppy born 1 Oct 2026 in T3.1 since that day
  const s = env.file('BLD-subject.csv')[0];
  s.content = s.content.replace(/\r\n$/, '') + `\r\nsub-test-p,${fx.TENANT},Test P,2026-10-01,Female,999000000000009\r\n`;
  const occ = env.file('BLD-occupancy.csv')[0];
  occ.content = occ.content.replace(/\r\n$/, '') + `\r\nocc-p1,${fx.TENANT},sub-test-p,area-t3-1,,2026-10-01,,,\r\n`;
  return env;
}
function rows(env) {
  const f = env.file('BLD-area_reading.csv')[0];
  const [h, ...rs] = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rs.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
}
const cols = (r) => [r.applied_limit_id, r.in_range, r.compliant, r.mitigation_required];
function add(env, fields) {
  const r = save(env, req(env, { fields }));
  assert.equal(r.ok, true, JSON.stringify(r));
  return rows(env).filter((x) => x.id === r.result.id)[0];
}

test('a reading is judged as it is saved: in band, below, and over the adult row @regression', () => {
  const env = envT();
  assert.deepEqual(cols(add(env, { area_id: 'area-t2', min_c: '11.0', max_c: '14.2' })), ['tb-adult', 'Y', 'Y', 'N']);
  assert.deepEqual(cols(add(env, { area_id: 'area-t1', min_c: '9.5', max_c: '14.2' })), ['tb-adult', 'N', 'N', 'Y'], 'below the minimum is a breach');
  assert.deepEqual(cols(add(env, { area_id: 'area-t3-1', min_c: '11', max_c: '14', spot_c: '27' })).slice(1), ['Y', 'Y', 'N']);
});

test('over the maximum is out of range and needs action, but is not a breach (cooling action, Temps A)', () => {
  const env = envT();
  assert.deepEqual(cols(add(env, { area_id: 'area-t2', min_c: '20.0', max_c: '27.0' })), ['tb-adult', 'N', 'Y', 'Y']);
});

test('a puppy room: the youngest dog picks the puppy row for the bed spot; the room is judged on the adult row', () => {
  const one = (f) => cols(add(envT(), Object.assign({ area_id: 'area-t3-1' }, f)));   // one reading per room per slot: a fresh log each
  assert.deepEqual(one({ min_c: '11', max_c: '14', spot_c: '27' }), ['tb-pup', 'Y', 'Y', 'N']);
  assert.deepEqual(one({ min_c: '12', max_c: '15', spot_c: '25.5' }), ['tb-pup', 'N', 'N', 'Y'], 'bed spot below the puppy row');
  assert.deepEqual(one({ min_c: '13', max_c: '16', spot_c: '28.5' }), ['tb-pup', 'N', 'N', 'Y'], 'bed spot above the puppy row');
  assert.deepEqual(one({ min_c: '14', max_c: '17' }), ['tb-pup', 'Y', 'Y', 'N'], 'no bed spot reading is not counted as outside');
  assert.deepEqual(one({ min_c: '9', max_c: '17', spot_c: '27' }), ['tb-pup', 'N', 'N', 'Y'], 'the room itself below the adult row');
});

test('a room-empty reading, or no band rows at all, leaves the four columns blank', () => {
  const env = envT();
  assert.deepEqual(cols(add(env, { area_id: 'area-t2', room_empty: 'yes' })), ['', '', '', '']);
  assert.deepEqual(cols(add(env, { area_id: 'area-t1', room_empty: 'yes', min_c: '5', max_c: '6' })), ['', '', '', '']);
  const bare = envT({ bands: false });
  assert.deepEqual(cols(add(bare, { area_id: 'area-t2', min_c: '5.0', max_c: '6.0' })), ['', '', '', '']);
});

test('a list save (add_many) judges every reading in it', () => {
  const env = envT();
  const r = save(env, { v: 1, request_id: 'many-temp-0001', code: env.codes.staff, action: 'add_many', items: [
    { request_id: 'many-temp-0001-a', table: 'area_reading', fields: { area_id: 'area-t2', min_c: '11', max_c: '14' } },
    { request_id: 'many-temp-0001-b', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '8', max_c: '14' } }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const got = rows(env).map((x) => [x.area_id].concat(cols(x).slice(1)));
  assert.deepEqual(got, [['area-t2', 'Y', 'Y', 'N'], ['area-t1', 'N', 'N', 'Y']]);
});

test('the owner editing a reading judges it again, and the changed columns are in the audit row', () => {
  const env = envT();
  env.addFile('BLD-audit_log.csv', 'id,tenant_id,at,person_id,sign_in_id,device_id,action,table_name,record_id,before,after,reason\r\n');
  const saved = add(env, { area_id: 'area-t2', min_c: '11.0', max_c: '14.2' });
  let out;
  try { out = { ok: true, result: env.ctx.sinkRecordEdit_({ code: env.codes.owner, table: 'area_reading', record_id: saved.id, fields: { min_c: '9.0' } }) }; }
  catch (e) { out = env.ctx.errorBody_(e); }
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.ok(out.result.changed.includes('compliant'), JSON.stringify(out.result));
  assert.deepEqual(cols(rows(env).filter((x) => x.id === saved.id)[0]), ['tb-adult', 'N', 'N', 'Y']);
});

test('an owner edit in place (owner page) judges the reading again, so the breach mark is never stale @regression', () => {
  const env = envT({ props: { OWNER_EDIT_ENABLED: 'true' } });
  const saved = add(env, { area_id: 'area-t2', min_c: '11.0', max_c: '14.2' });
  assert.deepEqual(cols(saved), ['tb-adult', 'Y', 'Y', 'N']);
  const out = env.ctx.sinkOwnerEdit_('area_reading', saved.id, { min_c: '9.0' }, 'owner@example.test');
  assert.equal(out.status, 'edited');
  assert.ok(out.changed.includes('compliant'), JSON.stringify(out));
  assert.deepEqual(cols(rows(env).filter((x) => x.id === saved.id)[0]), ['tb-adult', 'N', 'N', 'Y']);
  env.ctx.sinkOwnerEdit_('area_reading', saved.id, { min_c: '11.0' }, 'owner@example.test');
  assert.deepEqual(cols(rows(env).filter((x) => x.id === saved.id)[0]), ['tb-adult', 'Y', 'Y', 'N'], 'put back in band: no longer a breach');
});

test('the script judges exactly as the staff page (temp-judge.js) on every combination', () => {
  const env = standardEnv();
  const vals = ['', '9.9', '10', '10.1', '25.9', '26', '26.1', '27', '28', '28.1', 'x'];
  const adult = { min: 10, max: 26 }, pup = { min: 26, max: 28 };
  const cases = [[adult, adult, false], [pup, adult, true], [adult, null, false], [null, adult, false], [null, null, false], [pup, adult, false]];
  let n = 0;
  cases.forEach(([band, ad, puppy]) => vals.forEach((mn) => vals.forEach((mx) => ['', '25', '26.5', '29'].forEach((sp) => {
    const r = { min: mn, max: mx, spot: sp };
    assert.equal(env.ctx.tempJudge_(r, band, ad, puppy), J.judge(r, band, ad, puppy), JSON.stringify([r, band, ad, puppy]));
    n++;
  }))));
  assert.ok(n > 2000);
});

test('the rooms\' dogs are counted once and kept; a room move clears them', () => {
  const env = envT({ props: { MODE_occupancy: 'direct', TABLE_ON_occupancy: 'true' } });
  add(env, { area_id: 'area-t2', min_c: '11', max_c: '14' });
  const young = () => Object.keys(env.cache).filter((k) => k.indexOf('tempyoung:') === 0);
  assert.equal(young().length, 1, Object.keys(env.cache).join(','));
  const mv = save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-a', area_id: 'area-t1' } }));
  assert.equal(mv.ok, true, JSON.stringify(mv));
  assert.equal(young().length, 0, 'a room move clears the kept count');
});
