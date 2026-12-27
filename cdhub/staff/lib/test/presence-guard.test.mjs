// One record per kind of "not here": gone records are left out of every staff working list, away records keep their
// place marked away, and the rows themselves are kept for history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
global.BLDNeeds = req('../needs.js');
const P = req('../presence.js');
const O = req('../occupancy.js');
const D = req('../due.js');
const F = req('../../../../tests/fixtures/not-here.js');

const T = F.tables();
const ids = (list) => list.map((r) => r.id);

test('@regression presence: one state per record on the day, gone beats away beats here', () => {
  assert.equal(P.subjectOn(T, F.HERE, F.DAY).state, 'here');
  for (const r of F.AWAY) assert.equal(P.subjectOn(T, r.id, F.DAY).state, 'away', r.id);
  for (const r of F.GONE) assert.equal(P.subjectOn(T, r.id, F.DAY).state, 'gone', r.id);
  for (const r of F.STILL_HERE) assert.equal(P.subjectOn(T, r.id, F.DAY).state, 'here', r.id);
  assert.equal(P.subjectOn(T, 'sub-nh-dod', F.DAY).reason, 'deceased');
  assert.equal(P.subjectOn(T, 'sub-nh-cls-collected', F.DAY).reason, 'collected');
  assert.equal(P.itemOn(T, F.ITEM_HERE, F.DAY).state, 'here');
  assert.equal(P.itemOn(T, F.ITEM_GONE, F.DAY).state, 'gone');
  assert.equal(P.itemOn(T, F.ITEM_GONE, '2026-03-01').state, 'here');
});

test('@regression daily list (Board, Scan, Where, Temps, print cards): gone records left out, away ones marked away', () => {
  const list = O.dailyList(T, F.DAY).dogs, got = list.map((d) => d.id);
  for (const id of ids(F.GONE)) assert.ok(!got.includes(id), id + ' is gone');
  assert.ok(got.includes(F.HERE));
  for (const id of ids(F.STILL_HERE)) assert.ok(got.includes(id), id + ' is still here');
  for (const r of F.AWAY) assert.equal(list.find((d) => d.id === r.id).away, true, r.id);
  assert.equal(list.find((d) => d.id === 'sub-nh-away-status').areaId, F.AREA);   // away for now keeps its place
});

test('@regression due lists: a gone record is never on site, whatever its other rows say', () => {
  const rules = [{ rule_key: 'site.on_site_from', value: '2026-01-01', effective_from: '2026-01-01' }];
  for (const s of T.subject) {
    const on = D.onSite(s, T.occupancy, T.subject_status, F.DAY, rules);
    if (ids(F.GONE).includes(s.id)) assert.equal(on, false, s.id);
  }
  assert.equal(D.onSite(T.subject[0], T.occupancy, T.subject_status, F.DAY, rules), true);
});

test('waiting rows count at once: a queued leaving row takes the record off the list', () => {
  const T2 = P.overlay(T, [{ table: 'occupancy_out', fields: { subject_id: F.HERE, area_id: '', off_site_kind: 'sold', classification: 'Collected', moved_in: F.DAY } }]);
  assert.equal(P.subjectOn(T2, F.HERE, F.DAY).state, 'gone');
  assert.ok(!O.dailyList(T2, F.DAY).dogs.some((d) => d.id === F.HERE));
  assert.equal(T.occupancy.length + 1, T2.occupancy.length);   // the tables given are not changed
  assert.ok(T.occupancy.every((r) => r.subject_id !== F.HERE || r.off_site_kind !== 'sold'));
});

test('history keeps every row: the tables still hold each gone record and its rows', () => {
  for (const id of ids(F.GONE)) {
    assert.ok(T.subject.some((s) => s.id === id));
    assert.ok(T.occupancy.some((r) => r.subject_id === id && r.area_id === F.AREA));
  }
});
