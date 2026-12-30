'use strict';
/** 30 Nov 2026 (the owner): an inspector sees a kept temperature photo only after the reading is confirmed as matching it
 *  (evidence_checked) AND the owner approves it (inspector_view), and only on a link that shows temperatures with the
 *  photo column ticked. Withdraw is at once. An amended reading's old photo is never sent. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const crlf = (lines) => lines.join('\r\n') + '\r\n';
const H = {
  link: 'id,tenant_id,code_id,label,ends,created_at,set_by,from_at,to_at,supersedes_id,grant_type_id,person_id,visitor_name,organisation,sign_in_id,card_tag_id,as_of_from,as_of_to,purpose_text,grant_basis,identity_assurance,id_checked_by,accompanied_by,retention_until,email_code,ended_at,ended_by,end_reason,tz,issued_by,delegation_id,updated_at',
  subj: 'id,tenant_id,link_id,subject_id,from_date,to_date', field: 'id,tenant_id,link_id,table_name,field_name,redaction', access: 'id,tenant_id,link_id,code_id,table_name,rows,at'
};
const LINKS_H = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at';
const L = (id, from, role, to, toDate) => `${id},${fx.TENANT},area_reading,${from},${role},files,${to},2026-10-01,${toDate || ''},test,Owner,2026-10-01,,,,,`;

function setup(linkRows) {
  const env = standardEnv({ props: { READ_ENABLED: 'true' } });
  env.email = 'owner@example.test';
  const put = (name, lines) => { const f = env.file(name); if (f.length) { f[0].content = crlf(lines); f[0].sheet = undefined; } else env.addFile(name, crlf(lines)); };
  put('BLD-inspect_link.csv', [H.link]); put('BLD-inspect_link_subject.csv', [H.subj]); put('BLD-inspect_link_field.csv', [H.field]); put('BLD-inspect_access.csv', [H.access]);
  put('BLD-breeding_rule.csv', ['id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date',
    `brl-x1,${fx.TENANT},external.default_hours.inspector,168,2026-01-01,test,,,,`, `brl-x2,${fx.TENANT},external.max_hours.inspector,720,2026-01-01,test,,,,`]);
  put('BLD-area.csv', ['id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', `area-r1,${fx.TENANT},Test Room 1,,1,,,,,,`]);
  put('BLD-area_reading.csv', ['id,tenant_id,area_id,min_c,max_c,taken_at,taken_by,corrects_id',
    `rdg-1,${fx.TENANT},area-r1,17.5,23.9,2026-10-10T08:00:00+01:00,Test Staff,`,
    `rdg-2,${fx.TENANT},area-r1,18,22,2026-10-10T16:00:00+01:00,Test Staff,`]);
  put('BLD-files.csv', ['id,tenant_id,kind,drive_file_id,mime,taken_on', `fil-1,${fx.TENANT},photo,DRVPHOTO1,image/jpeg,2026-10-10`, `fil-2,${fx.TENANT},photo,DRVPHOTO2,image/jpeg,2026-10-10`]);
  put('BLD-links.csv', [LINKS_H].concat(linkRows));
  env.drive.push({ id: 'DRVPHOTO1', title: 'p1.jpg', content: '', bytes: Buffer.from('JPEGBYTES-1'), mime: 'image/jpeg', thumb: Buffer.from('THUMB-1') });
  env.drive.push({ id: 'DRVPHOTO2', title: 'p2.jpg', content: '', bytes: Buffer.from('JPEGBYTES-2'), mime: 'image/jpeg' });
  return env;
}
const make = (env, fields) => env.ctx.sinkInspectMake_({ label: 'Council visit', ends: '2026-10-20', subjects: ['sub-test-a'], fields: fields || { subject: ['name'], area_reading: ['room', 'min_c', 'max_c', 'photo'] } }, 'owner@example.test').code;
const call = (fn) => { try { return { ok: true, result: fn() }; } catch (e) { return { ok: false, code: e.code }; } };
const pass = (env, rid) => { const l = env.text('BLD-inspect_link.csv').trim().split(/\r?\n/); return env.ctx.inspectPhotoPass_(l[l.length - 1].split(',')[0], rid); };
const raw = (env, code, id, size) => call(() => env.ctx.sinkInspectPhoto_({ v: 1, action: 'inspect_photo', code, reading_id: id, size }));
const photo = (env, code, rid, size) => raw(env, code, pass(env, rid), size);
const read = (env, code) => env.ctx.sinkRead_({ v: 1, action: 'read', code, table: 'area_reading' });
const BOTH = [L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l2', 'rdg-1', 'evidence_checked', 'fil-1'), L('l3', 'rdg-1', 'inspector_view', 'fil-1'),
  L('l4', 'rdg-2', 'evidence', 'fil-2'), L('l5', 'rdg-2', 'evidence_checked', 'fil-2')];

test('an approved photo: the list names its reading, the photo comes as bytes (thumbnail, or the full photo), and is logged @regression', () => {
  const env = setup(BOTH), code = make(env);
  const rows = JSON.parse(JSON.stringify(read(env, code).rows));
  assert.deepEqual(rows.map((r) => r.photo), ['', pass(env, 'rdg-1')]);
  assert.match(rows[1].photo, /^p[0-9a-f]{32}$/);
  assert.equal(raw(env, code, 'rdg-1').code, 'NOT_ALLOWED');
  assert.equal(JSON.stringify(rows).includes('DRVPHOTO'), false, 'never a Drive id');
  const t = photo(env, code, 'rdg-1');
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.equal(Buffer.from(t.result.data_base64, 'base64').toString(), 'THUMB-1');
  assert.equal(Buffer.from(photo(env, code, 'rdg-1', 'full').result.data_base64, 'base64').toString(), 'JPEGBYTES-1');
  assert.match(env.text('BLD-inspect_access.csv'), /,area_reading_photo,1,/);
  assert.equal(raw(env, make(env), rows[1].photo).code, 'NOT_ALLOWED');
});

test('checked but not approved, or approved without the check: refused @regression', () => {
  const env = setup(BOTH.concat([L('l6', 'rdg-2', 'inspector_view', 'fil-1')])), code = make(env);
  assert.equal(photo(env, code, 'rdg-2').code, 'NOT_ALLOWED');
  const env2 = setup([L('l1', 'rdg-1', 'evidence', 'fil-1'), L('l3', 'rdg-1', 'inspector_view', 'fil-1')]);
  assert.equal(photo(env2, make(env2), 'rdg-1').code, 'NOT_ALLOWED');
});

test('Withdraw (inspector_view ended today) and an amended reading: refused at once @regression', () => {
  // ended on its first day: off from that day on (the harness day is later)
  const env = setup(BOTH.map((r) => (r.startsWith('l3,') ? r.replace(/,2026-10-01,,test/, ',2026-10-01,2026-10-01,test') : r))), code = make(env);
  assert.equal(photo(env, code, 'rdg-1').code, 'NOT_ALLOWED');
  const env2 = setup(BOTH);
  const f = env2.file('BLD-area_reading.csv')[0];
  f.content += crlf([`rdg-9,${fx.TENANT},area-r1,17.5,23.8,2026-10-10T08:30:00+01:00,Owner,rdg-1`]);
  assert.equal(photo(env2, make(env2), 'rdg-1').code, 'NOT_ALLOWED');
});

test('the owner must tick the photo column on the link; staff codes and the owner sign-in cannot use this action @regression', () => {
  const env = setup(BOTH), code = make(env, { subject: ['name'], area_reading: ['room', 'min_c'] });
  assert.equal(photo(env, code, 'rdg-1').code, 'NOT_ALLOWED');
  assert.equal(call(() => env.ctx.sinkInspectPhoto_({ v: 1, action: 'inspect_photo', code: fx.CODE || 'test-code-1', reading_id: pass(env, 'rdg-1') })).ok, false);
});
