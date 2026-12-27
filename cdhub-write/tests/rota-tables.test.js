'use strict';
/**
 * 20 Dec 2026 (rota PR 2): the duty_assignment and leave tables, who may save what, and the self_rows read rule.
 * People on the rota are staff codes (owner decision 20 Dec 2026); managers are named in rule row rota.managers.
 * Invented people and rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 11, 21, 10, 0, 0);
const HUB = 'hub-client.apps.googleusercontent.test';
const OWNER_TOKEN = 'fake-token-owner-token-000000000001';
const STRANGER_TOKEN = 'fake-token-stranger-token-00000003';
const GOOGLE = { tokens: {
  [OWNER_TOKEN]: { aud: HUB, email: 'owner@example.test', name: 'Olive Owner' },
  [STRANGER_TOKEN]: { aud: HUB, email: 'stranger@example.test', name: 'Stranger' }
} };
const DUTY = 'BLD-duty_assignment.csv', LEAVE = 'BLD-leave.csv';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';

/** A world with both tables on, two managers, a second staff member, and rows added as Sheets. */
function world(opts) {
  const o = opts || {};
  const props = o.off ? {} : { TABLE_ON_duty_assignment: 'true', TABLE_ON_leave: 'true' };
  const env = standardEnv({ nowMs: NOW, google: GOOGLE, props: Object.assign({ READ_ENABLED: 'true', HUB_CLIENT_ID: HUB }, props) });
  const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Admin.gs'), 'utf8');
  const mk = (name, role) => {
    const s = src.replace("var NAME = 'Example Name';", `var NAME = '${name}';`).replace("var ROLE = 'STAFF';", `var ROLE = '${role}';`);
    vm.runInContext(s.replace(/function admin(\w+)\(/g, 'function admin$1_t('), env.ctx);
    return env.ctx.adminAddStaffCode_t();
  };
  env.codes.mgr = mk('Mia Manager', 'STAFF');
  env.codes.mg2 = mk('Max Manager', 'STAFF');
  env.codes.other = mk('Pat Staff', 'STAFF');
  const reg = JSON.parse(env.props.STAFF_REGISTRY);
  Object.keys(reg).forEach((h) => {
    const w = reg[h].who;
    env.ids[w === 'Sam Staff' ? 'staff' : w === 'Olive Owner' ? 'owner' : w === 'Mia Manager' ? 'mgr' : w === 'Max Manager' ? 'mg2' : 'other'] = reg[h].id;
  });
  const managers = o.managers === undefined ? `person:${env.ids.mgr}|person:${env.ids.mg2}` : o.managers;
  const rules = [RULE_H, `brl-rota-1,${fx.TENANT},rota.managers,${managers},2026-12-01,t,,2026-12-01T00:00,t,`];
  const old = env.file('BLD-breeding_rule.csv');
  if (old && old[0]) old[0].content = rules.join('\r\n') + '\r\n'; else env.addFile('BLD-breeding_rule.csv', rules.join('\r\n') + '\r\n');
  env.addSheet(DUTY, [env.ctx.TABLES.duty_assignment.columns.slice()]);
  env.addSheet(LEAVE, [env.ctx.TABLES.leave.columns.slice()]);
  return env;
}
const duty = (env, over) => Object.assign({ shift_code: 'DAY', person_id: env.ids.staff, dow: '1', status: 'on' }, over);
const hol = (env, over) => Object.assign({ person_id: env.ids.staff, leave_type: 'holiday', from_date: '2027-01-04', to_date: '2027-01-08', hours: '45', status: 'requested' }, over);
const sick = (env, over) => Object.assign({ person_id: env.ids.staff, leave_type: 'sick', from_date: '2026-12-22', hours: '9', status: 'approved' }, over);
const put = (env, who, table, fields) => save(env, req(env, { code: env.codes[who], table, fields }));
const col = (env, table, name) => env.ctx.TABLES[table].columns.indexOf(name);
/** A save was refused, with this field named and its message matching. */
function refused(r, field, re) {
  assert.equal(r.ok, false, 'expected a refusal: ' + JSON.stringify(r));
  const msg = (r.fields && r.fields[field]) || '';
  assert.match(msg, re, `refusal on ${field}: ${JSON.stringify(r)}`);
}
const idOf = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r.result.id; };

