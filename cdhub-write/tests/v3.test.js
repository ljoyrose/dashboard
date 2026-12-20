'use strict';
/**
 * v3 (the owner's answers to slip 02): permissions, per-person overrides, owner revoke of staff codes, the one-tap
 * "All the rest unmoved" log, moves queue by date, not-on-site rules. FAKE data only (tenant ten-test).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const DOCS = path.join(__dirname, '..', 'docs');
const VIS_FILE = path.join(DOCS, 'AA_2026-10-16_JOB4-PROPOSED-visibility-rows__claude-job4.csv');
const POL_FILE = path.join(DOCS, 'AA_2026-10-16_JOB4-PROPOSED-table_policy-rows__claude-job4.csv');
const rows = (env, title) => env.ctx.csvRecords_(env.text(title)).records;
const lines = (t) => t.split('\r\n').filter(Boolean);

function read(env, over = {}) {
  try { return { ok: true, result: env.ctx.sinkRead_(Object.assign({ v: 1, action: 'read', code: env.codes.staff, table: 'area' }, over)) }; }
  catch (e) { return env.ctx.errorBody_(e); }
}
const withRead = (props = {}) => standardEnv({ props: Object.assign({ READ_ENABLED: 'true' }, props) });
function setVisibility(env, rowsText) { env.file('BLD-field_visibility.csv')[0].content = [fx.VIS_HEADER].concat(rowsText).join('\r\n') + '\r\n'; }
let fvn = 0;
const fv = (table, field, aud, visible, cond = '', red = '') => `fv-v3-${++fvn},${fx.TENANT},${table},${field},${aud},${visible},${cond},${red},t,2026-10-16,t`;
const asOwner = (env) => { env.email = 'owner@example.test'; };

// ================================================================== STEP 1: the proposed permission rows (S02-3 A, S02-4 D)
test('proposed visibility rows: 44, none of fv-p018 to fv-p024, p050 and p051 add room size for the owner', () => {
  const text = fs.readFileSync(VIS_FILE, 'utf8');
  const recs = text.split('\r\n').filter(Boolean);
  assert.equal(recs.length - 1, 44);
  assert.equal(recs[0], fx.VIS_HEADER);
  const ids = recs.slice(1).map((l) => l.split(',')[0]);
  for (let n = 18; n <= 24; n++) assert.equal(ids.includes('fv-p' + String(n).padStart(3, '0')), false, 'fv-p0' + n);
  assert.equal(new Set(ids).size, 44);
  // kept: p001-p017 and p025-p049; added: p050-p051 (room size on the room card, owner only)
  const want = [];
  for (let n = 1; n <= 17; n++) want.push('fv-p' + String(n).padStart(3, '0'));
  for (let n = 25; n <= 51; n++) want.push('fv-p' + String(n).padStart(3, '0'));
  assert.deepEqual(ids, want);
  // no row at all gives staff anything on area_reading
  const staffTemp = recs.slice(1).filter((l) => { const c = l.split(','); return c[2] === 'area_reading' && c[4] === 'aud-staff'; });
  assert.deepEqual(staffTemp, []);
  // and no staff row has a "days" rule any more
  assert.equal(recs.slice(1).some((l) => /rows_days<=/.test(l)), false);
});

test('proposed CSVs keep CRLF line endings (no bare LF anywhere)', () => {
  [VIS_FILE, POL_FILE].forEach((f) => {
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(t.length > 0 && t.endsWith('\r\n'), path.basename(f) + ' ends with CRLF');
    assert.equal(t.replace(/\r\n/g, '').includes('\n'), false, path.basename(f) + ' has a bare LF');
    assert.equal(t.replace(/\r\n/g, '').includes('\r'), false, path.basename(f) + ' has a bare CR');
  });
});

test('table_policy tp-p01: staff do not read the temperature log, only the owner (all)', () => {
  const recs = fs.readFileSync(POL_FILE, 'utf8').split('\r\n').filter(Boolean);
  const env0 = standardEnv();
  const parsed = env0.ctx.csvRecords_(fs.readFileSync(POL_FILE, 'utf8')).records;
  const p01 = parsed.filter((r) => r.id === 'tp-p01')[0];
  assert.equal(p01.table_name, 'area_reading');
  assert.equal(p01.who_may_read_by_default, 'owner (all)');
  assert.ok(recs.length >= 3);
  const p02 = parsed.filter((r) => r.id === 'tp-p02')[0];
  assert.equal(p02.who_may_read_by_default, 'owner (all)');       // staff have no read rows for the check log either
});

test('staff cannot read any past temperature entry, not even their own, with the proposed rows', () => {
  const env = withRead();
  env.file('BLD-field_visibility.csv')[0].content = fs.readFileSync(VIS_FILE, 'utf8').split('ten-REPLACE-ME').join(fx.TENANT);
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '20', max_c: '22' } })).ok, true);
  const r = read(env, { table: 'area_reading' });
  assert.equal(r.code, 'NOT_ALLOWED');
  assert.equal(JSON.stringify(r).includes('20.0'), false);
  assert.equal(read(env, { table: 'area_reading', code: env.codes.owner }).result.count, 1);   // the owner sees it
});

test('a staff code can no longer send a correction (there is no entry for staff to point at); an OWNER code still can, and it saves at once (29 Nov 2026)', () => {
  const env = standardEnv();
  const ok = save(env, req(env));
  const fields = { area_id: 'area-t1', min_c: '20', max_c: '21' };
  const staff = save(env, req(env, { action: 'correct', corrects_id: ok.result.id, reason: 'typed it wrong', fields }));
  assert.equal(staff.code, 'NOT_ALLOWED');
  const before = lines(env.text('BLD-_pending.csv')).length;
  const owner = save(env, req(env, { code: env.codes.owner, action: 'correct', corrects_id: ok.result.id, reason: 'typed it wrong', fields }));
  assert.equal(owner.result.status, 'saved');   // owner decision 29 Nov 2026: an owner correction is written at once, never queued
  assert.equal(owner.result.corrects_id, ok.result.id);
  assert.ok(!rows(env, 'BLD-_pending.csv').some((e) => e.event === 'queued' && e.corrects_id === ok.result.id));
});

// ================================================================== STEP 2: per-person overrides
test('override GRANTS: a person row lets one named person read what their role cannot', () => {
  const env = withRead();
  setVisibility(env, [   // staff role: occupancy only
    fv('occupancy', 'subject_id', 'aud-staff', 'yes'), fv('occupancy', 'area_id', 'aud-staff', 'yes'), fv('occupancy', '*', 'aud-staff', 'yes')
  ]);
  assert.equal(read(env, { table: 'area_reading' }).code, 'NOT_ALLOWED');                  // role: nothing on temperatures
  const me = 'person:' + env.ids.staff;
  setVisibility(env, [
    fv('occupancy', 'subject_id', 'aud-staff', 'yes'), fv('occupancy', 'area_id', 'aud-staff', 'yes'), fv('occupancy', '*', 'aud-staff', 'yes'),
    fv('area_reading', 'area_id', me, 'yes'), fv('area_reading', 'min_c', me, 'yes'), fv('area_reading', 'max_c', me, 'yes'), fv('area_reading', '*', me, 'yes')
  ]);
  assert.equal(save(env, req(env, { code: env.codes.owner, fields: { area_id: 'area-t1', min_c: '20', max_c: '22' } })).ok, true);
  const r = read(env, { table: 'area_reading' });
  assert.equal(r.ok, true);
  assert.deepEqual(Array.from(r.result.fields), ['area_id', 'min_c', 'max_c']);
  assert.equal(r.result.count, 1);
  // a different member of staff with the same role gets nothing: the grant is for one person only
  const salt = env.props.CODE_SALT, reg = JSON.parse(env.props.STAFF_REGISTRY);
  reg[env.ctx.hashCode_('OTHERSTAFF1', salt)] = { id: 'sc-zzzzzz', who: 'Other Staff', role: 'STAFF', active: true };
  env.props.STAFF_REGISTRY = JSON.stringify(reg);
  assert.equal(read(env, { table: 'area_reading', code: 'OTHERSTAFF1' }).code, 'NOT_ALLOWED');
  assert.equal(read(env, { table: 'occupancy', code: 'OTHERSTAFF1' }).ok, true);            // their role rows still work
});

test('override DENIES: a person row takes away what the role allows (a column, or the whole list)', () => {
  const env = withRead();
  const me = 'person:' + env.ids.staff;
  setVisibility(env, [
    fv('subject', 'id', 'aud-staff', 'yes'), fv('subject', 'name', 'aud-staff', 'yes'), fv('subject', 'dob', 'aud-staff', 'yes'), fv('subject', '*', 'aud-staff', 'yes'),
    fv('occupancy', 'subject_id', 'aud-staff', 'yes'), fv('occupancy', '*', 'aud-staff', 'yes'),
    fv('subject', 'dob', me, 'no'),                      // this person must not see dates of birth
    fv('occupancy', '*', me, 'no')                       // ... nor the occupancy list at all
  ]);
  const s = read(env, { table: 'subject' });
  assert.deepEqual(Array.from(s.result.fields), ['id', 'name']);                            // dob gone, the rest from the role
  assert.equal(read(env, { table: 'occupancy' }).code, 'NOT_ALLOWED');                      // whole list denied for this person
  // someone else on the same role still has both
  const salt = env.props.CODE_SALT, reg = JSON.parse(env.props.STAFF_REGISTRY);
  reg[env.ctx.hashCode_('OTHERSTAFF1', salt)] = { id: 'sc-zzzzzz', who: 'Other Staff', role: 'STAFF', active: true };
  env.props.STAFF_REGISTRY = JSON.stringify(reg);
  assert.deepEqual(Array.from(read(env, { table: 'subject', code: 'OTHERSTAFF1' }).result.fields), ['id', 'name', 'dob']);
  assert.equal(read(env, { table: 'occupancy', code: 'OTHERSTAFF1' }).ok, true);
});

test('NO override: the role rows apply unchanged; other people\'s person rows and a person row for another list do not matter', () => {
  const env = withRead();
  const base = [fv('area', 'id', 'aud-staff', 'yes'), fv('area', 'code', 'aud-staff', 'yes'), fv('area', '*', 'aud-staff', 'yes')];
  setVisibility(env, base);
  const plain = read(env, { table: 'area' });
  setVisibility(env, base.concat([
    fv('area', 'code', 'person:sc-zzzzzz', 'no'),                  // someone else
    fv('occupancy', '*', 'person:' + env.ids.staff, 'yes'),         // this person, but a different list
    fv('area', 'code', 'person:', 'no'), fv('area', 'code', 'person', 'no'), fv('area', 'code', env.ids.staff, 'no')   // malformed audience values do not match
  ]));
  const withNoise = read(env, { table: 'area' });
  assert.equal(JSON.stringify(withNoise.result), JSON.stringify(plain.result));
  assert.deepEqual(Array.from(withNoise.result.fields), ['id', 'code']);
});

test('override rules: person row-rule beats the role row-rule; "no" beats "yes" inside the person rows; a person row with a condition stays hidden; default deny stays', () => {
  const env = withRead();
  const me = 'person:' + env.ids.staff;
  save(env, req(env, { code: env.codes.owner, fields: { area_id: 'area-t1', min_c: '20', max_c: '22' } }));
  const cols = (aud) => ['id', 'area_id', 'min_c', 'taken_by', 'taken_at'].map((f) => fv('area_reading', f, aud, 'yes'));
  // role: all rows. person: only their own rows (so zero, as the owner made the entry)
  setVisibility(env, cols('aud-staff').concat([fv('area_reading', '*', 'aud-staff', 'yes')]));
  assert.equal(read(env, { table: 'area_reading' }).result.count, 1);
  setVisibility(env, cols('aud-staff').concat([fv('area_reading', '*', 'aud-staff', 'yes'), fv('area_reading', '*', me, 'yes', 'own_rows_days<=14')]));
  assert.equal(read(env, { table: 'area_reading' }).result.count, 0);
  // inside the person rows, no beats yes
  setVisibility(env, cols('aud-staff').concat([fv('area_reading', '*', 'aud-staff', 'yes'), fv('area_reading', 'min_c', me, 'yes'), fv('area_reading', 'min_c', me, 'no')]));
  assert.equal(Array.from(read(env, { table: 'area_reading' }).result.fields).includes('min_c'), false);
  // a person "yes" with a condition cannot be applied, so the column is hidden even though the role says yes
  setVisibility(env, cols('aud-staff').concat([fv('area_reading', '*', 'aud-staff', 'yes'), fv('area_reading', 'min_c', me, 'yes', 'some condition')]));
  assert.equal(Array.from(read(env, { table: 'area_reading' }).result.fields).includes('min_c'), false);
  // a person row-rule we cannot understand denies the list (it does not fall back to the role)
  setVisibility(env, cols('aud-staff').concat([fv('area_reading', '*', 'aud-staff', 'yes'), fv('area_reading', '*', me, 'yes', 'garbage')]));
  assert.equal(read(env, { table: 'area_reading' }).code, 'NOT_ALLOWED');
  // person columns alone, with no row-rule anywhere, still mean nothing
  setVisibility(env, cols(me));
  assert.equal(read(env, { table: 'area_reading' }).code, 'NOT_ALLOWED');
});

test('a person row can grant a role that has no audience (a vet), but only that person, and a revoked code still gets nothing', () => {
  const env = withRead();
  const salt = env.props.CODE_SALT, reg = JSON.parse(env.props.STAFF_REGISTRY);
  reg[env.ctx.hashCode_('VETCODE12345', salt)] = { id: 'sc-vet111', who: 'Vera Vet', role: 'VET', active: true };
  env.props.STAFF_REGISTRY = JSON.stringify(reg);
  assert.equal(read(env, { code: 'VETCODE12345', table: 'area' }).code, 'NOT_ALLOWED');
  setVisibility(env, [fv('area', 'id', 'person:sc-vet111', 'yes'), fv('area', 'code', 'person:sc-vet111', 'yes'), fv('area', '*', 'person:sc-vet111', 'yes')]);
  assert.deepEqual(Array.from(read(env, { code: 'VETCODE12345', table: 'area' }).result.fields), ['id', 'code']);
  assert.equal(read(env, { code: 'VETCODE12345', table: 'subject' }).code, 'NOT_ALLOWED');
});

// ================================================================== STEP 2b: owner revoke of staff codes
const pendingEvents = (env) => rows(env, 'BLD-_pending.csv');

test('revoke: the owner switches a code off; it is refused on read AND write straight away; the entry is kept', () => {
  const env = withRead({ TABLE_ON_occupancy: 'true' });
  assert.equal(read(env).ok, true);
  assert.equal(save(env, req(env)).ok, true);
  asOwner(env);
  const r = env.ctx.ui_revokeCode(env.ids.staff);
  assert.equal(r.ok, true);
  assert.equal(r.result.status, 'revoked');
  assert.equal(r.result.logged, true);
  assert.equal(read(env).code, 'BAD_CODE');                                      // read refused at once
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t2', min_c: '19', max_c: '21' } })).code, 'BAD_CODE');   // write refused at once
  assert.equal(save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-b', area_id: 'area-t2' } })).code, 'BAD_CODE');
  // the entry is still in the registry, with revoked_at / revoked_by, and nothing was deleted
  const reg = JSON.parse(env.props.STAFF_REGISTRY), entry = Object.keys(reg).map((h) => reg[h]).filter((e) => e.id === env.ids.staff)[0];
  assert.equal(entry.active, false);
  assert.match(entry.revoked_at, /^2026-10-15T23:30:00\+01:00$/);
  assert.equal(entry.revoked_by, 'owner@example.test');
  assert.equal(Object.keys(reg).length, 2);
  // the owner's own code is untouched
  assert.equal(read(env, { code: env.codes.owner, table: 'area_reading' }).ok, true);
  // the failed tries above count as wrong codes like any other
});

test('revoke is logged in the approvals queue file (kind code_revoke) and the log holds no code and no hash', () => {
  const env = standardEnv();
  asOwner(env);
  const before = env.text('BLD-_pending.csv');
  assert.equal(env.ctx.ui_revokeCode(env.ids.staff).ok, true);
  const after = env.text('BLD-_pending.csv');
  assert.ok(after.startsWith(before));                                           // appended, nothing changed above
  const ev = pendingEvents(env).pop();
  assert.equal(ev.kind, 'code_revoke');
  assert.equal(ev.event, 'revoked');
  assert.equal(ev.row_id, env.ids.staff);
  assert.equal(ev.by, 'owner@example.test');
  assert.equal(ev.role, 'OWNER');
  // neither the code, nor its hash, nor the salt, nor the person's name is in the log
  const salt = env.props.CODE_SALT;
  [env.codes.staff, env.ctx.hashCode_(env.codes.staff, salt), salt, 'Sam Staff'].forEach((secret) => assert.equal(after.includes(secret), false, secret));
  // the queue's own list is not confused by it
  assert.equal(env.ctx.sinkPendingList_().length, 0);
});

test('a non-owner cannot revoke: not a staff code, not an owner CODE, not a staff Google account, not an empty session', () => {
  const env = standardEnv();
  const snapshot = JSON.stringify(env.drive), props = JSON.stringify(env.props);
  ['', 'sam@example.test'].forEach((who) => {
    env.email = who;
    assert.equal(env.ctx.ui_revokeCode(env.ids.owner).code, 'NOT_OWNER', who);
    assert.equal(env.ctx.ui_staffList().code, 'NOT_OWNER', who);
  });
  // the save endpoint has no revoke action, whatever code is sent
  const post = (body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  ['revoke', 'revoke_code', 'code_revoke', 'staff'].forEach((action) => {
    [env.codes.staff, env.codes.owner].forEach((code) => {
      const out = post(req(env, { action, code, row_id: env.ids.staff, id: env.ids.staff }));
      assert.equal(out.ok, false);
    });
  });
  assert.equal(JSON.stringify(env.drive), snapshot);
  assert.equal(JSON.stringify(env.props), props);                                // not one setting moved
  assert.equal(read(withRead()).ok, true);
});

test('revoke edge cases: unknown id, malformed id, already switched off (no second log line), failed log still switches the code off', () => {
  const env = standardEnv();
  asOwner(env);
  assert.equal(env.ctx.ui_revokeCode('sc-nope99').code, 'NOT_FOUND');
  ['', 'x', '../../etc', "sc-'; DROP", undefined].forEach((bad) => assert.equal(env.ctx.ui_revokeCode(bad).code, 'INVALID', String(bad)));
  assert.equal(env.ctx.ui_revokeCode(env.ids.staff).ok, true);
  const n = pendingEvents(env).length;
  assert.equal(env.ctx.ui_revokeCode(env.ids.staff).code, 'ALREADY_REVOKED');
  assert.equal(pendingEvents(env).length, n);                                    // no second line
  // the queue file is missing: the code is still switched off, and the answer says it was not logged
  const env2 = standardEnv();
  env2.drive = env2.drive.filter((f) => f.title !== 'BLD-_pending.csv');
  asOwner(env2);
  const r = env2.ctx.ui_revokeCode(env2.ids.staff);
  assert.equal(r.ok, true);
  assert.equal(r.result.logged, false);
  assert.equal(save(env2, req(env2)).code, 'BAD_CODE');
});

test('the staff list shows names, roles, ids and state only: never a code, a hash or the salt', () => {
  const env = standardEnv();
  asOwner(env);
  const out = env.ctx.ui_staffList();
  assert.equal(out.ok, true);
  const list = Array.from(out.result.staff);
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((s) => s.who).sort(), ['Olive Owner', 'Sam Staff']);
  const text = JSON.stringify(out), salt = env.props.CODE_SALT;
  [env.codes.staff, env.codes.owner, env.ctx.hashCode_(env.codes.staff, salt), salt].forEach((x) => assert.equal(text.includes(x), false));
  list.forEach((s) => assert.match(s.id, /^sc-[a-z0-9]{6}$/));
  env.ctx.ui_revokeCode(env.ids.staff);
  assert.equal(Array.from(env.ctx.ui_staffList().result.staff).filter((s) => s.active === false).length, 1);
});

test('adminAssignCodeIds gives ids to codes made before ids existed, and changes nothing else', () => {
  const env = standardEnv();
  const reg = JSON.parse(env.props.STAFF_REGISTRY);
  Object.keys(reg).forEach((h) => { delete reg[h].id; });
  env.props.STAFF_REGISTRY = JSON.stringify(reg);
  assert.equal(save(env, req(env)).ok, true);                                    // old codes still work without an id
  assert.equal(rows(env, 'BLD-area_reading.csv')[0].taken_by, 'Sam Staff');
  env.ctx.adminAssignCodeIds();
  const after = JSON.parse(env.props.STAFF_REGISTRY);
  Object.keys(after).forEach((h) => { assert.match(after[h].id, /^sc-[a-z0-9]{6}$/); assert.equal(after[h].who, reg[h].who); assert.equal(after[h].role, reg[h].role); });
  assert.deepEqual(Object.keys(after).sort(), Object.keys(reg).sort());           // same hashes
  const ids = Object.keys(after).map((h) => after[h].id);
  env.ctx.adminAssignCodeIds();                                                   // run again: nothing changes
  assert.deepEqual(Object.keys(JSON.parse(env.props.STAFF_REGISTRY)).map((h) => JSON.parse(env.props.STAFF_REGISTRY)[h].id), ids);
});

test('adminRevokeStaff (editor) also keeps the entry and stamps revoked_at', () => {
  const env = standardEnv();
  const fsrc = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Admin.gs'), 'utf8');
  require('node:vm').runInContext(fsrc.replace("var NAME = 'Example Name';      // <- change this\n  var reg = registry_(), hit = 0;", "var NAME = 'Sam Staff';\n  var reg = registry_(), hit = 0;").replace(/function admin(\w+)\(/g, 'function admin$1_t('), env.ctx);
  env.ctx.adminRevokeStaff_t();
  assert.equal(save(env, req(env)).code, 'BAD_CODE');
  const reg = JSON.parse(env.props.STAFF_REGISTRY);
  assert.equal(Object.keys(reg).length, 2);
  assert.ok(Object.keys(reg).map((h) => reg[h]).filter((e) => e.who === 'Sam Staff')[0].revoked_at);
});

// ================================================================== STEP 3: owner edit stays OFF by default
test('the owner-edit switch is OFF by default: nothing in a fresh setup turns it on, and with it off the owner cannot edit', () => {
  const env = standardEnv();
  assert.equal('OWNER_EDIT_ENABLED' in env.props, false);
  assert.equal(env.ctx.ownerEditEnabled_(), false);
  assert.equal(env.ctx.BLD.PROP.OWNER_EDIT_ENABLED, 'OWNER_EDIT_ENABLED');
  const first = save(env, req(env));
  asOwner(env);
  const snapshot = JSON.stringify(env.drive);
  assert.equal(env.ctx.ui_edit('area_reading', first.result.id, { min_c: '1', max_c: '2' }).code, 'EDIT_OFF');
  assert.equal(env.ctx.ui_editList('area_reading').code, 'EDIT_OFF');
  assert.equal(JSON.stringify(env.drive), snapshot);
  ['false', 'FALSE', 'yes', '1', ''].forEach((v) => { env.props.OWNER_EDIT_ENABLED = v; assert.equal(env.ctx.ownerEditEnabled_(), false, v); });
  env.props.OWNER_EDIT_ENABLED = 'true';
  assert.equal(env.ctx.ownerEditEnabled_(), true);
  // the owner edit never reaches the daily check log (only temperatures and moves)
  assert.equal(env.ctx.ui_edit('occupancy_check', 'chk-1', { note: 'x' }).code, 'FILE_NOT_ALLOWED');
});

// ================================================================== STEP 4: "All the rest unmoved" (S02-1)
function bulkDogs(env, n) {
  let text = env.text('BLD-subject.csv');
  for (let i = 1; i <= n; i++) text += `sub-bulk-${String(i).padStart(4, '0')},${fx.TENANT},Bulk ${i},2022-01-01,Female,9990000${String(i).padStart(8, '0')}\r\n`;
  env.file('BLD-subject.csv')[0].content = text;
  return Array.from({ length: n }, (_, i) => `sub-bulk-${String(i + 1).padStart(4, '0')}`);
}
const check = (env, fields, over = {}) => save(env, req(env, Object.assign({ table: 'occupancy_check', fields }, over)));

test('occupancy_check is on the allow-list behind its own switch, OFF by default', () => {
  const env = standardEnv();
  assert.ok(env.ctx.allowedFiles_().indexOf('BLD-occupancy_check.csv') >= 0);
  assert.equal(env.ctx.tableOn_(env.ctx.TABLES.occupancy_check), false);
  const before = env.text('BLD-occupancy_check.csv');
  assert.equal(check(env, { dog_ids: ['sub-test-a'] }).code, 'TABLE_OFF');
  assert.equal(env.text('BLD-occupancy_check.csv'), before);
  assert.equal(env.writes.length, 0);
  assert.deepEqual(Array.from(env.ctx.TABLES.occupancy_check.columns), fx.OCCUPANCY_CHECK_HEADER);
  assert.deepEqual(Array.from(Object.keys(env.ctx.PROPOSED_TABLES)), ['staff', 'parties', 'products', 'lots', 'stock_movements', 'courses', 'doses', 'prescriptions', 'product_dose_bands', 'certificate_kinds', 'certificates']);
});

test('ONE tap with 150 dogs appends exactly ONE row: who (code id), when, the dog list, the moved count', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy_check: 'true' } });
  const dogs = bulkDogs(env, 150);
  const before = env.text('BLD-occupancy_check.csv');
  const shuffled = dogs.slice().reverse();                                       // order sent does not matter
  const r = check(env, { dog_ids: shuffled, moved_count: 7, note: 'rain all day' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.status, 'saved');
  const after = env.text('BLD-occupancy_check.csv');
  assert.ok(after.startsWith(before));
  assert.equal(lines(after).length, 2);                                          // header + ONE row
  assert.equal(env.writes.length, 1);
  const row = rows(env, 'BLD-occupancy_check.csv')[0];
  assert.match(row.id, /^chk-[a-z2-9]{8}$/);
  assert.equal(row.tenant_id, fx.TENANT);
  assert.equal(row.confirmed_at, '2026-10-15T23:30:00+01:00');                  // ISO with offset, set by the script
  assert.equal(row.confirmed_by, env.ids.staff);                                 // the staff code id, not the name, not the code
  assert.equal(row.moved_count, '7');
  assert.equal(row.note, 'rain all day');
  assert.deepEqual(row.dog_ids.split('|'), dogs);                                // pipe-separated, sorted, all 150
  assert.equal(row.dog_ids.split('|').length, 150);
  assert.equal(after.includes(env.codes.staff), false);
  // the same 150 again straight away is a repeat tap
  assert.equal(check(env, { dog_ids: dogs }).code, 'DUPLICATE');
  // through the real web entry point, under the body limit
  const body = JSON.stringify(req(env, { table: 'occupancy_check', fields: { dog_ids: dogs.slice(0, 149), moved_count: 1 } }));
  assert.ok(body.length < env.ctx.BLD.LIMITS.MAX_BODY_CHARS);
  assert.equal(JSON.parse(env.ctx.doPost({ postData: { contents: body } }).getContent()).ok, true);
});

test('a 500-dog list fits the body limit; 501 dogs, an empty list, an unknown dog and fields the script sets are all refused with nothing written', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy_check: 'true' } });
  const dogs = bulkDogs(env, 501);
  assert.ok(JSON.stringify(req(env, { table: 'occupancy_check', fields: { dog_ids: dogs } })).length < env.ctx.BLD.LIMITS.MAX_BODY_CHARS);
  assert.match(check(env, { dog_ids: dogs }).fields.dog_ids, /Too many dogs/);
  assert.match(check(env, { dog_ids: [] }).fields.dog_ids, /needed/);
  assert.match(check(env, { dog_ids: '' }).fields.dog_ids, /needed/);
  assert.match(check(env, { dog_ids: ['sub-test-a', 'sub-nope', 'sub-nope2', 'sub-nope3', 'sub-nope4'] }).fields.dog_ids, /Not found.*sub-nope.*and 1 more/);
  assert.match(check(env, { dog_ids: ['sub-test-a'], moved_count: 'many' }).fields.moved_count, /whole number/);
  assert.match(check(env, { dog_ids: ['sub-test-a'], confirmed_at: '2020-01-01T00:00:00Z' }).fields.confirmed_at, /system fills/);
  assert.match(check(env, { dog_ids: ['sub-test-a'], confirmed_by: 'someone else' }).fields.confirmed_by, /system fills/);
  assert.match(check(env, { dog_ids: ['sub-test-a'], note: '=HYPERLINK("x")' }).fields.note, /formula/);
  assert.equal(check(env, { dog_ids: ['sub-test-a|sub-test-b'] }).ok, true);    // a pipe-separated string works too
  assert.equal(rows(env, 'BLD-occupancy_check.csv')[0].dog_ids, 'sub-test-a|sub-test-b');
  assert.equal(rows(env, 'BLD-occupancy_check.csv')[0].moved_count, '0');         // default
  assert.equal(env.writes.length, 1);                                             // only the one good request wrote
});

test('the daily check: other kennels\' dogs are not accepted, there is no correction of a check, and a list is never edited', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy_check: 'true' } });
  env.file('BLD-subject.csv')[0].content += `sub-other,ten-other,Other,2020-01-01,Female,1\r\n`;
  assert.match(check(env, { dog_ids: ['sub-other'] }).fields.dog_ids, /Not found/);
  const ok = check(env, { dog_ids: ['sub-test-a'] });
  assert.equal(ok.ok, true);
  const c = save(env, req(env, { table: 'occupancy_check', code: env.codes.owner, action: 'correct', corrects_id: ok.result.id, reason: 'oops', fields: { dog_ids: ['sub-test-b'] } }));
  assert.equal(c.code, 'CORRECT_NOT_SUPPORTED');
  assert.equal(lines(env.text('BLD-occupancy_check.csv')).length, 2);
  env.writes.forEach((w) => assert.ok(w.next.startsWith(w.old)));                // append-only
});

test('the daily check can be read by the owner only if the owner adds rows; staff get nothing by default', () => {
  const env = withRead({ TABLE_ON_occupancy_check: 'true' });
  assert.equal(check(env, { dog_ids: ['sub-test-a'] }).ok, true);
  assert.equal(read(env, { table: 'occupancy_check' }).code, 'NOT_ALLOWED');
  setVisibility(env, ['id', 'confirmed_at', 'confirmed_by', 'dog_ids'].map((f) => fv('occupancy_check', f, 'aud-admin', 'yes')).concat([fv('occupancy_check', '*', 'aud-admin', 'yes')]));
  const r = read(env, { table: 'occupancy_check', code: env.codes.owner });
  assert.equal(r.result.count, 1);
  assert.equal(r.result.rows[0].confirmed_by, env.ids.staff);
  assert.equal(read(env, { table: 'occupancy_check' }).code, 'NOT_ALLOWED');
});

// ================================================================== STEP 5: moves queue for the first 14 days, then straight in (S02-2 A)
const mv = (env, s, a) => save(env, req(env, { table: 'occupancy', fields: { subject_id: s, area_id: a } }));
const DAY = 86400000;

test('occupancy moves go straight in on both sides of MOVES_QUEUE_UNTIL', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy: 'true', MOVES_QUEUE_UNTIL: '2026-10-20' } });
  assert.equal(env.ctx.modeFor_(env.ctx.TABLES.occupancy), 'direct');
  const r0 = mv(env, 'sub-test-b', 'area-t2');
  assert.equal(r0.result.status, 'saved');
  env.nowMs = Date.UTC(2026, 9, 20, 12, 0, 0);
  assert.equal(mv(env, 'sub-test-e', 'area-t1').result.status, 'saved');
  env.nowMs = Date.UTC(2026, 9, 21, 12, 0, 0);
  const r = mv(env, 'sub-test-b', 'area-t3-1');
  assert.equal(r.result.status, 'saved');
  const last = rows(env, 'BLD-occupancy.csv').pop();
  assert.equal(last.subject_id, 'sub-test-b');
  assert.equal(last.moved_in, '2026-10-21');
  const mode = (e) => JSON.parse(e.ctx.doGet({ parameter: {} }).getContent()).tables.filter((t) => t.key === 'occupancy')[0].mode;
  assert.equal(mode(env), 'direct');
  env.nowMs = Date.UTC(2026, 9, 18, 12, 0, 0);
  assert.equal(mode(env), 'direct');
});

test('occupancy stays direct when the queue date is missing or MODE_occupancy is pending; other tables are unchanged', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy: 'true' } });
  const spec = env.ctx.TABLES.occupancy;
  env.nowMs = Date.UTC(2027, 0, 1, 12, 0, 0);
  assert.equal(env.ctx.modeFor_(spec), 'direct');
  ['not a date', '2026-13-45', '20/10/2026', ''].forEach((v) => { env.props.MOVES_QUEUE_UNTIL = v; assert.equal(env.ctx.modeFor_(spec), 'direct', v); });
  env.props.MODE_occupancy = 'pending';
  env.props.MOVES_QUEUE_UNTIL = '2099-01-01';
  assert.equal(env.ctx.modeFor_(spec), 'direct');
  assert.equal(env.ctx.modeFor_(env.ctx.TABLES.area_reading), 'direct');
  assert.equal(env.ctx.modeFor_(env.ctx.TABLES.occupancy_check), 'direct');
});

test('adminStartMovesQueue sets the last queued day to 14 days counting today, and day 15 goes straight in', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy: 'true' } });
  env.ctx.adminStartMovesQueue();
  assert.equal(env.props.MOVES_QUEUE_UNTIL, '2026-10-28');                       // 15 Oct + 13
  const spec = env.ctx.TABLES.occupancy;
  env.nowMs = Date.UTC(2026, 9, 28, 12, 0, 0);                                   // day 14
  assert.equal(env.ctx.modeFor_(spec), 'direct');                                // occupancy ignores the queue date
  env.nowMs = Date.UTC(2026, 9, 29, 12, 0, 0);                                   // day 15
  assert.equal(env.ctx.modeFor_(spec), 'direct');
  // a clock change in the middle (25 Oct 2026) cannot move the date: calendar arithmetic
  env.nowMs = Date.UTC(2026, 9, 23, 23, 30, 0);                                  // 00:30 BST on the 24th
  env.ctx.adminStartMovesQueue();
  assert.equal(env.props.MOVES_QUEUE_UNTIL, '2026-11-06');
  assert.equal(env.ctx.addDays_('2026-12-25', 10), '2027-01-04');
  assert.equal(env.ctx.addDays_('2028-02-27', 2), '2028-02-29');
});

// ================================================================== STEP 6: not on site (S02-7 B) - server side
test('permanently gone = sold, owned_by_family, Collected, deceased: such a dog is never asked to move', () => {
  const env = standardEnv({ props: { TABLE_ON_occupancy: 'true', MODE_occupancy: 'direct' } });
  env.file('BLD-occupancy.csv')[0].content += `occ-z1,${fx.TENANT},sub-test-e,,deceased,2026-10-02,,,\r\n`;
  assert.match(save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-e', area_id: 'area-t1' } })).fields.subject_id, /no longer on site/);
  env.file('BLD-occupancy.csv')[0].content += `occ-z2,${fx.TENANT},sub-test-b,area-t1,,2026-10-12,,Deceased,\r\n`;
  assert.match(save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-b', area_id: 'area-t2' } })).fields.subject_id, /no longer on site/);
  ['sold', 'owned_by_family', 'DECEASED'].forEach((k) => assert.equal(env.ctx.permanentlyGone_({ off_site_kind: k }), true, k));
  ['Collected', 'collected', 'Deceased'].forEach((c) => assert.equal(env.ctx.permanentlyGone_({ classification: c }), true, c));
  assert.equal(env.ctx.permanentlyGone_({ off_site_kind: 'off_site_temp' }), false);   // away at the vet is NOT permanent
  assert.equal(env.ctx.permanentlyGone_({ classification: 'SLA label, not a place' }), false);
  assert.equal(env.ctx.permanentlyGone_(null), false);
});

test('config: version bumped, the new switch is documented, and nothing secret is in the repository files', () => {
  const env = standardEnv();
  assert.equal(env.ctx.BLD.VERSION, '1.5.106');   // 1.5.0 (1 Dec 2026): the owner's dated occupancy stays; 1.5.1 (3 Dec 2026): a checked file trusted 10 min; 1.5.2: read_tail split; 1.5.3: London dates without a call per cell; 1.5.4: warm-up finds the saved-to files; 1.5.6: owner corrections read fast; 1.5.7: a run-out Google sign-in says sign in again; 1.5.8: readings judged on save; 1.5.9: diet table (feeding); 1.5.10: each step before the lock timed; 1.5.11: list items turned down are listed; 1.5.12: registers; 1.5.13: a blank time at the top of the last rows no longer reads the whole log; 1.5.14: one cache trip, not thirty; 1.5.15: a list copy kept 6 h like the warm-up, and a checked file trusted 65 min; 1.5.16: save-drill test copy settings hook (live unchanged); 1.5.17: check settings trusted 10 min, and a removed row clears its table's copies; 1.5.18: Breed Better set-up tables (score_scheme, score_band, score_criterion, score_point); 1.5.19: a setting changed twice the same day; 1.5.20: feeding design tables (feed_products, feeding_plans, feeding_plan_lines) beside diet; 1.5.21: a list checks its saved requests in one batch, and an id sent twice in one list is saved once; 1.5.22: lookup files change times from one Drive search per save; 1.5.23: each kept lookup copy parsed once per save; 1.5.24: who sees what (field_visibility, append-only hard lock); 1.5.25: an animal's own status (subject_status, owner, append only); 1.5.26: today's zone worked out once a minute, not once per date cell; 1.5.27: script properties read once per save; 1.5.28: the London day worked out in the script, not by a call per comparison; 1.5.29: a read builds its refusal only when it refuses; 1.5.30: a two-files-one-name refusal kept for the save; 1.5.31: a list's refusals logged in one cache read and write; 1.5.32: a dog photo must be a real picture, and its save is timed; 1.5.33: check settings copy kept 6 hours, trusted 10 minutes; 1.5.34: room moves pass only when some wait; 1.5.35: staff words kept in the cache, sent on every read; 1.5.36: the words count species from the kept dog-to-species set; 1.5.37: a whole-site tick reads the rooms ahead only when it uses them; 1.5.38: one change-time search per check save, and a settings check renews its trust; 1.5.39: a settings edit the save's search reports is used at once, and no renewal; 1.5.40: an inspector link with one species carries that species' words; 1.5.41: a move off site may carry the day it left (import); 1.5.42: a sheet write timed by step (pre-check, set, flush, read-back); 1.5.43: a TEST-only change search probe, refused on live; 1.5.44: the two steps before a sheet write timed (in_forget, in_allowed); 1.5.45: the rooms' youngest dogs kept by change time and counted ahead by the warm-up; 1.5.46: ?status=1 lists staff-needed check_log columns no visibility row shows (visibilityGaps); 1.5.47: the settings file may be called BLD-setting.csv or BLD-breeding_rule.csv, not both; 1.5.48: the owner turns features on or off on her owner page, each change logged; 1.5.49: switches in one settings call per save, the retention list in the one search, warm-up parts timed; 1.5.50: Set up makes a feature's missing empty lists from the owner page; 1.5.51: a list write times the same two steps and counts the rows written; 1.5.52: refusal wording (the owner, they; ask whoever set up the app) and the product name from BLD.PRODUCT_SCORES_NAME; 1.5.53: source tags written as App, <who> (and added in App when no host is sent); 1.5.54: repeating courses (repeat, repeat_n, repeat_weekday, doses, how_recorded on med_course; how_recorded on dispense), optional columns without request_id, owner-only values, and Add new fields on the switch page; 1.5.55: Set up and a not-ready feature name each list by its plain label, never a file name; switch labels say Areas, as the hub does; 1.5.56: after a Sheet append, the row above and the new rows in one read; 1.5.57: a TEST-copy-only drill route tries Add new fields on the two lists that have them; 1.5.58: the owner's switches and Set up start the change log when there is none yet; 1.5.59: an hourly file check the owner turns on or off renews each file's trusted window; 1.5.60: one Drive listing renews every file's trust (hourly check and warm-up), anything not where it was checked on its own; 1.5.61: the warm-up checks every file in that one listing and reuses its change times; 1.5.62: the listing also remembers a file whose id had lapsed, and keeps every id it renews; 1.5.63: change times one save's search gave are shared with the next saves for 60 s, cleared by any write to that table; 1.5.64: the warm-up's lists and files parts in one cache trip (the save's cache memo), and the listing's search and fallback timed apart; 1.5.66: a title the warm-up's listing finds absent is not searched again in that run; 1.5.67: fewer calls per save (filter asked once per 10 min, write mark in one putAll, sheet size only when a row does not fit); 1.5.82: the owner's Collected leaving is written at once and may carry the licence label; 1.5.84: a correction of a recent row reads only the last rows; 1.5.85: a link's record is looked for in the last rows first; 1.5.86: a file's duplicate check reads the last rows, then only the checked columns; 1.5.87: a save never needs a reason (corrections, amends, ends, a visit's purpose, an inspection Stop); 1.5.88: a file is checked and made in Drive before the save lock, a repeat found inside it set aside as ZZ_DUP_; 1.5.90: a dog link reads its links list once, its kinds and dogs from the kept copies; 1.5.91: the publish asks for one warm-up once the new version is live; 1.5.92: a link's checks before the lock, its kinds from the kept copy; 1.5.93: a photo kept and linked in one call; 1.5.95: an approvals-log event is added through the log's last rows; 1.5.96: a dog photo whose save fails is renamed ZZ_DUP_, never binned; 1.5.97 (17 Dec 2026): no save's ?status timing entry is lost; 1.5.97 (17 Dec 2026): the hourly file check skips only within 5 min of a warm-up; (shipped as 1.5.99) 1.5.100 (17 Dec 2026): change times shared 10 min (a hand edit in the sheet may take up to 10 min to be seen; app saves at once); 1.5.101: a link may end the day before it starts (never in force): a photo removed on the day it was kept, and a same-day main photo replacement; 1.5.98: a temperature correction keeps the reading it corrects (deleteOnCorrect off) and copies its file links to the correction (shipped as 1.5.102); 1.5.103 (18–19 Dec 2026): first save of the day faster (timing from before room moves; check_log header kept; filter checked every 6 h; waiting-moves mark 6 h, set by the warm-up); 1.5.104 (19-20 Dec 2026): timed jobs (hourly file check, warm-up, nightly backup) re-created on the new code once per version after a publish; 1.5.89: not needed (check_log outcome not_needed and its Undo, staff add or end *.not_needed need rows, vaccination next_dose_not_needed), built-in data_check and bb_check, owner edits judged again (shipped as 1.5.105); 1.5.104: each end (a file link, a dog link, a dog status) is one line in the approvals log with who, when and why; a log that fails never stops the end (logged:false) (shipped as 1.5.106)
  const dir = path.join(__dirname, '..', fs.existsSync(path.join(__dirname, '..', 'code')) ? 'code' : '', 'apps-script');
  const cfg = fs.readFileSync(path.join(dir, 'Config.gs'), 'utf8');
  assert.match(cfg, /MOVES_QUEUE_UNTIL/);
  fs.readdirSync(dir).forEach((f) => {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.equal(/AKfycb|1[A-Za-z0-9_-]{32,}\.(?:apps|google)/.test(t), false, f);   // no real Script URL / Drive id
  });
});
