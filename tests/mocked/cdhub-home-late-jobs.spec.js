// Home "Needs you today": one line per repeating job (every 2 days or more) with a late dog, room or litter, most late
// first, opening Compliance > Jobs (2 Dec 2026). A dog counts from the day it came, so a dog that arrived 3 days ago is not
// late for a 30-day job on the hub, as on the staff Board. Invented dogs, rooms and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,sop';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';
const LATE = /: \d+ (dogs?|rooms?|litters?) late$|^And \d+ more jobs? late$/;

async function open(page, guard, { allDone = false } = {}) {
  const w = guard.world;
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source',
    ['ar-1,t,Room 1,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-2,t,Room 2,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-3,t,Room 3,Block A,1,12,u-m2,yes,,Housing,invented']));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
    'sub-h1,t,Dog A,Female,2021-01-01,Pet,neutered', 'sub-h2,t,Dog B,Male,2021-01-01,Pet,neutered',
    'sub-h3,t,Dog C,Female,2021-01-01,Pet,neutered', 'sub-h4,t,Dog D,Male,2021-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-h1,Active', 's2,t,sub-h2,Active', 's3,t,sub-h3,Active', 's4,t,sub-h4,Active']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', [
    'o1,t,sub-h1,ar-1,,2025-01-01,,Pet,', 'o2,t,sub-h2,ar-2,,2025-01-01,,Pet,', 'o3,t,sub-h3,ar-3,,2025-01-01,,Pet,',
    `o4,t,sub-h4,ar-3,,${day(-3)},,Pet,`]));   // Dog D came 3 days ago
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-nails,t,nails_ears_teeth,Nails ears teeth,dog,2025-06-01,true,30,',
    'ct-deep,t,deep_clean,Deep clean,area,2025-06-01,true,14,',
    'ct-daily,t,daily_clean,Daily clean,area,2025-06-01,true,1,'   // a daily job is never a Home late line
  ]));
  const logs = [`l3,t,ct-deep,ar-3,,,,ok,${day(-1)}T09:00:00Z,,${day(-1)}T09:00:00Z,Staff A,,,tapped`];
  if (allDone) {
    ['ar-1', 'ar-2'].forEach((a, i) => logs.push(`d${i},t,ct-deep,${a},,,,ok,${day(-1)}T09:00:00Z,,${day(-1)}T09:00:00Z,Staff A,,,tapped`));
    ['sub-h1', 'sub-h2', 'sub-h3'].forEach((s, i) => logs.push(`n${i},t,ct-nails,,${s},,,ok,${day(-2)}T09:00:00Z,,${day(-2)}T09:00:00Z,Staff A,,,tapped`));
  }
  put(w, 'BLD-check_log.csv', csv(LOG_H, logs));
  await HUBS.cdhub.open(page, guard);
}
const jobLines = (page) => page.evaluate(() => needsToday().filter((x) => x.kind === 'job').map((x) => x.title));

test('a late deep clean (2 rooms) and a late nails job (3 dogs) show as two Home lines that open Compliance Jobs @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  expect(await jobLines(page)).toEqual(['Nails ears teeth: 3 dogs late', 'Deep clean: 2 rooms late']);
  await page.evaluate(() => go('map'));
  const rows = page.locator('[data-hub-main="cdhub"] .hm-needs .hm-row').filter({ has: page.locator('.hm-t a', { hasText: LATE }) });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('.hm-t a')).toHaveText('Nails ears teeth: 3 dogs late');
  await expect(rows.nth(1).locator('.hm-t a')).toHaveText('Deep clean: 2 rooms late');
  await expect(rows.nth(0)).toHaveAttribute('data-kind', 'late');
  await expect(page.locator('[data-hub-main="cdhub"]')).not.toContainText('Daily clean');
  const link = rows.nth(1).locator('.hm-t a');
  await expect(link).toHaveAttribute('href', '#/sops/Deep%20Clean');   // a job with an SOP opens it (14 Dec 2026)
  const box = await rows.nth(1).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  // the Jobs fold opens even when it was shut
  await page.evaluate(() => { COMP.shut.jobs = true; });
  await page.evaluate(() => { location.hash = '#/compliance/compJobs'; });   // a job without an SOP still opens Compliance Jobs
  await expect(page).toHaveURL(/#\/compliance\/compJobs$/);
  const jobs = page.locator('#compJobs');
  await expect(jobs).toBeVisible();
  await expect(jobs.locator('> details.compfold')).toHaveAttribute('open', '');
  await expect(jobs.locator('.jcard[data-job="deep_clean"] [data-n="late"]')).toHaveText('2');
  // Do lists the same lines in the Needs you today card
  await page.evaluate(() => go('work'));
  await expect(page.locator('#needsCard .mrow .t').filter({ hasText: /^(Nails ears teeth|Deep clean): / })).toHaveCount(2);
  await expect(page.locator('#needsCard .mrow', { hasText: 'Deep clean: 2 rooms late' }).getByRole('button', { name: 'Open: Deep clean: 2 rooms late' })).toBeVisible();
});