test('both tables are off until switched on: nothing is written to either', () => {
  const env = world({ off: true });
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env)).code, 'TABLE_OFF');
  assert.equal(put(env, 'owner', 'leave', hol(env)).code, 'TABLE_OFF');
  assert.equal(env.rows(DUTY).length, 1);
  assert.equal(env.rows(LEAVE).length, 1);
});

test('the owner and the named managers can change the rota; other staff cannot', () => {
  const env = world();
  assert.match(idOf(put(env, 'owner', 'duty_assignment', duty(env))), /^dty-/);
  idOf(put(env, 'mgr', 'duty_assignment', duty(env, { dow: '2' })));
  refused(put(env, 'staff', 'duty_assignment', duty(env, { dow: '3' })), 'person_id', /rota managers can change the rota/);
  assert.equal(env.rows(DUTY).length, 3);
  assert.equal(env.rows(DUTY)[1][col(env, 'duty_assignment', 'set_by')], env.ids.owner);
});

test('with no managers named, only the owner changes the rota', () => {
  const env = world({ managers: '' });
  refused(put(env, 'mgr', 'duty_assignment', duty(env)), 'person_id', /rota managers can change the rota/);
  idOf(put(env, 'owner', 'duty_assignment', duty(env)));
});

test('a rota row is either one day or a weekday pattern, for a staff code', () => {
  const env = world();
  refused(put(env, 'owner', 'duty_assignment', duty(env, { dow: '' })), 'dow', /date, or a day of the week/);
  refused(put(env, 'owner', 'duty_assignment', duty(env, { on_date: '2026-12-22' })), 'on_date', /date only/);
  idOf(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22' })));
  refused(put(env, 'owner', 'duty_assignment', duty(env, { person_id: 'Sam Staff' })), 'person_id', /whose shift/);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { shift_code: 'NIGHT' })).ok, false);
});

test('a correction must point at an earlier row of the same person', () => {
  const env = world();
  const first = idOf(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22' })));
  refused(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', corrects_id: 'dty-nope' })), 'corrects_id', /not found/);
  refused(put(env, 'owner', 'duty_assignment', duty(env, { person_id: env.ids.other, dow: '', on_date: '2026-12-22', corrects_id: first })), 'corrects_id', /same person/);
  idOf(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', status: 'off', corrects_id: first })));
});

test('a row can be changed once: a second change of the same row is refused, on both lists @regression', () => {
  const env = world();
  const day = idOf(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22' })));
  idOf(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', status: 'off', corrects_id: day })));
  refused(put(env, 'mgr', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', corrects_id: day })), 'corrects_id', /already has a change/);
  const ask = idOf(put(env, 'staff', 'leave', hol(env)));
  idOf(put(env, 'mgr', 'leave', hol(env, { status: 'approved', corrects_id: ask })));
  refused(put(env, 'mg2', 'leave', hol(env, { status: 'declined', corrects_id: ask })), 'corrects_id', /already has a change/);
});

test('staff ask for their own holiday only: no sickness, no one else, never approved', () => {
  const env = world();
  idOf(put(env, 'staff', 'leave', hol(env)));
  refused(put(env, 'staff', 'leave', hol(env, { status: 'approved' })), 'status', /ask for your own holiday/);
  refused(put(env, 'staff', 'leave', hol(env, { person_id: env.ids.other })), 'status', /ask for your own holiday/);
  refused(put(env, 'staff', 'leave', sick(env)), 'status', /ask for your own holiday/);
  const rows = env.rows(LEAVE);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][col(env, 'leave', 'approved_by')], '');
});

test('managers record sickness for anyone and approve staff holiday, not their own, another manager\'s or the owner\'s', () => {
  const env = world();
  const ask = idOf(put(env, 'staff', 'leave', hol(env)));
  idOf(put(env, 'mgr', 'leave', hol(env, { status: 'approved', corrects_id: ask })));
  idOf(put(env, 'mgr', 'leave', sick(env, { person_id: env.ids.mg2 })));
  refused(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr, status: 'approved' })), 'status', /your own holiday/);
  idOf(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr })));
  refused(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mg2, status: 'approved' })), 'status', /approved by .* only/);
  refused(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.owner, status: 'approved' })), 'status', /approved by .* only/);
  refused(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.owner })), 'status', /records .* holiday/);
  const approved = env.rows(LEAVE)[2];
  assert.equal(approved[col(env, 'leave', 'approved_by')], env.ids.mgr);
  assert.notEqual(approved[col(env, 'leave', 'approved_at')], '');
});

