// node --test cdhub/staff/lib/test/
// COMPLIANCE OPENS SLOWLY, part two (17 Dec 2026, profile on invented live-sized rows: the jobs-due count ran four times
// before Compliance showed; one remembered count was pushed out by the next caller, and Home's late lines asked each dog
// again for every late job). BLDJobsView keeps each target's answer for one set of rows and reads the log once for it.
// A save (a new row, or a new build number) is a new set of rows: the counts change at once. Invented dogs and rows only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Due = require('../../../../cdhub-write/records/due.js');
const J = require('../../../jobs-view.js');
const TODAY = '2026-12-17';
const day = (n) => new Date(Date.parse(TODAY + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function rows() {
  const types = [
    { id: 'ct-nails', type_key: 'nails', label: 'Nails', target: 'dog', every_days: '30', effective_from: '2025-06-01', active: 'true' },
    { id: 'ct-deep', type_key: 'deep_clean', label: 'Deep clean', target: 'area', every_days: '14', effective_from: '2025-06-01', active: 'true' },
    { id: 'ct-health', type_key: 'health_check', label: 'Health check', target: 'none', site_scope: 'per_dog', every_days: '7', effective_from: '2025-06-01', active: 'true' },
    { id: 'ct-chip', type_key: 'pup_chip', label: 'Puppy chips', target: 'litter', every_days: '40', effective_from: '2025-06-01', active: 'true' },
  ];
  const dogs = [], logs = [];
  for (let i = 1; i <= 8; i++) dogs.push({ id: 'dog-' + i, name: 'Dog ' + i, area_id: 'room-' + (1 + (i % 3)), dob: '2021-01-01', since: '2025-01-01' });
  for (let i = 0; i < 300; i++) logs.push({ id: 'lg-' + i, check_type_id: 'ct-deep', area_id: 'room-' + (1 + (i % 2)), outcome: 'ok', happened_at: day(-20 - (i % 40)) + 'T09:00:00Z' });
  return { types, logs, dogs, areas: [{ id: 'room-1', code: 'Room 1' }, { id: 'room-2', code: 'Room 2' }, { id: 'room-3', code: 'Room 3' }],
    litters: [{ id: 'lit-1', dob: day(-60), name: 'Litter 1' }], visits: [], rules: [], settings: [], links: [], records: {} };
}
/* a fresh view object each time, as the hub's compJobsV() makes one for each draw */
const view = (r, built) => Object.assign({ today: TODAY, built }, r);

function watch() {
  const n = { forTarget: 0, prepare: 0, keys: new Map() }, ft = Due.forTarget, pr = Due.prepare;
  Due.forTarget = function (types, logs, target, today) { n.forTarget++; const k = today + ' ' + logs.length + ' ' + JSON.stringify(target); n.keys.set(k, (n.keys.get(k) || 0) + 1); return ft.apply(this, arguments); };
  if (pr) Due.prepare = function () { n.prepare++; return pr.apply(this, arguments); };
  n.stop = () => { Due.forTarget = ft; if (pr) Due.prepare = pr; };
  return n;
}

test('Home late lines, the tab count and Compliance work out each dog, room and litter once for the same rows @regression', () => {
  const r = rows(), n = watch();
  try {
    const home = J.lateJobs(view(r, 7));                 // Home's late lines
    J.lateJobs(view(r, 7));                              // the tab and chip counts, drawn again
    const comp = J.summary(view(r, 7));                  // Compliance > Jobs
    J.summary(Object.assign(view(r, 7), { today: day(-1) }));   // another caller with other rows (the dog card's day)
    assert.deepEqual(J.summary(view(r, 7)), comp);       // still kept: one remembered count is not pushed out by the next
    J.pickList(view(r, 7), r.types[0]);
    assert.ok(home.some((x) => x.key === 'deep_clean' && x.late === 3), JSON.stringify(home));
    assert.ok(home.some((x) => x.key === 'nails' && x.late === 8), JSON.stringify(home));
    const twice = [...n.keys].filter(([, c]) => c > 1).map(([k]) => k);
    assert.deepEqual(twice, [], 'targets worked out more than once');
    assert.equal(n.prepare, 2, 'the log is read once for each set of rows');
  } finally { n.stop(); }
});

test('after a save the counts change at once: a new row, or a new build number, is a new set of rows @regression', () => {
  const r = rows();
  const before = J.lateJobs(view(r, 8)).find((x) => x.key === 'nails');
  assert.equal(before.late, 8);
  // a save adds a row in place (same arrays, as the hub's save paths push it) without a rebuild
  r.logs.push({ id: 'lg-new', check_type_id: 'ct-nails', subject_id: 'dog-1', outcome: 'ok', happened_at: TODAY + 'T08:00:00Z' });
  assert.equal(J.lateJobs(view(r, 8)).find((x) => x.key === 'nails').late, 7);
  assert.equal(J.summary(view(r, 8)).find((x) => x.key === 'nails').late, 7);
  assert.equal(J.pickList(view(r, 8), r.types[0]).filter((p) => p.late).length, 7);
  // a read that changes a row's day with the same number of rows: the build number changes
  r.logs[r.logs.length - 1] = Object.assign({}, r.logs[r.logs.length - 1], { subject_id: 'dog-2' });
  const now = J.pickList(view(r, 9), r.types[0]).filter((p) => p.late).map((p) => p.id);
  assert.ok(now.includes('dog-1') && !now.includes('dog-2'), now.join());
  // a screen that keeps its view object while a save adds a row to the same arrays
  const kept = view(r, 10), d3 = () => J.pickList(kept, r.types[0]).find((p) => p.id === 'dog-3').late;
  assert.equal(d3(), true);
  r.logs.push({ id: 'lg-new3', check_type_id: 'ct-nails', subject_id: 'dog-3', outcome: 'ok', happened_at: TODAY + 'T08:30:00Z' });
  assert.equal(d3(), false);
});

test('the tab count while another page opens: the last count at once, the new one after the page has drawn', async () => {
  const r = rows();
  J.lateJobs(view(r, 20));
  r.logs.push({ id: 'lg-late', check_type_id: 'ct-deep', area_id: 'room-1', outcome: 'ok', happened_at: TODAY + 'T08:00:00Z' });
  let redrawn = 0;
  const first = J.lateSoon(() => view(r, 21), () => { redrawn++; });
  assert.equal(first.find((x) => x.key === 'deep_clean').late, 3);   // nothing worked out while the page opens
  await new Promise((res) => setTimeout(res, 450));
  assert.equal(redrawn, 1);
  assert.equal(J.lateSoon(() => view(r, 21), () => { redrawn++; }).find((x) => x.key === 'deep_clean').late, 2);
  await new Promise((res) => setTimeout(res, 450));
  assert.equal(redrawn, 1, 'the same count draws nothing again');
});
