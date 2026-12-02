'use strict';
/**
 * 2 Dec 2026: staff phones need dog groups (links role member_of) for jobs limited to some groups. links had no key
 * column, so a staff read could not be narrowed: it was all link rows (photos, documents, placements) or none.
 * links now has keyCol role and a key_in=<value> row-rule, so staff can read the member_of rows only. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const LINK_H = ['id', 'tenant_id', 'from_table', 'from_id', 'role', 'to_table', 'to_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'];
const COLS = ['from_table', 'from_id', 'role', 'to_table', 'to_id', 'from_date', 'to_date'];

function env(rowRule, table) {
  const e = standardEnv({ props: { READ_ENABLED: 'true' } });
  const lines = [['*', rowRule]].concat(COLS.map((c) => [c, ''])).map(([c, cond], i) => `fv-lnk-${i},${fx.TENANT},${table || 'links'},${c},aud-staff,yes,${cond},,t,2026-12-02,t`);
  e.file('BLD-field_visibility.csv')[0].content = [fx.VIS_HEADER].concat(lines).join('\r\n') + '\r\n';
  const rows = [
    ['lnk-1', 'subject', 'sub-test-a', 'member_of', 'group', 'grp-breeding', '2026-01-01'],
    ['lnk-2', 'subjects', 'sub-test-a', 'gallery', 'files', 'fil-1', '2026-01-01'],
    ['lnk-3', 'subjects', 'sub-test-b', 'certificate', 'files', 'fil-2', '2026-01-01'],
    ['lnk-4', 'subject', 'sub-test-b', 'member_of', 'group', 'grp-pet', '2026-01-01']
  ].map(([id, ft, fi, role, tt, ti, fd]) => LINK_H.map((c) => ({ id, tenant_id: fx.TENANT, from_table: ft, from_id: fi, role, to_table: tt, to_id: ti, from_date: fd, set_by: 'Owner', set_on: '2026-01-01' })[c] || '').join(','));
  e.addFile('BLD-links.csv', [LINK_H.join(',')].concat(rows).join('\r\n') + '\r\n');
  return e;
}
function read(e, table) {
  try { return { ok: true, result: e.ctx.sinkRead_({ v: 1, action: 'read', code: e.codes.staff, table: table || 'links' }) }; }
  catch (x) { return e.ctx.errorBody_(x); }
}

test('key_in=member_of on links: a staff code reads the dog group rows only, never photo or document links @regression', () => {
  const r = read(env('key_in=member_of'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Array.from(r.result.rows, (x) => x.role), ['member_of', 'member_of']);
  assert.deepEqual(Array.from(r.result.rows, (x) => x.to_id), ['grp-breeding', 'grp-pet']);
  assert.equal(r.result.rows[0].source, undefined, 'columns without a row stay hidden');
});

test('key_in: an exact match only, a list of values works, and a list with no key column refuses it', () => {
  assert.equal(read(env('key_in=member')).result.rows.length, 0, 'member is not member_of');
  assert.deepEqual(Array.from(read(env('key_in=member_of|certificate')).result.rows, (x) => x.role), ['member_of', 'certificate', 'member_of']);
  const r = read(env('key_in=member_of', 'area'), 'area');
  assert.equal(r.ok, false, 'area has no key column: the rule is not understood, so the list is not shown');
  assert.equal(r.code, 'NOT_ALLOWED');
});