test('a manager cannot use a change to undo leave they could not have approved @regression', () => {
  const env = world();
  const ownerHol = idOf(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.owner, status: 'approved' })));
  const mg2Hol = idOf(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.mg2, status: 'approved' })));
  const ownReq = idOf(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr })));
  // a sick row over the owner's approved holiday (the holiday would vanish)
  refused(put(env, 'mgr', 'leave', sick(env, { person_id: env.ids.owner, corrects_id: ownerHol })), 'leave_type', /same kind of leave/);
  // a request over another manager's approved holiday (the approval would be undone)
  refused(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mg2, corrects_id: mg2Hol })), 'corrects_id', /cannot change that entry/);
  // a declined sick row over another manager's holiday
  refused(put(env, 'mgr', 'leave', sick(env, { person_id: env.ids.mg2, status: 'declined', corrects_id: mg2Hol })), 'leave_type', /same kind of leave/);
  // an approved sick row over their own holiday request
  refused(put(env, 'mgr', 'leave', sick(env, { person_id: env.ids.mgr, corrects_id: ownReq })), 'leave_type', /same kind of leave/);
  assert.equal(env.rows(LEAVE).length, 4);
});

test('a manager may still change what they could approve: a staff holiday, and anyone\'s sickness', () => {
  const env = world();
  const staffHol = idOf(put(env, 'mgr', 'leave', hol(env, { status: 'approved' })));
  idOf(put(env, 'mgr', 'leave', hol(env, { status: 'approved', hours: '36', corrects_id: staffHol })));
  const s = idOf(put(env, 'owner', 'leave', sick(env, { person_id: env.ids.mg2 })));
  idOf(put(env, 'mgr', 'leave', sick(env, { person_id: env.ids.mg2, hours: '4.5', corrects_id: s })));
});

test('staff cannot hide their own sick row by changing it into a holiday request @regression', () => {
  const env = world();
  const s = idOf(put(env, 'owner', 'leave', sick(env)));
  refused(put(env, 'staff', 'leave', hol(env, { corrects_id: s })), 'leave_type', /same kind of leave/);
  const approved = idOf(put(env, 'owner', 'leave', hol(env, { status: 'approved' })));
  refused(put(env, 'staff', 'leave', hol(env, { corrects_id: approved })), 'corrects_id', /cannot change that entry/);
  const mine = idOf(put(env, 'staff', 'leave', hol(env)));
  idOf(put(env, 'staff', 'leave', hol(env, { hours: '36', corrects_id: mine })));   // their own request, still a request
});

test('the owner approves anything, a manager\'s and their own holiday included', () => {
  const env = world();
  const ask = idOf(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr })));
  idOf(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.mgr, status: 'approved', corrects_id: ask })));
  idOf(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.owner, status: 'approved' })));
});

test('the owner too keeps the kind of leave when changing a row', () => {
  const env = world();
  const h = idOf(put(env, 'owner', 'leave', hol(env, { status: 'approved' })));
  refused(put(env, 'owner', 'leave', sick(env, { corrects_id: h })), 'leave_type', /same kind of leave/);
});

