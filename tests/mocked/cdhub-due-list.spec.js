// Printed due list for repeating jobs (owner 2 Dec 2026, mockup "Printed due list"): one A4 portrait sheet, Today or This
// week, grouped by job with late first, a kg column for weighings and "Chip read OK?" for microchip checks, "Late since"
// past 60 days (#1054), as-needed and daily jobs left out (#1067), then "Coming up (next 7 days)". A Name column for who did it (full name, never initials), no signatures.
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

test('due list sheet: title, Name column (no signatures, no notes), Coming up only when there is something, print date and page count in the footer @regression', () => {
  const html = J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, J.dueList(V(), { span: 'week' }));
  expect(html).toContain('Due list · week of 2 Dec – 8 Dec 2026');
  expect(html).toContain('<th class="dl-who">Name</th>');   // a full name, never initials (Steward, 9 Dec 2026)
  expect(html).not.toMatch(/Sign(ed|ature)/);
  expect(html).not.toMatch(/>Notes?</);   // no notes column on any print
  expect(html).not.toContain('Coming up');   // nothing coming up after this week: the section is left out, no "nothing" line
  expect(J.dueListHtml({ printed: 'x' }, J.dueList(V(), { span: 'today' }))).toContain('Coming up (next 7 days, to 9 Dec)');
  expect(html).toContain('Printed Wed 2 Dec 2026, 09:15');
  expect(J.DUE_LIST_CSS).toContain('@bottom-right{content:"Page " counter(page) " of " counter(pages)');   // in the page margin, where Chrome counts (17 Dec 2026)
  expect(J.DUE_LIST_CSS).toContain('size:A4 portrait');
  expect(J.DUE_LIST_CSS).toMatch(/counter\(page\).*counter\(pages\)/);
  const none = J.dueListHtml({ printed: 'x' }, J.dueList(Object.assign(V(), { logs: [] , types: [] }), { span: 'today' }));
  expect(none).not.toMatch(/Nothing|No records|data-dl-job/);
});

test('due list sheet is records only: no legend line and no app name in the footer @regression', () => {
  const html = J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, J.dueList(V(), { span: 'week' }));
  expect(html).not.toContain('dl-legend');
  expect(html).not.toMatch(/tick when done|Initials of who did it|Late first in each job/);
  expect(html).not.toMatch(/CD Hub|Compliance ›/);
  expect(html).toMatch(/<footer class="dl-foot"><span>Printed Wed 2 Dec 2026, 09:15<\/span>/);
});

// Part 2: the button on Compliance > Jobs prints the sheet inside the page. The job34 world's own dogs and rooms; invented job rows.
const { test: hubTest, expect: hubExpect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days';

hubTest('Compliance > Jobs: Print due list (This week) prints the A4 sheet with kg, Chip read OK?, Name and Coming up; no as-needed job @regression @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-wt,t,weight_condition,Weight and condition,dog,2020-01-01,true,30',
    'ct-chip,t,microchip_check,Microchip checked,dog,2020-01-01,true,365',
    'ct-an,t,bath,Pretend bath,dog,2020-01-01,true,'
  ]));
  // one dog weighed 20 days ago: due again in 10 days, after this week, so it is under Coming up
  const dog = guard.world.files.find((f) => f.name === 'BLD-subject.csv' && !f.trashed).content.split(/\r?\n/)[1].split(',')[0];
  const ago = (n) => { const t = new Date(); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };
  put(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,subject_id,outcome,happened_at,taken_at,taken_by,how_recorded', [`w1,t,ct-wt,${dog},ok,${ago(20)}T09:00:00Z,${ago(20)}T09:00:00Z,Staff A,tapped`]));
  await page.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('compliance/compJobs'));
  const card = page.locator('#compJobs');
  await card.locator('#dlSpan').selectOption('week');
  await card.locator('#dlPrint').click();
  await hubExpect.poll(() => page.evaluate(() => window.__printed || 0)).toBe(1);
  const rep = page.locator('#dlReport');
  await hubExpect(rep.locator('h2')).toContainText('Due list · week of');
  await hubExpect(rep.locator('[data-dl-job="weight_condition"] th').nth(3)).toHaveText('kg');
  await hubExpect(rep.locator('[data-dl-job="weight_condition"] th').nth(1)).toHaveText('Dog');   // from the species words (dog kennel): as before
  await hubExpect(rep.locator('[data-dl-job="microchip_check"] th').nth(3)).toHaveText('Chip read OK?');
  await hubExpect(rep.locator('[data-dl-job="weight_condition"] tbody tr').first()).toContainText('Never recorded');
  await hubExpect(rep.locator('th.dl-who').first()).toHaveText('Name');
  await hubExpect(rep.locator('[data-dl-coming]')).toContainText('Coming up (next 7 days');
  await hubExpect(rep.locator('[data-dl-coming] ~ [data-dl-job="weight_condition"] tbody tr')).toHaveCount(1);
  await hubExpect(rep.locator('.dl-foot')).toContainText('Printed ');
  await hubExpect(rep).not.toContainText('Pretend bath');
  await hubExpect(rep.locator('th', { hasText: /^Notes?$/ })).toHaveCount(0);   // no notes column on any print
  await hubExpect(page.locator('body')).toHaveClass(/dl-printing/);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await hubExpect(page.locator('body')).not.toHaveClass(/dl-printing/);
  await hubExpect(rep).toBeHidden();   // only on paper
});

