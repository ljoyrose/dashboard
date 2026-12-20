// node --test cdhub/staff/lib/test/
// COMPLIANCE OPENS SLOWLY, part two (17 Dec 2026, profile on invented live-sized rows: forTarget read all 5,400 log rows again
// for each of about 94 dogs, rooms and litters). BLDDue.prepare reads the log once and files each row under what it can
// change; forTarget with opts.prep reads only those rows. The answers must be the same as reading every row, for every target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const D = createRequire(import.meta.url)('../due.js');
const TODAY = '2026-12-17';

/* a small seeded random, so a failure is the same every run */
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* invented rows: every kind of job and record the count reads */
function world(seed, n) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  const types = [
    { id: 'ct-groom-1', type_key: 'groom', label: 'Full groom', target: 'dog', every_days: '14', includes: 'nails|ears', effective_from: '2026-01-01' },
    { id: 'ct-groom-2', type_key: 'groom', label: 'Full groom', target: 'dog', every_days: '7', includes: 'nails', effective_from: '2026-11-20' },
    { id: 'ct-nails', type_key: 'nails', label: 'Nails', target: 'dog', every_days: '21', effective_from: '2026-02-01' },
    { id: 'ct-ears', type_key: 'ears', label: 'Ears', target: 'dog', every_days: '10', effective_from: '2026-02-01' },
    { id: 'ct-adult', type_key: 'adult_walk', label: 'Long walk', target: 'dog', every_days: '3', adults_only: 'true', effective_from: '2026-02-01' },
    { id: 'ct-group', type_key: 'breeding_check', label: 'Breeding check', target: 'dog', every_days: '30', only_groups: 'grp-b', effective_from: '2026-02-01' },
    { id: 'ct-either', type_key: 'coat_check', label: 'Coat check', target: 'either', every_days: '5', effective_from: '2026-02-01' },
    { id: 'ct-daily', type_key: 'daily_clean', label: 'Daily clean', target: 'area', every_days: '1', effective_from: '2026-01-01' },
    { id: 'ct-deep', type_key: 'deep_clean', label: 'Deep clean', target: 'area', every_days: '14', effective_from: '2026-01-01' },
    { id: 'ct-iso', type_key: 'iso_clean', label: 'Isolation clean', target: 'area', every_days: '1', effective_from: '2026-01-01' },
    { id: 'ct-roomdog', type_key: 'room_check', label: 'Room check per dog', target: 'area', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01' },
    { id: 'ct-site', type_key: 'site_clean', label: 'Whole-site clean', target: 'none', every_days: '7', includes: 'daily_clean|groom', not_in_areas: 'a3', effective_from: '2026-01-01' },
    { id: 'ct-health', type_key: 'health_check', label: 'Health check', target: 'none', site_scope: 'per_dog', every_days: '7', includes: 'ears', effective_from: '2026-01-01' },
    { id: 'ct-scoped', type_key: 'paws', label: 'Paws', target: 'none', every_days: '4', effective_from: '2026-01-01' },
    { id: 'ct-weigh', type_key: 'pup_weigh', label: 'Puppy weights', target: 'litter', every_days: '1', effective_from: '2026-01-01' },
    { id: 'ct-chip', type_key: 'pup_chip', label: 'Puppy chips', target: 'litter', every_days: '40', effective_from: '2026-01-01' },
    { id: 'cty-water_bowls-1', type_key: 'water_bowls', label: 'Water bowls', target: 'area', every_days: '2', effective_from: '2026-01-01' },
    { id: 'cty-water_bowls-2', type_key: 'water_bowls_b', label: 'Water bowls', target: 'area', every_days: '2', effective_from: '2026-03-01' },
    { id: 'ct-asneed', type_key: 'bath', label: 'Bath', target: 'dog', effective_from: '2026-01-01' },
    { id: 'ct-off', type_key: 'old_job', label: 'Old job', target: 'dog', every_days: '9', active: 'false', effective_from: '2026-01-01' },
    { id: 'ct-round', type_key: 'round.presence', label: 'Present', target: 'dog', effective_from: '2026-01-01' },
  ];
  const settings = [{ type_key: 'paws', site_scope: 'per_dog', from_date: '2026-06-01' }, { type_key: 'nails', every_days: '12', from_date: '2026-10-01' }];
  const rules = [{ rule_key: 'job.by_age.pup_weigh', value: '0-6:1|7-27:7|42|70', effective_from: '2026-01-01' }, { rule_key: 'job.times_per_day.daily_clean', value: '2', effective_from: '2026-01-01' },
    { rule_key: 'dog.adult_from_months', value: '6', effective_from: '2026-01-01' }];
  const visits = [{ id: 'vis-1', record_counts: 'deep_clean|groom' }, { id: 'vis-2', record_counts: '' }];
  const areas = [{ id: 'a1', use: 'Kennel' }, { id: 'a2', use: 'Kennel' }, { id: 'a3', use: 'Isolation' }, { id: 'a4', use: 'Field', kind: 'field' }, { id: 'a5', use: 'Kennel' }];
  const dogs = [];
  for (let i = 1; i <= 12; i++) dogs.push({ id: 'd' + i, area_id: pick(['a1', 'a2', 'a3', 'a5', '']), dob: i > 9 ? '2026-10-0' + (i - 9) : '2022-0' + (1 + (i % 9)) + '-15', kind: i > 9 ? 'puppy' : 'adult', groups: i % 3 ? ['grp-b'] : [], since: i % 4 ? '' : '2026-11-0' + (i % 9 + 1) });
  const litters = [{ id: 'l1', born: '2026-11-30' }, { id: 'l2', born: '2026-10-10' }, { id: 'l3', born: '' }];
  const logs = [];
  const at = () => { const d = Date.parse(TODAY + 'T12:00:00Z') - Math.floor(r() * 70 - 3) * 864e5 + Math.floor(r() * 86400) * 1000; return new Date(d).toISOString(); };
  const ids = () => dogs.filter(() => r() < 0.6).map((d) => d.id);
  for (let i = 0; i < n; i++) {
    const t = pick(types), when = at(), row = { id: 'lg-' + i, check_type_id: t.id, outcome: pick(['ok', 'ok', 'ok', 'ok', 'concern', 'not_done', 'note', 'part_done']) };
    if (r() < 0.85) row.happened_at = when; if (r() < 0.6) row.taken_at = r() < 0.8 ? when : at(); if (r() < 0.02) row.happened_at = 'not a date';
    const kind = r();
    if (kind < 0.12) {   // a session row: a list of dogs, some marked off
      const cov = ids(); row.covered_ids = cov.join('|');
      if (r() < 0.6) row.exceptions = cov.filter(() => r() < 0.3).map((id) => id + ':' + pick(['not_here', 'refused', 'not_here'])).join('|');
      if (r() < 0.3) row.area_id = pick(['a1', 'a2', 'a3']); if (r() < 0.25) row.subject_id = pick(dogs).id;
    } else if (kind < 0.16) { row.exceptions = pick(dogs).id + ':not_here'; }
    else if (t.target === 'dog' || t.target === 'either') { row.subject_id = r() < 0.9 ? pick(dogs).id : ''; if (r() < 0.2) row.area_id = pick(['a1', 'a2']); }
    else if (t.target === 'area') { row.area_id = r() < 0.9 ? pick(areas).id : ''; if (t.site_scope === 'per_dog' || r() < 0.1) row.subject_id = pick(dogs).id; }
    else if (t.target === 'litter') { if (r() < 0.85) row.litter_id = pick(litters).id; }
    else if (r() < 0.25) row.subject_id = pick(dogs).id;   // a whole-site job: a line per dog, or one whole-site row
    if (r() < 0.05) row.taken_by = 'visit:' + pick(['vis-1', 'vis-2', 'vis-x']); if (r() < 0.02) row.counts_due = pick(['true', 'false']);
    if (r() < 0.02) row.item = '[activity] something';
    if (r() < 0.04 && logs.length) { const old = pick(logs); logs.push(Object.assign({}, old, { id: 'lg-c' + i, corrects_id: old.id, outcome: pick(['ok', 'not_done']) })); }
    logs.push(row);
  }
  return { types, settings, rules, visits, areas, dogs, litters, logs };
}

