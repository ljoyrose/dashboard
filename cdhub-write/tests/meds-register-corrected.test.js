'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../cdhub/meds-register.js');

const TYPES = [{ id: 'm', type_key: 'medicine', label: 'Medicine given' }, { id: 'p', type_key: 'flea_tick', label: 'Flea treatment' }];
const job = (id, day, more) => Object.assign({ id, check_type_id: 'm', subject_id: 'a', item: 'Pretend Tablet', amount: '1', outcome: 'ok', happened_at: day + 'T09:00:00Z', taken_at: day + 'T09:00:00Z', taken_by: 'Pretend Person', how_recorded: 'tapped' }, more);
const dose = (id, day, more) => Object.assign({ id, subject_id: 'a', given_on: day, product: 'Pretend Tablet', dose_volume: '1', given_by: 'Pretend Person' }, more);
const HEAD = (month) => ({ month, kennel: 'Pretend Kennel', printed: '' });
const lines = (jobs, doses, month) => R.build(R.combine(doses || [], jobs, TYPES, '2026-04-01'), { month: month || '2026-02', dog: () => ({ name: 'Animal A', chip: '9' }) });
const paper = (l, month) => {
  const html = R.toHtml(HEAD(month || '2026-02'), l), body = html.split('<tbody>')[1] || '';
  return { days: [...body.matchAll(/<tr><td>([^<]*)</g)].map((m) => m[1]), entries: Number((/Entries:<\/b> (\d+)/.exec(html) || [0, 0])[1]), html };
};

test('medicines register: a job record whose date was corrected prints once, on the corrected date, and the heading agrees @regression', () => {
  for (const rows of [[job('j1', '2026-02-03'), job('j2', '2026-02-05', { corrects_id: 'j1' })], [job('j2', '2026-02-05', { corrects_id: 'j1' }), job('j1', '2026-02-03')]]) {
    const l = lines(rows), p = paper(l);
    assert.deepEqual(p.days, ['5 Feb 2026']);
    assert.equal(p.entries, 1);
    const file = R.toCsv(HEAD('2026-02'), l);
    assert.match(file, /2026-02-03.*Corrected by a later record/);
    assert.match(file, /2026-02-05.*Corrects the record of/);
  }
});

test('medicines register: corrected twice prints only the last; corrected into another month leaves this one', () => {
  assert.deepEqual(paper(lines([job('j1', '2026-02-03'), job('j2', '2026-02-05', { corrects_id: 'j1' }), job('j3', '2026-02-07', { corrects_id: 'j2' })])).days, ['7 Feb 2026']);
  const moved = [job('j0', '2026-02-01'), job('j1', '2026-02-03'), job('j2', '2026-03-03', { corrects_id: 'j1' })];
  assert.deepEqual(paper(lines(moved)).days, ['1 Feb 2026']);
  assert.deepEqual(paper(lines(moved, [], '2026-03'), '2026-03').days, ['3 Mar 2026']);
  assert.doesNotMatch(R.toYearHtml({ year: '2026', kennel: '', printed: '' }, [{ month: '2026-02', lines: lines(moved.slice(1)) }, { month: '2026-03', lines: lines(moved, [], '2026-03') }]), /February/);
});

test('medicines register: the same day and medicine shows the correction, not the first amount', () => {
  const l = lines([job('j1', '2026-02-03', { amount: '1' }), job('j2', '2026-02-03', { amount: '2', corrects_id: 'j1' })]);
  assert.deepEqual(R.printed(l).map((x) => x.dose), ['2']);
  assert.equal(paper(l).entries, 1);
});

test('medicines register: a correction that is on the register through a dose row, or says it was not given, takes the old line off', () => {
  const copied = lines([job('clg-20260203-090000-aa1', '2026-02-03'), job('clg-20260205-090000-aa2', '2026-02-05', { corrects_id: 'clg-20260203-090000-aa1' })], [dose('d1', '2026-02-05', { note: 'from clg-20260205-090000-aa2' })]);
  assert.deepEqual(paper(copied).days, ['5 Feb 2026']);
  const flea = (id, day, more) => job(id, day, Object.assign({ check_type_id: 'p' }, more));
  assert.deepEqual(paper(lines([flea('j1', '2026-02-03'), flea('j2', '2026-02-03', { corrects_id: 'j1', outcome: 'not_done' })])).days, []);
});

