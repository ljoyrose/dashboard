'use strict';
/**
 * Medicine courses through the save script (owner 1 Dec 2026, "start a course"): a course plan row, and doses recorded
 * against its planned slots on BLD-dispense. Append-only: a change or a stop early is a new row. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 1, 10, 0, 0);
function world(on) {
  const env = standardEnv({ nowMs: NOW, props: on === false ? {} : { TABLE_ON_med_course: 'true', TABLE_ON_dispense: 'true', TABLE_ON_prescription: 'true', TABLE_ON_med_batch: 'true' } });
  env.addSheet('BLD-med_course.csv', [env.ctx.TABLES.med_course.columns.slice()]);
  env.addSheet('BLD-prescription.csv', [env.ctx.TABLES.prescription.columns.slice()]);
  env.addSheet('BLD-med_batch.csv', [env.ctx.TABLES.med_batch.columns.slice()]);
  env.addSheet('BLD-dispense.csv', [env.ctx.TABLES.dispense.columns.concat(['request_id'], env.ctx.TABLES.dispense.moreColumns)]);
  return env;
}
const plan = (over) => Object.assign({ subject_id: 'sub-test-e', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'Oral', times: '08:00|18:00', start_on: '2026-12-01', days: '7' }, over);
const dose = (over) => Object.assign({ subject_id: 'sub-test-e', given_on: '2026-12-01', product: 'Pretend tablet', dose_volume: '1 tablet', source: 'dashboard' }, over);
const rows = (env, f) => { const r = env.rows(f); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };

test('a course is saved as one plan row; bad times, no length or an end before the start are refused @regression', () => {
  const env = world();
  const a = save(env, req(env, { table: 'med_course', fields: plan() }));
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.match(a.result.id, /^mcr-/);
  const r = rows(env, 'BLD-med_course.csv')[0];
  assert.equal(r.times, '08:00|18:00'); assert.equal(r.days, '7'); assert.notEqual(r.set_by, '');
  assert.ok(save(env, req(env, { table: 'med_course', fields: plan({ times: '8am' }) })).fields.times);
  assert.ok(save(env, req(env, { table: 'med_course', fields: plan({ days: '' }) })).fields.days);
  assert.ok(save(env, req(env, { table: 'med_course', fields: plan({ days: '', end_on: '2026-11-30' }) })).fields.end_on);
  assert.equal(rows(env, 'BLD-med_course.csv').length, 1);
});

test('stop early and change are new rows with corrects_id; the first row stays', () => {
  const env = world();
  const a = save(env, req(env, { table: 'med_course', fields: plan() }));
  const ch = save(env, req(env, { table: 'med_course', fields: plan({ corrects_id: a.result.id, days: '10', change_reason: 'vet extended it' }) }));
  assert.equal(ch.ok, true, JSON.stringify(ch));
  const stop = save(env, req(env, { table: 'med_course', fields: plan({ corrects_id: ch.result.id, days: '10', end_on: '2026-12-01', end_reason: 'Vet stopped it' }) }));
  assert.equal(stop.ok, true, JSON.stringify(stop));
  const all = rows(env, 'BLD-med_course.csv');
  assert.equal(all.length, 3);
  assert.equal(all[2].end_reason, 'Vet stopped it');
  const again = save(env, req(env, { table: 'med_course', fields: plan({ corrects_id: a.result.id, change_reason: 'second change on the old row' }) }));
  assert.ok(again.fields && again.fields.corrects_id);
});

test('a dose under a course names the course and slot; the same slot twice is refused; not given saves with or without a reason @regression', () => {
  const env = world();
  const c = save(env, req(env, { table: 'med_course', fields: plan() })).result.id;
  const g = save(env, req(env, { table: 'dispense', fields: dose({ course_id: c, planned_at: '2026-12-01T08:00', outcome: 'given' }) }));
  assert.equal(g.ok, true, JSON.stringify(g));
  const d = rows(env, 'BLD-dispense.csv')[0];
  assert.equal(d.course_id, c); assert.equal(d.planned_at, '2026-12-01T08:00'); assert.equal(d.outcome, 'given');
  const twice = save(env, req(env, { table: 'dispense', fields: dose({ course_id: c, planned_at: '2026-12-01T08:00', outcome: 'given' }) }));
  assert.ok(twice.fields && twice.fields.planned_at, JSON.stringify(twice));
  const ng = save(env, req(env, { table: 'dispense', fields: dose({ course_id: c, planned_at: '2026-12-01T18:00', outcome: 'not_given' }) }));
  assert.equal(ng.ok, true, JSON.stringify(ng));   // 1.5.87 (the owner 17 Dec 2026): a reason is optional
  assert.equal(rows(env, 'BLD-dispense.csv')[1].outcome_reason, '');
  const ok = save(env, req(env, { table: 'dispense', fields: dose({ course_id: c, planned_at: '2026-12-01T20:00', outcome: 'not_given', outcome_reason: 'Dog refused' }) }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const loose = save(env, req(env, { table: 'dispense', fields: dose({ planned_at: '2026-12-02T08:00' }) }));
  assert.ok(loose.fields && loose.fields.course_id);
});

test('switched off by default: a course is refused TABLE_OFF and nothing is written', () => {
  const env = world(false);
  assert.equal(save(env, req(env, { table: 'med_course', fields: plan() })).code, 'TABLE_OFF');
  assert.equal(env.rows('BLD-med_course.csv').length, 1);
});

const rx = (over) => Object.assign({ subject_id: 'sub-test-e', vet: 'Vet practice 1', issued_on: '2026-11-27', product: 'Pretend tablet', dose: '1 tablet twice daily', course_days: '7', repeats: '2', valid_until: '2027-05-27' }, over);

test('a vet prescription is one row; a course and a dose can name it; taking it off file is a new row with a reason @regression', () => {
  const env = world();
  const p = save(env, req(env, { table: 'prescription', fields: rx() }));
  assert.equal(p.ok, true, JSON.stringify(p));
  assert.match(p.result.id, /^rx-/);
  const c = save(env, req(env, { table: 'med_course', fields: plan({ prescription_id: p.result.id }) }));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(rows(env, 'BLD-med_course.csv')[0].prescription_id, p.result.id);
  const d = save(env, req(env, { table: 'dispense', fields: dose({ course_id: c.result.id, planned_at: '2026-12-01T08:00', outcome: 'given', prescription_id: p.result.id }) }));
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(rows(env, 'BLD-dispense.csv')[0].prescription_id, p.result.id);
  assert.ok(save(env, req(env, { table: 'prescription', fields: rx({ issued_on: '2026-12-02' }) })).fields.issued_on);   // future
  assert.ok(save(env, req(env, { table: 'prescription', fields: rx({ valid_until: '2026-11-01' }) })).fields.valid_until);
  assert.ok(save(env, req(env, { table: 'prescription', fields: rx({ vet: '' }) })).fields.vet);
  const off = save(env, req(env, { table: 'prescription', fields: rx({ corrects_id: p.result.id, end_reason: 'Vet withdrew it' }) }));
  assert.equal(off.ok, true, JSON.stringify(off));
  assert.equal(rows(env, 'BLD-prescription.csv').length, 2);
});

const batch = (over) => Object.assign({ product: 'Pretend tablet', batch: 'PT-1', use_by: '2027-01-31', quantity: '30', unit: 'tablets', received_on: '2026-11-20', supplier: 'Supplier 1' }, over);

test('a batch received is one row; the same batch twice is refused; closing it is a new row with a reason @regression', () => {
  const env = world();
  const b = save(env, req(env, { table: 'med_batch', fields: batch() }));
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.match(b.result.id, /^mbt-/);
  assert.ok(save(env, req(env, { table: 'med_batch', fields: batch({ batch: 'pt-1' }) })).fields.batch);   // same batch, any case
  assert.ok(save(env, req(env, { table: 'med_batch', fields: batch({ batch: 'PT-2', quantity: '0' }) })).fields.quantity);
  assert.ok(save(env, req(env, { table: 'med_batch', fields: batch({ batch: 'PT-2', use_by: '' }) })).fields.use_by);
  const done = save(env, req(env, { table: 'med_batch', fields: batch({ corrects_id: b.result.id, end_reason: 'Used up' }) }));
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(rows(env, 'BLD-med_batch.csv').length, 2);
  const again = save(env, req(env, { table: 'med_batch', fields: batch() }));   // a new delivery with the same number after it was closed
  assert.equal(again.ok, true, JSON.stringify(again));
});

test('a dose from a batch past its use-by on that day is refused; a Remove of such a dose is not @regression', () => {
  const env = world();
  const bad = save(env, req(env, { table: 'dispense', fields: dose({ batch: 'OLD-1', batch_use_by: '2026-11-30' }) }));
  assert.equal(bad.ok, false);
  assert.match(String(bad.fields && bad.fields.batch_use_by), /past its use-by/);
  const ok = save(env, req(env, { table: 'dispense', fields: dose({ given_on: '2026-11-29', batch: 'OLD-1', batch_use_by: '2026-11-30' }) }));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const rm = save(env, req(env, { table: 'dispense', fields: dose({ given_on: '2026-12-01', batch: 'OLD-1', batch_use_by: '2026-11-30', corrects_id: ok.result.id, end_reason: 'Entered twice' }) }));
  assert.equal(rm.ok, true, JSON.stringify(rm));
});

// 1.5.87 (the owner 17 Dec 2026: "save is done without a reason"): an amend with an empty change_reason saves as a new row
// pointing at the old one; the old row stays as it was.
test('1.5.87: a course, a prescription and a batch amended with no reason each save a new row with corrects_id; the first row stays @regression', () => {
  const env = world();
  for (const [table, fields, file] of [['med_course', plan, 'BLD-med_course.csv'], ['prescription', rx, 'BLD-prescription.csv'], ['med_batch', batch, 'BLD-med_batch.csv']]) {
    const a = save(env, req(env, { table, fields: fields() }));
    assert.equal(a.ok, true, table + ' ' + JSON.stringify(a));
    const before = JSON.stringify(rows(env, file)[0]);
    const ch = save(env, req(env, { table, fields: fields({ corrects_id: a.result.id, change_reason: '' }) }));
    assert.equal(ch.ok, true, table + ' ' + JSON.stringify(ch));
    const all = rows(env, file);
    assert.equal(all[all.length - 1].corrects_id, a.result.id, table);
    assert.equal(all[all.length - 1].change_reason, '', table);
    assert.equal(JSON.stringify(all[0]), before, table + ': the first row is untouched');
  }
});