function targetsOf(w) {
  const dogs = w.dogs.filter((d) => d.area_id);
  const out = [];
  w.dogs.forEach((d) => { out.push({ subject_id: d.id, everyDog: true, dogArea: d.area_id, groups: d.groups, dob: d.dob, since: d.since, kind: d.kind }); out.push({ subject_id: d.id }); out.push({ dogs: [d] }); });
  w.areas.forEach((a) => { const inRoom = dogs.filter((d) => d.area_id === a.id); out.push({ area_id: a.id, roomDogIds: inRoom.map((d) => d.id), roomDogs: inRoom, areaUse: a.use, areaKind: a.kind || '' }); out.push({ area_id: a.id }); });
  w.litters.forEach((l) => out.push({ litter_id: l.id, born: l.born }));
  out.push({ dogs: dogs.map((d) => ({ id: d.id, area_id: d.area_id, groups: d.groups, dob: d.dob, since: d.since })), litters: w.litters });
  out.push({});
  out.push({ subject_id: 'constructor' }, { area_id: '__proto__' }, { litter_id: 'toString' });   // ids that are object words
  return out;
}

test('forTarget with the log read once gives the same answer as reading every row, for every dog, room, litter and the whole site @regression', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = world(seed, 900), opts = { rules: w.rules, settings: w.settings, records: {}, areas: w.areas };
    const prep = D.prepare(w.types, w.logs, TODAY, w.visits, opts);
    let open = 0;
    for (const t of targetsOf(w)) {
      const full = D.forTarget(w.types, w.logs, t, TODAY, w.visits, opts), once = D.forTarget(w.types, w.logs, t, TODAY, w.visits, Object.assign({}, opts, { prep }));
      assert.deepEqual(once, full, 'seed ' + seed + ' target ' + JSON.stringify(t).slice(0, 80));
      open += full.filter((j) => j.last_done).length;
    }
    assert.ok(open > 50, 'the invented rows mark jobs done (' + open + ')');
  }
});

