'use strict';
/** Daily records calendars (the owner 17 Nov 2026): green when done, part done shows how many dogs, missed only after the job's
 *  first record; which jobs show is the owner's compliance.calendar.<job> rows. Invented rows only. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../cdhub/job-calendar.js');

const types = [
  { id: 'cty-hc', type_key: 'health_check_all', label: 'Health check: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' },
  { id: 'cty-fb', type_key: 'food_bowls', label: 'Food bowls washed', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
  { id: 'cty-ws', type_key: 'whole_site_clean', label: 'Whole site cleaned', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' }
];
const dogs = [{ id: 'd1', area_id: 'a1' }, { id: 'd2', area_id: 'a2' }, { id: 'd3', area_id: 'iso' }];
const log = (id, type, day, dog, extra) => Object.assign({ id, check_type_id: type, outcome: 'ok', taken_at: day + 'T10:00:00Z', subject_id: dog || '', taken_by: 'Pretend' }, extra || {});
const base = (logs, rules) => ({ today: '2026-11-17', types, dogs, logs, rules: rules || [], esc: (s) => String(s) });

test('a per-dog job is done only when every dog it covers has a line; isolation is not counted', () => {
  const v = base([log('1', 'cty-hc', '2026-11-15', 'd1'), log('2', 'cty-hc', '2026-11-16', 'd1'), log('3', 'cty-hc', '2026-11-16', 'd2')]);
  const m = C.month(v, 'health_check_all', '2026-11');
  const day = (iso) => m.cells.find((c) => c.iso === iso);
  assert.equal(m.need, 2);
  assert.equal(day('2026-11-14').state, 'before');   // before the job's first record: not tracked, never "missed"
  assert.equal(day('2026-11-15').state, 'part');
  assert.equal(day('2026-11-15').got, 1);
  assert.equal(day('2026-11-16').state, 'done');
  assert.equal(day('2026-11-17').state, 'due');      // today, not yet
  assert.equal(day('2026-11-18').state, 'future');
});

test('a one-line job is done with one record; a missed day after the first record is missed; notes and corrected rows do not count', () => {
  const v = base([log('1', 'cty-fb', '2026-11-10'), log('2', 'cty-fb', '2026-11-12'), log('3', 'cty-fb', '2026-11-13', '', { outcome: 'note' }),
    log('4', 'cty-fb', '2026-11-14'), log('5', 'cty-fb', '2026-11-14', '', { corrects_id: '4', outcome: 'not_done' })]);
  const m = C.month(v, 'food_bowls', '2026-11');
  const st = (iso) => m.cells.find((c) => c.iso === iso).state;
  assert.equal(st('2026-11-10'), 'done');
  assert.equal(st('2026-11-11'), 'missed');
  assert.equal(st('2026-11-13'), 'missed');
  assert.equal(st('2026-11-14'), 'missed');
});

test('the owner chooses which calendars show and in what order; no rows = the starter list', () => {
  assert.deepEqual(C.chosen(base([])), ['health_check_all', 'food_bowls', 'whole_site_clean']);   // water_bowls has no job row here
  const rules = [
    { rule_key: 'compliance.calendar.whole_site_clean', value: '1', effective_from: '2026-11-01' },
    { rule_key: 'compliance.calendar.health_check_all', value: '2', effective_from: '2026-11-01' },
    { rule_key: 'compliance.calendar.food_bowls', value: '0', effective_from: '2026-11-01' }
  ];
  assert.deepEqual(C.chosen(base([], rules)), ['whole_site_clean', 'health_check_all']);
});

test('Done today sends one whole-site record with the real time; a per-dog job lists every dog it covers @regression', () => {
  const v = Object.assign(base([]), { nowIso: '2026-11-20T09:30:00.000Z' });
  assert.deepEqual(C.doneFields(v, 'health_check_all'), { check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'site_tap', happened_at: '2026-11-20T09:30:00.000Z', dog_ids: 'd1|d2' });
  assert.deepEqual(C.doneFields(v, 'food_bowls'), { check_type_id: 'cty-fb', outcome: 'ok', how_recorded: 'site_tap', happened_at: '2026-11-20T09:30:00.000Z' });
  assert.match(C.doneFields(base([]), 'food_bowls').happened_at, /^\d{4}-\d\d-\d\dT/);   // 8 Dec 2026 (live): never blank
});

test('the calendar shows a Done today button until done, then a tick', () => {
  const before = C.html(base([log('1', 'cty-fb', '2026-11-16')]), '2026-11', true);
  assert.match(before, /data-jcal-done="food_bowls"/);
  const after = C.html(base([log('1', 'cty-fb', '2026-11-17')]), '2026-11', true);
  assert.doesNotMatch(after, /data-jcal-done="food_bowls"/);
  assert.match(after, /Done today/);
  assert.equal(C.shift('2026-01', -1), '2025-12');
  assert.equal(C.shift('2026-12', 1), '2027-01');
});

test('a pup counts on the health-check calendar only from its birth day, so the days before it are not "part done"', () => {
  const pups = dogs.concat([{ id: 'p1', area_id: 'a1', dob: '2026-11-15' }]);
  const v = Object.assign(base([log('1', 'cty-hc', '2026-11-14', 'd1'), log('2', 'cty-hc', '2026-11-14', 'd2'),
    log('3', 'cty-hc', '2026-11-15', 'd1'), log('4', 'cty-hc', '2026-11-15', 'd2')]), { dogs: pups });
  const day = (iso) => C.month(v, 'health_check_all', '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(day('2026-11-14').state, 'done');     // before the pup was born: 2 of 2
  assert.equal(day('2026-11-15').state, 'part');     // born today: 2 of 3
  assert.equal(day('2026-11-15').need, 3);
});

test('a day with records opens who and when, notes, and its photos; a day with a photo shows a camera', () => {
  const v = Object.assign(base([log('1', 'cty-fb', '2026-11-10', '', { taken_by: 'Pat', note: 'Diary page 12' }), log('2', 'cty-fb', '2026-11-12')]), {
    dmy: (s) => s,
    files: [{ id: 'f1', name: 'diary-10-nov.jpg', drive_file_id: '1FAKEDIARYPAGEIDFORTESTS000000aa', mime: 'image/jpeg' }, { id: 'f2', name: 'cert.pdf', drive_file_id: '1FAKEPDFIDFORTESTS0000000000000b', mime: 'application/pdf' }],
    links: [{ from_table: 'check_log', from_id: '1', role: 'evidence', to_table: 'files', to_id: 'f1', from_date: '2026-11-10', to_date: '' },
      { from_table: 'check_log', from_id: '1', role: 'certificate', to_table: 'files', to_id: 'f2', from_date: '2026-11-10', to_date: '' }],
    calOpen: { key: 'food_bowls', iso: '2026-11-10' }
  });
  const html = C.html(v, '2026-11', false);
  assert.match(html, /<button type="button" class="jd done ph open" data-day="2026-11-10" data-jcal-day="2026-11-10" data-jcal-key="food_bowls"/);
  assert.match(html, /<button type="button" class="jd done" data-day="2026-11-12"/);   // records, no photo: opens, no camera
  assert.match(html, /<span class="jd missed" data-day="2026-11-11"/);                  // nothing recorded: not a button
  assert.match(html, /data-jcal-detail="2026-11-10"/);
  assert.match(html, /<li>Pat · \d{1,2}:\d\d [AP]M<\/li>/);
  assert.match(html, /Diary page 12/);
  assert.match(html, /href="https:\/\/drive\.google\.com\/file\/d\/1FAKEDIARYPAGEIDFORTESTS000000aa\/view"[^>]*data-jcal-photo[^>]*><img data-cal-photo-id="1FAKEDIARYPAGEIDFORTESTS000000aa"/);
  assert.match(html, /1FAKEPDFIDFORTESTS0000000000000b\/view"[^>]*data-jcal-photo[^>]*><span>certificate<\/span>/);   // a PDF: a link, no picture
});

// the owner 22 Nov 2026: "Cross reference the dogs vet visit dates": a vet day shows on the health-check calendar, never as a check.
test('a vet visit shows on the per-dog calendar day (marker and details), not on one-line jobs, and never counts as a check', () => {
  const v = Object.assign(base([log('1', 'cty-hc', '2026-11-10', 'd1'), log('2', 'cty-hc', '2026-11-10', 'd2'), log('3', 'cty-fb', '2026-11-10')]), {
    dmy: (s) => s, dogNames: { d1: 'Pretend Dog' },
    vetVisits: [{ subject_id: 'd1', performed_on: '2026-11-12', start_time: '10:30', kind: 'appointment', status: 'done', reason: 'pretend vaccine' },
      { subject_id: 'd2', performed_on: '2026-11-13', start_time: '09:00', kind: 'appointment', status: 'booked', reason: 'not yet' }],
    calOpen: { key: 'health_check_all', iso: '2026-11-12' }
  });
  const html = C.html(v, '2026-11', false);
  const hc = html.slice(html.indexOf('data-jcal="health_check_all"'), html.indexOf('data-jcal="food_bowls"'));
  assert.match(hc, /<button type="button" class="jd missed vet open" data-day="2026-11-12"[^>]*title="2026-11-12: missed · vet: Pretend Dog"/);
  // the dog's name opens its card (1 Dec 2026, no dead ends)
  assert.match(hc, /data-jcal-vet><b>Vet<\/b><\/p><ul><li><a href="#\/dogs\/d1" data-jcal-dog="d1">Pretend Dog<\/a> · 10:30 · pretend vaccine<\/li>/);
  assert.doesNotMatch(hc, /data-day="2026-11-13"[^>]*vet/);          // booked, not a visit
  assert.doesNotMatch(html.slice(html.indexOf('data-jcal="food_bowls"')), /class="jd [^"]*vet/);   // one-line jobs: no vet marker
  assert.match(html, /vet visit<\/p>/);                                // the key explains the marker
});

// Report 25 Nov 2026: Health check was red for all of September because a June paper row started the clock.
// The other cards start in October, so September is not tracked. A vet dot belongs on Health only.
test('September before the daily run is not tracked, and a vet dot is only on Health @regression', () => {
  const extra = { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' };
  const v = Object.assign(base([
    log('h1', 'cty-hc', '2026-06-02', 'd1'), log('h2', 'cty-hc', '2026-06-02', 'd2'),
    log('h3', 'cty-hc', '2026-10-01', 'd1'), log('h4', 'cty-hc', '2026-10-01', 'd2'),
    log('f1', 'cty-fb', '2026-10-01'),
    log('e1', 'cty-ex', '2026-10-02', '', { covered_ids: 'd1|d2' })
  ], [
    { rule_key: 'compliance.calendar.health_check_all', value: '1', effective_from: '2026-01-01' },
    { rule_key: 'compliance.calendar.food_bowls', value: '2', effective_from: '2026-01-01' },
    { rule_key: 'compliance.calendar.exercise_all', value: '3', effective_from: '2026-01-01' }
  ]), {
    types: types.concat([extra]), today: '2026-11-25', dmy: (s) => s, dogNames: { d1: 'Pretend Dog' },
    vetVisits: [
      { subject_id: 'd1', performed_on: '2026-09-03', status: 'done', reason: 'check' },
      { subject_id: 'd1', performed_on: '2026-09-24', status: 'done', reason: 'check' }
    ]
  });
  const st = (key, iso) => C.month(v, key, iso.slice(0, 7)).cells.find((c) => c.iso === iso).state;
  assert.equal(st('health_check_all', '2026-06-02'), 'done');
  assert.equal(st('health_check_all', '2026-09-04'), 'before');
  assert.equal(st('health_check_all', '2026-10-02'), 'missed');
  assert.equal(st('food_bowls', '2026-09-04'), 'before');
  assert.equal(st('food_bowls', '2026-10-02'), 'missed');
  assert.equal(st('exercise_all', '2026-10-02'), 'done');
  assert.equal(st('exercise_all', '2026-09-03'), 'before');
  const html = C.html(v, '2026-09', false);
  const health = html.slice(html.indexOf('data-jcal="health_check_all"'), html.indexOf('data-jcal="food_bowls"'));
  const exercise = html.slice(html.indexOf('data-jcal="exercise_all"'));
  assert.match(health, /class="jd before vet"[^>]*data-day="2026-09-03"/);
  assert.match(health, /title="2026-09-03: not tracked yet · vet: Pretend Dog"/);
  assert.doesNotMatch(exercise, /class="jd [^"]*vet/);
  assert.match(exercise, /title="2026-09-03: not tracked yet"/);
});

test('exercise counts the adult dogs only and hides a backfill note @regression', () => {
  const ex = { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' };
  const dogs = [
    { id: 'd1', area_id: 'a1', name: 'Dog A', kind: 'Breeding Female', dob: '2020-01-01' },
    { id: 'd2', area_id: 'a2', name: 'Dog B', kind: 'Stud', dob: '2020-01-01' },
    { id: 'p1', area_id: 'a1', name: 'Dog C x Dog D 2026 - Black male 1', kind: 'Pup', dob: '2026-06-01', birthLitter: 'lit-1' }
  ];
  const logs = ['d1', 'd2'].map((id, i) => log('e' + i, 'cty-ex', '2026-11-08', id, { note: 'backfill Owner 25 Nov', taken_by: 'Owner' }));
  logs.push(log('skin', 'cty-ex', '2026-11-09', 'd1', { note: 'Skin looked red. backfill Owner 25 Nov' }));
  logs.push(log('skin2', 'cty-ex', '2026-11-09', 'd2', { note: 'Skin looked red' }));
  const v = Object.assign(base(logs, [
    { rule_key: 'compliance.calendar.exercise_all', value: '1', effective_from: '2026-01-01' }
  ]), { types: [ex], dogs: dogs, today: '2026-11-25', dmy: (s) => s, calOpen: { key: 'exercise_all', iso: '2026-11-08' } });
  const day = (iso) => C.month(v, 'exercise_all', '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(C.month(v, 'exercise_all', '2026-11').need, 2);
  assert.equal(day('2026-11-08').state, 'done');
  assert.equal(day('2026-11-08').got, 2);
  const html = C.html(v, '2026-11', false);
  assert.match(html, /class="jd done[^"]*" data-day="2026-11-08"/);
  assert.doesNotMatch(html, /backfill/i);
  const html9 = C.html(Object.assign(v, { calOpen: { key: 'exercise_all', iso: '2026-11-09' } }), '2026-11', false);
  assert.match(html9, /Skin looked red/);
  assert.doesNotMatch(html9, /backfill/i);
});

test('a vet visit stays on the health-check calendar and is not shown on Exercise and play @regression', () => {
  const exercise = { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise and play: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01', not_in_areas: 'iso' };
  const shared = {
    types: types.concat([exercise]),
    dmy: (s) => s, dogNames: { d1: 'Dog E' },
    vetVisits: [{ subject_id: 'd1', performed_on: '2026-10-29', start_time: '', kind: 'appointment', status: 'done', reason: 'Two lesions on ear flap, likely tick bite; Isaderm gel' }],
    rules: [
      { rule_key: 'compliance.calendar.health_check_all', value: '1', effective_from: '2026-01-01' },
      { rule_key: 'compliance.calendar.exercise_all', value: '2', effective_from: '2026-01-01' }
    ]
  };
  const exHtml = C.html(Object.assign(base([log('1', 'cty-hc', '2026-11-10', 'd1')]), shared, { calOpen: { key: 'exercise_all', iso: '2026-10-29' } }), '2026-10', false);
  const ex = exHtml.slice(exHtml.indexOf('data-jcal="exercise_all"'));
  assert.doesNotMatch(ex, /data-jcal-vet/);
  assert.doesNotMatch(ex, /Dog E/);
  assert.doesNotMatch(ex, /Isaderm/);
  assert.doesNotMatch(ex, /class="jd [^"]*\bvet\b/);
  const hcHtml = C.html(Object.assign(base([log('1', 'cty-hc', '2026-11-10', 'd1')]), shared, { calOpen: { key: 'health_check_all', iso: '2026-10-29' } }), '2026-10', false);
  const hc = hcHtml.slice(hcHtml.indexOf('data-jcal="health_check_all"'), hcHtml.indexOf('data-jcal="exercise_all"'));
  assert.match(hc, /data-jcal-vet/);
  assert.match(hc, /Dog E/);
  assert.match(hc, /Isaderm gel/);
});

test('one session row marks every listed dog done, and an exception stays outstanding', () => {
  const v = base([log('s', 'cty-hc', '2026-11-16', '', { subject_id: '', covered_ids: 'd1|d2', exceptions: 'd2:concern:limping' })]);
  const day = C.month(v, 'health_check_all', '2026-11').cells.find((c) => c.iso === '2026-11-16');
  assert.equal(day.got, 1);
  assert.equal(day.state, 'part');
});

// the owner 22 Nov 2026 ("A"): import past daily records from a spreadsheet. Every row is checked; only ready rows save, marked import.
test('import: rows are checked (date, job by name or key, outcome, future, repeat, already done) before anything saves', () => {
  const v = base([log('1', 'cty-fb', '2026-11-10')]);
  const rows = C.parseImport(v, 'date,job,outcome,note\r\n'
    + '2026-11-09,Food bowls washed,done,\r\n'      // ready, by name
    + '11/11/2026,whole_site_clean,,paper book\r\n' // ready, by key, UK date, blank outcome = done, note kept
    + '2026-11-10,food_bowls,done,\r\n'             // already recorded that day
    + '2026-11-09,Food bowls washed,done,\r\n'      // repeated in this file
    + '2026-11-30,food_bowls,done,\r\n'             // future
    + '31/02/2026,food_bowls,done,\r\n'             // not a real date
    + '2026-11-08,Pretend job,done,\r\n'            // job not found
    + '2026-11-08,food_bowls,maybe,\r\n'            // outcome not understood
    + '2026-11-12,Health check: all dogs,concern,"skin, ears"\r\n');
  assert.deepEqual(rows.map((x) => x.ok), [true, true, false, false, false, false, false, false, true]);
  assert.match(rows[2].why, /already recorded/);
  assert.equal(rows[2].ok, false);
  assert.match(rows[3].why, /repeated/);
  assert.match(rows[4].why, /future/);
  assert.match(rows[5].why, /date not understood/);
  assert.match(rows[6].why, /job not found/);
  assert.match(rows[7].why, /outcome/);
  assert.equal(rows[1].iso, '2026-11-11');
  assert.equal(rows[8].note, 'skin, ears');
  assert.deepEqual(C.importFields(v, rows[1]), { check_type_id: 'cty-ws', outcome: 'ok', how_recorded: 'import', happened_at: '2026-11-11T12:00:00Z', note: 'paper book' });
  assert.deepEqual(C.importFields(v, rows[8]), { check_type_id: 'cty-hc', outcome: 'concern', how_recorded: 'import', happened_at: '2026-11-12T12:00:00Z', note: 'skin, ears', dog_ids: 'd1|d2' });
  const tpl = C.template(v);
  assert.match(tpl, /^date,job,outcome,note\r\n2026-11-16,"Health check: all dogs",done,/);
});

// the owner 22 Nov 2026: a Numbers export puts the table name ("Csv", "daily-records") above the heading row. It is left out.
test('import: title lines above the heading row are left out, never shown as a row', () => {
  const v = base([]);
  const rows = C.parseImport(v, 'daily-records\r\nCsv,,,\r\ndate,job,outcome,note\r\n2026-11-09,Food bowls washed,done,\r\n');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ok, true);
  assert.equal(rows[0].line, 1);
});

// the owner 22 Nov 2026: "Imported 1 of 16", the rest refused as "more than 7 days ago. Save anyway?". The owner has seen every
// date before pressing Import, so a row older than 7 days is sent with the save-anyway answer; a recent row is not.
test('import: a part-done day is not "already recorded"; a fully done day is, and is not sent', () => {
  const v = base([log('1', 'cty-hc', '2026-11-15', 'd1'), log('2', 'cty-hc', '2026-11-16', 'd1'), log('3', 'cty-hc', '2026-11-16', 'd2')]);
  const rows = C.parseImport(v, 'date,job,outcome,note\r\n2026-11-15,health_check_all,done,\r\n2026-11-16,health_check_all,done,\r\n');
  assert.equal(rows[0].ok, true);
  assert.equal(rows[1].ok, false);
  assert.match(rows[1].why, /already recorded/);
  assert.equal(C.importFields(v, rows[0]).check_type_id, 'cty-hc');
});

test('a vet day button keeps the day size and drops native button chrome @regression', () => {
  assert.match(C.CSS, /button\.jd\{border:0;padding:0;margin:0;font-family:inherit;font-size:inherit;line-height:inherit;-webkit-appearance:none;appearance:none;cursor:pointer;position:relative;min-width:0\}/);
  assert.doesNotMatch(C.CSS, /font:inherit/);
  assert.match(C.CSS, /\.jdays\{[^}]*font-size:10px/);
});

test('a job done n times a day is part done until it has n rows, including a past day @regression', () => {
  const rules = [
    { rule_key: 'job.times_per_day.food_bowls', value: '2', effective_from: '2026-01-01' },
    { rule_key: 'job.times_per_day.whole_site_clean', value: '3', effective_from: '2026-01-01' }
  ];
  const v = base([log('1', 'cty-fb', '2026-11-10'), log('2', 'cty-ws', '2026-11-11'), log('3', 'cty-fb', '2026-11-12'), log('4', 'cty-fb', '2026-11-12', '', { time_given: 'part:2' })], rules);
  const st = (key, iso) => C.month(v, key, '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(st('food_bowls', '2026-11-10').state, 'part');
  assert.equal(st('food_bowls', '2026-11-10').got, 1);
  assert.equal(st('food_bowls', '2026-11-10').need, 2);
  assert.equal(st('food_bowls', '2026-11-12').state, 'done');
  assert.equal(st('whole_site_clean', '2026-11-11').state, 'part');
  assert.match(C.html(v, '2026-11', false), /part done \(1 of 2/);
  const once = base([log('1', 'cty-fb', '2026-11-10')], []);
  assert.equal(C.month(once, 'food_bowls', '2026-11').cells.find((c) => c.iso === '2026-11-10').state, 'done', 'once a day: one row is done');
});

test('the calendar counts subjects on site that day, and can leave juveniles out @regression', () => {
  const subjects = [
    { id: 'sub-test-a', area_id: 'area-a', kind: 'adult', dob: '2020-01-01' },
    { id: 'sub-test-b', area_id: 'area-a', kind: 'adult', dob: '2020-01-01' },
    { id: 'sub-test-d', area_id: 'area-a', kind: '', dob: '2026-10-01' }
  ];
  const occupancy = [
    { subject_id: 'sub-test-a', area_id: 'area-a', moved_in: '2026-01-01' },
    { subject_id: 'sub-test-b', area_id: 'area-a', moved_in: '2026-11-16' },
    { subject_id: 'sub-test-d', area_id: 'area-a', moved_in: '2026-10-01' }
  ];
  const statuses = subjects.map((s) => ({ subject_id: s.id, state: 'active', from_date: '2020-01-01' }));
  const v = Object.assign(base([log('1', 'cty-hc', '2026-11-15', 'sub-test-a'), log('2', 'cty-hc', '2026-11-15', 'sub-test-d')]), {
    dogs: subjects, subjects, occupancy, statuses
  });
  const day = (iso) => C.month(v, 'health_check_all', '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(day('2026-11-15').need, 2);
  assert.equal(day('2026-11-15').state, 'done');
  assert.equal(day('2026-11-16').need, 3);
  assert.equal(day('2026-11-16').state, 'missed');
  const ruled = Object.assign({}, v, { rules: [{ rule_key: 'job.exclude_juvenile.health_check_all', value: 'on', effective_from: '2026-01-01' }] });
  const cut = (iso) => C.month(ruled, 'health_check_all', '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(cut('2026-11-15').need, 1);
  assert.equal(cut('2026-11-15').state, 'done');
  assert.equal(cut('2026-11-16').need, 2);
  const onlyPup = Object.assign({}, ruled, { logs: [log('9', 'cty-hc', '2026-11-16', 'sub-test-d')] });
  assert.equal(C.month(onlyPup, 'health_check_all', '2026-11').cells.find((c) => c.iso === '2026-11-16').state, 'missed');
});

test('a past day uses the feeding band in force that day, and mixed ages take the highest', () => {
  const types2 = types.concat([
    { id: 'cty-feed', type_key: 'feeding', label: 'Feeding', target: 'dog', every_days: '1', active: 'true', effective_from: '2026-01-01' },
    { id: 'cty-wb', type_key: 'water_bowls', label: 'Water bowls', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' }
  ]);
  const dogs2 = [{ id: 'sub-test-a', dob: '2026-11-01', area_id: 'a1' }, { id: 'sub-test-b', dob: '2020-01-01', area_id: 'a1' }];
  const rules = [
    { rule_key: 'job.times_per_day.feeding', value: '2', effective_from: '2026-01-01' },
    { rule_key: 'job.times_per_day.feeding.by_age', value: '0-:2', effective_from: '2026-01-01' },
    { rule_key: 'job.times_per_day.feeding.by_age', value: '0-20:4|21-:2', effective_from: '2026-11-15' }
  ];
  const v = Object.assign(base([], rules), { types: types2, dogs: dogs2, today: '2026-11-20' });
  const day = (key, iso) => C.month(v, key, '2026-11').cells.find((c) => c.iso === iso);
  assert.equal(day('food_bowls', '2026-11-14').need, 2);
  assert.equal(day('food_bowls', '2026-11-16').need, 4);
  assert.equal(day('water_bowls', '2026-11-16').need, 0);
});

test('a copied water bowls row paints on the water bowls calendar, and Done today uses the original id', () => {
  const extra = types.concat([
    { id: 'cty-water_bowls-1', type_key: 'water_bowls', label: 'Water bowls washed', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'cty-water_bowls-2', type_key: 'water_bowls_2', label: 'Water bowls washed', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-11-22' },
    { id: 'cty-bedding-1', type_key: 'bedding', label: 'Bedding', target: 'none', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'cty-toys-1', type_key: 'toys', label: 'Toys', target: 'none', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' }
  ]);
  const v = base([log('w2', 'cty-water_bowls-2', '2026-11-16')], [
    { rule_key: 'compliance.calendar.food_bowls', value: '1', effective_from: '2026-01-01' }
  ]);
  v.types = extra;
  const m = C.month(v, 'water_bowls', '2026-11');
  assert.equal(m.cells.find((c) => c.iso === '2026-11-16').state, 'done');
  assert.equal(C.doneFields(v, 'water_bowls').check_type_id, 'cty-water_bowls-1');
  assert.deepEqual(C.chosen(v), ['food_bowls', 'bedding', 'toys']);
  assert.match(C.html(v, '2026-11', true), /data-jcal="bedding"/);
  assert.match(C.html(v, '2026-11', true), /data-jcal="toys"/);
  assert.match(C.html(v, '2026-11', true), /data-yp="cal"/);
});

test('import: a row older than 7 days is sent with the save-anyway answer; a recent row is not', () => {
  const v = base([]);
  const rows = C.parseImport(v, 'date,job,outcome,note\r\n2026-11-10,food_bowls,done,\r\n2026-11-11,food_bowls,done,\r\n2026-10-01,food_bowls,done,\r\n');
  assert.deepEqual(rows.map((x) => x.old), [true, false, true]);
  assert.equal(C.importFields(v, rows[0]).confirm_unusual, 'yes');
  assert.equal('confirm_unusual' in C.importFields(v, rows[1]), false);
  assert.match(C.previewHtml(v, rows), /ready \(older than 7 days\)/);
});

test('job.count_pups.<job>: litter puppies on site count on that card; dams count after a whelping stay with site.on_site_from', () => {
  const subjects = [
    { id: 'sub-test-a', dob: '2020-01-01', kind: 'Breeding Female' },
    { id: 'sub-test-m', dob: '2020-01-01', kind: 'Breeding Female' },
    { id: 'sub-test-p', dob: '2026-09-30', birth_litter_id: 'lit-x', name: 'Pup' }
  ];
  const occupancy = [
    { subject_id: 'sub-test-m', area_id: 'area-w', moved_in: '2026-09-20', moved_out: '2026-11-10' },
    { subject_id: 'sub-test-p', area_id: 'area-w', moved_in: '2026-09-30', moved_out: '2026-11-10' }
  ];
  const statuses = subjects.map((s) => ({ subject_id: s.id, state: 'Active' }));
  const onSiteFrom = { rule_key: 'site.on_site_from', value: '2025-04-09', effective_from: '2025-04-09' };
  const pups = { rule_key: 'job.count_pups.health_check_all', value: 'on', effective_from: '2025-04-09' };
  const v = (rules, logs) => Object.assign(base(logs || [], rules), { dogs: subjects, subjects, occupancy, statuses });
  const cell = (vv, iso) => C.month(vv, 'health_check_all', iso.slice(0, 7)).cells.find((c) => c.iso === iso);
  assert.equal(cell(v([]), '2026-10-05').need, 1);                       // before: only the placed dam
  assert.equal(cell(v([onSiteFrom]), '2026-10-05').need, 2);             // both adults
  assert.equal(cell(v([onSiteFrom, pups]), '2026-10-05').need, 3);       // and the pup in its stay
  assert.equal(cell(v([onSiteFrom, pups]), '2026-11-12').need, 2);       // pup gone after its stay, dam still here
  const all = [log('1', 'cty-hc', '2026-10-05', '', { covered_ids: 'sub-test-a|sub-test-m|sub-test-p' })];
  assert.equal(cell(v([onSiteFrom, pups], all), '2026-10-05').state, 'done');
});

const apartTypes = types.concat([
  { id: 'cty-bd', type_key: 'bedding', label: 'Bedding washed', target: 'none', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
  { id: 'cty-ty', type_key: 'toys', label: 'Toys washed', target: 'none', every_days: '7', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' }
]);
const apartRules = [
  { rule_key: 'compliance.calendar.food_bowls', value: '1', effective_from: '2026-01-01' },
  { rule_key: 'compliance.calendar.bedding', value: '2', effective_from: '2026-01-01' },
  { rule_key: 'compliance.calendar.toys', value: '3', effective_from: '2026-01-01' }
];

test('All done today holds every daily job in force, the calendar order first: an as-needed and a weekly job are never in it @regression', () => {
  const v = Object.assign(base([log('t1', 'cty-ty', '2026-11-10'), log('b1', 'cty-bd', '2026-11-09')], apartRules), { types: apartTypes });
  const plan = C.allDoneToday(v);
  assert.deepEqual(plan.jobs, ['food_bowls', 'health_check_all', 'whole_site_clean']);
  assert.equal(plan.items.some((it) => it.fields.check_type_id === 'cty-bd' || it.fields.check_type_id === 'cty-ty'), false);
  assert.match(C.html(v, '2026-11', true), /All done today \(3\)/);
});

test('a job that is not daily is never missed on a day with no record, and says when it is due or last done @regression', () => {
  const v = Object.assign(base([log('t1', 'cty-ty', '2026-11-10'), log('b1', 'cty-bd', '2026-11-09'), log('b2', 'cty-bd', '2026-11-12')], apartRules), { types: apartTypes });
  const st = (key, iso) => C.month(v, key, '2026-11').cells.find((c) => c.iso === iso).state;
  assert.equal(st('toys', '2026-11-12'), 'off');
  assert.equal(st('toys', '2026-11-17'), 'off');
  assert.equal(st('bedding', '2026-11-11'), 'off');
  assert.equal(st('bedding', '2026-11-12'), 'done');
  assert.equal(st('food_bowls', '2026-11-17'), 'due');
  const html = C.html(v, '2026-11', true);
  assert.match(html, /data-jcal-due="toys">Due today</);
  assert.match(html, /data-jcal-due="bedding">as needed · last 12 Nov</);
  assert.doesNotMatch(html.slice(html.indexOf('data-jcal="toys"')), /class="jd missed/);
  assert.match(html.slice(html.indexOf('data-jcal="toys"')), /data-jcal-done="toys"/);   // its own one tap
  const late = Object.assign({}, v, { today: '2026-11-20' });
  assert.match(C.html(late, '2026-11', true), /data-jcal-due="toys">Late by 3 days</);
  assert.match(C.html(Object.assign({}, v, { today: '2026-11-18' }), '2026-11', true), /data-jcal-due="toys">Late by 1 day</);
});

test('Jobs today lists a weekly job only when due, and All jobs done today counts the daily jobs @regression', () => {
  const doneToo = [log('h1', 'cty-hc', '2026-11-17', 'd1'), log('h2', 'cty-hc', '2026-11-17', 'd2'), log('w1', 'cty-ws', '2026-11-17')];   // every other daily job done today
  const v = Object.assign(base([log('f1', 'cty-fb', '2026-11-17'), log('t1', 'cty-ty', '2026-11-10'), log('b1', 'cty-bd', '2026-11-09')].concat(doneToo), apartRules), { types: apartTypes });
  const h = C.todayHtml(v, true);
  assert.match(h, /data-jobs-all-done/);
  assert.match(h, /data-jcal-row="toys" data-jcal-apart><span>Toys washed <span class="mut" data-jcal-due="toys">Due today/);
  assert.match(h, /data-jcal-when><summary>When needed \(1\)<\/summary><ul class="jt-list"><li class="jt-row" data-jcal-row="bedding" data-jcal-apart>.*last 9 Nov.*data-jcal-done="bedding"/);
  assert.doesNotMatch(h, /data-jcal-all>/);
  const notDue = C.todayHtml(Object.assign({}, v, { logs: v.logs.concat([log('t2', 'cty-ty', '2026-11-15')]) }), true);
  assert.doesNotMatch(notDue, /data-jcal-others/, 'recorded this week: not in Today');
  assert.match(notDue, /<h4 data-jcal-head="week">This week<\/h4><ul class="jt-list" data-jcal-week><li class="jt-row" data-jcal-row="toys" data-jcal-apart><span>Toys washed <span class="mut" data-jcal-due="toys">due by Sun 22 Nov<\/span><\/span><button class="btn" type="button" data-jcal-done="toys">Done today/);
  const later = C.todayHtml(Object.assign({}, v, { logs: v.logs.concat([log('t3', 'cty-ty', '2026-11-17')]) }), true);
  assert.doesNotMatch(later, /data-jcal-row="toys"/, 'next due more than 6 days ahead: not listed');
});

test('Jobs today: an as-needed job is Needed now once a dog leaves a room after its last record, each row with its own Done today @regression', () => {
  const rules = apartRules.concat([{ rule_key: 'job.needed_when.bedding', value: 'room_left', effective_from: '2026-01-01' }]);
  const v = Object.assign(base([log('f1', 'cty-fb', '2026-11-17'), log('t1', 'cty-ty', '2026-11-16'), log('b1', 'cty-bd', '2026-11-09')], rules),
    { types: apartTypes, occupancy: [{ subject_id: 'sub-1', area_id: 'area-1', moved_in: '2026-11-01', moved_out: '2026-11-14' }] });
  const h = C.todayHtml(v, true);
  assert.match(h, /<h4 data-jcal-head="needed">Needed now<\/h4><ul class="jt-list" data-jcal-needed><li class="jt-row" data-jcal-row="bedding" data-jcal-apart><span>Bedding washed <span class="mut" data-jcal-due="bedding">room left 14 Nov<\/span><\/span><button class="btn" type="button" data-jcal-done="bedding">Done today/);
  assert.doesNotMatch(h, /data-jcal-when/);
  const after = C.todayHtml(Object.assign({}, v, { logs: v.logs.concat([log('b2', 'cty-bd', '2026-11-15')]) }), true);
  assert.doesNotMatch(after, /data-jcal-needed/, 'recorded after the dog left');
  assert.match(after, /data-jcal-when>.*data-jcal-done="bedding"/);
});

test('a site row ticks an included job on the dog card, except for a dog in a room the covering job leaves out @regression', () => {
  const wsc = { id: 'cty-wsc', type_key: 'whole_site_clean', label: 'Whole site cleaned', target: 'none', every_days: '1', site_scope: 'one_line', includes: 'room_clean', not_in_areas: 'iso', active: 'true', effective_from: '2026-01-01' };
  const rc = { id: 'cty-rc', type_key: 'room_clean', label: 'Room clean', target: 'area', every_days: '1', active: 'true', effective_from: '2026-01-01' };
  const occupancy = [
    { subject_id: 'd1', area_id: 'a1', moved_in: '2026-11-01' },
    { subject_id: 'd3', area_id: 'a1', moved_in: '2026-11-01' },
    { subject_id: 'd3', area_id: 'iso', moved_in: '2026-11-15' }
  ];
  const logs = [log('r1', 'cty-rc', '2026-11-10', 'd1'), log('r2', 'cty-rc', '2026-11-10', 'd3'), log('w1', 'cty-wsc', '2026-11-12'), log('w2', 'cty-wsc', '2026-11-16')];
  const v = Object.assign(base(logs), { types: [wsc, rc], occupancy: occupancy, subjects: dogs });
  const line = (id) => C.dogSummary(v, id).lines.find((l) => l.label === 'Room clean');
  const strip = (id, iso) => line(id).strip.find((x) => x.iso === iso).st;
  assert.equal(strip('d1', '2026-11-12'), 'done');
  assert.equal(strip('d1', '2026-11-16'), 'done');
  assert.equal(strip('d3', '2026-11-12'), 'done');      // in a1 that day: covered
  assert.notEqual(strip('d3', '2026-11-16'), 'done');   // in the isolation room that day: not covered
});

test('All done today on a job done n times a day sends only the part due now, never a later one, and nothing once all are there @regression', () => {
  const rules = [{ rule_key: 'job.times_per_day.food_bowls', value: '2', effective_from: '2026-01-01' }];
  const fb = (logs) => C.allDoneToday(base(logs, rules)).items.filter((x) => x.key === 'food_bowls').map((x) => x.fields.time_given || '');
  assert.deepEqual(fb([]), ['part:1'], '0 of 2, no times set: the next part only');
  assert.deepEqual(fb([log('1', 'cty-fb', '2026-11-17')]), ['part:1'], '1 of 2 (no part given): one row');
  assert.deepEqual(fb([log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:1' })]), ['part:2'], '1 of 2 (part 1 given): the other part');
  assert.deepEqual(fb([log('1', 'cty-fb', '2026-11-17'), log('2', 'cty-fb', '2026-11-17', '', { time_given: 'part:1' })]), [], '2 of 2: none');
  assert.equal(C.allDoneToday(base([log('1', 'cty-fb', '2026-11-17'), log('2', 'cty-fb', '2026-11-17', '', { time_given: 'part:1' })], rules)).jobs.includes('food_bowls'), false);
  // job.day_part.<code> rows, when there are enough of them, name the parts
  const named = rules.concat([
    { rule_key: 'job.day_part.am.at', value: '08:00', effective_from: '2026-01-01' }, { rule_key: 'job.day_part.am.sort', value: '1', effective_from: '2026-01-01' },
    { rule_key: 'job.day_part.pm.at', value: '17:00', effective_from: '2026-01-01' }, { rule_key: 'job.day_part.pm.sort', value: '2', effective_from: '2026-01-01' }
  ]);
  const at = (time, logs) => C.allDoneToday(Object.assign(base(logs || [], named), { nowIso: '2026-11-17T' + time + ':00Z' })).items.filter((x) => x.key === 'food_bowls').map((x) => x.fields.time_given);
  assert.deepEqual(at('07:30'), ['part:am'], 'before the first time: the first part');
  assert.deepEqual(at('16:59'), ['part:am'], 'the evening has not begun');
  assert.deepEqual(at('17:00'), ['part:am', 'part:pm'], 'both have begun and neither is recorded: both');
  assert.deepEqual(at('09:00', [log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:am' })]), [], 'morning done, evening not begun: nothing');
  assert.deepEqual(C.allDoneToday(Object.assign(base([log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:am' })], named), { nowIso: '2026-11-17T09:00:00Z' })).later, ['Food bowls washed'], 'named as still to come, never as done');
  assert.deepEqual(at('18:00', [log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:am' })]), ['part:pm']);
  // a job done once a day sends one row with no part, as before
  assert.equal(C.allDoneToday(base([], [])).items.find((x) => x.key === 'food_bowls').fields.time_given, undefined);
});

test('Done today on a job done twice a day sends the next part, so a second press is a new row, not a repeat @regression', () => {
  const rules = [{ rule_key: 'job.times_per_day.food_bowls', value: '2', effective_from: '2026-01-01' }];
  assert.equal(C.doneFields(base([], rules), 'food_bowls').time_given, 'part:1');
  assert.equal(C.doneFields(base([log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:1' })], rules), 'food_bowls').time_given, 'part:2');
  assert.equal(C.doneFields(base([], []), 'food_bowls').time_given, undefined);
});

test('a part is never called done: the question, its button and the saved line say 1 of 2; whole jobs keep their words', () => {
  const rules = [{ rule_key: 'job.times_per_day.food_bowls', value: '2', effective_from: '2026-01-01' }, { rule_key: 'job.times_per_day.health_check_all', value: '3', effective_from: '2026-01-01' }];
  const plan = (logs, r, keys) => { const p = C.allDoneToday(base(logs, r)); return C.planWords({ jobs: p.jobs.filter((k) => keys.includes(k)), parts: p.parts.filter((x) => keys.includes(x.key)) }); };
  assert.deepEqual(plan([], rules, ['food_bowls']), { ask: 'Mark Food bowls washed 1 of 2?', yes: 'Yes, mark 1 of 2', saved: 'Food bowls washed 1 of 2 done.' });
  assert.deepEqual(plan([log('1', 'cty-fb', '2026-11-17', '', { time_given: 'part:1' })], rules, ['food_bowls']), { ask: 'Mark 1 job done for today?', yes: 'Yes, mark 1 job done', saved: '1 job done for today.' });
  assert.deepEqual(plan([], [], ['food_bowls']), { ask: 'Mark 1 job done for today?', yes: 'Yes, mark 1 job done', saved: '1 job done for today.' });
  assert.deepEqual(C.allDoneToday(base([], rules)).parts.filter((p) => p.key === 'health_check_all').map((p) => [p.got, p.need]), [[1, 3]]);
  assert.deepEqual(C.allDoneToday(base([log('1', 'cty-hc', '2026-11-17', 'd1', { time_given: 'part:1' })], rules)).parts.filter((p) => p.key === 'health_check_all').map((p) => [p.got, p.need]), [[1, 3]], 'one dog had its first: after the press all have one');
  const mixed = C.planWords({ jobs: ['a', 'b', 'c'], parts: [{ label: 'Food bowls washed', got: 1, need: 2 }] });
  assert.deepEqual(mixed, { ask: 'Mark 2 jobs done for today, and Food bowls washed 1 of 2?', yes: 'Yes, mark these', saved: '2 jobs done for today; Food bowls washed 1 of 2 done.' });
});

test('a per-dog job done twice a day: All done sends the next part for the dogs that still need it, never a second part for one dog while another waits for its first @regression', () => {
  const rules = [{ rule_key: 'job.times_per_day.health_check_all', value: '2', effective_from: '2026-01-01' }];
  const items = C.allDoneToday(base([log('1', 'cty-hc', '2026-11-17', 'd1', { time_given: 'part:1' })], rules)).items.filter((x) => x.key === 'health_check_all');
  assert.deepEqual(items.map((x) => x.fields.subject_id + '/' + x.fields.time_given).sort(), ['d2/part:1']);
  const m = C.month(base([log('1', 'cty-hc', '2026-11-16', 'd1'), log('2', 'cty-hc', '2026-11-16', 'd2'), log('3', 'cty-hc', '2026-11-16', 'd1', { time_given: 'part:2' })], rules), 'health_check_all', '2026-11');
  const day = m.cells.find((c) => c.iso === '2026-11-16');
  assert.equal(day.state, 'part');
  assert.equal(day.got, 1, 'one dog has both parts');
});

test('All done covers every daily job in force: one row per room in use, per litter and per dog; jobs that need input are left out and named @regression', () => {
  const ty = [
    { id: 'ct-rc', type_key: 'daily_clean', label: 'Room clean', target: 'area', every_days: '1', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-so', type_key: 'socialisation', label: 'Socialisation', target: 'litter', every_days: '1', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-ex', type_key: 'exercise', label: 'Exercise', target: 'area', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-ea', type_key: 'exercise_all', label: 'Exercise: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', includes: 'exercise', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-fd', type_key: 'feeding', label: 'Feeding', target: 'either', every_days: '1', asks_item: 'true', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-tp', type_key: 'room_temps', label: 'Room temps', target: 'area', every_days: '1', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-qq', type_key: 'site_check', label: 'Site check', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-wk', type_key: 'toys', label: 'Toys', target: 'none', every_days: '7', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-in', type_key: 'incident', label: 'Incident', target: 'optional', active: 'true', effective_from: '2026-01-01' }
  ];
  const areas = [{ id: 'area-1' }, { id: 'area-2' }, { id: 'area-3', retired: true }, { id: 'area-4', empty: true }];
  const v = (extra) => Object.assign({ today: '2026-11-17', types: ty, dogs: [{ id: 'd1', area_id: 'area-1' }], logs: [], rules: [], areas, litters: [{ id: 'lit-1' }, { id: 'lit-2' }],
    fields: [{ type_key: 'site_check', field_key: 'gate', required: 'true', active: 'true', effective_from: '2026-01-01' }], esc: String }, extra || {});
  const plan = C.allDoneToday(v());
  const by = (k) => plan.items.filter((x) => x.key === k).map((x) => x.fields.area_id || x.fields.litter_id || x.fields.subject_id || 'site');
  assert.deepEqual(by('daily_clean'), ['area-1', 'area-2'], 'every room in use, with a dog or not; not retired, not marked empty');
  assert.deepEqual(by('socialisation'), ['lit-1', 'lit-2']);
  assert.deepEqual(by('exercise_all'), ['d1']);
  assert.deepEqual(by('exercise'), [], 'recorded by the all-dogs job that includes it');
  plan.items.filter((x) => x.key !== 'exercise_all').forEach((x) => assert.equal(x.action, 'add'));
  assert.deepEqual(plan.skipped.sort(), ['Feeding', 'Room temps', 'Site check'], 'an item, a reading and a required question need input');
  assert.equal(plan.jobs.includes('toys') || plan.jobs.includes('incident'), false);
  // a room done today drops out; the other room stays
  const one = C.allDoneToday(v({ logs: [{ id: 'l1', check_type_id: 'ct-rc', area_id: 'area-1', outcome: 'ok', taken_at: '2026-11-17T09:00:00Z' }] }));
  assert.deepEqual(one.items.filter((x) => x.key === 'daily_clean').map((x) => x.fields.area_id), ['area-2']);
  // the job's own setting: All done off leaves it out
  const off = C.allDoneToday(v({ rules: [{ rule_key: 'job.all_done.socialisation', value: 'off', effective_from: '2026-11-01' }] }));
  assert.equal(off.jobs.includes('socialisation'), false);
  assert.equal(C.allDoneToday(v({ rules: [{ rule_key: 'job.all_done.socialisation', value: 'off', effective_from: '2026-11-01' }] }), 'socialisation').jobs.includes('socialisation'), true, 'its own Done still works');
  // a check setting of every day makes a weekly job daily
  const daily = C.allDoneToday(v({ settings: [{ type_key: 'toys', record_as: 'logged', every_days: '1', from_date: '2026-11-01' }] }));
  assert.equal(daily.jobs.includes('toys'), true);
});

test('Pups on: the litter puppies on site count for the all-dogs exercise job, and All done records each of them @regression', () => {
  const ty = [{ id: 'ct-ea', type_key: 'exercise_all', label: 'Exercise: all dogs', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01' }];
  const dogs = [{ id: 'd1', area_id: 'area-1', kind: 'Adult', dob: '2020-01-01' }].concat([1, 2, 3, 4].map((n) => ({ id: 'pup-' + n, area_id: 'area-1', kind: 'Pup', dob: '2026-10-01', birth_litter_id: 'lit-1' })));
  const v = (rules) => ({ today: '2026-11-17', types: ty, dogs, logs: [], rules, areas: [{ id: 'area-1' }], esc: String });
  const ids = (rules) => C.allDoneToday(v(rules)).items.map((x) => x.fields.subject_id).sort();
  assert.deepEqual(ids([]), ['d1']);
  assert.deepEqual(ids([{ rule_key: 'job.count_pups.exercise_all', value: 'on', effective_from: '2026-11-01' }]), ['d1', 'pup-1', 'pup-2', 'pup-3', 'pup-4']);
});

test('daily room clean: every room in use, day pens and a playroom too; never a field, a corridor, a site area out of use, a retired or an empty room @regression', () => {
  const ty = [{ id: 'ct-rc', type_key: 'daily_clean', label: 'Room clean', target: 'area', every_days: '1', active: 'true', effective_from: '2026-01-01' }];
  const areas = [
    { id: 'area-pen', code: 'P1' }, { id: 'area-day', code: 'P2' }, { id: 'area-play', code: 'P3', use: 'playroom' },
    { id: 'area-fld', code: 'F1', use: 'Fields' }, { id: 'area-cor', code: 'C1', noDogs: true }, { id: 'area-site', code: 'S1', retired: true },
    { id: 'area-old', code: 'ZZ_1', retired: true }, { id: 'area-iso', code: 'I1', use: 'isolation', empty: true }
  ];
  const plan = C.allDoneToday({ today: '2026-11-17', types: ty, dogs: [], logs: [], rules: [], areas, litters: [], esc: String });
  assert.equal(plan.items.map((x) => x.fields.area_id).join(','), 'area-pen,area-day,area-play', 'no dog placed anywhere: still due in each room in use');
  const listed = C.allDoneToday({ today: '2026-11-17', types: [Object.assign({}, ty[0], { only_in_areas: 'area-fld' })], dogs: [], logs: [], rules: [], areas, litters: [], esc: String });
  assert.equal(listed.items.map((x) => x.fields.area_id).join(','), 'area-fld', 'a field the job lists');
});

test('a one-line job done twice a day: its Done reads "Done (1 of 2)", then "Done (2 of 2)"; a per-dog job part done reads Mark all done; once a day reads Done today @regression', () => {
  const ty = [{ id: 'ct-b', type_key: 'bowls', label: 'Bowls', target: 'none', every_days: '1', site_scope: 'one_line', active: 'true', effective_from: '2026-01-01' },
    { id: 'ct-h', type_key: 'health', label: 'Health', target: 'none', every_days: '1', site_scope: 'per_dog', active: 'true', effective_from: '2026-01-01' }];
  const rules = [{ rule_key: 'compliance.calendar.bowls', value: '1', effective_from: '2026-01-01' }, { rule_key: 'compliance.calendar.health', value: '2', effective_from: '2026-01-01' },
    { rule_key: 'job.times_per_day.bowls', value: '2', effective_from: '2026-01-01' }];
  const logs = [{ id: 'l1', check_type_id: 'ct-b', outcome: 'ok', taken_at: '2026-11-17T08:00:00Z', time_given: 'part:1' },
    { id: 'l2', check_type_id: 'ct-h', subject_id: 'd1', outcome: 'ok', taken_at: '2026-11-17T08:00:00Z' }];
  const v = { today: '2026-11-17', types: ty, rules, logs, dogs: [{ id: 'd1', area_id: 'area-1' }, { id: 'd2', area_id: 'area-1' }], areas: [{ id: 'area-1' }], litters: [], esc: String, dmy: (s) => s };
  const cal = C.html(v, '2026-11', true), round = C.todayHtml(v, true);
  for (const h of [cal, round]) {
    assert.match(h, /data-jcal-done="bowls">Done \(2 of 2\)</);
    assert.match(h, /data-jcal-done="health">Mark all done</);
  }
  const none = C.html(Object.assign({}, v, { logs: [] }), '2026-11', true);
  assert.match(none, /data-jcal-done="bowls">Done \(1 of 2\)</);
  assert.match(none, /data-jcal-done="health">Done today</);
  const once = C.html(Object.assign({}, v, { logs: [], rules: rules.slice(0, 2) }), '2026-11', true);
  assert.match(once, /data-jcal-done="bowls">Done today</);
});

test('import: a whole-site job done twice a day takes up to two rows a day, each the next part at its own time; a third is a repeat @regression', () => {
  const rules = [{ rule_key: 'job.times_per_day.food_bowls', value: '2', effective_from: '2026-01-01' }];
  const v = base([log('1', 'cty-fb', '2026-11-10', '', { time_given: 'part:1' })], rules);
  const rows = C.parseImport(v, 'date,job,outcome,note\r\n'
    + '2026-11-09,food_bowls,done,\r\n'
    + '2026-11-09,food_bowls,done,\r\n'
    + '2026-11-09,food_bowls,done,\r\n'   // a third that day
    + '2026-11-10,food_bowls,done,\r\n'   // the part still to do
    + '2026-11-10,food_bowls,done,\r\n'); // both parts there now
  assert.deepEqual(rows.map((x) => x.ok), [true, true, false, true, false]);
  assert.match(rows[2].why, /repeated in this file/);
  assert.match(rows[4].why, /repeated in this file/);
  const f = [0, 1, 3].map((i) => C.importFields(v, rows[i]));
  assert.deepEqual(f.map((x) => x.time_given), ['part:1', 'part:2', 'part:2']);
  assert.notEqual(f[0].happened_at, f[1].happened_at);
  assert.equal(f[1].happened_at, '2026-11-09T12:00:00Z');
  assert.ok(f[0].happened_at < f[1].happened_at);
  const full = base([log('1', 'cty-fb', '2026-11-10', '', { time_given: 'part:1' }), log('2', 'cty-fb', '2026-11-10', '', { time_given: 'part:2' })], rules);
  assert.match(C.parseImport(full, 'date,job,outcome\r\n2026-11-10,food_bowls,done\r\n')[0].why, /already recorded/);
  const once = C.parseImport(base([], []), 'date,job,outcome\r\n2026-11-09,food_bowls,done\r\n2026-11-09,food_bowls,done\r\n');
  assert.deepEqual(once.map((x) => x.ok), [true, false]);
  assert.equal(C.importFields(base([], []), once[0]).time_given, undefined);
});