test('a change must point at a row of this kennel', () => {
  const env = world();
  const h = idOf(put(env, 'owner', 'leave', hol(env, { status: 'approved' })));
  const rows = env.rows(LEAVE);
  rows[1][col(env, 'leave', 'tenant_id')] = 'tenant-elsewhere';
  refused(put(env, 'owner', 'leave', hol(env, { status: 'approved', hours: '36', corrects_id: h })), 'corrects_id', /not found/);
});

test('leave needs hours above 0, and sickness is never a request', () => {
  const env = world();
  refused(put(env, 'owner', 'leave', hol(env, { hours: '0' })), 'hours', /more than 0/);
  refused(put(env, 'owner', 'leave', sick(env, { status: 'requested' })), 'status', /recorded, not asked for/);
  refused(put(env, 'owner', 'leave', hol(env, { to_date: '2027-01-01' })), 'to_date', /cannot be before/);
});

/* ---------- reading: a phone sees its own rows only ---------- */
function visRows(env, lines) {
  const f = env.file('BLD-field_visibility.csv')[0];
  const extra = lines.map(([table, field, aud, cond], i) => `fv-rota-${i},${fx.TENANT},${table},${field},${aud},yes,${cond || ''},,t,2026-12-20,t`);
  f.content = f.content.replace(/\r\n$/, '') + '\r\n' + extra.join('\r\n') + '\r\n';
}
function read(env, who, table) {
  try { return { ok: true, result: env.ctx.sinkRead_({ v: 1, action: 'read', code: env.codes[who], table }) }; }
  catch (x) { return env.ctx.errorBody_(x); }
}
const LEAVE_STAFF_COLS = ['person_id', 'leave_type', 'from_date', 'to_date', 'hours', 'status'];
function staffLeaveWorld() {
  const env = world();
  put(env, 'owner', 'duty_assignment', duty(env));
  put(env, 'owner', 'duty_assignment', duty(env, { person_id: env.ids.other }));
  put(env, 'staff', 'leave', hol(env));
  put(env, 'owner', 'leave', sick(env, { note: 'private' }));
  put(env, 'owner', 'leave', hol(env, { person_id: env.ids.other, status: 'approved' }));
  return env;
}

test('self_rows: a staff phone reads its own shifts and its own holiday, never sickness, notes or others', () => {
  const env = staffLeaveWorld();
  visRows(env, [['duty_assignment', '*', 'aud-staff', 'self_rows']].concat(['shift_code', 'person_id', 'on_date', 'dow', 'status'].map((c) => ['duty_assignment', c, 'aud-staff']))
    .concat([['leave', '*', 'aud-staff', 'self_rows&key_in=holiday']]).concat(LEAVE_STAFF_COLS.map((c) => ['leave', c, 'aud-staff'])));
  const d = read(env, 'staff', 'duty_assignment');
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.deepEqual(Array.from(d.result.rows, (r) => r.person_id), [env.ids.staff]);
  assert.equal(d.result.scope, 'your own rows');
  const l = read(env, 'staff', 'leave');
  assert.equal(l.ok, true, JSON.stringify(l));
  assert.deepEqual(Array.from(l.result.rows, (r) => r.leave_type), ['holiday']);
  assert.equal(JSON.stringify(l.result).includes('private'), false);
  assert.equal(l.result.rows[0].note, undefined);
});

test('self_rows and self_rows&key_in for one audience: the narrower rule wins, so sickness stays hidden @regression', () => {
  for (const order of [['self_rows', 'self_rows&key_in=holiday'], ['self_rows&key_in=holiday', 'self_rows']]) {
    const env = staffLeaveWorld();
    visRows(env, order.map((cond) => ['leave', '*', 'aud-staff', cond]).concat(LEAVE_STAFF_COLS.map((c) => ['leave', c, 'aud-staff'])));
    const l = read(env, 'staff', 'leave');
    assert.equal(l.ok, true, JSON.stringify(l));
    assert.deepEqual(Array.from(l.result.rows, (r) => r.leave_type), ['holiday'], order.join(' then '));
  }
});

