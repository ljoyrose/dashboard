// Checks register and year pack with the new record shapes (registers audit, 2 Dec 2026): a whole-site row prints one line
// per dog with its own id; a dog marked with a concern on it needs action; a part of the day prints as the part, never as an
// exact time; a record entered later from paper says the day it was entered; the year pack list names the dogs of a
// whole-site row (not "Whole site") and a concern dog's grid box shows the concern, not a tick. Invented rows only.
const fs = require('fs');
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');
const R = require('../../cdhub/checks-register.js');
const Rules = require('../../cdhub/check-rules.js');
const Y = require('../../cdhub/yearly-print.js');

const NAMES = { 'sub-test-dog-1': 'Test Dog One', 'sub-test-dog-2': 'Test Dog Two', 'sub-test-dog-3': 'Test Dog Three' };
const SESSION = { id: 'cl-s', check_type_id: 'ct-feed', outcome: 'recorded', happened_at: '2026-02-03T07:00:00Z', taken_at: '2026-02-05T18:00:00Z', taken_by: 'Sample Staff A', how_recorded: 'paper', time_given: 'part:early_am', covered_ids: 'sub-test-dog-1|sub-test-dog-2', exceptions: 'sub-test-dog-3:concern:limping' };

test('register: a whole-site row is one line per dog with its own id; a concern dog needs action @regression', () => {
  global.BLDCheckRules = Rules;
  const lines = R.build([SESSION], { month: '2026-02', types: [{ id: 'ct-feed', label: 'Feeding' }], dogName: (id) => NAMES[id] });
  expect(lines.map((l) => l.id)).toEqual(['cl-s#sub-test-dog-1', 'cl-s#sub-test-dog-2', 'cl-s#sub-test-dog-3']);
  const three = lines[2];
  expect([three.subject, three.result, three.needsAction]).toEqual(['Test Dog Three', 'concern', true]);
  expect(R.cell(three, 'action')).toBe('At the time: limping');
  expect(lines[0].needsAction).toBe(false);
});

test('register: a part of the day prints as the part, and a paper record says the day it was entered @regression', () => {
  global.BLDCheckRules = Rules;
  const lines = R.build([SESSION], { month: '2026-02', types: [], dogName: (id) => NAMES[id], partLabel: (c) => (c === 'early_am' ? 'Early morning' : '') });
  expect(R.cell(lines[0], 'time')).toBe('Early morning (part of day)');
  expect(R.cell(lines[0], 'how')).toBe('entered later from paper on 5 Feb 2026');
  const plain = R.build([SESSION], { month: '2026-02', types: [], dogName: (id) => NAMES[id] });
  expect(R.cell(plain[0], 'time')).toBe('early am (part of day)');   // no label row: the code in words, never 07:00
  expect(R.gaps(plain).time || 0).toBe(0);
});

test('year pack: a whole-site row names its dogs in the list and a concern dog shows the concern in the grid @regression', () => {
  const types = [
    { id: 'ct-h', type_key: 'health_check_all', label: 'Health check', target: 'none', site_scope: 'per_dog', every_days: '1', effective_from: '2026-01-01' },
    { id: 'ct-p', type_key: 'parasites', label: 'Parasites', target: 'dog', every_days: '90', effective_from: '2026-01-01' }
  ];
  const dogs = Object.keys(NAMES).map((id) => ({ id, name: NAMES[id], dob: '2024-01-01', area_id: 'a1', onSite: true }));
  const row = (type) => Object.assign({}, SESSION, { check_type_id: type, outcome: 'ok', how_recorded: 'site_tap', time_given: '' });
  const ctx = (logs) => ({ today: '2026-03-15', kennel: 'K', printed: 'x', types, logs, dogs, areas: [{ id: 'a1', name: 'Cabin A', onSite: true }], tables: {}, dogName: (id) => NAMES[id] || '', areaName: () => 'Cabin A' });
  const c1 = ctx([row('ct-h')]);
  const g = Y.gridMonth(Y.catalogue(c1).find((s) => s.id === 'check:health_check_all'), '2026-02', c1);
  expect(g.marks['sub-test-dog-1']['2026-02-03']).toBe('tick');
  expect(g.marks['sub-test-dog-3']['2026-02-03']).toBe('concern');
  const c2 = ctx([row('ct-p')]);
  const list = Y.build({ period: 'month', year: 2026, month: 1, ids: ['check:parasites'], today: '2026-03-15' }, c2);
  expect(list.html).toContain('Test Dog One, Test Dog Two');
  expect(list.html).not.toContain('Whole site');
});

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

test('Compliance checks register: a whole-site paper row by part of day prints a line per dog with the part and the day entered @regression @live', async ({ page, guard }) => {
  setFile(guard.world, 'BLD-check_type.csv', 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days\nct-feed,ten-test,feed,Feeding,dog,true,2026-01-01,invented,1\n');
  setFile(guard.world, 'BLD-check_log.csv', [
    'id,tenant_id,check_type_id,outcome,happened_at,taken_at,taken_by,how_recorded,time_given,covered_ids,exceptions',
    'cl-s,ten-test,ct-feed,recorded,2026-02-03T07:00:00Z,2026-02-05T18:00:00Z,Sample Staff A,paper,part:early_am,sub-test-dog-1,sub-test-dog-2:concern:limping'
  ].join('\n') + '\n');
  await page.goto('cdhub/');
  await signIn(page);
  await tabClick(page, '#nav button[data-go="compliance"]');
  const card = page.locator('#compChecksReg');
  await card.locator('#ckrMonth').selectOption('2026-02');
  await card.locator('#ckrShow').click();
  await expect(card.locator('[data-ckr-lines] li')).toHaveCount(2);
  await expect(card.locator('[data-ckr-line="cl-s#sub-test-dog-2"]')).toContainText('concern');
  await expect(card.locator('[data-ckr-lines] li').first()).toContainText('early am');
  const [dl] = await Promise.all([page.waitForEvent('download'), card.locator('#ckrCsv').click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain('2026-02-03,early am (part of day),Feeding,Test Dog One,recorded');
  expect(csv).toContain('At the time: limping');
  expect(csv).toContain('entered later from paper on 5 Feb 2026');
  expect(csv).not.toContain('07:00');
});
