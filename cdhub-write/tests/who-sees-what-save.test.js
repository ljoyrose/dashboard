'use strict';
/**
 * Who sees what (Breed Better, 4 Dec 2026): rows in the LIVE BLD-field_visibility (master 20.1 Q3), table_name score_view.
 * The save writes ONLY outside-viewer rows: never for staff, the owner or the platform, whose rows decide what a staff
 * code may read. Points, target, ranking, notes and programme answers are never shared. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);
const AUD = [['id', 'code', 'name', 'description', 'is_signed_in', 'rank', 'notes'],
  ['aud-inspector', 'inspector', 'Inspector', '', 'yes', '55', ''], ['aud-vet', 'vet', 'Vet', '', 'yes', '50', ''],
  ['aud-staff', 'staff', 'Staff', '', 'yes', '60', ''], ['aud-admin', 'tenant_admin', 'Admin', '', 'yes', '70', ''], ['aud-platform', 'platform', 'Platform', '', 'yes', '99', '']];
const fresh = (env, title, rows) => { for (let i = env.drive.length - 1; i >= 0; i--) if (env.drive[i].title === title || env.drive[i].name === title) env.drive.splice(i, 1); env.addSheet(title, rows); };
function world(on) {
  const env = standardEnv({ nowMs: NOW, props: on === false ? {} : { TABLE_ON_field_visibility: 'true' } });
  fresh(env, 'BLD-field_visibility.csv', [env.ctx.TABLES.field_visibility.columns.slice()]);
  fresh(env, 'BLD-audience.csv', AUD);
  return env;
}
const rows = (env) => { const r = env.rows('BLD-field_visibility.csv'); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h || '_' + i, x[i]]))); };
const owner = (env, fields) => save(env, req(env, { table: 'field_visibility', code: env.codes.owner, fields }));
const row = (over) => Object.assign({ table_name: 'score_view', field_name: 'must_pass', audience_id: 'aud-inspector', visible: 'yes', from_date: '2026-12-04' }, over);
const errs = (r) => (r && r.fields) || {};

test('an outside viewer row saves once the switch is on, owner only, dated, with set_on in UTC @regression', () => {
  const env = world();
  const r = owner(env, row());
  assert.equal(r.ok, true, JSON.stringify(r));
  const saved = rows(env)[0];
  assert.deepEqual([saved.table_name, saved.field_name, saved.audience_id, saved.visible, saved.from_date], ['score_view', 'must_pass', 'aud-inspector', 'yes', '2026-12-04']);
  assert.match(saved.set_on, /Z$/);
  const staff = save(env, req(env, { table: 'field_visibility', fields: row({ audience_id: 'aud-vet' }) }));
  assert.equal(staff.ok, false);
  assert.equal(rows(env).length, 1);
});

test('rows for staff, the owner or the platform are ALWAYS refused, so staff read rights can never change here @regression', () => {
  const env = world();
  if (env.ctx.BLD.PRODUCT_SCORES_NAME === undefined) env.ctx.BLD.PRODUCT_SCORES_NAME = 'Breed 7';   // stub until 1.5.48 (Config.gs) is merged in
  for (const aud of ['aud-staff', 'aud-admin', 'aud-platform']) {
    const r = owner(env, row({ audience_id: aud }));
    assert.equal(r.ok, false, aud);
    assert.match(errs(r).audience_id || '', /Only an outside viewer/, aud);
    assert.match(errs(r).audience_id, /not changed from Breed 7\.$/, 'the product name comes from BLD.PRODUCT_SCORES_NAME');
  }
  assert.ok(errs(owner(env, row({ table_name: 'subject', field_name: 'name' }))).table_name);   // only score_view rows
  assert.equal(rows(env).length, 0);
});

test('points, target, ranking, notes and programme answers are never shared; only the four shareable things are @regression', () => {
  const env = world();
  for (const never of ['points', 'target', 'ranking', 'notes', 'programme']) {
    assert.match(errs(owner(env, row({ field_name: never }))).field_name || '', /never shown outside/, never);
  }
  assert.ok(errs(owner(env, row({ field_name: 'anything' }))).field_name);
  for (const ok of ['records', 'grades', 'due_dates', 'must_pass']) assert.equal(owner(env, row({ field_name: ok, from_date: '2026-12-0' + (5 + ['records', 'grades', 'due_dates', 'must_pass'].indexOf(ok)) })).ok, true, ok);
  assert.equal(errs(owner(env, row({ to_date: '2026-12-31' }))).reason, undefined);   // 1.5.87: an end needs no reason
});

test('the switch is OFF until set', () => {
  const env = world(false);
  assert.equal(owner(env, row()).ok, false);
  assert.equal(rows(env).length, 0);
});

// ---------------------------------------------------------------- hard lock (overseer ruling A, 4 Dec 2026)
// With EVERY switch on, the permissions file is append-only for every path, and no path can write a staff, owner or
// platform row. Not switch-dependent: the lock is in the code, not a setting.
function allOn() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_field_visibility: 'true', RECORD_EDIT_ON: 'true', OWNER_EDIT_ENABLED: 'true' } });
  fresh(env, 'BLD-field_visibility.csv', [env.ctx.TABLES.field_visibility.columns.slice()]);
  fresh(env, 'BLD-audience.csv', AUD);
  assert.equal(owner(env, row()).ok, true);
  return env;
}
const codeOf = (env, fn) => { try { fn(); return 'no error'; } catch (e) { return env.ctx.errorBody_(e).code; } };

test('who sees what is append-only for every path: record edit, archive and delete, the owner edit page, and every replace or delete in the store are refused @regression', () => {
  const env = allOn();
  const before = JSON.stringify(env.rows('BLD-field_visibility.csv'));
  const id = rows(env)[0].id;
  const base = { code: env.codes.owner, table: 'field_visibility', record_id: id };
  assert.equal(codeOf(env, () => env.ctx.sinkRecordEdit_(Object.assign({ fields: { visible: 'no' } }, base))), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkRecordArchive_(Object.assign({ to_date: '2026-12-31', reason: 'x' }, base))), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkRecordDelete_(base)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.sinkOwnerEdit_('field_visibility', id, { visible: 'no' }, 'owner@example.test')), 'FILE_NOT_ALLOWED');
  const F = 'BLD-field_visibility.csv', H = env.ctx.TABLES.field_visibility.columns;
  const read = { header: H, records: [], kind: 'sheet', text: '' };
  assert.equal(codeOf(env, () => env.ctx.store_replaceRow_(F, H, 0, [], read)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.store_removeRow_(F, H, 0, read)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.store_deleteRow_(F, H, 0, read)), 'FILE_NOT_ALLOWED');
  assert.equal(codeOf(env, () => env.ctx.store_deleteRowById_(F, H, id, 'any')), 'FILE_NOT_ALLOWED');
  assert.equal(JSON.stringify(env.rows('BLD-field_visibility.csv')), before);
});

test('no path can append a staff, owner or platform row, or a row for anything but score_view, even straight into the store @regression', () => {
  const env = allOn();
  const before = JSON.stringify(env.rows('BLD-field_visibility.csv'));
  const F = 'BLD-field_visibility.csv', H = env.ctx.TABLES.field_visibility.columns;
  const line = (aud, tab) => H.map((h) => ({ id: 'fv-x', table_name: tab || 'score_view', field_name: 'records', audience_id: aud, visible: 'yes' })[h] || '');
  const read = { header: H, records: [], kind: 'sheet', text: '' };
  for (const aud of ['aud-staff', 'aud-admin', 'aud-platform', '']) {
    assert.equal(codeOf(env, () => env.ctx.store_append_(F, H, line(aud), read)), 'NOT_ALLOWED', aud);
    assert.equal(codeOf(env, () => env.ctx.store_appendMany_(F, H, [line('aud-vet'), line(aud)], read)), 'NOT_ALLOWED', aud);
  }
  assert.equal(codeOf(env, () => env.ctx.store_append_(F, H, line('aud-vet', 'subject'), read)), 'NOT_ALLOWED');
  assert.equal(JSON.stringify(env.rows('BLD-field_visibility.csv')), before);
});

// Order in store_removeRow_ (overseer, 4 Dec 2026): the allow-list and append-only guard runs FIRST, so a refused
// removal throws before anything else happens; only an allowed removal clears the table's remembered copies (1.5.17).
test('a refused removal of the append-only file changes nothing: no row, no remembered copy cleared @regression', () => {
  const env = allOn();
  const F = 'BLD-field_visibility.csv', H = env.ctx.TABLES.field_visibility.columns;
  const before = JSON.stringify(env.rows(F));
  const cleared = [];
  const real = { forget: env.ctx.store_forget_, lookup: env.ctx.store_lookupForget_ };
  env.ctx.store_forget_ = (t) => { cleared.push('forget:' + t); return real.forget(t); };
  env.ctx.store_lookupForget_ = (t) => { cleared.push('lookup:' + t); return real.lookup(t); };
  const read = { header: H, records: rows(env), kind: 'sheet', text: '', rowNums: [1, 2] };
  assert.equal(codeOf(env, () => env.ctx.store_removeRow_(F, H, 0, read)), 'FILE_NOT_ALLOWED');
  assert.deepEqual(cleared, []);
  assert.equal(JSON.stringify(env.rows(F)), before);
  // the same call on an allowed table gets past the guard and clears its copies first (so the check above means something)
  const ok = 'BLD-check_log.csv';
  assert.ok(env.ctx.allowedFiles_().indexOf(ok) >= 0 && !env.ctx.appendOnly_(ok));
  assert.equal(codeOf(env, () => env.ctx.store_removeRow_(ok, ['not', 'its', 'header'], 0, { header: ['id'], records: [], kind: 'sheet' })), 'HEADER_MISMATCH');
  assert.deepEqual(cleared, ['lookup:' + ok, 'forget:' + ok]);
});