test('nothing late: no late-jobs line on Home @regression @live', async ({ page, guard }) => {
  await open(page, guard, { allDone: true });
  expect(await jobLines(page)).toEqual([]);
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] .hm-needs')).toBeVisible();
  await expect(page.locator('[data-hub-main="cdhub"] .hm-t a', { hasText: LATE })).toHaveCount(0);
  await expect(page.locator('[data-hub-main="cdhub"]')).not.toContainText('Deep clean');
});

test('a dog that arrived 3 days ago is not counted late for a 30-day job on hub Compliance Jobs @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('compliance'));
  const row = page.locator('#compJobs .jcard[data-job="nails_ears_teeth"]');
  await expect(row.locator('[data-n="late"]')).toHaveText('3');   // Dogs A, B and C; not Dog D
  await expect(row.locator('[data-n="due"]')).toHaveText('0');
  await expect(row.locator('[data-n="done"]')).toContainText('1');   // Dog D: counted from the day it came, not late
});

test('more than 6 late jobs: 6 lines, then one line for the rest, most late first @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const titles = await page.evaluate(() => {
    const v = { types: [], logs: [] };
    const extra = [];
    for (let i = 1; i <= 8; i++) extra.push({ id: 'ct-x' + i, type_key: 'x' + i, label: 'Job ' + i, target: 'area', effective_from: '2025-06-01', active: 'true', every_days: '7' });
    T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat(extra);
    CD._needs = null;
    return needsToday().filter((x) => x.kind === 'job').map((x) => x.title + ' > ' + x.go);
  });
  expect(titles).toHaveLength(7);
  expect(titles[0]).toBe('Job 1: 3 rooms late > compliance/compJobs');
  expect(titles[6]).toBe('And 4 more jobs late > compliance/compJobs');
});

// The owner, 14 Dec 2026 ("identify what ... review all site for these mysteries"): a late count names exactly the dogs,
// rooms or litters it counts, on the line itself; a job with an SOP opens that SOP in one select.
test('a late job line names exactly the N dogs or rooms its count says, and a job with an SOP opens it in one select @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('map'));
  const rows = page.locator('[data-hub-main="cdhub"] .hm-needs .hm-row').filter({ has: page.locator('.hm-t a', { hasText: LATE }) });
  await expect(rows).toHaveCount(2);
  const all = { dog: ['Dog A', 'Dog B', 'Dog C', 'Dog D'], room: ['Room 1', 'Room 2', 'Room 3'] };
  const want = { 'Nails ears teeth': ['Dog A', 'Dog B', 'Dog C'], 'Deep clean': ['Room 1', 'Room 2'] };
  for (let i = 0; i < 2; i++) {
    const text = (await rows.nth(i).textContent()).replace(/\s+/g, ' ');
    const [, label, n, kind] = text.match(/(Nails ears teeth|Deep clean): (\d+) (dog|room)s? late/);
    const named = all[kind].filter((x) => text.includes(x));
    expect(named, 'names on the line "' + label + '"').toEqual(want[label]);
    expect(named.length).toBe(+n);
  }
  // with an SOP, the line opens that SOP (where the job is recorded) in one select
  const link = rows.filter({ hasText: 'Deep clean' }).locator('.hm-t a');
  await expect(link).toHaveAttribute('href', '#/sops/Deep%20Clean');
  await link.click();
  await expect(page.locator('[data-sop="Deep Clean"]')).toBeVisible();
});