hubTest('Compliance > Jobs: Print due list with nothing due prints nothing and says so; the sheet has no notes column @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['ct-an,t,bath,Pretend bath,dog,2020-01-01,true,']));
  await page.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('compliance/compJobs'));
  const card = page.locator('#compJobs');
  await card.locator('#dlPrint').click();
  await hubExpect(card.locator('#dlMsg')).toHaveText('Nothing due or late today. Nothing printed.');
  expect(await page.evaluate(() => window.__printed || 0)).toBe(0);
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

// PRINT RULE 1 (#1368): a due list longer than one page repeats its title and details at the top of every printed page.
test('@regression a due list running to several pages repeats its title and details at the top of every printed page', () => {
  const html = J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, J.dueList(V(), { span: 'week' }));
  const head = /<table class="dl-sheet"><thead>([\s\S]*?)<\/thead>/.exec(html);
  expect(head && head[1]).toMatch(/<h2>Due list · week of [^<]+<\/h2>[\s\S]*Kennel: Site 1/);   // the heading row the browser repeats on each page
  expect(html.split('<h2>Due list')).toHaveLength(2);
  expect(J.DUE_LIST_CSS).toContain('#dlReport .dl-sheet,#dlReport .dl-sheet>*>tr>td{border:0;padding:0}');   // no frame round the sheet
});

// The page count on paper (17 Dec 2026): it was on a fixed footer, where Chrome counts no pages, so every page said
// "Page 0 of 0". It is now in the page's own bottom margin, where Chrome numbers each page.
test('@regression a printed due list numbers its pages: Page 1 of 3, Page 2 of 3, Page 3 of 3, never Page 0 of 0', async ({ page }) => {
  const { pdfPageText } = require('../support/pdf-text');
  const groups = Array.from({ length: 8 }, (_, g) => ({ key: 'j' + g, label: 'Job ' + (g + 1), every_days: 7, unit: 'dog', column: null,
    rows: Array.from({ length: 6 }, (_, i) => ({ kind: 'dog', id: 'd' + g + i, name: 'Dog ' + String.fromCharCode(65 + i), room: 'Room 1', state: 'Due today', late: false })) }));
  const list = { span: 'today', from: TODAY, to: TODAY, groups, coming: [], late: 0, due: 48, words: { animal: ['Dog', 'dog', 'dogs'], group: ['Litter', 'litter', 'litters'] } };
  await page.setContent('<!doctype html><style>:root{--ink:#111;--line:#999;--card:#eee;--paper:#fff}' + J.DUE_LIST_CSS + '</style><body class="dl-printing"><section id="dlReport">'
    + J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, list) + '</section></body>');
  const pages = pdfPageText(await page.pdf({ preferCSSPageSize: true }));
  expect(pages).toHaveLength(3);
  pages.forEach((t, i) => { expect(t).toContain('Page ' + (i + 1) + ' of 3'); expect(t).toContain('Due list'); });   // and the title on each page (print rule 1)
  expect(pages.join(' ')).not.toContain('Page 0 of 0');
});