test('a prep from other rows is not used: a log that has grown is read in full', () => {
  const w = world(9, 300), opts = { rules: w.rules, settings: w.settings, areas: w.areas };
  const prep = D.prepare(w.types, w.logs, TODAY, w.visits, opts), t = { subject_id: 'd2', dob: '2022-03-15' };
  w.logs.push({ id: 'lg-new', check_type_id: 'ct-groom-2', subject_id: 'd2', outcome: 'ok', happened_at: TODAY + 'T09:00:00Z' });
  const got = D.forTarget(w.types, w.logs, t, TODAY, w.visits, Object.assign({}, opts, { prep })).find((j) => j.type_key === 'groom');
  assert.equal(got.last_done, TODAY);
  assert.deepEqual(D.forTarget(w.types, w.logs.slice(), t, TODAY, w.visits, Object.assign({}, opts, { prep })), D.forTarget(w.types, w.logs, t, TODAY, w.visits, opts));
});

test('with a prep, a dog reads its own rows, not the whole log @regression', () => {
  const w = world(11, 5400), opts = { rules: w.rules, settings: w.settings, areas: w.areas };
  const prep = D.prepare(w.types, w.logs, TODAY, w.visits, opts);
  let reads = 0;
  const watched = prep.rows.map((e) => new Proxy(e, { get(o, k) { if (k === 'log') reads++; return o[k]; } }));
  prep.rows = watched;
  D.forTarget(w.types, w.logs, { subject_id: 'd3' }, TODAY, w.visits, Object.assign({}, opts, { prep }));
  assert.ok(reads > 0 && reads < watched.length / 3, 'one dog read ' + reads + ' of ' + watched.length + ' rows');
});
