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
  assert.deepEqual(l.map((x) => x.dose), ['2']);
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