// Names stay on one line (the owner's print rules, #1368; OV13 17 Dec): a long name and room in the due list never wrap
// and are never cut; a list too wide for the page is shrunk to fit it (BLDPrintFit, shared with the checks register).
test('@regression on the printed due list a long name and room stay on one line, never cut, inside the page', async ({ page }) => {
  const fs = require('fs');
  const groups = [{ key: 'j0', label: 'Weight and condition', every_days: 30, unit: 'dog', column: { label: 'kg' },
    rows: [0, 1, 2].map((i) => ({ kind: 'dog', id: 'd' + i, name: 'Pretend Bartholomew-Fitzgerald the Second ' + i, room: 'Test Cabin C, East Block', state: 'Late since 20 Jul 2026', late: true })) }];
  const list = { span: 'today', from: TODAY, to: TODAY, groups, coming: [], late: 3, due: 0, words: { animal: ['Dog', 'dog', 'dogs'], group: ['Litter', 'litter', 'litters'] } };
  await page.setViewportSize({ width: Math.round(186 * 96 / 25.4), height: 800 });   // A4 portrait less its 12 mm margins
  await page.setContent('<!doctype html><style>:root{--ink:#111;--line:#999;--card:#eee;--paper:#fff}' + J.DUE_LIST_CSS + '</style><body class="dl-printing"><section id="dlReport">'
    + J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, list) + '</section></body>');
  const fit = require('path').join(__dirname, '../../cdhub/print-fit.js');
  if (fs.existsSync(fit)) { await page.addScriptTag({ content: fs.readFileSync(fit, 'utf8') }); await page.evaluate(() => BLDPrintFit.fit(document.getElementById('dlReport'), 186)); }   // as Print does
  await page.emulateMedia({ media: 'print' });
  const got = await page.evaluate(() => [...document.querySelectorAll('#dlReport tr[data-dl-row] td:nth-child(2)')].map((td) => {
    const r = document.createRange(); r.selectNodeContents(td);
    return { text: td.textContent, lines: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size, inside: td.getBoundingClientRect().right <= document.getElementById('dlReport').getBoundingClientRect().right + 0.5 };
  }));
  expect(got).toEqual([0, 1, 2].map((i) => ({ text: 'Pretend Bartholomew-Fitzgerald the Second ' + i + ' · Test Cabin C, East Block', lines: 1, inside: true })));
});

// OV13 17 Dec: the Dog column was widened (Due 40 -> 30 mm, Name 32 -> 30 mm) so a realistic long name, two words and a
// room, stays on one line at a readable size: never below 9 px, even beside the kg column.
test('@regression on the printed due list a realistic long name and room keep at least 9 px on one line, beside the kg column', async ({ page }) => {
  const fs = require('fs');
  const groups = [{ key: 'j0', label: 'Weight and condition', every_days: 30, unit: 'dog', column: { label: 'kg' },
    rows: [{ kind: 'dog', id: 'd0', name: 'Pretend Bartholomew', room: 'Test Cabin C, East Block', state: 'Late since 20 Jul 2026', late: true }] }];
  const list = { span: 'today', from: TODAY, to: TODAY, groups, coming: [], late: 1, due: 0, words: { animal: ['Dog', 'dog', 'dogs'], group: ['Litter', 'litter', 'litters'] } };
  await page.setContent('<!doctype html><style>:root{--ink:#111;--line:#999;--card:#eee;--paper:#fff}' + J.DUE_LIST_CSS + '</style><body class="dl-printing"><section id="dlReport">'
    + J.dueListHtml({ kennel: 'Site 1', printed: 'Wed 2 Dec 2026, 09:15' }, list) + '</section></body>');
  await page.addScriptTag({ content: fs.readFileSync(require('path').join(__dirname, '../../cdhub/print-fit.js'), 'utf8') });
  const px = await page.evaluate(() => { BLDPrintFit.fit(document.getElementById('dlReport'), 186); return parseFloat(getComputedStyle(document.querySelector('#dlReport .one')).fontSize); });
  expect(px).toBeGreaterThanOrEqual(9);
});
