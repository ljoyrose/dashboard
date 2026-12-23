'use strict';
const test = require('node:test');
const assert = require('node:assert');
const View = require('../../breed-better/hub-view.js');
/* the product name the page shows comes from cdhub/hub-nav.js (BB_NAME), as on the hub */
global.BB_NAME = /var BB_NAME = '([^']+)'/.exec(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../cdhub/hub-nav.js'), 'utf8'))[1];

const esc = (s) => String(s).replace(/[&<>"]/g, '');
function tables(extra) {
  return Object.assign({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01' }],
    'BLD-score_band.csv': [{ id: 'g', scheme_id: 's1', kind: 'gate', label: 'Gates', colour: 'red', sort_order: '1' }, { id: 't', scheme_id: 's1', kind: '', label: 'TOTAL' }],
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'is:ok', gate_outcome: 'pass' }, { id: 'q', criterion_id: 'c', answer_match: 'any', gate_outcome: 'fail' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'a1' }, { id: 'e2', scheme_id: 's1', subject_id: 'a2' }],
    'BLD-subject.csv': [{ id: 'a1', name: 'Alpha' }, { id: 'a2', name: 'Beta' }, { id: 'a3', name: 'NotEnrolled' }],
    'BLD-exam.csv': [{ id: 'x', subject_id: 'a1', r: 'ok', on: '2026-01-02' }]
  }, extra);
}

test('only enrolled animals are scored, best first', () => {
  const c = View.compute({ T: tables(), today: '2026-06-01', esc });
  assert.deepEqual(c.results.map((r) => [r.name, r.gate_result]), [['Alpha', 'pass'], ['Beta', 'unverified']]);
  assert.equal(c.byId.a3, undefined);
});

test('the chip is empty for an animal not enrolled', () => {
  const v = { T: tables(), today: '2026-06-02', esc };
  assert.equal(View.chip(v, 'a3'), '');
  assert.match(View.chip(v, 'a1'), /data-go="breed" data-bb-dog="a1"/);   // main's chip: the card's Back returns to it; the tap opens the Score tab
});

test('with no enrolment rows the page says not set up', () => {
  const v = { T: tables({ 'BLD-score_enrolment.csv': [] }), today: '2026-06-03', esc };
  assert.match(View.page(v), /Not set up yet/);
});

test('a draft scheme scores nothing and says so', () => {
  const v = { T: tables({ 'BLD-score_scheme.csv': [{ id: 's1', status: 'draft', effective_from: '2026-01-01' }] }), today: '2026-06-04', esc };
  assert.match(View.page(v), /An enrolled animal has no scheme in use\./);
});

test('dates read like 2 Mar 2026', () => {
  assert.equal(View.day('2026-03-02'), '2 Mar 2026');
  assert.equal(View.day(''), '');
});

test('a scheme row can rename any verdict word', () => {
  const w = View.wordsFor({ verdict_words: 'unverified=To prove; below target=Under 65' });
  assert.equal(w.unverified, 'To prove');
  assert.equal(w.below_target, 'Under 65');
  assert.equal(w.pass, 'Pass');
});

test('filters run best to worst and the page shows target, dates and Due', () => {
  const T = tables({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', verdict_words: 'unverified=To prove' }],
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on', valid_months: '12', lapsed_affects_verdict: 'FALSE' }]
  });
  const v = { T, today: '2027-02-01', esc };
  const html = View.page(v);
  assert.match(html, /All[\s\S]*Pass[\s\S]*Below target[\s\S]*To prove[\s\S]*Fail/);
  assert.doesNotMatch(html, /Unverified/);
  const c = View.compute(v);
  assert.equal(c.byId.a1.verdict, 'pass');
  assert.equal(c.byId.a1.lines[0].due, 'overdue');
  assert.match(View.page(v), /1 due/);
});