test('medicines register: an old line stays when its correction is nowhere on the register', () => {
  const ended = [job('j1', '2026-02-03'), job('j2', '2026-02-05', { corrects_id: 'j1', to_date: '2026-02-06', end_reason: 'pretend' })];
  assert.deepEqual(paper(lines(ended)).days, ['3 Feb 2026']);
  assert.deepEqual(paper(lines([job('j1', '2026-02-03'), job('j2', '', { corrects_id: 'j1', happened_at: '', taken_at: '' })])).days, ['3 Feb 2026']);
  assert.equal(paper(lines([job('j1', '2026-02-03', { corrects_id: 'j2' }), job('j2', '2026-02-05', { corrects_id: 'j1' })])).days.length, 2);
});

test('medicines register: every line left out names the record that carries the dose, in either row order', () => {
  const jobs = [
    job('clg-20260203-090000-aa1', '2026-02-03'), job('clg-20260205-090000-aa2', '2026-02-05', { corrects_id: 'clg-20260203-090000-aa1' }), job('clg-20260206-090000-aa3', '2026-02-06', { corrects_id: 'clg-20260205-090000-aa2', amount: '3' }),
    job('b1', '2026-02-10'), job('b2', '2026-02-10', { corrects_id: 'b1', amount: '4' }),
    job('v1', '2026-02-12'), job('v2', '2026-02-12', { corrects_id: 'v1', outcome: 'void' }),
    job('w1', '2026-02-14'), job('w2', '2026-02-14', { corrects_id: 'w1', subject_id: 'b' }),
    job('s1', '2026-02-16', { amount: '5' }), job('s2', '2026-02-16', { amount: '6' })
  ];
  for (const rows of [jobs, jobs.slice().reverse()]) {
    const l = lines(rows, [dose('d1', '2026-02-06', { note: 'from clg-20260206-090000-aa3', dose_volume: '3' })]), on = R.printed(l);
    assert.deepEqual(paper(l).days, ['6 Feb 2026', '10 Feb 2026', '14 Feb 2026', '16 Feb 2026']);
    assert.equal(on.find((x) => x.date === '2026-02-10').dose, '4');
    assert.deepEqual(on.filter((x) => x.date === '2026-02-14').map((x) => x.sid), ['b']);
    const carried = (id) => id === 'v2' || on.some((x) => x.id === id) || (id === 'clg-20260206-090000-aa3' && on.some((x) => x.id === 'd1'));
    const out = l.filter((x) => x.replaced);
    assert.ok(out.length >= 3);
    assert.deepEqual(out.filter((x) => !carried(x.replaced)).map((x) => x.id), []);
  }
  assert.deepEqual(lines(jobs.slice(-2)).map((x) => x.dose), ['5']);
});

const Y = require('../../cdhub/yearly-print.js');
const cells = (l) => { const b = R.toHtml(HEAD('2026-02'), l).split('<tbody>')[1] || ''; return b.split('</tr>').slice(0, -1).map((tr) => { const c = [...tr.matchAll(/<td>([^<]*)</g)].map((m) => m[1]); return c[0] + ': ' + c[7]; }); };

test('medicines register: not done never prints or counts, for any medicine job, and stays in the file with its words', () => {
  for (const type of ['m', 'p']) {
    const alone = [job('n1', '2026-02-03', { outcome: 'not_done', note: 'spat it out', check_type_id: type })];
    assert.deepEqual(cells(lines(alone)), []);
    assert.deepEqual(R.counts(R.combine([], alone, TYPES, '2026-04-01')), {});
    assert.match(R.toCsv(HEAD('2026-02'), lines(alone)), /2026-02-03.*Job marked not done\. spat it out/);
  }
  const wrong = [job('a1', '2026-02-03'), job('a2', '2026-02-03', { outcome: 'not_done', corrects_id: 'a1' })], right = [job('a1', '2026-02-03', { outcome: 'not_done' }), job('a2', '2026-02-03', { corrects_id: 'a1' })];
  const both = [job('a1', '2026-02-03', { outcome: 'not_done' }), job('b1', '2026-02-03')];
  for (const flip of [(x) => x, (x) => x.slice().reverse()]) {
    assert.deepEqual(cells(lines(flip(wrong))), []);
    assert.deepEqual(cells(lines(flip(right))), ['3 Feb 2026: 1']);
    assert.deepEqual(cells(lines(flip(both))), ['3 Feb 2026: 1']);
    assert.equal(lines(flip(wrong)).length, 2);
  }
});

