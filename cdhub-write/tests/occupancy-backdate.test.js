'use strict';
/**
 * The owner's dated occupancy stays (1 Dec 2026, Import missing records: the Location tab). Invented rows only.
 * Fixture: Test A was in t1 from 2026-10-01 and is in t2 from 2026-10-10 (today in the harness is 2026-10-15).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const occ = (env) => env.ctx.csvRecords_(env.text('BLD-occupancy.csv')).records;
const env0 = () => standardEnv({ props: { TABLE_ON_occupancy: 'true' } });
const asOwner = (env, fields) => save(env, req(env, { code: env.codes.owner, table: 'occupancy', fields }));
const room = (env, dog) => env.ctx.occupancyLatest_(occ(env), dog).area_id;
const last = (env) => occ(env).pop();

test('an owner backdated occupancy row saves as history only and the dog keeps its current room @regression', () => {
  const env = env0();
  const before = env.text('BLD-occupancy.csv');
  const r = asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-09-20' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = last(env);
  assert.deepEqual([row.subject_id, row.area_id, row.moved_in, row.moved_out], ['sub-test-a', 'area-t1', '2026-09-20', '2026-09-20']);   // closed: moved_out = moved_in
  assert.equal(room(env, 'sub-test-a'), 'area-t2');
  // the room it is in now is fine for a past stay (no "already in that room" check), with a moved_out of its own
  const r2 = asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t2', moved_in: '2026-09-01', moved_out: '2026-09-05' });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual([last(env).moved_in, last(env).moved_out], ['2026-09-01', '2026-09-05']);
  assert.equal(room(env, 'sub-test-a'), 'area-t2');
  assert.ok(env.text('BLD-occupancy.csv').startsWith(before));   // appended, nothing edited
});

test('a dated occupancy stay that overlaps a stay already on file for that dog is refused @regression', () => {
  const env = env0();
  const before = env.text('BLD-occupancy.csv');
  const inside = asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t2', moved_in: '2026-10-05' });        // t1 from 1 to 9 Oct
  assert.equal(inside.code, 'STAY_OVERLAP');
  assert.match(inside.message, /2026-10-05/);
  const across = asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t2', moved_in: '2026-09-28', moved_out: '2026-10-02' });
  assert.equal(across.code, 'STAY_OVERLAP');
  assert.match(across.message, /2026-10-01/);
  assert.equal(env.text('BLD-occupancy.csv'), before);
  assert.equal(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-09-20' }).ok, true);
  assert.equal(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t2', moved_in: '2026-09-20' }).code, 'STAY_OVERLAP');   // its own day now has a stay
  // other refusals: a future day, out before in, a moved_out on the newest stay, the latest move's own day, out with no in, an undated room
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-10-20' }).fields.moved_in, /future/);
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-09-10', moved_out: '2026-09-09' }).fields.moved_out, /before/);
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-10-12', moved_out: '2026-10-13' }).fields.moved_out, /latest move/);
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-10-10' }).fields.moved_in, /already has a move on that day/);
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_out: '2026-09-10' }).fields.moved_out, /needs a moved-in/);
  assert.match(asOwner(env, { subject_id: 'sub-test-b', area_id: 'area-t2', moved_in: '2026-09-10' }).fields.moved_in, /no moved-in date/);
  assert.equal(room(env, 'sub-test-a'), 'area-t2');
});

test('a staff code sending moved_in or moved_out on an occupancy move is refused, nothing saved @regression', () => {
  const env = env0();
  const before = env.text('BLD-occupancy.csv');
  ['moved_in', 'moved_out'].forEach((k) => {
    const r = save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-a', area_id: 'area-t1', [k]: '2026-09-20' } }));
    assert.equal(r.code, 'OWNER_ONLY_FIELD');
    assert.match(r.fields[k], /owner/);
  });
  assert.equal(env.text('BLD-occupancy.csv'), before);
  // the same move without a date still saves for staff, dated today
  assert.equal(save(env, req(env, { table: 'occupancy', fields: { subject_id: 'sub-test-a', area_id: 'area-t1' } })).ok, true);
  assert.equal(last(env).moved_in, '2026-10-15');
});

test('an owner dated occupancy row later than the latest placement becomes the current room @regression', () => {
  const env = env0();
  const r = asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-10-12' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = last(env);
  assert.deepEqual([row.area_id, row.moved_in, row.moved_out], ['area-t1', '2026-10-12', '']);
  assert.equal(room(env, 'sub-test-a'), 'area-t1');
  // a dog with no row at all: the dated row is its room
  assert.equal(asOwner(env, { subject_id: 'sub-test-e', area_id: 'area-t2', moved_in: '2026-10-01' }).ok, true);
  assert.equal(room(env, 'sub-test-e'), 'area-t2');
  // the usual checks still apply to the newest stay: the room it is already in
  assert.match(asOwner(env, { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-10-14' }).fields.area_id, /has not moved/);
});

test('a list save of dated occupancy rows checks each against the rows accepted before it in the same list', () => {
  const env = env0();
  const items = [
    { request_id: 'req-list-occ-1', table: 'occupancy', fields: { subject_id: 'sub-test-a', area_id: 'area-t1', moved_in: '2026-09-20', moved_out: '2026-09-20' } },
    { request_id: 'req-list-occ-2', table: 'occupancy', fields: { subject_id: 'sub-test-a', area_id: 'area-t2', moved_in: '2026-09-20', moved_out: '2026-09-20' } }
  ];
  const out = env.ctx.sinkHandle_({ v: 1, request_id: 'req-list-occ-0', code: env.codes.owner, action: 'add_many', items });
  assert.equal(out.items[0].ok, true, JSON.stringify(out.items[0]));
  assert.equal(out.items[1].code, 'STAY_OVERLAP');
  assert.equal(occ(env).filter((r) => r.moved_in === '2026-09-20').length, 1);
});