test('staff never see Breed Better: no staff, guest or print page loads it', () => {
  const fs = require('node:fs'), path = require('node:path');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const hits = walk(path.join(__dirname, '../../cdhub/staff')).filter((f) => /\.(html|js)$/.test(f) && /breed-better|BBHubView/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(hits, []);
});

test('Fit to Breed is read from BLD-fit_to_breed, which the hub loads as an optional file', () => {
  assert.ok(View.FILES.includes('BLD-fit_to_breed.csv'));
  const T = tables({
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Fit to Breed', evidence_source: 'BLD-fit_to_breed', answer_field: 'outcome', date_field: 'assessed_on' }],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'is:fit', gate_outcome: 'pass' }, { id: 'q', criterion_id: 'c', answer_match: 'any', gate_outcome: 'fail' }],
    'BLD-fit_to_breed.csv': [{ id: 'f1', subject_id: 'a1', outcome: 'fit', assessed_on: '2026-10-03' }]
  });
  const c = View.compute({ T, today: '2026-11-11', esc });
  assert.equal(c.byId.a1.verdict, 'pass');
  assert.equal(c.byId.a1.lines[0].date_then, '2026-10-03');
});

test('within a verdict, animals rank by percent of what they could earn', () => {
  const T = tables({
    'BLD-score_band.csv': [{ id: 'p', scheme_id: 's1', kind: 'points', label: 'Pts', sort_order: '1' }],
    'BLD-score_criterion.csv': [
      { id: 'c', scheme_id: 's1', band_id: 'p', label: 'A', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' },
      { id: 'd', scheme_id: 's1', band_id: 'p', label: 'B', evidence_source: 'BLD-exam', answer_field: 'q', date_field: 'on', applies_to: 'sex=female' }],
    'BLD-score_point.csv': [{ id: 'p1', criterion_id: 'c', answer_match: 'is:ok', points: '10' }, { id: 'p2', criterion_id: 'c', answer_match: 'any', points: '0' },
      { id: 'p3', criterion_id: 'd', answer_match: 'is:ok', points: '10' }, { id: 'p4', criterion_id: 'd', answer_match: 'any', points: '0' }],
    'BLD-subject.csv': [{ id: 'a1', name: 'Female', sex: 'female' }, { id: 'a2', name: 'Male', sex: 'male' }],
    'BLD-exam.csv': [{ id: 'x', subject_id: 'a1', r: 'ok', q: 'no', on: '2026-01-02' }, { id: 'y', subject_id: 'a2', r: 'ok', on: '2026-01-02' }]
  });
  const c = View.compute({ T, today: '2026-06-05', esc });
  assert.deepEqual(c.results.map((r) => [r.name, r.points_earned, r.points_available]), [['Male', 10, 10], ['Female', 10, 20]]);
});

test('seven sort choices, verdict best to worst first; no date of birth sorts last', () => {
  assert.deepStrictEqual(View.SORTS.map((s) => s[0]), ['verdict', 'high', 'low', 'name', 'oldest', 'youngest', 'attention']);
  const R = (name, verdict, e, a, dob) => ({ name, verdict, points_earned: e, points_available: a, dob: dob || '' });
  const rows = [R('Dog C', 'fail', 0, 10, '2020-01-01'), R('Dog A', 'pass', 8, 10, '2022-05-01'), R('Dog B', 'pass', 9, 10), R('Dog D', 'unverified', 2, 10, '2019-03-01')];
  const names = (k) => View.sortRows(rows, k).map((r) => r.name);
  assert.deepStrictEqual(names('verdict'), ['Dog B', 'Dog A', 'Dog D', 'Dog C']);
  assert.deepStrictEqual(names('high'), ['Dog B', 'Dog A', 'Dog D', 'Dog C']);
  assert.deepStrictEqual(names('low'), ['Dog C', 'Dog D', 'Dog A', 'Dog B']);
  assert.deepStrictEqual(names('name'), ['Dog A', 'Dog B', 'Dog C', 'Dog D']);
  assert.deepStrictEqual(names('oldest'), ['Dog D', 'Dog C', 'Dog A', 'Dog B']);
  assert.deepStrictEqual(names('youngest'), ['Dog A', 'Dog C', 'Dog D', 'Dog B']);
  assert.deepStrictEqual(names('attention'), ['Dog C', 'Dog D', 'Dog A', 'Dog B']);
});

test('the list page has a name search and the sort choice', () => {
  const html = View.page({ T: tables(), today: '2026-06-01', esc });
  assert.match(html, /data-bb-search/);
  assert.match(html, /<option value="verdict" selected>Verdict, Pass to Fail<\/option>/);
  assert.match(html, /id="bbList"/);
});

test('every verdict filter shows its count, 0 included', () => {
  const html = View.page({ T: tables(), today: '2026-06-01', esc });
  assert.match(html, /data-bb-filter="below_target"[^>]*>Below target <span class="cnt">0<\/span>/);
});

test('the Testing label explains itself: trial scores, not yet signed off', () => {
  const html = View.page({ T: tables(), today: '2026-06-01', esc });
  assert.match(html, /<span class="bb-v bb-test" title="Trial scores, not yet signed off">Testing<\/span>/);
});

test('an enrolment with a to_date stops on the day after it', () => {
  const T = tables({ 'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'a1', to_date: '2026-06-10' }] });
  assert.equal(View.compute({ T, today: '2026-06-10', esc }).results.length, 1);
  assert.equal(View.compute({ T, today: '2026-06-11', esc }).results.length, 0);
});

test('a later version of the enrolled scheme takes over on its own date; old records say rules then', () => {
  const T = tables({
    'BLD-score_scheme.csv': [{ id: 's1', name: 'Trial', status: 'active', effective_from: '2026-01-01' },
      { id: 's2', name: 'Trial', status: 'active', effective_from: '2026-07-01', version: '2' }],
    'BLD-score_band.csv': [{ id: 'g', scheme_id: 's1', kind: 'gate' }, { id: 'g2', scheme_id: 's2', kind: 'gate' }],
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' },
      { id: 'c2', scheme_id: 's2', band_id: 'g2', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'any', gate_outcome: 'pass' },
      { id: 'p2', criterion_id: 'c2', answer_match: 'is:ok', gate_outcome: 'pass', to_date: '2026-06-30' },
      { id: 'p3', criterion_id: 'c2', answer_match: 'is:ok', gate_outcome: 'fail', from_date: '2026-07-01' },
      { id: 'p4', criterion_id: 'c2', answer_match: 'any', gate_outcome: 'fail' }]
  });
  assert.equal(View.compute({ T, today: '2026-06-20', esc }).byId.a1.scheme_id, 's1');
  const later = View.compute({ T, today: '2026-07-20', esc });
  assert.equal(later.byId.a1.scheme_id, 's2');
  assert.equal(later.byId.a1.gate_result, 'pass');
  assert.equal(later.byId.a1.lines[0].rules_then, true);
  assert.match(View.lineHtml({ esc }, later.byId.a1.lines[0]), /rules of that date/);
});

/* Mock-up screens (12 Nov 2026): list row, Information fold, verdict box, must-pass star */
function pointsTables() {
  return tables({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', target_points: '6' }],
    'BLD-score_band.csv': [
      { id: 'g', scheme_id: 's1', kind: 'gate', label: 'Must pass', colour: 'red', sort_order: '1' },
      { id: 'h', scheme_id: 's1', kind: 'points', label: 'Health', colour: 'orange', sort_order: '2' },
      { id: 't', scheme_id: 's1', kind: '', label: 'TOTAL' }],
    'BLD-score_criterion.csv': [
      { id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' },
      { id: 'h1', scheme_id: 's1', band_id: 'h', label: 'Hips', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on' },
      { id: 'h2', scheme_id: 's1', band_id: 'h', label: 'Eyes', evidence_source: 'BLD-eyes', answer_field: 'r', date_field: 'on' }],
    'BLD-score_point.csv': [
      { id: 'p', criterion_id: 'c', answer_match: 'is:ok', gate_outcome: 'pass' },
      { id: 'p1', criterion_id: 'h1', answer_match: 'is:ok', points: '4' }, { id: 'p0', criterion_id: 'h1', answer_match: 'any', points: '0' },
      { id: 'p2', criterion_id: 'h2', answer_match: 'is:ok', points: '5' }],
    'BLD-subject.csv': [{ id: 'a1', name: 'Alpha', dob: '2023-01-15' }, { id: 'a2', name: 'Beta' }]
  });
}
const hubDogs = { a1: { id: 'a1', sex: 'Female', breed: 'Example breed', photo: 'PHOTOID12345', chip: '900000000004821', colour: { name: 'Chocolate' }, state: 'Active', littersAsDam: [{}, {}] } };

test('age reads in years and months on the day given', () => {
  assert.equal(View.age('2023-01-15', '2026-08-14'), '3 yrs 6 mths');
  assert.equal(View.age('2026-05-01', '2026-06-01'), '1 mth');
  assert.equal(View.age('', '2026-06-01'), '');
});

test('a list row shows the photo inside the score ring, sex and age, and the verdict word', () => {
  const v = { T: pointsTables(), today: '2026-08-14', esc, dogs: hubDogs, photoId: (x) => x };
  const html = View.page(v);
  assert.match(html, /bb-ring[\s\S]*data-photo-id="PHOTOID12345"/);
  assert.match(html, /Female, 3 yrs 6 mths/);
  assert.match(html, /bb-vw[\s\S]*Unverified/);
});

/* Colour circle: LJR rainbow, red at 12 o'clock, clockwise, purple last. Equal sixths, so sort order and
   point totals cannot move a colour. Angle 0 is the top. */
function rainbowTables(answered) {
  const colours = [['purple', '1', 'points'], ['blue', '2', 'points'], ['green', '3', 'points'], ['yellow', '4', 'points'], ['orange', '5', 'points'], ['red', '6', 'gate']];
  const bands = colours.map((c) => ({ id: c[0], scheme_id: 's1', kind: c[2], label: c[0], colour: c[0], sort_order: c[1] }));
  bands.push({ id: 'st', scheme_id: 's1', kind: 'status', label: 'Status', colour: 'black', sort_order: '9' });
  const criteria = colours.map((c) => ({ id: 'c-' + c[0], scheme_id: 's1', band_id: c[0], key: c[0], label: c[0], evidence_source: 'judged' }));
  const points = colours.map((c) => c[2] === 'gate'
    ? { id: 'p-' + c[0], criterion_id: 'c-' + c[0], answer_match: 'is:Yes', gate_outcome: 'pass' }
    : { id: 'p-' + c[0], criterion_id: 'c-' + c[0], answer_match: 'is:Yes', points: '10' });
  const judgements = answered.map((c) => ({ id: 'j-' + c, subject_id: 'f1', criterion_id: 'c-' + c, answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' }));
  return tables({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', target_points: '50', target_is: 'percent' }],
    'BLD-score_band.csv': bands,
    'BLD-score_criterion.csv': criteria,
    'BLD-score_point.csv': points,
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'f1' }],
    'BLD-subject.csv': [{ id: 'f1', name: 'Test Dog A', sex: 'F', dob: '2022-01-01' }],
    'BLD-score_judgement.csv': judgements
  });
}
function ringSvg(answered) {
  const html = View.page({ T: rainbowTables(answered), today: '2026-11-13', esc, dogs: { f1: { id: 'f1', sex: 'Female' } } });
  const svg = html.match(/<svg class="bb-ring"[\s\S]*?<\/svg>/);
  assert.ok(svg, 'ring');
  return svg[0];
}
function ringStart(svg, kind, colour) {
  const m = svg.match(new RegExp('data-bb-' + kind + '="' + colour + '" d="M([\\d.]+) ([\\d.]+)'));
  assert.ok(m, kind + ' ' + colour);
  return { x: Number(m[1]), y: Number(m[2]) };
}
function ringArc(svg, kind, colour) {
  const m = svg.match(new RegExp('data-bb-' + kind + '="' + colour + '" d="M([\\d.]+) ([\\d.]+)A[\\d.]+ [\\d.]+ 0 \\d 1 ([\\d.]+) ([\\d.]+)'));
  assert.ok(m, kind + ' ' + colour);
  return { x: Number(m[1]), y: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) };
}
/* PPP circle: the middle of a slice is the top, the bottom, or the upper left. The path starts half a slice before that. */
function straddlesTop(p, what) {
  assert.ok(p.x < 42 && p.x2 > 42, what + ' crosses 12 o\'clock, got ' + p.x + ' to ' + p.x2);
  assert.ok(p.y < 16 && p.y2 < 16, what + ' sits across the top, got ' + p.y + ' and ' + p.y2);
}
function straddlesBottom(p, what) {
  assert.ok(p.x > 42 && p.x2 < 42, what + ' crosses 6 o\'clock, got ' + p.x + ' to ' + p.x2);
  assert.ok(p.y > 68 && p.y2 > 68, what + ' sits across the bottom, got ' + p.y + ' and ' + p.y2);
}
function upperLeft(p, what) {
  assert.ok(p.x < 16 && p.y > 30, what + ' starts on the left, got ' + p.x + ',' + p.y);
  assert.ok(p.x2 < 36 && p.y2 < 18, what + ' ends towards the top, got ' + p.x2 + ',' + p.y2);
}

test('the colour ring is the rainbow, red at the top, purple last, each colour a sixth of the circle', () => {
  const all = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  const svg = ringSvg(all);
  assert.deepEqual([...svg.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), all);
  assert.deepEqual([...svg.matchAll(/data-bb-fill="([a-z]+)"/g)].map((m) => m[1]), all);
  straddlesTop(ringArc(svg, 'slot', 'red'), 'red');
  straddlesBottom(ringArc(svg, 'slot', 'green'), 'green');
  upperLeft(ringArc(svg, 'slot', 'purple'), 'purple');
  // a half-earned green does not move blue, and an empty colour keeps its slot
  const part = ringSvg(['red', 'orange', 'yellow']);
  assert.deepEqual([...part.matchAll(/data-bb-fill="([a-z]+)"/g)].map((m) => m[1]), ['red', 'orange', 'yellow']);
  assert.deepEqual(ringStart(part, 'slot', 'blue'), ringStart(svg, 'slot', 'blue'));
  assert.equal(part.includes('data-bb-fill="green"'), false);
});

test('a hex of a rainbow hue joins that slice, and a blank or pale colour is not a slice', () => {
  const T = rainbowTables(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
  T['BLD-score_band.csv'].push(
    { id: 'hx', scheme_id: 's1', kind: 'points', label: 'Hex', colour: '#336699', sort_order: '8' },
    { id: 'bl', scheme_id: 's1', kind: 'points', label: 'Plain', colour: '', sort_order: '7' },
    { id: 'pale', scheme_id: 's1', kind: 'points', label: 'Pale', colour: '#d9d4e0', sort_order: '0' });
  T['BLD-score_criterion.csv'].push(
    { id: 'c-hx', scheme_id: 's1', band_id: 'hx', key: 'hx', label: 'Hex', evidence_source: 'judged' },
    { id: 'c-bl', scheme_id: 's1', band_id: 'bl', key: 'bl', label: 'Plain', evidence_source: 'judged' },
    { id: 'c-pale', scheme_id: 's1', band_id: 'pale', key: 'pale', label: 'Pale', evidence_source: 'judged' });
  T['BLD-score_point.csv'].push(
    { id: 'p-hx', criterion_id: 'c-hx', answer_match: 'is:Yes', points: '10' },
    { id: 'p-bl', criterion_id: 'c-bl', answer_match: 'is:Yes', points: '10' },
    { id: 'p-pale', criterion_id: 'c-pale', answer_match: 'is:Yes', points: '10' });
  T['BLD-score_judgement.csv'].push(
    { id: 'j-hx', subject_id: 'f1', criterion_id: 'c-hx', answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' },
    { id: 'j-bl', subject_id: 'f1', criterion_id: 'c-bl', answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' },
    { id: 'j-pale', subject_id: 'f1', criterion_id: 'c-pale', answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' });
  const html = View.page({ T: T, today: '2026-11-13', esc, dogs: { f1: { id: 'f1', sex: 'Female' } } });
  const svg = html.match(/<svg class="bb-ring"[\s\S]*?<\/svg>/)[0];
  const six = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  assert.deepEqual([...svg.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), six);
  assert.equal(svg.includes('data-bb-slot="extra"'), false);
  assert.equal(svg.includes('#d9d4e0'), false);
  assert.equal(svg.includes('stroke:var(--line)'), false);
  straddlesTop(ringArc(svg, 'slot', 'red'), 'red');
  assert.match(svg, /<circle[^>]*fill="var\(--card\)"/);
});

test('a scheme stored only as hex still uses the six rainbow slices, with that hue filled', () => {
  const T = tables({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', target_points: '10', target_is: 'points' }],
    'BLD-score_band.csv': [{ id: 'hx', scheme_id: 's1', kind: 'points', label: 'Hex', colour: '#336699', sort_order: '1' }],
    'BLD-score_criterion.csv': [{ id: 'c-hx', scheme_id: 's1', band_id: 'hx', key: 'hx', label: 'Hex', evidence_source: 'judged' }],
    'BLD-score_point.csv': [{ id: 'p-hx', criterion_id: 'c-hx', answer_match: 'is:Yes', points: '10' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'f1' }],
    'BLD-subject.csv': [{ id: 'f1', name: 'Test Dog A', sex: 'F', dob: '2022-01-01' }],
    'BLD-score_judgement.csv': [{ id: 'j-hx', subject_id: 'f1', criterion_id: 'c-hx', answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' }]
  });
  const html = View.page({ T: T, today: '2026-11-13', esc, dogs: { f1: { id: 'f1', sex: 'Female' } } });
  const svg = html.match(/<svg class="bb-ring"[\s\S]*?<\/svg>/)[0];
  assert.deepEqual([...svg.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), ['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
  assert.deepEqual([...svg.matchAll(/data-bb-fill="([a-z]+)"/g)].map((m) => m[1]), ['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
  assert.match(svg, /data-bb-fill="blue"[^>]*stroke:#336699/);
  assert.match(svg, /data-bb-fill="purple"[^>]*stroke:var\(--ljr-7\)/);
  straddlesTop(ringArc(svg, 'slot', 'red'), 'red');
  assert.equal(svg.includes('data-bb-slot="extra"'), false);
});

test('a section that does not apply to one animal still keeps its place, so the rainbow does not move', () => {
  function ringFor(sex) {
    const T = rainbowTables(['red']);
    T['BLD-score_band.csv'].push({ id: 'hx', scheme_id: 's1', kind: 'points', label: 'Hex', colour: '#336699', sort_order: '8' });
    T['BLD-score_criterion.csv'].push({ id: 'c-hx', scheme_id: 's1', band_id: 'hx', key: 'hx', label: 'Hex', evidence_source: 'judged', applies_to: 'sex=F' });
    T['BLD-score_point.csv'].push({ id: 'p-hx', criterion_id: 'c-hx', answer_match: 'is:Yes', points: '40' });
    T['BLD-subject.csv'] = [{ id: 'f1', name: 'Test Dog A', sex: sex, dob: '2022-01-01' }];
    if (sex === 'F') T['BLD-score_judgement.csv'].push({ id: 'j-hx', subject_id: 'f1', criterion_id: 'c-hx', answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' });
    const html = View.page({ T: T, today: '2026-11-13', esc, dogs: { f1: { id: 'f1', sex: sex === 'F' ? 'Female' : 'Male' } } });
    const svg = html.match(/<svg class="bb-ring"[\s\S]*?<\/svg>/);
    assert.ok(svg, sex);
    return svg[0];
  }
  const female = ringFor('F'), male = ringFor('M'), six = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  assert.deepEqual([...female.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), six);
  assert.deepEqual([...male.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), six);
  assert.equal(female.includes('data-bb-fill="blue"'), true);
  assert.equal(male.includes('data-bb-fill="blue"'), false);
  assert.equal(female.includes('data-bb-slot="extra"'), false);
  assert.deepEqual(ringStart(female, 'slot', 'green'), ringStart(male, 'slot', 'green'));
  assert.deepEqual(ringStart(female, 'slot', 'red'), ringStart(male, 'slot', 'red'));
});

/* The live trial scheme stores hex, not the words red…purple. Pale programme is not a slice.
   The other five hues fill red through blue. Purple has no section and is still painted purple. */
test('the live trial scheme draws six slices, red at the top, pale programme not a slice', () => {
  const bands = [
    ['looks', '#d9d4e0', 'points', '1'],
    ['must', '#ee4035', 'gate', '2'],
    ['health', '#f37736', 'points', '3'],
    ['fit', '#e7dc44', 'points', '4'],
    ['temp', '#7bc043', 'points', '5'],
    ['breed', '#0392cf', 'points', '6'],
    ['status', 'black', 'status', '7']
  ];
  const scored = bands.filter((b) => b[2] !== 'status');
  const T = tables({
    'BLD-score_scheme.csv': [{ id: 'sch_2', name: 'Dynamic Dogs trial scheme', status: 'active', effective_from: '2026-01-01', target_points: '50', target_is: 'percent' }],
    'BLD-score_band.csv': bands.map((b) => ({ id: b[0], scheme_id: 'sch_2', kind: b[2], label: b[0], colour: b[1], sort_order: b[3] })),
    'BLD-score_criterion.csv': scored.map((b) => ({ id: 'c-' + b[0], scheme_id: 'sch_2', band_id: b[0], key: b[0], label: b[0], evidence_source: 'judged' })),
    'BLD-score_point.csv': scored.map((b) => b[2] === 'gate'
      ? { id: 'p-' + b[0], criterion_id: 'c-' + b[0], answer_match: 'is:Yes', gate_outcome: 'pass' }
      : { id: 'p-' + b[0], criterion_id: 'c-' + b[0], answer_match: 'is:Yes', points: '10' }),
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 'sch_2', subject_id: 'f1' }],
    'BLD-subject.csv': [{ id: 'f1', name: 'Trial Dog', sex: 'F', dob: '2021-06-01' }],
    'BLD-score_judgement.csv': scored.map((b) => ({ id: 'j-' + b[0], subject_id: 'f1', criterion_id: 'c-' + b[0], answer: 'Yes', judged_on: '2026-06-01', judged_by: 'Owner' }))
  });
  const html = View.page({ T: T, today: '2026-11-13', esc, dogs: { f1: { id: 'f1', sex: 'Female' } } });
  const svg = html.match(/<svg class="bb-ring"[\s\S]*?<\/svg>/)[0];
  assert.deepEqual([...svg.matchAll(/data-bb-slot="([a-z]+)"/g)].map((m) => m[1]), ['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
  assert.deepEqual([...svg.matchAll(/data-bb-fill="([a-z]+)"/g)].map((m) => m[1]), ['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
  assert.match(svg, /data-bb-fill="red"[^>]*stroke:#ee4035/);
  assert.match(svg, /data-bb-fill="orange"[^>]*stroke:#f37736/);
  assert.match(svg, /data-bb-fill="yellow"[^>]*stroke:#e7dc44/);
  assert.match(svg, /data-bb-fill="green"[^>]*stroke:#7bc043/);
  assert.match(svg, /data-bb-fill="blue"[^>]*stroke:#0392cf/);
  assert.match(svg, /data-bb-fill="purple"[^>]*stroke:var\(--ljr-7\)/);
  assert.equal(svg.includes('#d9d4e0'), false);
  assert.equal((svg.match(/data-bb-slot=/g) || []).length, 6);
  straddlesTop(ringArc(svg, 'fill', 'red'), 'red');
  straddlesBottom(ringArc(svg, 'fill', 'green'), 'green');
  upperLeft(ringArc(svg, 'fill', 'purple'), 'purple');
  assert.match(svg, /data-bb-fill="red"[^>]*stroke-width="4"[^>]*stroke-linecap="round"/);
  assert.equal(svg.includes('stroke-width="6"'), false);
  assert.match(svg, /<circle[^>]*fill="var\(--card\)"/);
  assert.match(View.cssText(), /\.bb-pic\{[^}]*inset:12px[^}]*background:var\(--card\)/);
  assert.equal((View.cssText().match(/\.bb-pic\{[^}]*inset:12px/g) || []).length, 2);
  assert.match(View.cssText(), /\.bb-ph\{[^}]*background:var\(--card\)/);
});

test('the Breed 7 header line uses the house rainbow, red on the left through to purple', () => {
  const css = View.cssText();
  assert.match(css, /\.bb-rb\{[^}]*background:var\(--ljr-rainbow\)/);
  assert.equal(css.includes('--ljr-7) 0 16.66%'), false);
});

test('the dog page has the Information fold, the verdict box and a star on must-pass lines', () => {
  View.open('a1');
  const v = { T: pointsTables(), today: '2026-08-14', esc, dogs: hubDogs, photoId: (x) => x };
  const html = View.page(v);
  View.open('');
  assert.match(html, /Information[\s\S]*Born 15 Jan 2023[\s\S]*Chocolate[\s\S]*Chip \.\.\.4821[\s\S]*2 birth groups/);
  assert.match(html, /4 earned<\/span><span>5 to prove<\/span><span>0 lost/);
  assert.match(html, /bb-tmark" style="left:66\.6/);
  assert.match(html, /aria-label="Must pass"[\s\S]*Check/);
  assert.match(html, /5 points still to prove could reach the target/);
});

test('band stats split each points section into earned and to prove', () => {
  const c = View.compute({ T: pointsTables(), today: '2026-08-15', esc });
  const st = View.bandStats(c.byId.a1);
  assert.deepEqual(st.map((o) => [o.band.id, o.max, o.earned, o.unv]), [['h', 9, 4, 5]]);
});

/* Calendar, More, My system, Archive and the sex filter (mock-up, 12 Nov 2026) */
test('the list page has the five tabs in order: Score, Evidence, Dogs (current), Calendar, More', () => {
  const html = View.page({ T: pointsTables(), today: '2026-08-14', esc, dogs: hubDogs, photoId: (x) => x });
  assert.match(html, /data-bb-tab="score"[\s\S]*data-bb-tab="evidence"[\s\S]*data-bb-tab="dogs"[^>]*aria-current="page"[\s\S]*data-bb-tab="cal"[\s\S]*data-bb-tab="more"/);
});

test('the calendar lists due dates from the rules, overdue ones marked', () => {
  const T = pointsTables();
  T['BLD-score_criterion.csv'][1].valid_months = '12';
  T['BLD-score_criterion.csv'][1].due_soon_days = '60';
  T['BLD-exam.csv'] = [{ id: 'x', subject_id: 'a1', r: 'ok', on: '2025-08-20' }];
  View.setTab('cal');
  const html = View.page({ T, today: '2026-08-13', esc });
  View.setTab('dogs');
  assert.match(html, /Calendar[\s\S]*August 2026/);
  assert.match(html, /Alpha, Hips[\s\S]*20 Aug 2026/);
});

test('the archive lists animals whose enrolment has ended, with dates', () => {
  const T = pointsTables();
  T['BLD-score_enrolment.csv'] = [{ id: 'e1', scheme_id: 's1', subject_id: 'a1' }, { id: 'e2', scheme_id: 's1', subject_id: 'a2', valid_from: '2025-01-01', to_date: '2026-03-02' }];
  View.setTab('archive');
  const html = View.page({ T, today: '2026-08-12', esc });
  View.setTab('dogs');
  assert.match(html, /Archive[\s\S]*Beta[\s\S]*From 1 Jan 2025, to 2 Mar 2026/);
});

test('My system shows the rules in force today in plain words, with the must-pass star and no rule code @regression', () => {
  View.setTab('system');
  const html = View.page({ T: pointsTables(), today: '2026-08-14', esc });
  View.setTab('dogs');
  assert.match(html, /My system[\s\S]*Target 6/);
  assert.match(html, /aria-label="Must pass"[\s\S]*Check[\s\S]*>Ok: Pass</);
  assert.match(html, /Hips[\s\S]*>Ok: 4 points<[\s\S]*>Anything else: 0 points</);
  assert.doesNotMatch(html, /<input|<select/);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ' '), /\b(is|in|range):|\|/);   // no rule code in the words shown
});

test('every set-up list shows where Add and Amend will be, disabled with the reason, until saving set-up is switched on @regression', () => {
  View.setTab('system');
  const html = View.page({ T: pointsTables(), today: '2026-08-14', esc });
  View.setTab('dogs');
  for (const want of ['scheme:s1', 'section:g', 'check:c', 'answer:p']) assert.match(html, new RegExp('data-bb-sys-amend="' + want + '"[^>]* disabled'));
  for (const want of ['section:s1', 'check:g', 'answer:c']) assert.match(html, new RegExp('data-bb-sys-add="' + want + '" disabled[^>]*>Add [a-z]+</button> <span class="bb-pts">Saving set-up is not switched on yet\\.'));
  assert.doesNotMatch(html, /Rules are read only here/);
  View.setTab('system');
  const empty = View.page({ T: { 'BLD-score_scheme.csv': [] }, today: '2026-08-14', esc });
  View.setTab('dogs');
  assert.match(empty, /No scheme yet\.[\s\S]*data-bb-sys-add="scheme:" disabled/);
});

test('answer rules and record words read as plain words', () => {
  assert.equal(View.plainRule('in:yes|ok'), 'yes or ok');
  assert.equal(View.plainRule('in:mild|cosmetic|routine'), 'mild, cosmetic or routine');
  assert.equal(View.plainRule('range:4-5'), '4 to 5');
  assert.equal(View.plainRule('range:0-0'), '0');
  assert.equal(View.plainRule('is:some_concern'), 'some concern');
  assert.equal(View.plainRule('any', true), 'anything else');
  assert.equal(View.plainRule('any', false), 'anything');
  assert.equal(View.plainRule('nonsense'), 'an answer the page cannot read');
  assert.equal(View.plainWord('fit_with_conditions'), 'fit with conditions');
  assert.equal(View.sentence(View.plainRule('is:NOT RECORDED')), 'Not recorded');
  assert.equal(View.sentence(View.plainRule('is:natural')), 'Natural');
  assert.equal(View.sentence(View.plainRule('any', true)), 'Anything else');
  assert.equal(View.sentence(View.plainRule('is:OFA')), 'OFA');   // a single code keeps its capitals
});

test('the sex filter appears when there is more than one sex, with counts', () => {
  const dogs = Object.assign({}, hubDogs, { a2: { id: 'a2', sex: 'Male' } });
  const html = View.page({ T: pointsTables(), today: '2026-08-14', esc, dogs });
  assert.match(html, /data-bb-sex="Female"[^>]*>Female <span class="cnt">1/);
  assert.match(html, /data-bb-sex="Male"/);
});

/* DNA panel on the Breed Better dog page and the per-puppy calculator under More */
test('the dog page shows the DNA card from dna_result and dna_marker rows', () => {
  const T = pointsTables();
  T['BLD-dna_marker.csv'] = [{ code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive', copies_0: 'clear', copies_1: 'carrier', copies_2: 'affected' }];
  T['BLD-dna_result.csv'] = [{ subject_id: 'a1', marker_code: 'TESTR', copies: '1' }];
  View.open('a1');
  const html = View.page({ T, today: '2026-08-11', esc });
  View.open('');
  assert.match(html, /bb-dna[\s\S]*1 Carrier[\s\S]*TESTR/);
});

test('Open on a check is the add/edit control, not a jump back to the dog list', () => {
  View.open('a1');
  const html = View.page({ T: tables(), today: '2026-06-01', esc });
  View.open('');
  assert.match(html, /data-bb-edit="c"[^>]*>Open</);
  assert.doesNotMatch(html, /data-go="dogs"/);
  assert.match(html, /data-bb-edit-screen|bb-line/);
});

test('More offers the per-puppy calculator', () => {
  const T = pointsTables();
  T['BLD-dna_marker.csv'] = [{ code: 'TESTR', name: 'Recessive example', inheritance_mode: 'autosomal recessive', copies_0: 'clear', copies_1: 'carrier', copies_2: 'affected' }];
  View.setTab('dna');
  const html = View.page({ T, today: '2026-08-10', esc });
  View.setTab('dogs');
  assert.match(html, /Chances per young[\s\S]*TESTR/);
});

test('a band colour may be a kit word or a #hex; anything else is the line grey', () => {
  assert.equal(View.bandColour({ colour: 'Red' }), 'var(--ljr-2)');
  assert.equal(View.bandColour({ colour: '#ee4035' }), '#ee4035');
  assert.equal(View.bandColour({ colour: 'url(x)' }), 'var(--line)');
  assert.equal(View.bandColour({}), 'var(--line)');
});

test('a section is coloured by its worst line: fail, then unverified, then below target, else pass', () => {
  assert.equal(View.secResult([{ kind: 'gate', gate_outcome: 'pass' }, { kind: 'gate', gate_outcome: 'fail' }]), 'fail');
  assert.equal(View.secResult([{ kind: 'gate', gate_outcome: 'pass' }, { kind: 'gate', gate_outcome: 'unverified' }]), 'unverified');
  assert.equal(View.secResult([{ kind: 'points', points: '', points_max: 5 }]), 'unverified');
  assert.equal(View.secResult([{ kind: 'points', points: 3, points_max: 5 }]), 'below_target');
  assert.equal(View.secResult([{ kind: 'points', points: 5, points_max: 5 }]), 'pass');
  assert.equal(View.secResult([{ kind: 'status', answer_then: 'Active' }]), '');
});

test('a section icon comes from the row icon cell, else its key, else a plain circle (must pass: the star)', () => {
  const heart = View.secIcon({ key: 'health' });
  assert.equal(View.secIcon({ key: 'anything', icon: 'heart' }), heart);
  assert.notEqual(View.secIcon({ key: 'unknown_key' }), heart);
  assert.equal(View.secIcon({ key: 'unknown_key', kind: 'gate' }), View.secIcon({ key: 'gate' }));
});

test('species words come from the scheme species row; with none, neutral words', () => {
  const sp = { 'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', species_id: 'sp-h' }],
    'BLD-species.csv': [{ id: 'sp-h', common_name: 'Horse', plural_word: 'Horses' }] };
  View.setTab('dogs');
  const on = View.page({ T: tables(sp), today: '2026-06-12', esc });
  assert.match(on, /Find a horse<input/);
  assert.match(on, /<span class="bb-tabw">Horses<\/span><\/button>/);   // the Dogs tab, now at the bottom (owner's design)
  const off = View.page({ T: tables(), today: '2026-06-13', esc });
  assert.match(off, /">Find<input/);
});

test('the dog page has Back, Previous and Next in list order, and the logo header', () => {
  View.setTab('dogs');
  View.open('a1');
  const html = View.page({ T: tables(), today: '2026-06-14', esc });
  assert.match(html, /class="bb-top"><img class="bb-logo"/);
  assert.match(html, /data-bb-open="" aria-label="Previous" disabled>/);   // 4 Dec 2026: previous and next are compact icon buttons
  assert.match(html, /data-bb-open="a2" aria-label="Next: Beta">/);
  assert.match(html, /1 of 2/);
  View.open('');
});

test('More offers Inspector links: the owner page address from the host, or where to set it up', () => {
  View.setTab('more');
  const enc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const on = View.page({ T: tables(), today: '2026-06-09', esc: enc, ownerPage: 'https://script.google.com/macros/s/X/exec?page=approve&section=inspect' });
  assert.match(on, /<a class="bb-dog" href="https:\/\/script\.google\.com\/macros\/s\/X\/exec\?page=approve&amp;section=inspect" target="_blank" rel="noopener"><span class="bb-name">Inspector links/);
  const off = View.page({ T: tables(), today: '2026-06-10', esc });
  assert.match(off, /Owner page link not set up yet. Add it in Settings./);   // 29 Nov 2026: the owner page has its own address
  assert.doesNotMatch(View.page({ T: tables(), today: '2026-06-11', esc, ownerPage: 'javascript:x' }), /href="javascript/);
  View.setTab('dogs');
});

const LINK = (id, sub, from, to, why) => ({ id, from_table: 'subject', from_id: sub, role: 'enrolled_in', to_table: 'score_scheme', to_id: 's1', from_date: from, to_date: to || '', end_reason: why || '' });

test('enrolments: link rows count, and a link takes over from the older row for that animal and scheme', () => {
  const T = tables({ 'BLD-links.csv': [LINK('l1', 'a3', '2026-01-01'), LINK('l2', 'a2', '2026-01-01', '2026-03-01', 'Rehomed')] });
  const e = View.enrolments(T);
  assert.deepEqual(e.map((x) => [x.subject_id, x.src]).sort(), [['a1', 'legacy'], ['a2', 'link'], ['a3', 'link']]);
  const c = View.compute({ T, today: '2026-06-15', esc });
  assert.deepEqual(c.results.map((r) => r.name).sort(), ['Alpha', 'NotEnrolled']);
  assert.deepEqual(c.ended.map((x) => [x.name, x.to, x.reason]), [['Beta', '2026-03-01', 'Rehomed']]);
  assert.equal(c.enrol.a3.src, 'link');
});

test('un-enrol ends yesterday, or today when the enrolment began today', () => {
  assert.equal(View.endDay({ from: '2026-01-01' }, '2026-06-15'), '2026-06-14');
  assert.equal(View.endDay({ from: '2026-06-15' }, '2026-06-15'), '2026-06-15');
});

test('an enrolled card has Un-enrol (off without a save route); a card not enrolled shows Not in Breed Better with Enrol', () => {
  const T = tables({ 'BLD-links.csv': [LINK('l2', 'a2', '2026-01-01', '2026-03-01', 'Rehomed')] });
  const off = View.section({ T, today: '2026-06-16', esc }, 'a1');
  assert.match(off, /data-bb-unenrol="a1" disabled>Un-enrol/);
  const on = View.section({ T, today: '2026-06-17', esc, canWrite: () => true, enrol() {}, unenrol() {} }, 'a1');
  assert.match(on, /data-bb-unenrol="a1">Un-enrol/);
  const out = View.section({ T, today: '2026-06-18', esc, canWrite: () => true, enrol() {}, unenrol() {} }, 'a2');
  assert.match(out, /Not in Breed 7/);
  assert.match(out, /Ended 1 Mar 2026: Rehomed/);
  assert.match(out, /data-bb-enrol="a2" data-bb-scheme="s1">Enrol/);
  assert.equal(View.section({ T: tables({ 'BLD-score_scheme.csv': [] }), today: '2026-06-19', esc }, 'a3'), '');
});

test('a pup not enrolled shows its DNA chances from its parents', () => {
  const T = tables({
    'BLD-subject.csv': [{ id: 'a1', name: 'Alpha' }, { id: 'a2', name: 'Beta' }, { id: 'p1', name: 'Pup', birth_litter_id: 'L1' }],
    'BLD-litter.csv': [{ id: 'L1', dam_subject_id: 'a1', sire_subject_id: 'a2' }],
    'BLD-dna_marker.csv': [{ code: 'TR', name: 'Test recessive', inheritance_mode: 'autosomal recessive' }],
    'BLD-dna_result.csv': [{ subject_id: 'a1', marker_code: 'TR', copies: '1' }, { subject_id: 'a2', marker_code: 'TR', copies: '1' }]
  });
  const html = View.section({ T, today: '2026-06-20', esc }, 'p1');
  assert.match(html, /Test recessive<\/span><span class="bb-pts">25% clear, 50% carrier, 25% affected or at risk/);
});

test('the auto-enrol setting is one dated link-kind rule row listing schemes; no row reads as off', () => {
  const key = View.autoKey();
  assert.equal(key, 'link_kind.enrolled_in.inherit_at_birth');
  const T = { 'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01' }, { id: 's2' }], 'BLD-breeding_rule.csv': [{ rule_key: key, value: 's1', effective_from: '2026-11-15', source: 'Owner' }, { rule_key: key, value: 'none', effective_from: '2026-12-01' }, { rule_key: key, value: '*', effective_from: '2027-01-01' }] };
  assert.equal(View.ruleOn(T, key, '2026-11-14'), null);
  assert.equal(View.autoOn(T, 's1', '2026-11-14'), false);
  assert.equal(View.autoOn(T, 's1', '2026-11-20'), true);
  assert.equal(View.autoOn(T, 's2', '2026-11-20'), false);
  assert.equal(View.autoOn(T, 's1', '2026-12-02'), false);
  assert.equal(View.autoOn(T, 's2', '2027-01-02'), true);
  assert.equal(View.autoNext(T, '2026-11-20', 's2', true), 's1|s2');
  assert.equal(View.autoNext(T, '2026-11-20', 's1', false), 'none');
  assert.equal(View.autoNext(T, '2026-12-02', 's2', true), 's2');
  assert.equal(View.autoNext(T, '2027-01-02', 's1', false), 's2');
  assert.equal(View.autoNext(T, '2027-01-02', 's1', true), '*');
  View.setTab('system');
  const html = View.page({ T: tables(T), today: '2026-11-20', esc });
  assert.match(html, /data-bb-auto-v="on" aria-pressed="true" disabled>On/);
  assert.match(html, /On since 15 Nov 2026/);
  assert.doesNotMatch(html, /Owner setting|Source:/);   // the row's source is a record, not screen text
  View.setTab('dogs');
});

test('age groups come from dated owner rows; with none there is no age filter', () => {
  const R = (k, v, from, extra) => Object.assign({ rule_key: k, value: v, effective_from: from || '2026-01-01', source: 'Owner' }, extra || {});
  const rules = [R('age_group.young.from_months', '0'), R('age_group.young.to_months', '12'), R('age_group.young.label', 'Under 1'),
    R('age_group.adult.from_months', '12'), R('age_group.adult.label', 'Adult'),
    R('age_group.later.from_months', '99', '2027-01-01'),
    R('age_group.bad.label', 'No months')];
  const T = { 'BLD-breeding_rule.csv': rules };
  const g = View.ageGroups(T, '2026-11-15');
  assert.deepEqual(g.map((x) => [x.key, x.label, x.from, x.to]), [['young', 'Under 1', 0, 12], ['adult', 'Adult', 12, Infinity]]);
  assert.equal(View.months('2025-11-16', '2026-11-15'), 11);
  assert.equal(View.inAge(g[0], '2025-11-16', '2026-11-15'), true);
  assert.equal(View.inAge(g[1], '2025-11-15', '2026-11-15'), true);
  assert.equal(View.inAge(g[0], '', '2026-11-15'), false);
  View.setTab('dogs');
  const withRows = View.page({ T: tables(T), today: '2026-11-15', esc });
  assert.match(withRows, /aria-label="Filter by age"/);
  assert.match(withRows, /data-bb-age="young" aria-pressed="false">Under 1 <span class="cnt">/);
  const none = View.page({ T: tables({}), today: '2026-11-15', esc });
  assert.doesNotMatch(none, /Filter by age/);
});

test('a held-back record shows the word it holds ("Preliminary") on the line, with Unverified', () => {
  const html = View.lineHtml({ esc }, { kind: 'gate', criterion_id: 'hip', label_then: 'Hips', gate_outcome: 'unverified',
    unknown_reason: 'not_accepted', held_then: 'preliminary', answer_then: 'Good', date_then: '2026-03-02' });
  assert.match(html, /Preliminary: Good · 2 Mar 2026/);
  assert.doesNotMatch(html, /Not accepted yet/);
});

test('with no age_group rows, the two age groups come from the existing adult-age rule (the owner 15 Nov 2026: two in the SOP)', () => {
  const R = (k, v, from, extra) => Object.assign({ rule_key: k, value: v, effective_from: from || '2026-01-01', source: 'SOP' }, extra || {});
  const T = { 'BLD-breeding_rule.csv': [R('dog.adult_from_months', '9', '2020-01-01'), R('dog.adult_from_months', '6', '2025-01-01'),
    R('dog.adult_from_months', '12', '2027-01-01')] };
  const g = View.ageGroups(T, '2026-11-15');
  assert.deepEqual(g.map((x) => [x.key, x.label, x.from, x.to]), [['puppy', 'Young', 0, 6], ['adult', 'Adult', 6, Infinity]]);   // the neutral word
  T['BLD-species.csv'] = [{ id: 'sp-x', common_name: 'Example', young_word: 'kid' }];
  assert.equal(View.ageGroups(T, '2026-11-15')[0].label, 'Kid');   // the owner's own species row names the young
  assert.equal(View.inAge(g[0], '2026-05-16', '2026-11-15'), true);   // 5 months
  assert.equal(View.inAge(g[1], '2026-05-15', '2026-11-15'), true);   // 6 months: adult
  assert.deepEqual(View.ageGroups(T, '2024-06-01').map((x) => x.to), [9, Infinity]);   // the rule in force that day
  const own = T['BLD-breeding_rule.csv'].concat([R('age_group.all.from_months', '0'), R('age_group.all.label', 'All ages')]);
  assert.deepEqual(View.ageGroups({ 'BLD-breeding_rule.csv': own }, '2026-11-15').map((x) => x.key), ['all']);   // owner's own groups win
  assert.deepEqual(View.ageGroups({ 'BLD-breeding_rule.csv': [R('dog.adult_from_months', '6', '2027-01-01')] }, '2026-11-15'), []);
});

test('Save score: shown only when the hub can save; sends what the page worked out today; shows the last saved one', async () => {
  const T = tables({});
  View.setTab('dogs');
  const c = View.compute({ T, today: '2026-11-20', esc });
  const r = c.results[0];
  assert.ok(r, 'fixture has an enrolled animal');
  View.open(r.subject_id);
  assert.doesNotMatch(View.page({ T, today: '2026-11-20', esc }), /data-bb-score-save/);
  let sent = null;
  const v = { T, today: '2026-11-20', esc, canWrite: () => true, saveScore: (f) => { sent = f; return Promise.resolve(); } };
  const html = View.page(v);
  assert.match(html, /data-bb-score-save="[^"]+">Save score<\/button><span class="bb-pts">Not saved yet/);
  T['BLD-score_assessment.csv'] = [{ id: 'sca-1', subject_id: r.subject_id, scheme_id: r.scheme_id, period: '2026-03-02', verdict: 'unverified', points_earned: '5', points_available: '25', calculated_at: '2026-03-02T10:00:00Z' }];
  assert.match(View.page(v), /Last saved 2 Mar 2026, [^,]+, 5 of 25/);
  assert.ok(View.FILES.indexOf('BLD-score_assessment.csv') >= 0);
  const f = View.scoreFields(r);
  assert.deepEqual([f.subject_id, f.scheme_id, f.period, f.lines.length], [r.subject_id, r.scheme_id, '2026-11-20', r.lines.length]);
  assert.ok(['pass', 'below_target', 'unverified', 'fail'].includes(f.verdict));
  assert.ok(f.lines.every((l) => l.criterion_id && typeof l.points === 'string'));
  assert.equal(sent, null);   // nothing is sent until the button is pressed
  View.open('');
});

test('Save score waits for the save script: greyed out with a plain reason until saving scores is switched on', () => {
  const T = tables({});
  View.setTab('dogs');
  const r = View.compute({ T, today: '2026-11-20', esc }).results[0];
  View.open(r.subject_id);
  const v = (on) => ({ T, today: '2026-11-20', esc, canWrite: () => true, saveScore: () => Promise.resolve(), scoreOn: () => on });
  const btn = (html) => (html.match(/<button[^>]*data-bb-score-save[^>]*>/) || [''])[0];
  assert.match(btn(View.page(v(false))), /disabled/);
  assert.match(View.page(v(false)), /Saving scores is not switched on yet\./);
  assert.match(btn(View.page(v(null))), /disabled/);
  assert.match(View.page(v(null)), /Checking whether saving scores is on/);
  assert.match(btn(View.page(v('error'))), /disabled/);
  assert.match(View.page(v('error')), /Could not check whether saving scores is on/);
  assert.doesNotMatch(btn(View.page(v(true))), /disabled/);
  assert.doesNotMatch(View.page(v(true)), /data-bb-score-why/);
  View.open('');
});

test('Checks records score: a check_log row carries the values typed on its form (Fit to Breed, a hip X-ray), any industry', () => {
  const logs = [{ id: 'clg-1', check_type_id: 'cty-ftb', subject_id: 'a1', outcome: 'ok', happened_at: '2026-08-13T12:00:00Z' },
    { id: 'clg-2', check_type_id: 'cty-hips', subject_id: 'a1', outcome: 'ok', happened_at: '2026-09-01T10:00:00Z', grade: '' }];
  const vals = [{ check_log_id: 'clg-2', field_key: 'grade', value: 'Good' }, { check_log_id: 'clg-2', field_key: 'certainty', value: 'final' },
    { check_log_id: 'clg-2', field_key: 'outcome', value: 'bad' }, { check_log_id: 'clg-2', field_key: 'Bad Key', value: 'x' }];
  const m = View.withValues(logs, vals);
  assert.deepEqual([m[1].grade, m[1].certainty, m[1].outcome, m[1]['Bad Key']], ['Good', 'final', 'ok', undefined]);   // a real value wins
  assert.equal(m[0], logs[0]);
  assert.ok(View.FILES.includes('BLD-check_value.csv'));
  const Score = require('../../breed-better/score.js');
  const crit = (id, match, field) => ({ id, band_id: 'g', label: id, evidence_source: 'BLD-check_log', evidence_match: match, answer_field: field, date_field: 'happened_at' });
  const r = Score.score({ scheme: { id: 's' }, bands: [{ id: 'g', kind: 'gate' }], subject: { id: 'a1' }, asOf: '2026-11-15', judgements: {},
    criteria: [crit('ftb', 'check_type_id=cty-ftb', 'outcome'), crit('hips', 'check_type_id=cty-hips;certainty=final', 'grade')],
    points: [{ id: 'p1', criterion_id: 'ftb', answer_match: 'is:ok', gate_outcome: 'pass' }, { id: 'p2', criterion_id: 'hips', answer_match: 'in:Excellent|Good|Fair', gate_outcome: 'pass' }],
    evidence: { 'BLD-check_log': m } });
  assert.equal(r.gate_result, 'pass', JSON.stringify(r.lines));
  assert.deepEqual(r.lines.map((l) => [l.answer_then, l.date_then]), [['ok', '2026-08-13'], ['Good', '2026-09-01']]);
});

test('owner age setting: records younger than breed_better.show_from_months are left out until they reach it', () => {
  const R = (v, from, extra) => Object.assign({ rule_key: 'breed_better.show_from_months', value: v, effective_from: from || '2026-01-01', source: 'Owner' }, extra || {});
  const subs = [{ id: 'a1', name: 'Record A', dob: '2020-01-01' }, { id: 'a2', name: 'Record B', dob: '2026-10-15' }, { id: 'a3', name: 'NotEnrolled' }];
  const T = (rules) => tables({ 'BLD-subject.csv': subs, 'BLD-breeding_rule.csv': rules });
  assert.equal(View.showFromMonths(T([R('12'), R('6', '2027-06-01')]), '2026-11-18'), 12);
  assert.equal(View.showFromMonths(T([R('12', '2026-01-01', { to_date: '2026-03-01' })]), '2026-11-18'), 0);
  const c = View.compute({ T: T([R('12')]), today: '2026-11-18', esc });
  assert.deepEqual(c.results.map((r) => r.name), ['Record A']);
  assert.equal(c.enrol.a2 && c.enrol.a2.subject_id, 'a2');
  assert.equal(View.section({ T: T([R('12')]), today: '2026-11-18', esc }, 'a2'), '');
  assert.equal(View.chip({ T: T([R('12')]), today: '2026-11-18', esc }, 'a2'), '');
  assert.deepEqual(View.compute({ T: T([R('12')]), today: '2027-10-15', esc }).results.map((r) => r.name).sort(), ['Record A', 'Record B']);
  assert.equal(View.compute({ T: T([]), today: '2026-11-19', esc }).results.length, 2);
});

test('Checks records score by check type family: every version of a check type (cty-ftb-1, then -2) is read through its type_key', () => {
  const types = [{ id: 'cty-ftb-1', type_key: 'fit_to_breed' }, { id: 'cty-ftb-2', type_key: 'fit_to_breed' }, { id: 'cty-other-1', type_key: 'other' }];
  const logs = [{ id: 'c1', check_type_id: 'cty-ftb-1', subject_id: 'a1', outcome: 'ok', happened_at: '2026-08-13T12:00:00Z' },
    { id: 'c2', check_type_id: 'cty-ftb-2', subject_id: 'a2', outcome: 'ok', happened_at: '2026-11-16T09:00:00Z' },
    { id: 'c3', check_type_id: 'cty-other-1', subject_id: 'a3', outcome: 'ok', happened_at: '2026-11-16T09:00:00Z' },
    { id: 'c4', check_type_id: 'cty-gone-1', subject_id: 'a1', outcome: 'ok' },
    { id: 'c5', check_type_id: 'cty-ftb-2', subject_id: 'a4', outcome: 'ok', check_type_key: 'own' }];
  const m = View.withValues(logs, [], types);
  assert.deepEqual(m.map((r) => r.check_type_key), ['fit_to_breed', 'fit_to_breed', 'other', undefined, 'own']);   // a real column wins
  assert.equal(logs[0].check_type_key, undefined);   // the loaded rows are not changed
  const Score = require('../../breed-better/score.js');
  const crit = { id: 'ftb', band_id: 'g', label: 'Fit to Breed', evidence_source: 'BLD-check_log', evidence_match: 'check_type_key=fit_to_breed', answer_field: 'outcome', date_field: 'happened_at' };
  const run = (id) => Score.score({ scheme: { id: 's' }, bands: [{ id: 'g', kind: 'gate' }], subject: { id }, asOf: '2026-11-16', judgements: {},
    criteria: [crit], points: [{ id: 'p1', criterion_id: 'ftb', answer_match: 'in:fit|yes|ok', gate_outcome: 'pass' }], evidence: { 'BLD-check_log': m } }).gate_result;
  assert.deepEqual([run('a1'), run('a2'), run('a3') === 'pass'], ['pass', 'pass', false]);   // old version, new version, not this family
});

/* D3 (the owner, 18 Nov 2026): the Testing label follows the scheme row's signed_off_on date */
test('Testing label: blank, not a date, or a future signed_off_on keeps it; a date on or before today removes it', () => {
  const withSign = (value) => tables({ 'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', signed_off_on: value }] });
  const has = (value, today) => {
    const v = { T: withSign(value), today, esc };
    return { page: /bb-test/.test(View.page(v)), chip: /bb-test/.test(View.chip(v, 'a1')), aria: /testing/i.test(View.chip(v, 'a1')),
      card: /bb-test|Testing/.test(View.section(v, 'a1')) };
  };
  for (const kept of ['', 'soon', '18 Nov 2026', '2026-06-21']) assert.deepEqual(has(kept, '2026-06-20'), { page: true, chip: true, aria: true, card: true }, 'kept: ' + kept);
  assert.deepEqual(has('2026-06-20', '2026-06-20'), { page: false, chip: false, aria: false, card: false }, 'the sign-off day itself');
  assert.deepEqual(has('2026-01-15', '2026-06-20'), { page: false, chip: false, aria: false, card: false });
});

test('Testing label: with nothing scored the heading keeps it, even if the scheme is signed off', () => {
  const v = { T: tables({ 'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01', signed_off_on: '2026-02-01' }], 'BLD-score_enrolment.csv': [] }), today: '2026-06-22', esc };
  assert.match(View.page(v), /bb-test/);
});

/* Breed Better set-up forms F1 (4 Dec 2026): the owner's set-up rows are append-only. A fix keeps the original id; a later
   version of a check ends the one before; a removal ends a key; the forms open only when the save script's switch is on. */
test('set-up rows: a fix takes the place of its row under the original id, a fixed fix too, and an end keeps it ended @regression', () => {
  const rows = [
    { id: 'b1', scheme_id: 's1', key: 'health', label: 'Health', kind: 'points' },
    { id: 'b2', scheme_id: 's1', key: 'temper', label: 'Temper', kind: 'points' },
    { id: 'scb-1', scheme_id: 's1', key: 'health', label: 'Health checks', kind: 'points', corrects_id: 'b1', change_reason: 'clearer name' },
    { id: 'scb-2', scheme_id: 's1', key: 'health', label: 'Health tests', kind: 'points', corrects_id: 'scb-1', change_reason: 'clearer again' },
    { id: 'scb-3', scheme_id: 's1', key: 'temper', label: 'Temper', kind: 'points', corrects_id: 'b2', change_reason: 'not used', to_date: '2026-12-19', end_reason: 'Removed' }];
  const out = View.resolveRows(rows, 'from_date', true);
  assert.deepEqual(out.map((r) => [r.id, r.label, r.to_date || '']), [['b1', 'Health tests', ''], ['b2', 'Temper', '2026-12-19']]);   // an end keeps the row, ended (R5)
  assert.equal(out[0].fixed_by, 'scb-2');
});

test('set-up rows: a later version of a check ends the one before the day before', () => {
  const rows = [
    { id: 'c1', scheme_id: 's1', key: 'hips', label: 'Hips' },
    { id: 'scc-1', scheme_id: 's1', key: 'hips', label: 'Hips X-ray', from_date: '2026-12-10' },
    { id: 'c2', scheme_id: 's1', key: 'eyes', label: 'Eyes' }];
  const out = View.resolveRows(rows, 'from_date', true);
  assert.deepEqual(out.map((r) => [r.id, r.from_date || '', r.to_date || '']), [['c1', '', '2026-12-09'], ['scc-1', '2026-12-10', ''], ['c2', '', '']]);
  assert.equal(rows[0].to_date, undefined);   // the saved rows are never changed
});

test('My system: with the switches on and a save address, every list has Add, and every row Amend and End (the scheme has no End)', () => {
  const T = pointsTables();
  const v = { T, today: '2026-08-14', esc, canWrite: () => true, saveSetup: () => Promise.resolve(), setupOn: () => true };
  View.setTab('system');
  let html = View.page(v);
  assert.match(html, /data-bb-sys-add="section:s1">Add group</);
  assert.match(html, /data-bb-sys-amend="scheme:s1"[^>]*aria-label="Amend"/);
  assert.match(html, /data-bb-sys-add="check:g">Add check</);
  assert.match(html, /data-bb-sys-add="answer:c">Add answer</);
  assert.match(html, /data-bb-sys-end="check:c"[^>]*aria-label="End"/);
  assert.match(html, /data-bb-sys-end="answer:p"[^>]*aria-label="End"/);
  assert.match(html, /data-bb-sys-end="section:g"[^>]*aria-label="End"/);
  assert.doesNotMatch(html, /data-bb-sys-end="scheme:/);
  const off = View.page(Object.assign({}, v, { setupOn: () => false }));
  assert.match(off, /data-bb-sys-add="section:s1" disabled title="Saving set-up is not switched on yet\.">/);
  const asking = View.page(Object.assign({}, v, { setupOn: () => null }));
  assert.match(asking, /Checking whether saving set-up is on/);
  View.setTab('dogs');
});

test('the score adds up to 100: groups total 100, each group\'s checks total its value; the Score page says when not @regression', () => {
  const T = pointsTables();
  const tot = View.totalsFor(T, 's1', '2026-08-14');
  assert.equal(tot.ok, false);
  assert.match(View.unfinished(tot), /^groups add up to \d+ of 100$/);
  const bands = T['BLD-score_band.csv'].map((b) => (b.kind === 'points' ? Object.assign({}, b, { points_in_band: '100' }) : b));
  const T2 = Object.assign({}, T, { 'BLD-score_band.csv': bands });
  const tot2 = View.totalsFor(T2, 's1', '2026-08-14');
  assert.equal(tot2.groupsOk, tot2.groups === 100);
  View.setTab('score');
  const html = View.page({ T, today: '2026-08-14', esc });
  View.setTab('dogs');
  assert.match(html, /data-bb-unfinished="s1"[^>]*><p>Set-up not finished: groups add up to \d+ of 100\.</);
  View.setTab('system');   // My system says it once, on the scheme card, not twice
  const sys = View.page({ T, today: '2026-08-14', esc });
  View.setTab('dogs');
  assert.doesNotMatch(sys, /data-bb-unfinished/);
  assert.match(sys, /Groups: \d+ of 100\. Not finished\./);
});

/* 4 Dec 2026: Breed Better asks a date only; a saved check row is stored as a UTC time. The day is read in London time. */
test('a record day is read in London time: a check saved at 00:30 London in summer is that day, not the day before @regression', () => {
  const S = require('../../breed-better/score.js');
  assert.equal(S.recDay('2026-08-13T23:30:00Z'), '2026-08-14');
  assert.equal(S.recDay('2026-12-13T23:30:00Z'), '2026-12-13');
  assert.equal(S.recDay('2026-08-13'), '2026-08-13');
  assert.equal(S.recDay('2026-08-13T09:00:00'), '2026-08-13');
});

test('My system says Groups, the owner word, never Sections: Groups X of 100, Add group, and no visible Section words', () => {
  const T = pointsTables();
  const v = { T, today: '2026-08-14', esc, canWrite: () => true, saveSetup: () => Promise.resolve(), setupOn: () => true };
  View.setTab('system');
  const html = View.page(v);
  assert.match(html, /Groups: [0-9.]+ of 100/);
  assert.match(html, />Add group</);
  const words = html.replace(/<[^>]*>/g, ' ');
  assert.doesNotMatch(words, /\bsections?\b/i);
});

test('a moved item scores in its NEW group with its moved answers from the move date; the old group loses its value; a score before the move still uses the old group @regression', () => {
  /* the rows exactly as the move saves them: a new version of the item (its key; an item with no key is keyed by its id),
     then each answer under the NEW version id the save returned. The old rows are never changed. */
  const T = Object.assign(pointsTables(), {
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'a1' }],
    'BLD-exam.csv': [{ id: 'x', subject_id: 'a1', r: 'ok', on: '2026-01-02' }],
    'BLD-eyes.csv': [{ id: 'y', subject_id: 'a1', r: 'ok', on: '2026-01-02' }]
  });
  T['BLD-score_band.csv'] = T['BLD-score_band.csv'].map((b) => (b.id === 'h' ? Object.assign({}, b, { points_in_band: '9' }) : b));
  const before = JSON.stringify(T);
  T['BLD-score_criterion.csv'] = T['BLD-score_criterion.csv'].concat([{ id: 'scx-1', key: 'h1', scheme_id: 's1', band_id: 'g', label: 'Hips', evidence_source: 'BLD-exam', answer_field: 'r', date_field: 'on', from_date: '2026-12-04', change_reason: 'must pass now' }]);
  T['BLD-score_point.csv'] = T['BLD-score_point.csv'].concat([
    { id: 'scp-1', criterion_id: 'scx-1', answer_match: 'is:ok', gate_outcome: 'pass', from_date: '2026-12-04' },
    { id: 'scp-2', criterion_id: 'scx-1', answer_match: 'any', gate_outcome: 'fail', from_date: '2026-12-04' }]);
  assert.notEqual(JSON.stringify(T), before);

  const on = (day) => { const S = View.setupView(T); return { S, r: View.compute({ T: S, today: day, esc }).byId.a1 }; };
  const line = (r, id) => r.lines.find((l) => l.criterion_id === id);

  const after = on('2026-12-04');
  assert.equal(line(after.r, 'h1'), undefined);                                  // the old placement has ended
  assert.deepEqual([line(after.r, 'scx-1').band_id, line(after.r, 'scx-1').gate_outcome], ['g', 'pass']);   // new group, moved answers
  assert.equal(after.r.points_available, 5);                                       // Health keeps only Eyes
  assert.equal(View.totalsFor(after.S, 's1', '2026-12-04').bands.find((b) => b.id === 'h').items, 5);

  const earlier = on('2026-12-03');
  assert.equal(line(earlier.r, 'scx-1'), undefined);
  assert.deepEqual([line(earlier.r, 'h1').band_id, line(earlier.r, 'h1').points], ['h', 4]);
  assert.equal(earlier.r.points_available, 9);
  assert.equal(View.totalsFor(earlier.S, 's1', '2026-12-03').bands.find((b) => b.id === 'h').items, 9);
  assert.equal(T['BLD-score_criterion.csv'].find((c) => c.id === 'h1').to_date, undefined);   // saved rows untouched
});

/* Product renamed on screen (8 Dec 2026): the name a person sees comes only from BB_NAME in cdhub/hub-nav.js. Source tags
   (9 Dec 2026): new saves write BB_NAME too; old saved values are matched in lower case (bbOnlyType) and shown through
   BLDDisplay.tag. "Breed Better" stays only in comments. */
test('the product name on screen and in new saves comes from BB_NAME only', () => {
  const fs = require('node:fs'), path = require('node:path');
  const KEEP = [];
  const left = [];
  ['cdhub/hub-nav.js', 'cdhub/index.html', 'cdhub/bb-host.js', 'breed-better/hub-view.js'].forEach((f) => {
    const code = fs.readFileSync(path.join(__dirname, '../..', f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, ' ').replace(/(^|\s)\/\/.*$/gm, ' ');   // comments out
    code.split('\n').forEach((line) => {
      if (line.includes('Breed Better') && !KEEP.some((k) => line.replace(/\s+/g, '').includes(k.replace(/\s+/g, '')))) left.push(f + ': ' + line.trim().slice(0, 100));
    });
  });
  assert.deepStrictEqual(left, [], 'Use BB_NAME (hub-view.js: nm()) for the name on screen');
  assert.match(fs.readFileSync(path.join(__dirname, '../../cdhub/hub-nav.js'), 'utf8'), /^var BB_NAME = '[^']+';/m);
});

test('a check named by type_key (check_type_key=programme_looks) gets the job-log form and the many-dogs screen, on the check version in force today (20 Dec 2026)', () => {
  const T = tables({
    'BLD-score_criterion.csv': [{ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Fits', evidence_source: 'BLD-check_log', evidence_match: 'check_type_key=programme_looks', answer_field: 'outcome', date_field: 'happened_at', reads: 'latest' }],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'in:yes|ok', gate_outcome: 'pass' }, { id: 'q', criterion_id: 'c', answer_match: 'any', gate_outcome: 'fail' }],
    'BLD-check_type.csv': [{ id: 'cty-programme_looks-1', type_key: 'programme_looks', active: 'true', effective_from: '2026-01-01' },
      { id: 'cty-programme_looks-2', type_key: 'programme_looks', active: 'true', effective_from: '2026-11-01' },
      { id: 'cty-programme_looks-3', type_key: 'programme_looks', active: 'true', effective_from: '2027-06-01' },
      { id: 'cty-other-1', type_key: 'other', active: 'true', effective_from: '2026-01-01' }]
  });
  View.setState({ edit: 'c' });
  const v = { T, today: '2026-12-20', esc, canWrite: () => true, saveCheck: () => Promise.resolve() };
  View.open('a1'); View.setState({ edit: 'c' });
  const html = View.page(v);
  View.open('');
  assert.match(html, /data-bb-ctype="cty-programme_looks-2"/);   // the newest version that has started, not the future one
  assert.match(html, /data-bb-many="c"/);
  assert.match(html, /<select name="outcome"/);
  assert.match(html, /Yes \/ OK/);
});
