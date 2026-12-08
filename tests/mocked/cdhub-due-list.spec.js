// Printed due list for repeating jobs (owner 2 Dec 2026, mockup "Printed due list"): one A4 portrait sheet, Today or This
// week, grouped by job with late first, a kg column for weighings and "Chip read OK?" for microchip checks, "Late since"
// past 60 days (#1054), as-needed and daily jobs left out (#1067), then "Coming up (next 7 days)". Initials, no signatures.
// Invented dogs, rooms and rows only.
const { test, expect } = require('../support/test');
const J = require('../../cdhub/staff/print/due-list.js');   // loaded on demand by the hub (8 Dec 2026)

const TODAY = '2026-12-02';
const d = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const TYPES = [
  { id: 'ct-p', type_key: 'round.presence', label: 'Present', target: 'dog', effective_from: '2020-01-01', active: 'true', every_days: '1' },
  { id: 'ct-wt', type_key: 'weight_condition', label: 'Weight and condition', target: 'dog', effective_from: '2020-01-01', active: 'true', every_days: '30' },
  { id: 'ct-chip', type_key: 'microchip_check', label: 'Microchip checked', target: 'dog', effective_from: '2020-01-01', active: 'true', every_days: '365' },
  { id: 'ct-dc', type_key: 'deep_clean', label: 'Deep clean', target: 'area', effective_from: '2020-01-01', active: 'true', every_days: '7' },
  { id: 'ct-an', type_key: 'bath', label: 'Bath', target: 'dog', effective_from: '2020-01-01', active: 'true', every_days: '' }
];
const log = (id, t, dog, area, day) => ({ id, check_type_id: t, subject_id: dog || '', area_id: area || '', outcome: 'ok', happened_at: day + 'T09:00:00Z', taken_at: day + 'T09:00:00Z' });
const LOGS = [log('w1', 'ct-wt', 'dA', '', d(-40)), log('w2', 'ct-wt', 'dB', '', d(-27)), log('c1', 'ct-chip', 'dA', '', d(-500)), log('c2', 'ct-chip', 'dB', '', d(-100)),
  log('k1', 'ct-dc', '', 'r1', d(-10)), log('k2', 'ct-dc', '', 'r2', d(-3)), log('a1', 'ct-an', 'dA', '', d(-5)), log('p1', 'ct-p', 'dA', '', d(-1))];
const V = () => ({ today: TODAY, types: TYPES, logs: LOGS, visits: [], rules: [], settings: [], links: [], litters: [],
  dogs: [{ id: 'dA', name: 'Dog A', area_id: 'r1', dob: '2020-01-01' }, { id: 'dB', name: 'Dog B', area_id: 'r2', dob: '2020-01-01' }],
  areas: [{ id: 'r1', code: 'Room 1' }, { id: 'r2', code: 'Room 2' }] });

test('due list Today: late and due repeating jobs grouped by job, late first; daily and as-needed jobs left out @regression', () => {
  const x = J.dueList(V(), { span: 'today' });
  expect(x.groups.map((g) => g.label)).toEqual(['Deep clean', 'Microchip checked', 'Weight and condition']);
  expect(x.groups.flatMap((g) => g.rows.map((r) => r.state))).toEqual(['Late by 3 days', 'Late since 20 Jul 2026', 'Late by 10 days']);
  expect(x.groups.find((g) => g.key === 'weight_condition').column.label).toBe('kg');
  expect(x.groups.find((g) => g.key === 'microchip_check').column.label).toBe('Chip read OK?');
  expect(x.groups.find((g) => g.key === 'deep_clean').column).toBe(null);   // no notes on any print (owner, 2 Dec 2026)
  expect(JSON.stringify(x)).not.toMatch(/Bath|Present/);
  expect(x.coming.map((g) => g.label + ':' + g.rows.map((r) => r.name + ' ' + r.state).join(','))).toEqual(['Deep clean:Room 2 Due 6 Dec', 'Weight and condition:Dog B Due 5 Dec']);
});

test('due list This week takes in jobs due in the next 7 days, still late first in each job @regression', () => {
  const x = J.dueList(V(), { span: 'week' });
  const dc = x.groups.find((g) => g.key === 'deep_clean');
  expect(dc.rows.map((r) => r.name + ' ' + r.state)).toEqual(['Room 1 Late by 3 days', 'Room 2 Due 6 Dec']);
  expect(x.groups.find((g) => g.key === 'weight_condition').rows.map((r) => r.name + ' · ' + r.room)).toEqual(['Dog A · Room 1', 'Dog B · Room 2']);
  expect([x.late, x.due]).toEqual([3, 2]);
});

test('due list sheet: title, Initials column (no signatures, no notes), Coming up only when there is something, print date and page count in the footer @regression', () => {
  const html = J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, J.dueList(V(), { span: 'week' }));
  expect(html).toContain('Due list · week of 2 Dec – 8 Dec 2026');
  expect(html).toContain('<th class="dl-who">Initials</th>');
  expect(html).not.toMatch(/Sign(ed|ature)/);
  expect(html).not.toMatch(/>Notes?</);   // no notes column on any print
  expect(html).not.toContain('Coming up');   // nothing coming up after this week: the section is left out, no "nothing" line
  expect(J.dueListHtml({ printed: 'x' }, J.dueList(V(), { span: 'today' }))).toContain('Coming up (next 7 days, to 9 Dec)');
  expect(html).toContain('Printed Wed 2 Dec 2026, 09:15');
  expect(html).toContain('class="dl-pages"');
  expect(J.DUE_LIST_CSS).toContain('size:A4 portrait');
  expect(J.DUE_LIST_CSS).toMatch(/counter\(page\).*counter\(pages\)/);
  const none = J.dueListHtml({ printed: 'x' }, J.dueList(Object.assign(V(), { logs: [] , types: [] }), { span: 'today' }));
  expect(none).not.toMatch(/Nothing|No records|data-dl-job/);
});

// 8 Dec 2026: the unit words come from the hub's species words, not typed in. For a dog kennel the sheet reads exactly as before.
test('due list units use the species words: for dogs the sheet still says Dog, dogs and Dog or room; with none it uses plain words @regression', () => {
  const DOG = { animal: ['Dog', 'dog', 'dogs'], group: ['Litter', 'litter', 'litters'] };
  const types = TYPES.concat([{ id: 'ct-e', type_key: 'either_check', label: 'Either check', target: 'either', effective_from: '2020-01-01', active: 'true', every_days: '7' }]);
  const html = J.dueListHtml({ printed: 'x' }, J.dueList(Object.assign(V(), { types }), { span: 'week', words: DOG }));
  expect(html).toContain('<th>Dog</th>');
  expect(html).toMatch(/every 30 days · 2 dogs</);
  expect(html).toContain('<th>Dog or room</th>');
  expect(html).toMatch(/every 7 days · \d+ dogs or rooms</);
  expect(html).toContain('<th>Room</th>');
  const plain = J.dueListHtml({ printed: 'x' }, J.dueList(V(), { span: 'week' }));
  expect(plain).toContain('<th>Animal</th>');
  expect(plain).not.toMatch(/<th>Dog|\d+ dogs?</);   // headers and counts (the printed words), not the data-dl-row ids
});
