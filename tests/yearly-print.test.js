// Yearly print: month split, the daily grid, and a check type the code has never heard of.
// Run: node --test tests/yearly-print.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Y = require('../cdhub/yearly-print.js');
const Meds = require('../cdhub/meds-register.js');

const TODAY = '2026-03-15';
const TYPES = [
  { id: 'ct-h', type_key: 'health_check_all', label: 'Health check', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01', group: 'Care' },
  { id: 'ct-p', type_key: 'parasites', label: 'Parasites', target: 'dog', every_days: '90', effective_from: '2026-01-01' },
  { id: 'ct-w', type_key: 'water_bowls', label: 'Water bowls', target: 'area', every_days: '1', effective_from: '2026-01-01' },
  { id: 'ct-f', type_key: 'future_job', label: 'Future job', target: 'none', every_days: '1', effective_from: '2026-03-01' },
  { id: 'ct-m', type_key: 'medicine', label: 'Medicine given', target: 'dog', every_days: '1', effective_from: '2026-01-01' }
];
const DOGS = [
  { id: 'd-a', name: 'Dog A', dob: '2024-01-01', area_id: 'a1', onSite: true },
  { id: 'd-b', name: 'Dog B', dob: '2026-03-10', area_id: 'a1', onSite: true }
];
const AREAS = [{ id: 'a1', name: 'Cabin A', onSite: true }];
function ctx(extra) {
  return Object.assign({
    today: TODAY, kennel: 'Sample Kennel', printed: '15 Mar 2026',
    types: TYPES, logs: [], dogs: DOGS, areas: AREAS, tables: {},
    dogName: (id) => (DOGS.find((d) => d.id === id) || {}).name || '',
    areaName: (id) => (AREAS.find((a) => a.id === id) || {}).name || ''
  }, extra || {});
}
function log(id, type, iso, dog, outcome, note) {
  return { id: id, check_type_id: type, subject_id: dog || '', outcome: outcome || 'ok', happened_at: iso + 'T09:00:00Z', taken_by: 'Sample Staff', note: note || '' };
}

test('a year is the months that have started, and a future month is left out', () => {
  assert.deepEqual(Y.monthsFor({ period: 'year', year: 2026, today: TODAY }).map((m) => m.ym), ['2026-01', '2026-02', '2026-03']);
  assert.deepEqual(Y.monthsFor({ period: 'month', year: 2026, month: 2, today: TODAY }).map((m) => m.ym), ['2026-03']);
  assert.deepEqual(Y.monthsFor({ period: 'month', year: 2026, month: 10, today: TODAY }), []);
});

test('layout follows the check type, including one this kennel has never used', () => {
  assert.equal(Y.layoutOf(TYPES[0]), 'dogs');
  assert.equal(Y.layoutOf(TYPES[1]), 'list');
  assert.equal(Y.layoutOf(TYPES[2]), 'areas');
  assert.equal(Y.layoutOf(TYPES[3]), 'site');
  assert.equal(Y.layoutOf({ type_key: 'weekly_nails', target: 'dog', every_days: '7' }), 'list');
  assert.equal(Y.layoutOf({ type_key: 'room_clean', target: 'area', every_days: '' }), 'areas');
  const ids = Y.catalogue(ctx()).map((s) => s.id);
  assert.ok(ids.includes('check:future_job'));
  assert.ok(ids.includes('check:health_check_all'));
  assert.equal(ids.includes('check:medicine'), false);
  ['medicines', 'microchip', 'microchip_registration', 'fit_to_breed', 'visit', 'area_reading', 'items', 'litter', 'weight', 'vaccination', 'sale'].forEach((id) => {
    assert.ok(ids.includes(id), id);
  });
});

test('the 24 kennel check names all print once a row exists, whatever the industry calls them', () => {
  const keys = ['health_check_all', 'parasites', 'whole_site_clean', 'water_bowls', 'evening_count', 'food_bowls', 'fresh_food', 'site_check', 'socialisation', 'fit_to_breed', 'exercise_all', 'round.presence', 'pat_class_1', 'pat_class_2', 'bedding', 'toys', 'pest_checks', 'vehicle_crate', 'cleaning_kit', 'brush_bath_clip', 'cleaning', 'ext_service_co2', 'ext_service_water', 'ext_service_powder'];
  const types = keys.map((k, i) => ({ id: 't' + i, type_key: k, label: k.replace(/[._]/g, ' '), target: 'none', every_days: '30', effective_from: '2026-01-01' }));
  const got = Y.catalogue(ctx({ types: types })).filter((s) => s.kind === 'check').map((s) => s.typeKey);
  assert.deepEqual(got, keys.slice().sort());
});

test('a per-dog month is a grid: tick, part, missed, and a pup is not missed before it is born', () => {
  const logs = [
    log('l1', 'ct-h', '2026-03-01', 'd-a', 'ok'),
    log('l2', 'ct-h', '2026-03-02', 'd-a', 'part_done', 'ate slowly'),
    log('l3', 'ct-h', '2026-03-01', 'd-b', 'ok'),
    log('l4', 'ct-h', '2026-03-04', 'd-a', 'concern', 'limp')
  ];
  const g = Y.gridMonth(Y.catalogue(ctx({ logs: logs })).find((s) => s.id === 'check:health_check_all'), '2026-03', ctx({ logs: logs }));
  assert.deepEqual(g.rows.map((r) => r.name), ['Dog A', 'Dog B']);
  assert.equal(g.days.length, 31);
  assert.equal(g.marks['d-a']['2026-03-01'], 'tick');
  assert.equal(g.marks['d-a']['2026-03-02'], 'part');
  assert.equal(g.marks['d-a']['2026-03-03'], 'miss');
  assert.equal(g.marks['d-a']['2026-03-04'], 'concern');
  assert.equal(g.marks['d-a']['2026-03-16'], '');
  assert.equal(g.marks['d-b']['2026-03-01'], 'tick');   // a real record is shown even before the birth date used for "missed"
  assert.equal(g.marks['d-b']['2026-03-09'], '');
  assert.equal(g.marks['d-b']['2026-03-10'], 'miss');
  const built = Y.build({ period: 'month', year: 2026, month: 2, ids: ['check:health_check_all'], today: TODAY }, ctx({ logs: logs }));
  assert.equal(built.pages.length, 1);
  assert.match(built.html, /data-layout="dogs"/);
  assert.match(built.html, /Sample Kennel/);
  assert.match(built.html, /Health check/);
  assert.match(built.html, /March 2026/);
  assert.doesNotMatch(built.html, /Signed|Checked by/);
  assert.match(built.html, /data-mark="tick"/);
  assert.match(built.pages[0].html, /\u2713/);
});

test('a sparse type is one list page, and a year is one page per started month', () => {
  const logs = [log('l9', 'ct-p', '2026-02-02', 'd-a', 'ok', 'from clg-20261118-042020-vf20 spot')];
  const month = Y.build({ period: 'month', year: 2026, month: 1, ids: ['check:parasites'], today: TODAY }, ctx({ logs: logs }));
  assert.equal(month.pages.length, 1);
  assert.match(month.html, /data-layout="list"/);
  assert.match(month.html, /February 2026/);
  assert.match(month.html, /Dog A/);
  assert.match(month.html, /done/);
  assert.doesNotMatch(month.html, /spot/);
  assert.doesNotMatch(month.html, /clg-20261118-042020-vf20/);
  const year = Y.build({ period: 'year', year: 2026, month: 0, ids: ['check:parasites'], today: TODAY }, ctx({ logs: logs }));
  assert.deepEqual(year.pages.map((p) => p.month), ['2026-02']);
  assert.doesNotMatch(year.html, /No records in/);
  const future = Y.build({ period: 'year', year: 2026, ids: ['check:future_job'], today: TODAY }, ctx());
  assert.equal(future.pages.length, 0);
  assert.doesNotMatch(future.html, /No records in/);
});

test('a whole year of a fixed table prints dated rows by month and lists an undated row for the owner, never as a page; the CSV cannot run a formula', () => {
  const tables = { 'BLD-microchip.csv': [
    { id: 'mc-1', subject_id: 'd-a', chip_number: '900000000000001' },
    { id: 'mc-2', subject_id: 'd-b', chip_number: '900000000000002', registered_on: '2026-01-04' }
  ] };
  const built = Y.build({ period: 'year', year: 2026, ids: ['microchip'], today: TODAY }, ctx({ tables: tables }));
  assert.ok(!built.pages.some((p) => p.month === 'undated'));   // no undated section (Steward, 9 Dec 2026)
  assert.doesNotMatch(built.html, /900000000000001/);
  assert.deepEqual(built.gaps.map((g) => g.label), ['Microchip register']);
  assert.match(Y.gapsHtml(built.gaps), /Dog A/);
  assert.match(built.pages.find((p) => p.month === '2026-01').html, /900000000000002/);
  const csv = Y.toCsv({ period: 'month', year: 2026, month: 1, ids: ['check:parasites'], today: TODAY }, ctx({
    logs: [log('l9', 'ct-p', '2026-02-02', 'd-a', 'ok', '=CMD()')]
  }));
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /'=CMD\(\)/);
  assert.doesNotMatch(csv, /,=CMD/);
  assert.equal(Y.fileName({ period: 'month', year: 2026, month: 1, ids: ['check:parasites'] }), 'yearly-parasites-2026-02.csv');
});

test('PR 785 year pack: chip number, registration, fit to breed, medicines, vaccination, weight, vet visit, mating, health grade', () => {
  const tables = {
    'BLD-microchip.csv': [{ id: 'mc-1', subject_id: 'd-a', chip_number: '900000000000001' }],
    'BLD-microchip_registration.csv': [{ id: 'mr-1', microchip_id: 'mc-1', registry: 'Sample registry', registered_on: '2026-02-02' }],
    'BLD-fit_to_breed.csv': [{ id: 'f1', subject_id: 'd-a', assessed_on: '2026-02-03', outcome: 'fit', vet_name: 'Sample Vet' }],
    'BLD-vaccination.csv': [{ id: 'v1', subject_id: 'd-a', given_on: '2026-02-04', product: 'Sample Vaccine', diseases_covered: 'Sample course' }],
    'BLD-weight.csv': [{ id: 'w1', subject_id: 'd-a', performed_on: '2026-02-05', weight_kg: '12.5', unit: 'kg' }],
    'BLD-visit.csv': [{ id: 'vs1', subject_id: 'd-a', performed_on: '2026-02-06', kind: 'appointment', status: 'done', reason: 'Sample check' }],
    'BLD-mating.csv': [{ id: 'mt1', dam_subject_id: 'd-a', sire_subject_id: 'd-b', mated_on: '2026-02-07', method: 'natural' }],
    'BLD-health_screen.csv': [{ id: 'hs1', subject_id: 'd-a', test: 'hips', grade: 'A' }]
  };
  const c = ctx({ tables: tables, meds: (ym) => {
    if (ym !== '2026-02') return { columns: Meds.COLUMNS, lines: [], cell: (l, k) => Meds.cell(l, k) };
    const lines = Meds.build([{ id: 'dsp1', subject_id: 'd-a', given_on: '2026-02-08', product: 'Med C', dose_volume: '1 tablet', given_by: 'Sample Staff' }], { month: ym, dog: () => ({ name: 'Dog A', chip: '' }) });
    return { columns: Meds.COLUMNS, lines: lines, cell: (l, k) => Meds.cell(l, k) };
  } });
  const choice = { period: 'month', year: 2026, month: 1, today: TODAY };
  function page(id) { return Y.build(Object.assign({ ids: [id] }, choice), c).html; }
  function csv(id) { return Y.toCsv(Object.assign({ ids: [id] }, choice), c); }
  assert.doesNotMatch(page('microchip'), /900000000000001/);   // no date: not printed, listed for the owner
  assert.equal(Y.build(Object.assign({ ids: ['microchip'] }, choice), c).gaps.length, 1);
  assert.match(csv('microchip'), /900000000000001/);   // the export keeps every record
  const reg = page('microchip_registration');
  assert.match(reg, /February 2026/);
  assert.match(reg, /900000000000001/);
  assert.match(reg, /Sample registry/);
  assert.match(reg, /Dog A/);
  assert.match(page('fit_to_breed'), /fit/);
  assert.match(page('fit_to_breed'), /Sample Vet/);
  assert.match(page('vaccination'), /Sample Vaccine/);
  assert.match(page('vaccination'), /Sample course/);
  assert.match(page('weight'), /12\.5 kg/);
  assert.match(page('visit'), /Sample check/);
  assert.match(page('mating'), /natural/);
  assert.match(page('mating'), /Dog B/);
  assert.doesNotMatch(page('health_screen'), /hips/);   // no date: not printed, listed for the owner
  assert.match(csv('health_screen'), /,A/);
  const meds = page('medicines');
  assert.match(meds, /Med C/);
  assert.match(meds, /1 tablet/);
  assert.match(meds, /Sample Staff/);
  assert.match(csv('medicines'), /Med C/);
  // Room temperatures keep the existing year PDF. This page still exports the readings.
  const temps = Y.catalogue(c).find((s) => s.id === 'area_reading');
  assert.match(temps.printPath, /Temperature history/);
});

test('entry counts follow the chosen months and a missed day is not a row', () => {
  const today = '2026-03-15';
  const types = [
    { id: 't-a', type_key: 'type_a', label: 'Type A', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01', group: 'Group A' },
    { id: 't-b', type_key: 'type_b', label: 'Type B', target: 'dog', every_days: '90', effective_from: '2026-01-01', group: 'Group B' },
    { id: 't-c', type_key: 'type_c', label: 'Type C', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01', group: 'Group A' },
    { id: 't-m', type_key: 'medicine', label: 'Medicine given', target: 'dog', every_days: '1', effective_from: '2026-01-01' }
  ];
  const logs = [
    { id: 'r1', check_type_id: 't-a', subject_id: 's1', outcome: 'ok', happened_at: '2026-03-02T09:00:00Z' },
    { id: 'r2', check_type_id: 't-b', subject_id: 's1', outcome: 'ok', happened_at: '2026-02-11T09:00:00Z' },
    { id: 'job-1', check_type_id: 't-m', subject_id: 's1', outcome: 'ok', happened_at: '2026-03-04T09:00:00Z', item: 'Item A' },
    { id: 'job-2', check_type_id: 't-m', subject_id: 's1', outcome: 'ok', happened_at: '2026-03-05T09:00:00Z', item: 'Item C' }
  ];
  const tables = {
    'BLD-dispense.csv': [
      { id: 'm1', subject_id: 's1', given_on: '2026-03-04', product: 'Item A', dose_volume: '1', note: 'from job-1' },
      { id: 'm2', subject_id: 's1', given_on: '2026-01-02', product: 'Item B', dose_volume: '1' }
    ],
    'BLD-weight.csv': [{ id: 'w1', subject_id: 's1', performed_on: '2026-02-05', weight_kg: '2' }],
    'BLD-visit.csv': [
      { id: 'v1', subject_id: 's1', performed_on: '2026-03-02', status: 'booked', reason: 'Later' },
      { id: 'v2', subject_id: 's1', performed_on: '2026-03-03', status: 'done', reason: 'Seen' }
    ],
    'BLD-area_reading.csv': [
      { id: 'a1', area_id: 'rm1', min_c: '10', max_c: '18', period_start: '2026-03-02T08:00:00Z' },
      { id: 'a2', area_id: 'rm1', min_c: '1', max_c: '2', period_start: '2026-03-02T09:00:00Z', linked_from: 'a1' },
      { id: 'a3', area_id: '', min_c: '1', max_c: '2', period_start: '2026-03-04T08:00:00Z' }
    ],
    'BLD-microchip.csv': [
      { id: 'c1', subject_id: 's1', chip_number: '100' },
      { id: 'c2', subject_id: 's1', chip_number: '200', registered_on: '2026-03-01' }
    ]
  };
  const c = ctx({
    today: today, types: types, logs: logs, tables: tables,
    dogs: [{ id: 's1', name: 'One', dob: '2024-01-01', onSite: true }]
  });
  function at(period, month) {
    return Y.entryCounts(c, { period: period, year: 2026, month: month, today: today });
  }
  const mar = at('month', 2);
  assert.equal(mar['check:type_a'], 1);
  assert.equal(mar['check:type_b'], 0);
  assert.equal(mar['check:type_c'], 0);
  assert.equal(mar.medicines, 2);
  assert.equal(mar.weight, 0);
  assert.equal(mar.visit, 1);
  assert.equal(mar.area_reading, 1);
  assert.equal(mar.microchip, 1);
  const feb = at('month', 1);
  assert.equal(feb['check:type_a'], 0);
  assert.equal(feb['check:type_b'], 1);
  assert.equal(feb.weight, 1);
  assert.equal(feb.medicines, 0);
  const year = at('year', 0);
  assert.equal(year['check:type_a'], 1);
  assert.equal(year['check:type_b'], 1);
  assert.equal(year.medicines, 3);
  assert.equal(year.weight, 1);
  const future = at('month', 10);
  assert.equal(future['check:type_a'], 0);
  assert.equal(future.medicines, 0);
  const via = Y.entryCounts(ctx({
    today: today, types: [], logs: [], tables: {},
    meds: (ym) => ({ lines: ym === '2026-03' ? [{}, {}] : [] })
  }), { period: 'month', year: 2026, month: 2, today: today });
  assert.equal(via.medicines, 2);
  const html = Y.screenHtml(c);
  assert.match(html, /id="ypAll">Select all</);
  assert.match(html, /id="ypNone">None</);
  assert.match(html, /id="ypEntries">Select all with entries</);
  assert.doesNotMatch(html, /All records/);
  assert.match(html, /data-yp-n="check:type_a"[^>]*>1</);
  assert.match(html, /data-yp-n="check:type_b"[^>]*>0</);
  assert.match(html, />Group A</);
  assert.match(html, /class="btn"/);
});

test('area rows keep one active room, names stay unique, and an empty grid is one line', () => {
  const today = '2026-03-15';
  const types = [{ id: 't-w', type_key: 'water_bowls', label: 'Water', target: 'area', every_days: '1', effective_from: '2026-01-01' }];
  const areas = [
    { id: 'r1', name: 'Room A', onSite: true },
    { id: 'r1', name: 'Room A', onSite: true },
    { id: 'r2', name: 'Room A', onSite: true },
    { id: 'r3', name: 'Room B', onSite: false, retired: true },
    { id: 'r4', name: 'Kind X', onSite: true, kind: 'corridor' },
    { id: 'r5', name: 'Room C', onSite: true, empty: true },
    { id: 'r9', name: 'Room D', onSite: false, retired: true }
  ];
  const tables = {
    'BLD-requirement.csv': [
      { need_type: 'room.in_use', target_table: 'area', target_id: 'r9', from_date: '2026-03-01', to_date: '' }
    ]
  };
  const c = ctx({
    today, types, areas, tables, dogs: [],
    logs: [{ id: 'rw', check_type_id: 't-w', area_id: 'r1', outcome: 'ok', happened_at: '2026-03-02T09:15:00Z', taken_by: 'A B' }]
  });
  const src = Y.catalogue(c).find((s) => s.id === 'check:water_bowls');
  const g = Y.gridMonth(src, '2026-03', c);
  assert.deepEqual(g.rows.map((r) => r.name), ['Room A', 'Room A (2)', 'Room D']);
  const built = Y.build({ period: 'month', year: 2026, month: 2, ids: ['check:water_bowls'], today: today }, c);
  assert.match(built.html, /A B 9:15 AM/);   // the full name, never initials
  assert.match(built.html, /class="yp-stick"/);
  assert.match(built.html, /Room A/);
  assert.doesNotMatch(built.html, /Kind X/);
  assert.doesNotMatch(built.html, />Room C</);
  const blank = Y.build({ period: 'month', year: 2026, month: 2, ids: ['check:water_bowls'], today: today }, ctx({
    today, types, dogs: [], logs: [], areas: [{ id: 'r1', name: 'Room A', onSite: true }]
  }));
  assert.equal(blank.pages.length, 0);
  assert.doesNotMatch(blank.html, /No records in/);
  assert.doesNotMatch(blank.html, /data-mark=/);
  assert.match(Y.CSS, /counter\(pages\)/);
  assert.doesNotMatch(Y.CSS, /page-break-after:always/);
  assert.match(Y.CSS, /padding:0!important/);
  assert.match(Y.CSS, /tbody th,#ypReport \.yp-t thead th:first-child\{[^}]*white-space:nowrap/);
  assert.match(Y.CSS, /\.yp-list td,#ypReport \.yp-list th\{[^}]*overflow-wrap:break-word[^}]*overflow:visible/);
  assert.doesNotMatch(Y.CSS, /overflow-wrap:anywhere/);
  assert.match(Y.CSS, /\.yp-t tr,#ypReport \.yp-list tr\{break-inside:avoid/);
  assert.match(Y.CSS, /\.yp-stick\{break-inside:avoid/);
});

test('an all-subject grid lists only subjects on site in that month', () => {
  const today = '2026-03-15';
  const types = [{ id: 't-a', type_key: 'type_a', label: 'Type A', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01' }];
  const dogs = [
    { id: 's1', name: 'One', dob: '2020-01-01', onSite: true },
    { id: 's2', name: 'Two', dob: '2020-01-01', onSite: true }
  ];
  const tables = {
    'BLD-occupancy.csv': [
      { id: 'o1', subject_id: 's1', area_id: 'r1', moved_in: '2026-01-01' },
      { id: 'o2', subject_id: 's2', area_id: 'r1', moved_in: '2026-01-01', moved_out: '2026-02-02' }
    ]
  };
  const logs = [
    { id: 'l1', check_type_id: 't-a', subject_id: 's1', outcome: 'ok', happened_at: '2026-03-04T08:05:00Z', taken_by: 'A B' },
    { id: 'l2', check_type_id: 't-a', subject_id: 's2', outcome: 'ok', happened_at: '2026-03-04T08:05:00Z', taken_by: 'C D' }
  ];
  const c = ctx({ today, types, dogs, logs, tables, dogName: (id) => (id === 's1' ? 'One' : 'Two') });
  const mar = Y.gridMonth(Y.catalogue(c).find((s) => s.typeKey === 'type_a'), '2026-03', c);
  assert.deepEqual(mar.rows.map((r) => r.id), ['s1']);
  const feb = Y.gridMonth(Y.catalogue(c).find((s) => s.typeKey === 'type_a'), '2026-02', c);
  assert.deepEqual(feb.rows.map((r) => r.id), ['s1', 's2']);
  const html = Y.build({ period: 'month', year: 2026, month: 2, ids: ['check:type_a'], today: today }, c).html;
  assert.match(html, /A B 8:05 AM/);
  assert.match(html, /One/);
  assert.doesNotMatch(html, /C D/);
  assert.match(html, /class="yp-stick"/);
});

test('declarations are left off the print, and notes and empty months are left off', () => {
  const tables = {
    'BLD-declaration.csv': [
      { id: 'r1', declaration_key: 'sample.one', declared_on: '2026-02-02', outcome: 'done', recorded_by: 'User', note: 'A DECLARATION IS NEVER EDITED. INTERVAL DELIBERATELY LEFT EMPTY.', text: 'INTERNAL GUIDANCE TEXT' }
    ],
    'BLD-weight.csv': [
      { id: 'w1', subject_id: 'd-a', performed_on: '2026-01-04', weight_kg: '12', note: 'steady' },
      { id: 'w2', subject_id: 'd-a', performed_on: '2026-01-05', weight_kg: '12.1', note: 'INTERVAL DELIBERATELY LEFT EMPTY' }
    ]
  };
  const c = ctx({ tables: tables });
  assert.equal(Y.catalogue(c).some((s) => s.id === 'declaration'), false);
  const dec = Y.build({ period: 'year', year: 2026, ids: ['declaration'], today: TODAY }, c);
  assert.equal(dec.pages.length, 1);
  assert.match(dec.html, /Nothing to print/);
  const weight = Y.build({ period: 'year', year: 2026, ids: ['weight'], today: TODAY }, c);
  assert.deepEqual(weight.pages.map((p) => p.month), ['2026-01']);
  assert.match(weight.html, /12 kg/);
  assert.doesNotMatch(weight.html, /Checked by|Signed/);
  assert.doesNotMatch(weight.html, /steady|DELIBERATELY|Declarations|No records/);
  assert.equal(weight.html.includes('>Note<'), false);
});

test('zoom shrinks a page that is taller than one sheet and leaves a short page alone', () => {
  const max = 194 * 96 / 25.4;
  assert.equal(Y.zoomFor(max - 10, 194), 1);
  const z = Y.zoomFor(max * 2, 194);
  assert.ok(z < 1 && z > 0.4);
});

test('medicines: a year is one A4 sheet per month and keeps dose, dog and who', () => {
  const lines = Meds.build([{ id: 'd1', subject_id: 'd-a', given_on: '2026-02-03', product: 'Med C', dose_volume: '1 tablet', given_by: 'Sample Staff' }], { month: '2026-02', dog: () => ({ name: 'Dog A', chip: '' }) });
  const html = Meds.toYearHtml({ kennel: 'Sample Kennel', year: '2026', printed: '15 Mar 2026' }, [
    { month: '2026-01', lines: [] },
    { month: '2026-02', lines: lines }
  ]);
  assert.match(html, /@page\{size:A4 landscape/);
  assert.equal((html.match(/class="meds-sheet"/g) || []).length, 1);
  assert.doesNotMatch(html, /January 2026/);
  assert.doesNotMatch(Meds.toYearHtml({ kennel: '', year: '2026', printed: '' }, [{ month: '2026-01', lines: [] }, { month: '2026-02', lines: [] }]), /No records this month|January 2026|February 2026/);
  assert.match(html, /Medicines register · February 2026/);
  assert.match(html, />Dose</);
  assert.match(html, /Dog A/);
  assert.match(html, /Sample Staff/);
  assert.match(html, /1 tablet/);
  const one = Meds.toHtml({ kennel: 'Sample Kennel', month: '2026-02', printed: '15 Mar 2026' }, lines);
  assert.match(one, /<title>Medicines register · February 2026<\/title>/);
  assert.match(one, /meds-sheet/);
});

// Registers audit, 2 Dec 2026: the medicines count (used before the register library is loaded) leaves out a dose replaced
// by an Amend, a Remove row and its dose, and a course dose not given, as the register itself does.
test('medicines count skips replaced, removed and not-given doses', () => {
  const c = ctx({
    today: '2026-03-31', types: [], logs: [],
    tables: { 'BLD-dispense.csv': [
      { id: 'm1', subject_id: 's1', given_on: '2026-03-02', product: 'Item A', dose_volume: '1' },
      { id: 'm2', subject_id: 's1', given_on: '2026-03-02', product: 'Item A', dose_volume: '2', corrects_id: 'm1', change_reason: 'typo' },
      { id: 'm3', subject_id: 's1', given_on: '2026-03-03', product: 'Item B', dose_volume: '1' },
      { id: 'm4', subject_id: 's1', given_on: '2026-03-03', product: 'Item B', dose_volume: '1', corrects_id: 'm3', end_reason: 'Entered twice' },
      { id: 'm5', subject_id: 's1', given_on: '2026-03-04', product: 'Item C', dose_volume: '1', outcome: 'not_given', outcome_reason: 'Refused' },
      { id: 'm6', subject_id: 's1', given_on: '2026-03-05', product: 'Item C', dose_volume: '1', outcome: 'late' }
    ] },
    dogs: [{ id: 's1', name: 'One', dob: '2024-01-01', onSite: true }]
  });
  const n = Y.entryCounts(c, { period: 'month', year: 2026, month: 2, today: '2026-03-31' });
  assert.equal(n.medicines, 2);   // m2 (the amendment) and m6 (given late)
});

// A day before a check started is never missed, and a subject with no kind is not listed on a check for one kind.
// The Checks register (missedFor) reads the same grids, so paper and register name the same days.
test('no missed day before the check started, none for a subject with no kind on a kind check, and the register agrees @regression', () => {
  const today = '2026-06-15';
  const types = [
    { id: 't-late', type_key: 'type_late', label: 'Type late', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-05-10' },
    { id: 't-room', type_key: 'type_room', label: 'Type room', target: 'area', every_days: '1', effective_from: '2026-05-10' },
    { id: 't-adult', type_key: 'type_adult', label: 'Type adult', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01', adults_only: 'true' },
    { id: 't-norm', type_key: 'type_norm', label: 'Type norm', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01' }
  ];
  const dogs = [
    { id: 's-n', name: 'Subject N', kind: 'Adult', dob: '2020-01-01', area_id: 'r1', onSite: true },
    { id: 's-k', name: 'Subject K', kind: '', dob: '2020-01-01', area_id: 'r1', onSite: true }
  ];
  const areas = [{ id: 'r1', name: 'Room 1', onSite: true }];
  // one record of each check on 2 May (a typed-in older record), then nothing until 20 May
  const logs = [
    log('l1', 't-late', '2026-05-02', 's-n'), log('l2', 't-room', '2026-05-02'), log('l3', 't-adult', '2026-05-02', 's-n'), log('l4', 't-norm', '2026-05-02', 's-n'),
    log('l5', 't-late', '2026-05-20', 's-n'), log('l6', 't-adult', '2026-05-20', 's-n'), log('l7', 't-norm', '2026-05-20', 's-n')
  ];
  logs[1].area_id = 'r1';
  const c = ctx({ today: today, types: types, logs: logs, dogs: dogs, areas: areas,
    dogName: (id) => (dogs.find((d) => d.id === id) || {}).name || '', areaName: (id) => (areas.find((a) => a.id === id) || {}).name || '' });
  const cat = Y.catalogue(c);
  const grid = (key) => Y.gridMonth(cat.find((s) => s.typeKey === key), '2026-05', c);
  const missDays = (g, id) => g.days.filter((d) => g.marks[id][d] === 'miss');

  // a check with effective_from after the month start: nothing missed before it, missed from it on
  const late = grid('type_late');
  ['s-n', 's-k'].forEach((id) => assert.deepEqual(missDays(late, id).filter((d) => d < '2026-05-10'), [], id));
  assert.ok(missDays(late, 's-n').includes('2026-05-12'));
  const room = grid('type_room');
  assert.deepEqual(missDays(room, 'r1').filter((d) => d < '2026-05-10'), []);
  assert.ok(missDays(room, 'r1').includes('2026-05-12'));

  // a subject with a blank kind: no row on a check for one kind, so no missed day
  const adult = grid('type_adult');
  assert.deepEqual(adult.rows.map((r) => r.id), ['s-n']);
  assert.ok(missDays(adult, 's-n').includes('2026-05-03'));

  // a normal check: both subjects listed and missed as before
  const norm = grid('type_norm');
  assert.deepEqual(norm.rows.map((r) => r.id).sort(), ['s-k', 's-n']);
  assert.ok(missDays(norm, 's-k').includes('2026-05-03'));

  // the register names exactly the grids' missed days
  const fromGrids = [];
  cat.filter((s) => s.kind === 'check' && ['dogs', 'areas', 'site'].includes(s.layout)).forEach((s) => {
    const g = Y.gridMonth(s, '2026-05', c);
    g.rows.forEach((r) => missDays(g, r.id).forEach((d) => fromGrids.push([d, s.label, r.id].join('|'))));
  });
  const reg = Y.missedFor(c, '2026-05', today).map((m) => [m.date, m.label, m.sid || m.area_id || 'site'].join('|'));
  assert.deepEqual(reg.slice().sort(), fromGrids.slice().sort());
  assert.equal(reg.some((k) => k.startsWith('2026-05-0') && k.includes('Type late') && k < '2026-05-10'), false);
  assert.equal(reg.some((k) => k.includes('Type adult') && k.endsWith('|s-k')), false);
});

test('no missed day before a subject arrived or after it left in the month, and the register agrees @regression', () => {
  const today = '2026-06-15';
  const types = [{ id: 't-day', type_key: 'type_day', label: 'Type day', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01' }];
  const dogs = [
    { id: 's-a', name: 'Subject A', kind: 'Adult', dob: '2020-01-01', onSite: true },
    { id: 's-b', name: 'Subject B', kind: 'Adult', dob: '2020-01-01', onSite: true }
  ];
  const tables = {
    'BLD-occupancy.csv': [
      { id: 'o1', subject_id: 's-a', area_id: 'r1', moved_in: '2026-05-15', moved_out: '2026-05-25' },
      { id: 'o2', subject_id: 's-b', area_id: 'r1', moved_in: '2026-01-01' }
    ]
  };
  // records start on the first day of the month (subject on site all month); the arrival day has a record
  const logs = [log('l1', 't-day', '2026-05-01', 's-b'), log('l2', 't-day', '2026-05-15', 's-a')];
  const c = ctx({ today: today, types: types, logs: logs, dogs: dogs, tables: tables,
    dogName: (id) => (dogs.find((d) => d.id === id) || {}).name || '' });
  const src = Y.catalogue(c).find((s) => s.typeKey === 'type_day');
  const g = Y.gridMonth(src, '2026-05', c);
  const missDays = (id) => g.days.filter((d) => g.marks[id][d] === 'miss');

  assert.deepEqual(g.rows.map((r) => r.id).sort(), ['s-a', 's-b']);
  // before arrival and after leaving: blank, not missed
  assert.deepEqual(missDays('s-a').filter((d) => d < '2026-05-15' || d > '2026-05-25'), []);
  assert.equal(g.marks['s-a']['2026-05-03'], '');
  assert.equal(g.marks['s-a']['2026-05-28'], '');
  // on site: the record ticks, an empty day is missed, and the day it left still counts
  assert.notEqual(g.marks['s-a']['2026-05-15'], 'miss');
  assert.ok(missDays('s-a').includes('2026-05-20'));
  assert.ok(missDays('s-a').includes('2026-05-25'));
  // the subject on site all month is unchanged
  assert.ok(missDays('s-b').includes('2026-05-03'));
  assert.ok(missDays('s-b').includes('2026-05-28'));

  const reg = Y.missedFor(c, '2026-05', today).filter((m) => m.sid === 's-a').map((m) => m.date);
  assert.deepEqual(reg, missDays('s-a'));
});

// "not needed, so not done" is never a miss; its Undo (a later "needed" row pointing at it)
// puts the day back to missed, as if neither was saved.
test('@regression a not needed day is marked NN, never missed; undone by a needed row, the day is missed again', () => {
  const nn = log('l5', 'ct-h', '2026-03-03', 'd-a', 'not_needed');
  const logs = [log('l1', 'ct-h', '2026-03-01', 'd-a', 'ok'), nn];
  const g = Y.gridMonth(Y.catalogue(ctx({ logs })).find((s) => s.id === 'check:health_check_all'), '2026-03', ctx({ logs }));
  assert.equal(g.marks['d-a']['2026-03-03'], 'nn');
  assert.equal(Y.MARK.nn, 'NN');
  const undo = Object.assign(log('l6', 'ct-h', '2026-03-03', 'd-a', 'needed'), { note_for_id: 'l5' });
  const g2 = Y.gridMonth(Y.catalogue(ctx({ logs: logs.concat([undo]) })).find((s) => s.id === 'check:health_check_all'), '2026-03', ctx({ logs: logs.concat([undo]) }));
  assert.equal(g2.marks['d-a']['2026-03-03'], 'miss');
});

// "not needed" and "a check's start" together. A day before the check started is
// never missed; a not needed day after it is NN, never missed; a day after the start with nothing is still missed.
test('@regression not needed after a check starts is NN, never missed; nothing before the start is missed, and the count runs on from it', () => {
  const today = '2026-06-15';
  const types = [{ id: 't-late', type_key: 'type_late', label: 'Type late', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-05-10' }];
  const dogs = [{ id: 's-n', name: 'Subject N', kind: 'Adult', dob: '2020-01-01', area_id: 'r1', onSite: true }];
  const logs = [log('l1', 't-late', '2026-05-12', 's-n', 'not_needed'), log('l2', 't-late', '2026-05-14', 's-n')];
  const c = ctx({ today: today, types: types, logs: logs, dogs: dogs, areas: [{ id: 'r1', name: 'Room 1', onSite: true }], dogName: () => 'Subject N', areaName: () => 'Room 1' });
  const g = Y.gridMonth(Y.catalogue(c).find((s) => s.typeKey === 'type_late'), '2026-05', c);
  const m = g.marks['s-n'];
  assert.deepEqual(g.days.filter((d) => d < '2026-05-10' && m[d] === 'miss'), []);   // before the start: never missed
  assert.equal(m['2026-05-12'], 'nn');    // not needed: covered, never missed
  assert.notEqual(m['2026-05-11'], 'miss');   // before this dog's first record
  assert.equal(m['2026-05-13'], 'miss');  // the daily count runs on from the not needed day, as from a done
  assert.equal(m['2026-05-14'], 'tick');
});

test('the totals line explains NN only when a not needed day is shown', () => {
  const nn = [log('l1', 'ct-h', '2026-03-01', 'd-a', 'ok'), log('l5', 'ct-h', '2026-03-03', 'd-a', 'not_needed')];
  const choice = { period: 'month', year: 2026, month: 2, ids: ['check:health_check_all'], today: TODAY };
  assert.ok(Y.build(choice, ctx({ logs: nn })).html.includes('NN = not needed <b>1</b>'));
  assert.ok(!Y.build(choice, ctx({ logs: [nn[0]] })).html.includes('NN = not needed'));
});

test('a whole-site job done twice a day: one row is part done, two rows are done, once a day one row is done @regression', () => {
  const types = TYPES.concat([{ id: 'ct-b', type_key: 'pretend_bowls', label: 'Pretend bowls', target: 'none', every_days: '1', effective_from: '2026-01-01' }]);
  const two = [{ rule_key: 'job.times_per_day.pretend_bowls', value: '2', effective_from: '2026-01-01' }];
  const logs = [log('b1', 'ct-b', '2026-03-10'), log('b2', 'ct-b', '2026-03-11'), Object.assign(log('b3', 'ct-b', '2026-03-11'), { happened_at: '2026-03-11T17:00:00Z' })];
  const grid = (rules) => {
    const c = ctx({ types, logs, rules });
    const src = Y.catalogue(c).find((s) => s.typeKey === 'pretend_bowls');
    assert.equal(src.layout, 'site');
    return Y.gridMonth(src, '2026-03', c).marks.site;
  };
  const m2 = grid(two);
  assert.equal(m2['2026-03-10'], 'part');
  assert.equal(m2['2026-03-11'], 'tick');
  const m1 = grid([]);
  assert.equal(m1['2026-03-10'], 'tick');
  assert.equal(m1['2026-03-11'], 'tick');
});

test('medicines count: a dose paired by a copy_of link and its job count once, the text pairing still works', () => {
  const types = [{ id: 'ct-m', type_key: 'medicine', label: 'Medicine given', target: 'dog', every_days: '1', effective_from: '2026-01-01' }];
  const logs = [log('clg-20260305-090000-cc01', 'ct-m', '2026-03-05', 'd-a'), log('clg-20260306-090000-cc02', 'ct-m', '2026-03-06', 'd-a'), log('clg-20260307-090000-cc03', 'ct-m', '2026-03-07', 'd-a')];
  const tables = {
    'BLD-dispense.csv': [
      { id: 'dsp-link', subject_id: 'd-a', given_on: '2026-03-05', product: 'Med C' },
      { id: 'dsp-text', subject_id: 'd-a', given_on: '2026-03-06', product: 'Med C', note: 'from clg-20260306-090000-cc02' },
      { id: 'dsp-own', subject_id: 'd-a', given_on: '2026-03-08', product: 'Med C' }
    ],
    'BLD-links.csv': [{ id: 'lnk-1', from_table: 'dispense', from_id: 'dsp-link', role: 'copy_of', to_table: 'check_log', to_id: 'clg-20260305-090000-cc01', from_date: '2026-03-05', to_date: '' }]
  };
  const at = (t) => Y.entryCounts(ctx({ types, logs, tables: t }), { period: 'month', year: 2026, month: 2, today: TODAY }).medicines;
  assert.equal(at(tables), 4);
  assert.equal(at({ 'BLD-dispense.csv': tables['BLD-dispense.csv'] }), 5);
  const amended = tables['BLD-dispense.csv'].concat([{ id: 'dsp-link-a', corrects_id: 'dsp-link', subject_id: 'd-a', given_on: '2026-03-05', product: 'Med C', dose_volume: '2 ml' }]);
  assert.equal(at({ 'BLD-dispense.csv': amended, 'BLD-links.csv': tables['BLD-links.csv'] }), 4);
});

test('a job with no interval is never a daily miss; the interval in force that day decides', () => {
  const strip = { id: 'ct-s', type_key: 'room_strip', label: 'Room stripped', target: 'area', every_days: '', effective_from: '2026-01-01' };
  const logs = [log('s1', 'ct-s', '2026-03-03', '', 'ok')].map((l) => Object.assign(l, { area_id: 'a1' }));
  const c = ctx({ types: TYPES.concat(strip), logs: logs });
  const src = Y.catalogue(c).find((s) => s.id === 'check:room_strip');
  const g = Y.gridMonth(src, '2026-03', c);
  assert.equal(g.marks.a1['2026-03-03'], 'tick');
  assert.equal(g.marks.a1['2026-03-04'], '');
  assert.equal(g.asNeeded, true);
  assert.equal(Y.missedFor(c, '2026-03', TODAY).filter((m) => m.label === 'Room stripped').length, 0);
  assert.match(Y.build({ period: 'month', year: 2026, month: 2, ids: ['check:room_strip'], today: TODAY }, c).html, /March 2026 · As needed/);
  const daily = Object.assign({}, c, { tables: { 'BLD-check_setting.csv': [{ id: 'cs1', type_key: 'room_strip', every_days: '1', from_date: '2026-03-10' }] } });
  const g2 = Y.gridMonth(src, '2026-03', daily);
  assert.equal(g2.marks.a1['2026-03-09'], '');
  assert.equal(g2.marks.a1['2026-03-10'], 'miss');
  assert.equal(g2.asNeeded, false);
  const back = Object.assign({}, c, { types: TYPES.map((t) => t.id === 'ct-w' ? Object.assign({}, t, { every_days: '1' }) : t).concat(strip, Object.assign({}, TYPES[2], { id: 'ct-w2', every_days: '', effective_from: '2026-03-05' })), logs: [Object.assign(log('w1', 'ct-w', '2026-03-01', '', 'ok'), { area_id: 'a1' })] });
  const w = Y.gridMonth(Y.catalogue(back).find((s) => s.id === 'check:water_bowls'), '2026-03', back);
  assert.equal(w.marks.a1['2026-03-04'], 'miss');
  assert.equal(w.marks.a1['2026-03-05'], '');
});

test('a room job is owed only on days its row in force is on and every 1 day', () => {
  const base = { type_key: 'room_job', label: 'Room job', target: 'area', effective_from: '2026-01-01' };
  const off = (r) => Object.assign({ active: 'false' }, r);
  const cases = [
    [[{ every_days: '1' }], '03,04,05,06,07,08,09,10'],
    [[{ every_days: '' }], ''],
    [[{ every_days: '0' }], ''],
    [[{ every_days: '1' }, off({ every_days: '1', effective_from: '2026-05-06' })], '03,04,05'],
    [[{ every_days: '1' }, { every_days: '', effective_from: '2026-05-06' }], '03,04,05'],
    [[{ every_days: '' }, { every_days: '1', effective_from: '2026-05-06' }], '06,07,08,09,10'],
    [[{ every_days: '' }, off({ every_days: '', effective_from: '2026-05-06' })], ''],
    [[{ every_days: '' }, off({ every_days: '1', effective_from: '2026-05-06' })], ''],
    [[off({ every_days: '' })], '']
  ];
  cases.forEach(([rows, want], n) => {
    const types = rows.map((r, i) => Object.assign({ id: 't' + i }, base, r));
    const logs = ['2026-05-01', '2026-05-02'].map((d, i) => ({ id: 'l' + i, check_type_id: 't0', area_id: 'a1', outcome: 'ok', happened_at: d + 'T09:00:00Z' }));
    const c = { today: '2026-05-11', kennel: 'Sample Kennel', types: types, logs: logs, dogs: [], areas: [{ id: 'a1', name: 'Room 1', onSite: true }], tables: {}, areaName: () => 'Room 1' };
    assert.equal(Y.missedFor(c, '2026-05', '2026-05-11').map((m) => m.date.slice(8)).join(','), want, 'case ' + (n + 1));
  });
});
