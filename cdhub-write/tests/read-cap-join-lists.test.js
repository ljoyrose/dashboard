'use strict';
/**
 * 29 Nov 2026: the live links list had 2,879 rows and files 2,780, near the 3,000-row read cap. Past the cap a read
 * dropped the OLDEST rows, so a staff screen that joins a photo link to its file (the print cards) silently lost a dog's
 * or an item's older photos and documents. links and files are now returned whole (up to READ_MAX_JOIN_ROWS).
 * Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 29, 21, 0, 0);
const LINK_H = ['id', 'tenant_id', 'from_table', 'from_id', 'role', 'to_table', 'to_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'];

function env(n) {
  const e = standardEnv({ nowMs: NOW, props: { READ_ENABLED: 'true' } });
  const lines = ['*'].concat(LINK_H.filter((c) => c !== 'tenant_id')).map((c, i) => `fv-l${i},${fx.TENANT},links,${c},aud-admin,yes,,,t,2026-10-16,t`);
  e.file('BLD-field_visibility.csv')[0].content = [fx.VIS_HEADER].concat(lines).join('\r\n') + '\r\n';
  const sheet = [LINK_H.slice()];
  for (let i = 0; i < n; i++) sheet.push(LINK_H.map((c) => ({ id: 'lnk-t' + i, tenant_id: fx.TENANT, from_table: 'subjects', from_id: 'sub-test-d' + (i % 50), role: 'gallery', to_table: 'files', to_id: 'fil-t' + i, from_date: '2026-01-01', set_by: 'Owner', set_on: '2026-01-01' })[c] || ''));
  e.addFile('BLD-links.csv', fx.headerOnly(LINK_H));
  const f = e.file('BLD-links.csv')[0];
  f.sheet = sheet; f.fmt = {}; f.cfmt = {}; f.maxRows = sheet.length + 10; delete f.content;
  return e;
}
function read(e) {
  try { return { ok: true, result: e.ctx.sinkRead_({ v: 1, action: 'read', code: e.codes.owner, table: 'links' }) }; }
  catch (x) { return e.ctx.errorBody_(x); }
}

test('a links list over 3,000 rows is read whole: the oldest photo link is still there and nothing is cut short @regression', () => {
  const r = read(env(3200));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.rows.length, 3200);
  assert.equal(r.result.truncated, false);
  assert.ok(r.result.rows.some((x) => x.id === 'lnk-t0'), 'the oldest link (an old main photo) is kept');
});

test('other lists keep the 3,000-row cap (only lists joined by id are read whole)', () => {
  const e = standardEnv({ nowMs: NOW });
  assert.equal(e.ctx.BLD.LIMITS.READ_MAX_ROWS, 3000);
  assert.ok(e.ctx.BLD.LIMITS.READ_MAX_JOIN_ROWS >= 20000);
  assert.equal(e.ctx.READABLE.links.joinList, true);
  assert.equal(e.ctx.READABLE.files.joinList, true);
  assert.ok(!e.ctx.READABLE.check_log.joinList);
});