test('self_rows with no code id on the reader shows no rows at all', () => {
  const env = staffLeaveWorld();
  visRows(env, [['leave', '*', 'aud-staff', 'self_rows']].concat(LEAVE_STAFF_COLS.map((c) => ['leave', c, 'aud-staff'])));
  const reg = JSON.parse(env.props.STAFF_REGISTRY);
  Object.keys(reg).forEach((h) => { if (reg[h].who === 'Sam Staff') delete reg[h].id; });
  env.props.STAFF_REGISTRY = JSON.stringify(reg);
  const l = read(env, 'staff', 'leave');
  if (l.ok) assert.equal(l.result.rows.length, 0, JSON.stringify(l));
  else assert.equal(l.code, 'NOT_ALLOWED');
});

test('a manager given person rows reads everyone\'s leave, sickness included', () => {
  const env = world();
  put(env, 'owner', 'leave', sick(env));
  put(env, 'staff', 'leave', hol(env));
  visRows(env, [['leave', '*', 'person:' + env.ids.mgr, '']].concat(LEAVE_STAFF_COLS.concat(['note']).map((c) => ['leave', c, 'person:' + env.ids.mgr])));
  const r = read(env, 'mgr', 'leave');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Array.from(r.result.rows, (x) => x.leave_type).sort(), ['holiday', 'sick']);
});

test('self_rows is refused on a list with no person column, so nothing is shown', () => {
  const env = world();
  visRows(env, [['area', '*', 'aud-staff', 'self_rows'], ['area', 'label', 'aud-staff']]);
  const r = read(env, 'staff', 'area');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NOT_ALLOWED');
});

/* ---------- owner page: Add read rules ---------- */
const VIS18 = 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason,,,row_id,role_code,from_date,to_date,source';
const AUDIT_H = 'id,tenant_id,at,person_id,sign_in_id,device_id,action,table_name,record_id,before,after,reason';
/** A rota world whose permissions file has the full live header and a staff settings rule (key_prefix). */
function rulesWorld(opts) {
  const o = opts || {};
  const env = staffLeaveWorld();
  const lines = [VIS18,
    `fv-s1,${fx.TENANT},breeding_rule,*,aud-staff,yes,${o.cond || 'key_prefix=job.|size_label.'},,t,2026-12-01,t,,,,,,,`,
    ...['id', 'rule_key', 'value', 'effective_from', 'to_date'].map((c, i) => `fv-s${i + 2},${fx.TENANT},breeding_rule,${c},aud-staff,yes,,,t,2026-12-01,t,,,,,,,`)];
  env.file('BLD-field_visibility.csv')[0].content = lines.join('\r\n') + '\r\n';
  env.addFile('BLD-audit_log.csv', AUDIT_H + '\r\n');
  env.email = 'owner@example.test';
  return env;
}
const visText = (env) => env.file('BLD-field_visibility.csv')[0].content;

