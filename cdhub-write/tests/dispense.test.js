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
