'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fx = require('./fixtures');
const { standardEnv, req, save } = require('./harness');

const crlf = (lines) => lines.join('\r\n') + '\r\n';
const fv = (table, field, aud) => `fv-x,${fx.TENANT},${table},${field},${aud},yes,,,t,2026-01-01,t`;
const MONEY = ['sale', 'BLD-sale', 'BLD-sale.csv', 'money', 'bank', 'invoice', 'expense', 'payment', 'payroll'];
const PRICED = /(^|_)(price|cost|deposit|paid|fee|fees|salary|wage|wages|balance|invoice|vat|gbp|eur|usd)(_|$)/;

function env() {
  const e = standardEnv({ props: { READ_ENABLED: 'true', TABLE_ON_sale: 'true', TABLE_ON_person: 'true', TABLE_ON_household: 'true', TABLE_ON_guest_reading: 'true', TABLE_ON_visit: 'true' } });
  e.email = 'owner@example.test';
  e.addFile('BLD-sale.csv', crlf([e.ctx.TABLES.sale.columns.join(','), e.ctx.TABLES.sale.columns.map((c) => ({ id: 'sal-1', tenant_id: fx.TENANT, subject_id: 'sub-test-a', price: '98765', deposit: '43210' }[c] || '')).join(',')]));
  e.addFile('BLD-household.csv', crlf([e.ctx.TABLES.household.columns.join(','), e.ctx.TABLES.household.columns.map((c) => ({ id: 'hhd-1', tenant_id: fx.TENANT }[c] || '')).join(',')]));
  const vis = e.file('BLD-field_visibility.csv')[0];
  vis.content = vis.content.replace(/\r?\n?$/, '\r\n') + crlf(['*', 'id', 'price', 'deposit'].map((f) => fv('sale', f, 'aud-staff')).concat(['*', 'id', 'name'].flatMap((f) => ['aud-staff', 'aud-admin'].map((a) => fv('subject', f, a))), ['*', 'id'].map((f) => fv('area', f, 'aud-guest'))));
  e.addFile('BLD-inspect_link.csv', crlf(['id,tenant_id,code_id,label,ends,made_at,made_by']));
  e.addFile('BLD-inspect_link_subject.csv', crlf(['id,tenant_id,link_id,subject_id,from_date,to_date']));
  e.addFile('BLD-inspect_link_field.csv', crlf(['id,tenant_id,link_id,table_name,field_name,redaction']));
  e.addFile('BLD-inspect_access.csv', crlf(['id,tenant_id,link_id,code_id,table_name,rows,at']));
  return e;
}
const call = (e, body) => JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ v: 1 }, body)) } }).getContent());

test('money and sale lists are refused by the script to an owner code, a staff code, a visitor code and an inspector link, even with a rule row that lets staff see them @regression', () => {
  const e = env();
  const link = e.ctx.sinkInspectMake_({ label: 'Pretend visit', ends: '2026-10-20', subjects: ['sub-test-a'], fields: { subject: ['name'] } }, 'owner@example.test');
  const who = { owner: e.codes.owner, staff: e.codes.staff, visitor: e.ctx.adminAddGuestCode(), inspector: link.code };
  Object.keys(who).forEach((name) => {
    assert.equal(call(e, { action: 'read', code: who[name], table: name === 'visitor' ? 'area' : 'subject' }).ok, true, name + ' can read an ordinary list');
    MONEY.forEach((table) => {
      const r = call(e, { action: 'read', code: who[name], table });
      assert.equal(r.ok, false, name + ' ' + table);
      assert.match(r.code, /^(FILE_NOT_ALLOWED|NOT_ALLOWED)$/, name + ' ' + table);
      assert.doesNotMatch(JSON.stringify(r), /98765|43210/);
    });
  });
});

test('no list the script can show holds a price, cost, deposit or pay column, and no money list is among them @regression', () => {
  const { ctx } = env(), keys = Object.keys(ctx.READABLE);
  assert.ok(keys.length > 20);
  MONEY.forEach((k) => assert.equal(keys.includes(k), false, k));
  const priced = [];
  keys.forEach((k) => {
    assert.doesNotMatch(ctx.READABLE[k].file, /sale|money|bank|invoice|expense|payroll/i);
    const t = ctx.TABLES[k];
    if (t) Array.from(t.columns).concat(Array.from(t.moreColumns || [])).forEach((c) => { if (PRICED.test(c)) priced.push(k + '.' + c); });
  });
  assert.deepEqual(priced, []);
  assert.ok(PRICED.test('price') && PRICED.test('deposit_date') && PRICED.test('amount_paid'));
  Object.keys(ctx.INSPECT.LISTS).forEach((k) => assert.ok(keys.includes(k), k));
});

test('with the sale list switched on, only the owner can add a sale, and it waits for approval @regression', () => {
  const e = env(), before = e.text('BLD-sale.csv');
  const fields = { subject_id: 'sub-test-a', person_id: 'per-test-1', household_id: 'hhd-1', price: '1' };
  assert.equal(save(e, req(e, { table: 'sale', code: e.codes.staff, fields })).code, 'NOT_ALLOWED');
  assert.equal(save(e, req(e, { table: 'sale', code: e.ctx.adminAddGuestCode(), fields })).ok, false);
  const link = e.ctx.sinkInspectMake_({ label: 'Pretend visit', ends: '2026-10-20', subjects: ['sub-test-a'], fields: { subject: ['name'] } }, 'owner@example.test');
  assert.equal(save(e, req(e, { table: 'sale', code: link.code, fields })).code, 'NOT_ALLOWED');
  const owner = save(e, req(e, { table: 'sale', code: e.codes.owner, fields }));
  assert.equal(owner.ok, true, JSON.stringify(owner));
  assert.equal(owner.result.status, 'queued');
  assert.equal(e.text('BLD-sale.csv'), before);
});
