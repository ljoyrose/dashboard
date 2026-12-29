'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../records/due.js');

const TODAY = '2026-12-29';
const v = (product, given_on, diseases_covered, next_due_on_card, more) => Object.assign({ product, given_on, diseases_covered, next_due_on_card }, more);
const nn = (product, given_on, next_due_on_card, more) => v(product, given_on, '', next_due_on_card, Object.assign({ event_kind: 'next_dose_not_needed' }, more));
const CASES = [
  ['1 P overdue, Q due later',[v('P','2025-01-01','a','2026-01-01'),v('Q','2026-06-01','b','2027-06-01')],'a:overdue b:ok'],
  ['2 renewed, new date',[v('P','2025-01-01','a','2026-01-01'),v('P','2026-01-02','a','2027-01-02')],'a:ok'],
  ['3 renewed, no date',[v('P','2025-01-01','a','2026-01-01'),v('P','2026-01-02','a','')],'a:no_date'],
  ['4 dose covers a+b, only b renewed',[v('P','2025-01-01','a;b','2026-01-01'),v('Q','2026-01-02','b','2027-01-02')],'a:overdue b:ok'],
  ['5 not needed, names the due date',[v('P','2025-01-15','a','2026-01-15'),nn('P','2025-06-01','2026-01-15')],'a:not_needed'],
  ['6 not needed, no date named',[v('P','2025-01-15','a','2026-01-15'),nn('P','2025-06-01','')],'a:not_needed'],
  ['7 not needed names another date',[v('P','2025-01-15','a','2026-01-15'),nn('P','2025-06-01','2025-09-01')],'a:overdue'],
  ['8 not needed is for another product',[v('P','2025-01-15','a','2026-01-15'),nn('Q','2025-06-01','')],'a:overdue'],
  ['9 dose given after not needed',[v('P','2024-01-15','a','2025-01-15'),nn('P','2024-06-01',''),v('P','2025-02-01','a','2026-02-01')],'a:overdue'],
  ['10 not needed, then archived (Undo)',[v('P','2025-01-15','a','2026-01-15'),nn('P','2025-06-01','',{voided_on:'2025-06-02'})],'a:overdue'],
  ['11 newest dose voided',[v('P','2025-01-01','a','2026-01-01'),v('P','2026-01-02','a','2027-01-02',{voided_on:'2026-01-03'})],'a:overdue'],
  ['12 same day, one has no date',[v('P','2026-01-02','a','2027-01-02'),v('Q','2026-01-02','a','')],'a:ok'],
  ['13 same day, two dates: earlier wins',[v('P','2025-06-01','a','2026-06-01'),v('Q','2025-06-01','a','2027-06-01')],'a:overdue'],
  ['14 same day, different diseases',[v('P','2025-06-01','a','2026-06-01'),v('Q','2025-06-01','b','2027-06-01')],'a:overdue b:ok'],
  ['15 covers blank, overdue',[v('P','2025-01-01','','2026-01-01')],'product:p:overdue'],
  ['16 covers blank, later dose says covers',[v('P','2025-01-01','','2026-01-01'),v('P','2026-01-02','a','2027-01-02')],'a:ok'],
  ['17 due today',[v('P','2025-12-29','a','2026-12-29')],'a:ok'],
  ['18 two codes for one disease',[v('P','2025-01-01','x1','2026-01-01'),v('P2','2026-01-02','x2','2027-01-02')],'x1:ok',{sameDisease:{x2:'x1'}}],
  ['19 bad due date text',[v('P','2026-01-02','a','soon')],'a:no_date'],
  ['20 only a not-needed row',[nn('P','2025-06-01','2026-01-15')],''],
  ['21 no doses',[],''],
  ['22 JOB 365 days, no card date',[v('P','2025-01-01','a','')],'a:overdue',{everyDays:365}],
  ['23 JOB 365 days, card date wins',[v('P','2026-06-01','a','2026-12-01')],'a:overdue',{everyDays:365}],
  ['24 row order reversed (as case 4)',[v('Q','2026-01-02','b','2027-01-02'),v('P','2025-01-01','a;b','2026-01-01')],'a:overdue b:ok'],
  ['25 due date is month text, not a date',[v('P','2026-01-02','a','Jan 2027')],'a:no_date'],
  ['26 month text on an old dose, newest is overdue',[v('P','2024-01-01','a','Jan 2027'),v('P','2025-01-02','a','2026-01-02')],'a:overdue'],
  ['27 kennel cough written two ways, renewed',[v('KC','2025-01-01','bordetella','2026-01-01'),v('KC2','2026-01-02','bordetella_kennel_cough','2027-01-02')],'bordetella:ok',{sameDisease:{bordetella_kennel_cough:'bordetella'}}],
  ['28 kennel cough two ways, newest has no date',[v('KC','2025-01-01','bordetella_kennel_cough','2026-01-01'),v('KC2','2026-01-02','bordetella','')],'bordetella:no_date',{sameDisease:{bordetella_kennel_cough:'bordetella'}}],
  ['29 no disease listed, no date',[v('P','2025-01-01','','')],'product:p:no_date'],
  ['30 no disease listed; a different product later',[v('P','2025-01-01','','2026-01-01'),v('Q','2026-01-02','a','2027-01-02')],'a:ok product:p:overdue']
];

