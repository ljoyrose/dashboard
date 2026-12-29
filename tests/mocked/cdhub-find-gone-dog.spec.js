const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,birth_litter_id', [
  'sub-h1,t,Pretend Herepup,Female,2021-01-01,Breeding Female,entire,',
  'sub-cl,t,Pretend Gonepup,Male,2020-01-01,Stud,entire,']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-h1,Active', 's2,t,sub-cl,Collected']);

async function findAndOpen(page, words) {
  await page.locator('[data-search-open]').click();
  await page.locator('#dashSearchBox').fill(words);
  const hit = page.locator('#dashSearchResults a', { hasText: words });
  await expect(hit).toHaveCount(1);
  await hit.click();
  await expect(page.locator('#dashSearch')).toBeHidden();
  await expect(page.locator('#q')).toHaveValue(words);
}

test('Find: a collected dog opens Dogs showing that dog, not an empty list @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-subject.csv', SUBJECT);
  put(guard.world, 'BLD-subject_status.csv', STATUS);
  await HUBS.cdhub.open(page, guard);
  await findAndOpen(page, 'Pretend Gonepup');
  await expect(page.locator('#rows article.dc[data-dog="sub-cl"]')).toBeVisible();
  await expect(page.locator('#rows article.dc')).toHaveCount(1);
  await expect(page.locator('#fst')).toHaveValue('CL');
  await expect(page.locator('.sfb[data-code="CL"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Find: a dog on site opens Dogs with the status filter left alone', async ({ page, guard }) => {
  put(guard.world, 'BLD-subject.csv', SUBJECT);
  put(guard.world, 'BLD-subject_status.csv', STATUS);
  await HUBS.cdhub.open(page, guard);
  await findAndOpen(page, 'Pretend Herepup');
  await expect(page.locator('#rows article.dc[data-dog="sub-h1"]')).toBeVisible();
  await expect(page.locator('#fst')).toHaveValue('');
});

const F = require('../fixtures/not-here');
const DAY = '2026-12-29';

test('Find: every kind of gone record opens Dogs showing that record @regression', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date(DAY + 'T12:00:00Z'));
  const T = F.tables(DAY), w = guard.world;
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort', T.area.map((a) => [a.id, a.code, a.grouping, a.group_sort].join(','))));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,dod', T.subject.map((s) => [s.id, 't', s.name, 'Female', '2021-01-01', 'Breeding Female', 'entire', s.dod].join(','))));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state,from_date,to_date', T.subject_status.map((r) => [r.id, 't', r.subject_id, r.state, r.from_date, r.to_date].join(','))));
  put(w, 'BLD-occupancy.csv', csv('id,subject_id,area_id,classification,off_site_kind,moved_in,moved_out', T.occupancy.map((r) => [r.id, r.subject_id, r.area_id, r.classification, r.off_site_kind, r.moved_in, r.moved_out].join(','))));
  await HUBS.cdhub.open(page, guard);
  const names = Object.fromEntries(T.subject.map((s) => [s.id, s.name]));
  for (const { id } of F.GONE) {
    await page.locator('[data-search-open]').click();
    await page.locator('#dashSearchBox').fill(names[id]);
    await page.locator('#dashSearchResults').getByRole('link', { name: names[id], exact: true }).click();
    await expect(page.locator('#dashSearch')).toBeHidden();
    await expect(page.locator('#rows article.dc[data-dog="' + id + '"]'), id).toBeVisible();
  }
});
