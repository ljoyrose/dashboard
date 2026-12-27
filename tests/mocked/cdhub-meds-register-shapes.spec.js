// Medicines register with the dog card's new record shapes (registers audit, 2 Dec 2026): Amend and Remove rows, course
// doses (planned slot, given / late / not given), batch use-by and prescriber. A replaced or removed dose never prints as
// given; an amended dose keeps who gave it and says why; a course dose prints its time; a late one says so.
// Invented rows only; nothing is posted.
const fs = require('fs');
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');
const { tabClick, compOpen } = require('../support/tabs');
const R = require('../../cdhub/meds-register.js');

const HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,prescriber,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';
const ROWS = [
  'd1,t,sub-test-dog-1,2026-11-20,Pretend tablet,1 tablet,Oral,PT1,2027-01-31,Staff A,Vet Practice 1,,,,,crs1,2026-11-20T08:00,given,',
  'd2,t,sub-test-dog-1,2026-11-20,Pretend tablet,1 tablet,Oral,PT1,2027-01-31,Staff B,,Given at 19:40,,,,crs1,2026-11-20T18:00,late,',
  'd3,t,sub-test-dog-1,2026-11-21,Pretend tablet,1 tablet,Oral,PT1,2027-01-31,Staff A,,,,,,crs1,2026-11-21T08:00,not_given,Dog refused',
  'd4,t,sub-test-dog-1,2026-11-21,Pretend tablet,1 tablet,Oral,PT1,2027-01-31,Staff A,,,,,,crs1,2026-11-21T18:00,given,',
  'd5,t,sub-test-dog-1,2026-11-21,Pretend tablet,2 tablets,Oral,PT1,2027-01-31,Owner B,,,,d4,wrong dose typed,,,,',   // Amend of d4 from the old form (no slot sent)
  'd6,t,sub-test-dog-1,2026-11-22,Pretend drops,1 drop,Topical,,,Staff A,,,,,,,,,',
  'd7,t,sub-test-dog-1,2026-11-22,Pretend drops,1 drop,Topical,,,Owner B,,,Entered twice,d6,,,,,'                  // Remove of d6
];
const rows = () => { const h = HEAD.split(','); return ROWS.map((l) => { const v = l.split(','); return Object.fromEntries(h.map((k, i) => [k, v[i] || ''])); }); };
const dog = (sid) => (sid === 'sub-test-dog-1' ? { name: 'Test Dog One', chip: '900000000000001' } : null);

test('register: removed and replaced doses never print; a not-given course dose does not print as given @regression', () => {
  const lines = R.build(R.combine(rows(), [], [], '2026-12-01'), { month: '2026-11', dog });
  expect(lines.map((l) => l.id)).toEqual(['d1', 'd2', 'd5']);   // d3 not given, d4 replaced by d5, d6 removed by d7
  expect(lines.some((l) => l.product === 'Pretend drops')).toBe(false);
});

test('register: course doses print their time, a late dose says so with the time given, an Amend keeps who gave it and says why @regression', () => {
  const lines = R.build(R.combine(rows(), [], [], '2026-12-01'), { month: '2026-11', dog });
  const by = Object.fromEntries(lines.map((l) => [l.id, l]));
  expect(by.d1.time).toBe('08:00');
  expect(R.cell(by.d1, 'expiry')).not.toBe('');                       // batch use-by prints as Expiry
  expect(by.d1.note).toContain('Prescribed by Vet Practice 1.');
  expect(by.d2.time).toBe('19:40');
  expect(by.d2.note).toContain('Given late (planned 18:00).');
  expect(by.d2.note).not.toContain('Given at');
  expect(by.d5.time).toBe('18:00');                                   // the slot comes from the dose it amends
  expect(by.d5.given_by).toBe('Staff A');                             // the giver, not the person who amended it
  expect(by.d5.dose).toBe('2 tablets');
  expect(by.d5.note).toContain('Amended: wrong dose typed.');
});

test('register: a course dose and a staff job of the same medicine that day print once; two course doses that day print twice', () => {
  const types = [{ id: 'ct-med', type_key: 'medicine', label: 'Medicine given' }];
  const logs = [{ id: 'clg-1', check_type_id: 'ct-med', subject_id: 'sub-test-dog-1', item: 'Pretend tablet', amount: '1 tablet', outcome: 'ok', happened_at: '2026-11-20T08:05:00Z', taken_by: 'Staff A' }];
  const out = R.combine(rows(), logs, types, '2026-12-01');
  expect(out.filter((r) => String(r.given_on || r.given_at).slice(0, 10) === '2026-11-20').map((r) => r.id).sort()).toEqual(['d1', 'd2']);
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

test('Compliance medicines register CSV: amended, removed, late and not-given course doses print right @regression @live', async ({ page, guard }) => {
  setFile(guard.world, 'BLD-dispense.csv', [HEAD].concat(ROWS).join('\n') + '\n');
  await page.goto('cdhub/');
  await signIn(page);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compMeds']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const card = page.locator('#compMeds');
  await card.locator('#medsMonth').selectOption('2026-11');
  await card.locator('#medsShow').click();
  await expect(card.locator('[data-meds-lines] li')).toHaveCount(3);
  const [dl] = await Promise.all([page.waitForEvent('download'), card.locator('#medsCsv').click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain('Given late (planned 18:00).');
  expect(csv).toContain('Amended: wrong dose typed.');
  expect(csv).not.toContain('Pretend drops');           // removed
  expect(csv).not.toContain('Dog refused');             // not given is not a dose
  expect(csv).toContain('2027-01-31');                  // use-by as Expiry
  expect(csv).toMatch(/2026-11-21,18:00,Test Dog One,[^\n]*2 tablets[^\n]*Staff A/);
});
