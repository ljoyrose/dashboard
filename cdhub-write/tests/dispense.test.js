'use strict';
/**
 * 1 Dec 2026 (owner: "saving is more important"): medicines given were written by the hub straight to the Drive file,
 * whole file read and rewritten, no lock, no outbox, no retry. Now the save script appends one row under its lock.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 25, 10, 0, 0);
const FILE = 'BLD-dispense.csv';

function world(on) {
  const env = standardEnv({ nowMs: NOW, props: on === false ? {} : { TABLE_ON_dispense: 'true' } });
  env.addSheet(FILE, [env.ctx.TABLES.dispense.columns.slice()]);   // the live file is a Google Sheet
  return env;
}
const dose = (over) => Object.assign({ subject_id: 'sub-test-e', given_on: '2026-11-25', product: 'Sample wormer', dose_volume: '1 tablet', route: 'oral', source: 'dashboard' }, over);
const col = (env, name) => env.ctx.TABLES.dispense.columns.indexOf(name);

test('an imported person name does not keep an authorship suffix', () => {
  const env = world();
  const r = save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'import: file', given_by: 'Sample Person (written by Tool) (via Tool)' }) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.rows(FILE)[1][col(env, 'given_by')], 'Sample Person');
});

test('a medicine dose is appended as one row under the lock, stamped with who gave it @regression', () => {
  const env = world();
  const r = save(env, req(env, { table: 'dispense', fields: dose() }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.result.id, /^dsp-/);
  const rows = env.rows(FILE);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][col(env, 'product')], 'Sample wormer');
  assert.equal(rows[1][col(env, 'given_on')], '2026-11-25');
  assert.notEqual(rows[1][col(env, 'given_by')], '');
  assert.equal(rows[1][col(env, 'tenant_id')], fx.TENANT);
});

test('the same dose twice on one day is two doses; the same request sent again is not a second row', () => {
  const env = world();
  assert.equal(save(env, req(env, { table: 'dispense', fields: dose() })).ok, true);
  assert.equal(save(env, req(env, { table: 'dispense', fields: dose() })).ok, true);   // morning and evening
  assert.equal(env.rows(FILE).length, 3);
  const again = req(env, { table: 'dispense', fields: dose({ note: 'resend' }) });
  assert.equal(save(env, again).ok, true);
  const second = save(env, again);   // the answer was lost; the hub sends the same request again
  assert.equal(second.ok, true);
  assert.equal(env.rows(FILE).length, 4);
});

test('switched off by default: refused TABLE_OFF and nothing written (the hub then keeps its old write)', () => {
  const env = world(false);
  const r = save(env, req(env, { table: 'dispense', fields: dose() }));
  assert.equal(r.code, 'TABLE_OFF');
  assert.equal(env.rows(FILE).length, 1);
});

test('a future date, an unknown dog, or no product is refused with the field named', () => {
  const env = world();
  const fut = save(env, req(env, { table: 'dispense', fields: dose({ given_on: '2026-11-26' }) }));
  assert.equal(fut.ok, false); assert.ok(fut.fields && fut.fields.given_on, JSON.stringify(fut));
  const dog = save(env, req(env, { table: 'dispense', fields: dose({ subject_id: 'sub-nobody' }) }));
  assert.equal(dog.ok, false); assert.ok(dog.fields && dog.fields.subject_id, JSON.stringify(dog));
  const none = save(env, req(env, { table: 'dispense', fields: dose({ product: '' }) }));
  assert.equal(none.ok, false); assert.ok(none.fields && none.fields.product, JSON.stringify(none));
  assert.equal(env.rows(FILE).length, 1);
});

// OVERSEER 1 Dec 2026, decision (a): an optional last column request_id. With it, a resend of any age (past the 6-hour
// request cache) is answered as saved and not written twice. Without it, the table saves exactly as before.
function worldWithRid() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_dispense: 'true' } });
  env.addSheet(FILE, [env.ctx.TABLES.dispense.columns.concat(['request_id'])]);
  return env;
}
test('with a request_id column, each dose keeps its request id and a resend after the cache has expired is not a second row @regression', () => {
  const env = worldWithRid();
  const r1 = req(env, { table: 'dispense', fields: dose() });
  const a = save(env, r1);
  assert.equal(a.ok, true, JSON.stringify(a));
  const rows = env.rows(FILE);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][rows[0].indexOf('request_id')], r1.request_id);
  env.cache = {};   // more than 6 hours later: the script has forgotten the request
  const b = save(env, r1);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(b.result.id, a.result.id);
  assert.equal(env.rows(FILE).length, 2);
  env.nowMs += 20 * 86400000; env.cache = {};
  const late = save(env, r1);
  assert.equal(late.ok && late.result.id, a.result.id, JSON.stringify(late));
  assert.equal(env.rows(FILE).length, 2);
  const c = save(env, req(env, { table: 'dispense', fields: dose() }));
  assert.equal(c.ok, true);
  assert.equal(env.rows(FILE).length, 3);
});
test('without the request_id column nothing changes: 22 columns written, no header refusal', () => {
  const env = world();
  assert.equal(save(env, req(env, { table: 'dispense', fields: dose() })).ok, true);
  assert.equal(env.rows(FILE)[1].length, 22);
});

// 1 Dec 2026 (owner, medicines build): Amend and Remove on the dog card are NEW rows pointing at the dose they replace
// (corrects_id); nothing is edited or deleted. They need the optional columns corrects_id and change_reason after
// request_id; without them the save is refused with the column named, never written without the pointer.
function worldWithMore() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_dispense: 'true' } });
  env.addSheet(FILE, [env.ctx.TABLES.dispense.columns.concat(['request_id', 'corrects_id', 'change_reason'])]);
  return env;
}
test('Amend saves a new row pointing at the old dose with why; the old row stays @regression', () => {
  const env = worldWithMore();
  const first = save(env, req(env, { table: 'dispense', fields: dose() }));
  assert.equal(first.ok, true, JSON.stringify(first));
  const fix = save(env, req(env, { table: 'dispense', fields: dose({ dose_volume: '2 tablets', corrects_id: first.result.id, change_reason: 'wrong dose typed' }) }));
  assert.equal(fix.ok, true, JSON.stringify(fix));
  const rows = env.rows(FILE), h = rows[0];
  assert.equal(rows.length, 3);
  assert.equal(rows[1][h.indexOf('dose_volume')], '1 tablet');   // kept
  assert.equal(rows[2][h.indexOf('corrects_id')], first.result.id);
  assert.equal(rows[2][h.indexOf('change_reason')], 'wrong dose typed');
  const twice = save(env, req(env, { table: 'dispense', fields: dose({ corrects_id: first.result.id, change_reason: 'again' }) }));
  assert.equal(twice.ok, false); assert.ok(twice.fields && twice.fields.corrects_id, JSON.stringify(twice));
});
test('Remove saves a new row with corrects_id and end_reason; an Amend for another dog is refused', () => {
  const env = worldWithMore();
  const first = save(env, req(env, { table: 'dispense', fields: dose() }));
  const other = save(env, req(env, { table: 'dispense', fields: dose({ subject_id: 'sub-test-d', corrects_id: first.result.id, change_reason: 'other dog' }) }));
  assert.equal(other.ok, false); assert.match(String(other.fields && other.fields.corrects_id), /another dog/);
  const rm = save(env, req(env, { table: 'dispense', fields: dose({ corrects_id: first.result.id, end_reason: 'Entered twice' }) }));
  assert.equal(rm.ok, true, JSON.stringify(rm));
  const rows = env.rows(FILE), h = rows[0];
  assert.equal(rows.length, 3);
  assert.equal(rows[2][h.indexOf('end_reason')], 'Entered twice');
  assert.equal(rows[2][h.indexOf('corrects_id')], first.result.id);
  const loose = save(env, req(env, { table: 'dispense', fields: dose({ end_reason: 'no pointer' }) }));
  assert.equal(loose.ok, false); assert.ok(loose.fields && loose.fields.end_reason, JSON.stringify(loose));
});
test('without the corrects_id column an Amend is refused, naming the missing field in plain words, and nothing is written; plain doses still save', () => {
  const env = worldWithRid();
  const first = save(env, req(env, { table: 'dispense', fields: dose() }));
  assert.equal(first.ok, true);
  const fix = save(env, req(env, { table: 'dispense', fields: dose({ corrects_id: first.result.id, change_reason: 'wrong dose typed' }) }));
  assert.equal(fix.ok, false);
  assert.match(fix.fields.corrects_id, /^This list has no place for which dose it changes yet/);
  assert.equal(env.rows(FILE).length, 2);
});

// 1 Dec 2026 (Overseer ruling): given_by sent with a dose is kept only for an owner's import (source "import: ..."); any other
// save, and every staff save, is stamped with who saves. saved_by, an optional last column, always records who saved.
function worldFull() {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_dispense: 'true' } });
  const spec = env.ctx.TABLES.dispense;
  env.addSheet(FILE, [spec.columns.concat([spec.requestIdCol], spec.moreColumns)]);
  return env;
}
const cell = (env, row, name) => row[env.rows(FILE)[0].indexOf(name)];
// who each pretend code holder is, as the script stamps it on a plain save (read, not written here)
const WHO = (function () {
  const env = world(), out = {};
  ['owner', 'staff'].forEach((k) => { save(env, req(env, { code: env.codes[k], table: 'dispense', fields: dose() })); out[k] = env.rows(FILE).slice(-1)[0][col(env, 'given_by')]; });
  assert.ok(out.owner && out.staff && out.owner !== out.staff && out.owner !== 'Staff 1');
  return out;
}());

test('an owner import keeps the file\'s given_by and records the saver in saved_by @regression', () => {
  const env = worldFull();
  const r = save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'import: paper.csv', given_by: 'Staff 1' }) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = env.rows(FILE)[1];
  assert.equal(cell(env, row, 'given_by'), 'Staff 1');
  assert.equal(cell(env, row, 'saved_by'), WHO.owner);
});

test('a staff import, or any non-import save, ignores a sent given_by and stamps the saver @regression', () => {
  const env = worldFull();
  assert.equal(save(env, req(env, { code: env.codes.staff, table: 'dispense', fields: dose({ source: 'import: paper.csv', given_by: 'Staff 1' }) })).ok, true);
  assert.equal(save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'dashboard', given_by: 'Staff 1' }) })).ok, true);
  assert.equal(save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'importer', given_by: 'Staff 1' }) })).ok, true);
  const rows = env.rows(FILE).slice(1);
  assert.deepEqual(rows.map((r) => [cell(env, r, 'given_by'), cell(env, r, 'saved_by')]),
    [[WHO.staff, WHO.staff], [WHO.owner, WHO.owner], [WHO.owner, WHO.owner]]);
});

test('a plain dose with no given_by stamps the saver; an owner import with a blank given_by stamps the saver too', () => {
  const env = worldFull();
  assert.equal(save(env, req(env, { table: 'dispense', fields: dose() })).ok, true);
  assert.equal(save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'import: paper.csv' }) })).ok, true);
  const rows = env.rows(FILE).slice(1);
  assert.deepEqual(rows.map((r) => [cell(env, r, 'given_by'), cell(env, r, 'saved_by')]), [[WHO.staff, WHO.staff], [WHO.owner, WHO.owner]]);
});

test('an older header without saved_by still saves (saved_by is left out, nothing refused)', () => {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_dispense: 'true' } });
  const spec = env.ctx.TABLES.dispense;
  const header = spec.columns.concat([spec.requestIdCol], spec.moreColumns.slice(0, spec.moreColumns.indexOf('saved_by')));
  env.addSheet(FILE, [header]);
  const r = save(env, req(env, { code: env.codes.owner, table: 'dispense', fields: dose({ source: 'import: paper.csv', given_by: 'Staff 1' }) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const rows = env.rows(FILE);
  assert.equal(rows[0].indexOf('saved_by'), -1);
  assert.equal(rows[1].length, header.length);
  assert.equal(rows[1][header.indexOf('given_by')], 'Staff 1');
  // the base 22 columns only (no optional columns at all) also still save
  const env2 = world();
  assert.equal(save(env2, req(env2, { table: 'dispense', fields: dose({ given_by: 'Staff 1' }) })).ok, true);
  assert.equal(env2.rows(FILE)[1][col(env2, 'given_by')], WHO.staff);
});

// 1.5.87 (the owner 17 Dec 2026: "save is done without a reason")
test('1.5.87: a dose amended with no reason saves a new row with corrects_id; the first row stays; a staff amend with no reason saves too @regression', () => {
  const env = worldWithMore();
  const first = save(env, req(env, { table: 'dispense', code: env.codes.owner, fields: dose() }));
  assert.equal(first.ok, true, JSON.stringify(first));
  const before = env.rows(FILE)[1].join('|');
  const fix = save(env, req(env, { table: 'dispense', code: env.codes.owner, fields: dose({ dose_volume: '2 tablets', corrects_id: first.result.id, change_reason: '' }) }));
  assert.equal(fix.ok, true, JSON.stringify(fix));
  const rows = env.rows(FILE), h = rows[0];
  assert.equal(rows[2][h.indexOf('corrects_id')], first.result.id);
  assert.equal(rows[1].join('|'), before);
  const staff = save(env, req(env, { table: 'dispense', code: env.codes.staff, fields: dose({ dose_volume: '3 tablets', corrects_id: fix.result.id, change_reason: '' }) }));
  assert.equal(staff.ok, true, JSON.stringify(staff));   // staff amend with no reason: saved the same way as one with a reason
});