test('medicines register: part done and concern print their word beside the amount and are counted; the file keeps the amount alone', () => {
  const l = lines([job('a', '2026-02-03', { outcome: 'part_done' }), job('b', '2026-02-04', { outcome: 'concern' }), job('c', '2026-02-05', { outcome: 'part_done', amount: '' }), job('d', '2026-02-06', { outcome: 'recorded' })]);
  assert.deepEqual(cells(l), ['3 Feb 2026: 1, part done', '4 Feb 2026: 1, concern', '5 Feb 2026: part done', '6 Feb 2026: 1']);
  assert.equal(paper(l).entries, 4);
  assert.doesNotMatch(R.toCsv(HEAD('2026-02'), l), /1, part done/);
});

test('medicines register: the file keeps every line, the old one of the same day too, with its words', () => {
  const l = lines([job('j1', '2026-02-03', { amount: '1' }), job('j2', '2026-02-03', { amount: '2', corrects_id: 'j1' })]), file = R.toCsv(HEAD('2026-02'), l).split('\r\n').filter((x) => /^2026/.test(x));
  assert.equal(file.length, 2);
  assert.equal(file.filter((x) => /Corrected by a later record/.test(x)).length, 1);
  assert.deepEqual(cells(l), ['3 Feb 2026: 2']);
});

test('yearly print and month numbers: the medicines pages and counts follow the register, and the file keeps every line', () => {
  const jobs = [job('j1', '2026-02-03'), job('j2', '2026-02-05', { corrects_id: 'j1' }), job('n1', '2026-02-07', { outcome: 'not_done' }), job('q1', '2026-02-09', { outcome: 'part_done' })];
  const rows = R.combine([], jobs, TYPES, '2026-04-01');
  const c = { today: '2026-03-15', types: TYPES, logs: jobs, dogs: [], areas: [], tables: {}, dogName: () => 'Animal A', areaName: () => '', meds: (m) => { const l = R.build(rows, { month: m, dog: () => ({ name: 'Animal A' }) }); return { columns: R.COLUMNS, lines: R.printed(l), all: l, cell: R.paperCell }; } };
  const ch = { ids: ['medicines'], period: 'month', year: 2026, month: 1, today: '2026-03-15' };
  const html = Y.build(ch, c).html;
  assert.equal((html.match(/Pretend Tablet/g) || []).length, 2);
  assert.match(html, /1, part done/);
  assert.match(html, /Entries <b>2<\/b>/);
  assert.equal(Y.entryCounts(c, ch).medicines, 2);
  assert.deepEqual(R.counts(rows), { '2026-02': 2 });
  assert.equal((Y.toCsv(ch, c).match(/Pretend Tablet/g) || []).length, 4);
});

test('medicines register: a part dose neither hides a full dose of the same day nor is hidden by one', () => {
  const part = (id) => job(id, '2026-02-03', { outcome: 'part_done' }), full = (id) => job(id, '2026-02-03');
  for (const flip of [(x) => x, (x) => x.slice().reverse()]) {
    const both = (rows, doses) => cells(lines(flip(rows), doses)).sort();
    assert.deepEqual(both([part('a'), full('b')]), ['3 Feb 2026: 1', '3 Feb 2026: 1, part done']);
    assert.deepEqual(both([full('a'), part('b')]), ['3 Feb 2026: 1', '3 Feb 2026: 1, part done']);
    assert.deepEqual(both([part('a')], [dose('d1', '2026-02-03')]), ['3 Feb 2026: 1', '3 Feb 2026: 1, part done']);
    assert.deepEqual(both([part('a'), part('b')]), ['3 Feb 2026: 1, part done', '3 Feb 2026: 1, part done']);
  }
});