test('Add read rules: a copy first, then staff read their own shifts and holiday and managers read all @regression', () => {
  const env = rulesWorld();
  const before = visText(env);
  const r = env.ctx.ui_rotaReadRules();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.managers, 2);
  assert.equal(r.result.settings, 'added');
  assert.match(r.result.message, /^\d+ read rules added\. Staff settings now include the rota\.$/);
  assert.equal(env.copies.length, 1);
  assert.match(env.copies[0].name, /^BAK_RR_BLD-field_visibility_\d{8}-\d{6}_pre-rota$/);
  assert.equal(env.subfolders['BLD-backups'].files[0].content, before);
  const d = read(env, 'staff', 'duty_assignment');
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.deepEqual(Array.from(d.result.rows, (x) => x.person_id), [env.ids.staff]);
  const l = read(env, 'staff', 'leave');
  assert.deepEqual(Array.from(l.result.rows, (x) => x.leave_type), ['holiday']);
  assert.equal(l.result.rows[0].note, undefined);
  const m = read(env, 'mgr', 'leave');
  assert.equal(m.ok, true, JSON.stringify(m));
  assert.deepEqual(Array.from(m.result.rows, (x) => x.leave_type).sort(), ['holiday', 'holiday', 'sick']);
  assert.ok(m.result.rows.some((x) => x.note === 'private'));
  const md = read(env, 'mg2', 'duty_assignment');
  assert.equal(md.result.rows.length, 2);
  const audit = env.ctx.csvRecords_(env.file('BLD-audit_log.csv')[0].content).records;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, 'rota_read_rules');
  assert.equal(audit[0].reason, '');
  const added = env.ctx.csvRecords_(visText(env)).records.filter((x) => !/^fv-(s\d|t\d)/.test(x.id) && (x.table_name === 'duty_assignment' || x.table_name === 'leave'));
  assert.ok(added.length > 0);
  const goId = env.ctx.ownerGoId_('owner@example.test');
  assert.match(goId, /^go-[0-9a-f]{6}$/);
  added.forEach((x) => { assert.equal(x.set_by, goId); assert.equal(x.source, ''); assert.equal(x.reason, ''); });
});

test('Add read rules: the staff settings rule ends yesterday and a new one with rota. starts today, so staff read rota rows', () => {
  const env = rulesWorld();
  const pre = read(env, 'staff', 'breeding_rule');
  assert.equal(pre.ok && pre.result.rows.some((x) => x.rule_key === 'rota.managers'), false);
  assert.equal(read(env, 'staff', 'duty_assignment').ok, false);
  env.ctx.ui_rotaReadRules();
  const recs = env.ctx.csvRecords_(visText(env)).records.filter((x) => x.table_name === 'breeding_rule' && x.field_name === '*');
  assert.equal(recs.length, 2);
  assert.equal(recs[0].id, 'fv-s1');
  assert.equal(recs[0].to_date, '2026-12-20');
  assert.equal(recs[1].condition, 'key_prefix=job.|size_label.|rota.');
  assert.equal(recs[1].from_date, '2026-12-21');
  const s = read(env, 'staff', 'breeding_rule');
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.ok(s.result.rows.some((x) => x.rule_key === 'rota.managers'));
  // every row that was there is byte-identical except the one ended
  const was = rulesWorld();
  const old = visText(was).split('\r\n'), now = visText(env).split('\r\n');
  old.forEach((line, i) => { if (line && !line.startsWith('fv-s1,')) assert.equal(now[i], line); });
});

test('Add read rules twice: the second run adds nothing, writes nothing and makes no copy @regression', () => {
  const env = rulesWorld();
  env.ctx.ui_rotaReadRules();
  const once = visText(env), copies = env.copies.length;
  const r = env.ctx.ui_rotaReadRules();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.added, 0);
  assert.equal(r.result.message, 'Staff can already see the rota.');
  assert.equal(visText(env), once);
  assert.equal(env.copies.length, copies);
});

test('Add read rules: owner only; no managers set says so; an unexpected file changes nothing', () => {
  const anon = rulesWorld(); anon.email = '';
  const before = visText(anon);
  assert.equal(anon.ctx.ui_rotaReadRules().ok, false);
  assert.equal(visText(anon), before);
  const none = rulesWorld();
  none.file('BLD-breeding_rule.csv')[0].content = RULE_H + '\r\n';
  const n = none.ctx.ui_rotaReadRules();
  assert.equal(n.ok, true, JSON.stringify(n));
  assert.equal(n.result.managers, 0);
  assert.match(n.result.message, /No rota managers set\./);
  const odd = rulesWorld();
  odd.file('BLD-field_visibility.csv')[0].content = 'id,table_name\r\nx,y\r\n';
  const o = odd.ctx.ui_rotaReadRules();
  assert.equal(o.ok, false);
  assert.equal(odd.file('BLD-field_visibility.csv')[0].content, 'id,table_name\r\nx,y\r\n');
  assert.equal(odd.copies.length, 0);
});