CASES.forEach(([name, rows, want, opt]) => test('vaccine states: ' + name, () => {
  const before = JSON.stringify(rows);
  assert.equal(D.vaccineStates(rows, TODAY, opt).map((s) => s.disease + ':' + s.state).join(' '), want);
  assert.equal(JSON.stringify(rows), before);
}));

const TYPE = { id: 'cty-v', type_key: 'vaccination', label: 'Vaccination', target: 'dog', every_days: '365', active: 'true', effective_from: '2024-01-01' };
const of = (id, rows) => rows.map((r) => Object.assign({ subject_id: id }, r));
const tick = (date, more) => Object.assign({ id: 'l-' + date, check_type_id: 'cty-v', subject_id: 'd1', area_id: '', outcome: 'ok', happened_at: date + 'T10:00:00Z', taken_at: date + 'T10:00:00Z' }, more);
const job = (rows, logs, type, target, opts) => D.forTarget([Object.assign({}, TYPE, type)], logs || [], target || { subject_id: 'd1' }, TODAY, null, Object.assign({ records: { vaccination: rows } }, opts))[0];

test('vaccination job: a later dose of a different vaccine does not hide the overdue one', () => {
  const j = job(of('d1', [v('P', '2025-01-01', 'a', ''), v('Q', '2026-06-01', 'b', '')]));
  assert.deepEqual([j.status, j.next_due, j.days_late, j.last_done], ['late', '2026-01-01', 362, '2026-06-01']);
});

test('vaccination job: the date on the card wins over the job interval', () => {
  const j = job(of('d1', [v('P', '2026-06-01', 'a', '2026-12-01')]));
  assert.deepEqual([j.status, j.next_due, j.last_done], ['late', '2026-12-01', '2026-06-01']);
  assert.equal(job(of('d1', [v('P', '2025-06-01', 'a', '2027-06-01')])).status, 'ok');
  assert.equal(job(of('d1', [v('P', '2025-12-29', 'a', '2026-12-29')])).status, 'today');
});

test('vaccination job: a not needed row is never the last dose, and only cancels its own vaccine', () => {
  const all = job(of('d1', [v('P', '2025-01-15', 'a', '2026-01-15'), nn('P', '2025-06-01', '')]));
  assert.deepEqual([all.status, !!all.nn, all.next_due, all.last_done, all.days_late, all.never], ['ok', true, '', '2025-01-15', 0, false]);
  const some = job(of('d1', [v('P', '2025-01-15', 'a', '2026-01-15'), nn('P', '2025-06-01', ''), v('Q', '2025-02-01', 'b', '2026-02-01')]));
  assert.deepEqual([some.status, !!some.nn, some.next_due], ['late', false, '2026-02-01']);
  assert.equal(job(of('d1', [nn('P', '2026-06-01', '')])).last_done, '');
});

test('vaccination job: a tick still counts as before, and clears only what was given before it', () => {
  const rows = of('d1', [v('P', '2025-01-01', 'a', '2026-01-01')]);
  const j = job(rows, [tick('2026-06-01')]);
  assert.deepEqual([j.status, j.next_due, j.last_done], ['ok', '2027-06-01', '2026-06-01']);
  const later = job(rows.concat(of('d1', [v('Q', '2026-07-01', 'b', '2026-12-01')])), [tick('2026-06-01')]);
  assert.deepEqual([later.status, later.next_due, later.last_done], ['late', '2026-12-01', '2026-07-01']);
});

test('vaccination job: with no interval it stays as needed', () => {
  assert.equal(job(of('d1', [v('P', '2025-01-01', 'a', '2026-01-01')]), [], { every_days: '' }).status, 'as_needed');
});

test('vaccination job: two codes for one disease count as one when the list is passed in', () => {
  const rows = of('d1', [v('P', '2025-01-01', 'x2', '2026-01-01'), v('P2', '2026-01-02', 'x1', '2027-01-02')]);
  assert.equal(job(rows).status, 'late');
  assert.equal(job(rows, [], {}, null, { sameDisease: { x2: 'x1' } }).status, 'ok');
});

test('a whole-site vaccination job is due when the first animal is due', () => {
  const type = { target: 'none', site_scope: 'per_dog' }, target = { dogs: [{ id: 'd1' }, { id: 'd2' }] };
  const late = job(of('d1', [v('P', '2025-01-01', 'a', '2026-01-01'), v('Q', '2026-06-01', 'b', '')]).concat(of('d2', [v('P', '2026-06-01', 'a', '')])), [], type, target);
  assert.deepEqual([late.status, late.next_due], ['late', '2026-01-01']);
  const none = job(of('d1', [v('P', '2025-01-15', 'a', '2026-01-15'), nn('P', '2025-06-01', '')]).concat(of('d2', [v('P', '2026-06-01', 'a', '')])), [], type, target);
  assert.deepEqual([none.status, none.next_due, !!none.nn], ['ok', '2027-06-01', false]);
});

test('the hub and the save folder keep the same copy of due.js', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');
  assert.equal(read('cdhub/staff/lib/due.js'), read('cdhub-write/records/due.js'));
});

test('a job whose vaccines are all not needed says so on the due list', () => {
  const G = require('../../cdhub/due-groups.js');
  assert.equal(G.words({ status: 'ok', nn: 1, next_due: '' }, TODAY), 'not needed');
  assert.equal(G.words({ status: 'ok', next_due: '' }, TODAY), '');
});
