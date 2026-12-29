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
