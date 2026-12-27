'use strict';
/**
 * An animal's own status (Breed Better, 4 Dec 2026): rows in the LIVE BLD-subject_status (id, tenant_id, subject_id, state,
 * from_date, to_date, reason; then end_reason, set_by, set_on). Owner only, append only: a change is a new dated row; an end
 * is to_date + end_reason; nothing is ever edited or removed. Only the status words her rows already hold. Invented rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);
const COLS = ['id', 'tenant_id', 'subject_id', 'state', 'from_date', 'to_date', 'reason', 'end_reason', 'set_by', 'set_on'];
const fresh = (env, title, rows) => { for (let i = env.drive.length - 1; i >= 0; i--) if (env.drive[i].title === title) env.drive.splice(i, 1); env.addSheet(title, rows); };
function world(props) {
  const env = standardEnv({ nowMs: NOW, props: props === undefined ? { TABLE_ON_subject_status: 'true' } : props });
  fresh(env, 'BLD-subject_status.csv', [COLS, ['sst-1', 'ten-test', 'sub-a', 'Active', '2026-01-01', '', '', '', '', ''], ['sst-2', 'ten-test', 'sub-b', 'Sold', '2026-02-01', '', '', '', '', '']]);
  fresh(env, 'BLD-subject.csv', [['id', 'tenant_id', 'name'], ['sub-a', 'ten-test', 'Test A'], ['sub-b', 'ten-test', 'Test B']]);
  return env;
}
const rows = (env) => { const r = env.rows('BLD-subject_status.csv'); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };
const owner = (env, fields) => save(env, req(env, { table: 'subject_status', code: env.codes.owner, fields }));
const errs = (r) => (r && r.fields) || {};
const codeOf = (env, fn) => { try { fn(); return 'no error'; } catch (e) { return env.ctx.errorBody_(e).code; } };

test('the owner changes an animal\'s status: one new dated row in her own spelling, set_on in UTC; the old rows stay @regression', () => {
  const env = world();
  const r = owner(env, { subject_id: 'sub-a', state: 'sold', from_date: '2026-12-03', reason: 'new home' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const all = rows(env);
  assert.equal(all.length, 3);
  assert.deepEqual([all[2].subject_id, all[2].state, all[2].from_date, all[2].reason, all[2].tenant_id], ['sub-a', 'Sold', '2026-12-03', 'new home', 'ten-test']);
  assert.match(all[2].set_on, /Z$/);
  assert.deepEqual(all.slice(0, 2).map((x) => x.state), ['Active', 'Sold']);
});

test('Collected is allowed the first time, and her own spelling is kept when a row already uses it @regression', () => {
  const env = world();
  const first = owner(env, { subject_id: 'sub-a', state: 'Collected', from_date: '2026-12-03' });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(rows(env).at(-1).state, 'Collected');
  assert.equal(rows(env).at(-1).subject_id, 'sub-a');
  assert.deepEqual(rows(env).slice(0, 2).map((x) => x.state), ['Active', 'Sold']);

  const spelled = world();
  fresh(spelled, 'BLD-subject_status.csv', [COLS,
    ['sst-1', 'ten-test', 'sub-a', 'Active', '2026-01-01', '', '', '', '', ''],
    ['sst-9', 'ten-test', 'sub-b', 'collected', '2026-02-01', '', '', '', '', '']]);
  const kept = owner(spelled, { subject_id: 'sub-a', state: 'COLLECTED', from_date: '2026-12-04' });
  assert.equal(kept.ok, true, JSON.stringify(kept));
  assert.equal(rows(spelled).at(-1).state, 'collected');

  const off = world({});
  assert.equal(owner(off, { subject_id: 'sub-a', state: 'Collected', from_date: '2026-12-03' }).ok, true);
  assert.equal(owner(off, { subject_id: 'sub-a', state: 'Sold', from_date: '2026-12-03' }).code, 'TABLE_OFF');
  assert.equal(save(off, req(off, { table: 'subject_status', fields: { subject_id: 'sub-a', state: 'Collected', from_date: '2026-12-03' } })).code, 'TABLE_OFF');
});

test('only her own status words; an end needs no reason; staff and a switched-off table are refused @regression', () => {
  const env = world();
  assert.match(errs(owner(env, { subject_id: 'sub-a', state: 'Lost', from_date: '2026-12-03' })).state || '', /from the list/);
  assert.equal(errs(owner(env, { subject_id: 'sub-a', state: 'Active', from_date: '2026-12-03', to_date: '2026-12-31' })).end_reason, undefined);   // 1.5.87: an end needs no reason
  assert.equal(save(env, req(env, { table: 'subject_status', fields: { subject_id: 'sub-a', state: 'Active', from_date: '2026-12-03' } })).ok, false);   // a staff code
  assert.equal(rows(env).length, 3);   // 1.5.87: the end with no reason saved
  const off = world({});
  assert.equal(owner(off, { subject_id: 'sub-a', state: 'Sold', from_date: '2026-12-03' }).code, 'TABLE_OFF');
});

test('the status file is append only on every path: record edit, archive and delete and the store replace and delete are refused @regression', () => {
  const env = world({ TABLE_ON_subject_status: 'true', RECORD_EDIT_ON: 'true', OWNER_EDIT_ENABLED: 'true' });
  const before = JSON.stringify(env.rows('BLD-subject_status.csv'));
  const base = { code: env.codes.owner, table: 'subject_status', record_id: 'sst-1' };
  assert.equal(codeOf(env, () => env.ctx.sinkRecordEdit_(Object.assign({ fields: { state: 'Sold' } }, base))), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkRecordArchive_(Object.assign({ to_date: '2026-12-31', reason: 'x' }, base))), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkRecordDelete_(base)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkOwnerEdit_('subject_status', 'sst-1', { state: 'Sold' }, 'owner@example.test')), 'FILE_NOT_ALLOWED');
  const read = { header: COLS, records: [], kind: 'sheet', text: '' };
  assert.equal(codeOf(env, () => env.ctx.store_replaceRow_('BLD-subject_status.csv', COLS, 0, [], read)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.store_deleteRowById_('BLD-subject_status.csv', COLS, 'sst-1', 'ten-test')), 'FILE_NOT_ALLOWED');
  assert.equal(JSON.stringify(env.rows('BLD-subject_status.csv')), before);
});

test('@regression an owner status row is written at once even when MODE_subject_status says pending', () => {
  const env = world({ TABLE_ON_subject_status: 'true', MODE_subject_status: 'pending' });
  const r = owner(env, { subject_id: 'sub-a', state: 'Sold', from_date: '2026-12-03' });
  assert.equal(r.ok && r.result.status, 'saved', JSON.stringify(r));
  assert.equal(rows(env).at(-1).state, 'Sold');
});