/* ---------- hub actions: rota_switch and rota_share ---------- */
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
const asOwner = (body) => Object.assign({ v: 1, google_token: OWNER_TOKEN }, body);

test('rota_switch lists the two rota switches only, for the owner Google sign-in; every code, even an owner code, is refused @regression', () => {
  const env = rulesWorld();
  const r = post(env, asOwner({ action: 'rota_switch', fields: { op: 'list' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.result.switches.map((s) => [s.key, s.on]), [['duty_assignment', true], ['leave', true]]);
  for (const who of ['owner', 'staff', 'mgr']) {
    const x = post(env, { v: 1, action: 'rota_switch', code: env.codes[who], fields: { op: 'set', key: 'leave', on: false } });
    assert.equal(x.code, 'NOT_OWNER', who);
    assert.equal(x.message, 'Owner only. Sign in with Google.');
  }
  assert.equal(post(env, { v: 1, action: 'rota_switch', google_token: STRANGER_TOKEN, fields: { op: 'list' } }).code, 'NOT_OWNER');
  assert.equal(env.props.TABLE_ON_leave, 'true');
});

test('rota_switch turns a rota switch off and on, logged with the owner name and go- id; any other key is refused', () => {
  const env = rulesWorld();
  const off = post(env, asOwner({ action: 'rota_switch', fields: { op: 'set', key: 'leave', on: false } }));
  assert.equal(off.ok, true, JSON.stringify(off));
  assert.equal(off.result.on, false);
  assert.equal(env.props.TABLE_ON_leave, 'false');
  const on = post(env, asOwner({ action: 'rota_switch', fields: { op: 'set', key: 'leave', on: true } }));
  assert.equal(on.result.on, true);
  const audit = env.ctx.csvRecords_(env.file('BLD-audit_log.csv')[0].content).records.filter((a) => a.action === 'switch');
  assert.equal(audit.length, 2);
  audit.forEach((a) => assert.match(a.person_id, /^Olive Owner \(go-[0-9a-f]{6}\)$/));
  assert.ok(!env.file('BLD-audit_log.csv')[0].content.includes('owner@example.test'));
  for (const key of ['area_reading', 'TABLE_ON_leave', '', 'field_visibility']) {
    const bad = post(env, asOwner({ action: 'rota_switch', fields: { op: 'set', key, on: true } }));
    assert.equal(bad.code, 'INVALID', key);
  }
});

test('rota_share adds the read rules stamped with the owner go- id; a second run adds nothing; a code is refused @regression', () => {
  const env = rulesWorld();
  assert.equal(post(env, { v: 1, action: 'rota_share', code: env.codes.owner }).code, 'NOT_OWNER');
  assert.equal(post(env, { v: 1, action: 'rota_share', code: env.codes.staff }).code, 'NOT_OWNER');
  const r = post(env, asOwner({ action: 'rota_share' }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.result.added > 0);
  const goId = env.ctx.ownerGoId_('owner@example.test');
  env.ctx.csvRecords_(visText(env)).records.filter((x) => x.table_name === 'leave').forEach((x) => assert.equal(x.set_by, goId));
  const again = post(env, asOwner({ action: 'rota_share' }));
  assert.equal(again.result.added, 0);
  assert.equal(again.result.message, 'Staff can already see the rota.');
  assert.equal(read(env, 'staff', 'duty_assignment').ok, true);
});

test('the owner check for rota actions is kept 60 s at most', () => {
  const env = rulesWorld();
  post(env, asOwner({ action: 'rota_switch', fields: { op: 'list' } }));
  const keys = Object.keys(env.cacheTtl || {}).filter((k) => k.startsWith('gadm:'));
  assert.equal(keys.length, 1);
  assert.ok(env.cacheTtl[keys[0]] <= 60, String(env.cacheTtl[keys[0]]));
});
