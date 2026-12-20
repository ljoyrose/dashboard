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
const DUTY = 'BLD-duty_assignment.csv', LEAVE = 'BLD-leave.csv';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';

/** A world with both tables on, two managers, a second staff member, and rows added as Sheets. */
function world(opts) {
  const o = opts || {};
  const props = o.off ? {} : { TABLE_ON_duty_assignment: 'true', TABLE_ON_leave: 'true' };
  const env = standardEnv({ nowMs: NOW, props: Object.assign({ READ_ENABLED: 'true' }, props) });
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
const put = (env, who, table, fields) => save(env, req(env, { code: env.codes[who], table, fields }));
const col = (env, table, name) => env.ctx.TABLES[table].columns.indexOf(name);

test('both tables are off until switched on: nothing is written', () => {
  const env = world({ off: true });
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env)).code, 'TABLE_OFF');
  assert.equal(put(env, 'owner', 'leave', hol(env)).code, 'TABLE_OFF');
  assert.equal(env.rows(DUTY).length, 1);
});

test('the owner and the named managers can change the rota; other staff cannot', () => {
  const env = world();
  const a = put(env, 'owner', 'duty_assignment', duty(env));
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.match(a.result.id, /^dty-/);
  assert.equal(put(env, 'mgr', 'duty_assignment', duty(env, { dow: '2' })).ok, true);
  const s = put(env, 'staff', 'duty_assignment', duty(env, { dow: '3' }));
  assert.equal(s.ok, false);
  assert.match(JSON.stringify(s), /rota managers/);
  assert.equal(env.rows(DUTY).length, 3);
  assert.equal(env.rows(DUTY)[1][col(env, 'duty_assignment', 'set_by')], env.ids.owner);
});

test('with no managers named, only the owner changes the rota', () => {
  const env = world({ managers: '' });
  assert.equal(put(env, 'mgr', 'duty_assignment', duty(env)).ok, false);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env)).ok, true);
});

test('a rota row is either one day or a weekday pattern, for a staff code', () => {
  const env = world();
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { dow: '' })).ok, false);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { on_date: '2026-12-22' })).ok, false);   // date and weekday
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22' })).ok, true);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { person_id: 'Sam Staff' })).ok, false);   // a name, not a code id
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { shift_code: 'NIGHT' })).ok, false);
});

test('a correction must point at an earlier row of the same person', () => {
  const env = world();
  const first = put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22' }));
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', status: 'off', corrects_id: first.result.id })).ok, true);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { dow: '', on_date: '2026-12-22', corrects_id: 'dty-nope' })).ok, false);
  assert.equal(put(env, 'owner', 'duty_assignment', duty(env, { person_id: env.ids.other, dow: '', on_date: '2026-12-22', corrects_id: first.result.id })).ok, false);
});

test('staff ask for their own holiday only: no sickness, no one else, never approved', () => {
  const env = world();
  assert.equal(put(env, 'staff', 'leave', hol(env)).ok, true);
  assert.equal(put(env, 'staff', 'leave', hol(env, { status: 'approved' })).ok, false);
  assert.equal(put(env, 'staff', 'leave', hol(env, { person_id: env.ids.other })).ok, false);
  assert.equal(put(env, 'staff', 'leave', hol(env, { leave_type: 'sick', status: 'approved' })).ok, false);
  const rows = env.rows(LEAVE);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][col(env, 'leave', 'approved_by')], '');
});

test('managers record sickness for anyone and approve staff holiday, not their own, another manager\'s or the owner\'s', () => {
  const env = world();
  const ask = put(env, 'staff', 'leave', hol(env));
  assert.equal(put(env, 'mgr', 'leave', hol(env, { status: 'approved', corrects_id: ask.result.id })).ok, true);
  assert.equal(put(env, 'mgr', 'leave', { person_id: env.ids.mg2, leave_type: 'sick', from_date: '2026-12-22', hours: '9', status: 'approved' }).ok, true);
  assert.equal(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr, status: 'approved' })).ok, false);   // own
  assert.equal(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr })).ok, true);                        // own: a request
  assert.equal(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mg2, status: 'approved' })).ok, false);   // another manager's
  assert.equal(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.owner, status: 'approved' })).ok, false); // the owner's
  assert.equal(put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.owner })).ok, false);                     // nor ask for the owner
  const approved = env.rows(LEAVE)[2];
  assert.equal(approved[col(env, 'leave', 'approved_by')], env.ids.mgr);
  assert.notEqual(approved[col(env, 'leave', 'approved_at')], '');
});

test('the owner approves anything, a manager\'s and their own holiday included', () => {
  const env = world();
  const ask = put(env, 'mgr', 'leave', hol(env, { person_id: env.ids.mgr }));
  assert.equal(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.mgr, status: 'approved', corrects_id: ask.result.id })).ok, true);
  assert.equal(put(env, 'owner', 'leave', hol(env, { person_id: env.ids.owner, status: 'approved' })).ok, true);
});

test('leave needs hours above 0, and sickness is never a request', () => {
  const env = world();
  assert.equal(put(env, 'owner', 'leave', hol(env, { hours: '0' })).ok, false);
  assert.equal(put(env, 'owner', 'leave', hol(env, { leave_type: 'sick', status: 'requested' })).ok, false);
  assert.equal(put(env, 'owner', 'leave', hol(env, { to_date: '2027-01-01' })).ok, false);   // ends before it starts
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

test('self_rows: a staff phone reads its own shifts and its own holiday, never sickness, notes or others', () => {
  const env = world();
  put(env, 'owner', 'duty_assignment', duty(env));
  put(env, 'owner', 'duty_assignment', duty(env, { person_id: env.ids.other }));
  put(env, 'staff', 'leave', hol(env));
  put(env, 'owner', 'leave', { person_id: env.ids.staff, leave_type: 'sick', from_date: '2026-12-22', hours: '9', status: 'approved', note: 'private' });
  put(env, 'owner', 'leave', hol(env, { person_id: env.ids.other, status: 'approved' }));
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

test('a manager given person rows reads everyone\'s leave, sickness included', () => {
  const env = world();
  put(env, 'owner', 'leave', { person_id: env.ids.staff, leave_type: 'sick', from_date: '2026-12-22', hours: '9', status: 'approved' });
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
