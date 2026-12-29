const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const DIET_HEAD = 'id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at';

async function open(page, guard, diets, change) {
  const w = guard.world;
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source',
    ['ar-1,t,Room 1,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-2,t,Room 2,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-3,t,Room 3,Block A,1,12,u-m2,yes,,Housing,invented']));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
    'sub-f1,t,Dog A,Female,2021-01-01,Pet,neutered', 'sub-f2,t,Dog B,Male,2021-01-01,Pet,neutered',
    'sub-f3,t,Dog C,Female,2021-01-01,Pet,neutered', 'sub-f4,t,Dog D,Male,2021-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-f1,Active', 's2,t,sub-f2,Active', 's3,t,sub-f3,Active', 's4,t,sub-f4,Collected']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', [
    'o1,t,sub-f1,ar-2,,2025-01-01,,SLA,', 'o2,t,sub-f2,ar-2,,2025-01-01,,SLA,', 'o3,t,sub-f3,ar-1,,2025-01-01,,SLA,',
    'o4,t,sub-f4,ar-3,,2025-01-01,2026-11-01,SLA,']));
  put(w, 'BLD-diet.csv', csv(DIET_HEAD, diets || [
    'd1,t,sub-f1,Food One,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z',
    'd2,t,sub-f2,food one,100,3,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z',
    'd4,t,sub-f4,Food Two,200,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z']));
  if (change) change(w);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING);
}

test('Feeding by area: round order, each dog with food and grams x meals, room totals; a dog that has left is not listed', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('round'));
  await page.locator('#main a[href="#/feeding"]').click();
  const room = page.locator('[data-fd="room"]');
  await expect(room.locator('[data-fd-room]')).toHaveCount(2);
  await expect(room.locator('[data-fd-room] h4')).toHaveText([/^Room 1/, /^Room 2/]);
  const r2 = room.locator('[data-fd-room="ar-2"]');
  await expect(r2.locator('.fd-a')).toHaveText(['Dog A', 'Dog B']);
  await expect(r2.locator('.fd-b')).toHaveText(['Food One · 120g × 2 = 240g a day', 'food one · 100g × 3 = 300g a day']);
  await expect(r2.locator('[data-fd-total]')).toHaveText('Area total 540g a day');
  await expect(room.locator('[data-fd-room="ar-1"] .fd-b')).toHaveText('No diet');
  await expect(page.locator('#main')).not.toContainText('Dog D');
  await expect(page.locator('#main .help')).toContainText('1 with no diet.');
});

test('Feeding by food: one spelling each, its dogs and rooms, grams a day and kg a week; opens from Compliance', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('compliance'));
  await page.locator('#main a[href="#/feeding"]').click();
  const food = page.locator('[data-fd="food"] [data-fd-food]');
  await expect(food).toHaveCount(1);
  await expect(food.locator('h4')).toHaveText('Food One 540g a day · 3.8 kg a week');
  await expect(food.locator('.fd-a')).toHaveText(['Dog A', 'Dog B']);
  await expect(food.locator('.fd-b')).toHaveText(['Room 2 · 240g a day', 'Room 2 · 300g a day']);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide).toBe(false);
});

test('Feeding: a blank amount says not recorded and is left out of the totals; an area where only some have a diet says so', async ({ page, guard }) => {
  await open(page, guard, [
    'd1,t,sub-f1,Food One,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z',
    'd3,t,sub-f3,Food One,,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z']);
  await page.evaluate(() => go('feeding'));
  const room = (id) => page.locator('[data-fd-room="' + id + '"]');
  await expect(room('ar-2').locator('[data-fd-total]')).toHaveText('Area total 240g a day \u00b7 1 with no diet');
  await expect(room('ar-1').locator('.fd-b')).toHaveText('Food One \u00b7 not recorded');
  await expect(room('ar-1').locator('[data-fd-total]')).toHaveText('1 not recorded');
  await expect(page.locator('[data-fd-food="Food One"] [data-fd-total]')).toHaveText('240g a day \u00b7 1.7 kg a week \u00b7 1 not recorded');
});

test('Feeding: every animal in an area or on site is listed, a pup, or an adult with no class, with or without a room, included; a stay that ended with no leaving record goes under No area, one away for now is named apart; one gone is not listed', async ({ page, guard }) => {
  await open(page, guard, undefined, (w) => {
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
      'sub-f1,t,Dog A,Female,2021-01-01,Pet,neutered', 'sub-p1,t,Pup A,Female,2026-09-03,Pup,entire', 'sub-p2,t,Pup B,Male,2026-09-03,Pup,entire',
      'sub-a1,t,Dog E,Male,2021-01-01,Pet,neutered', 'sub-g1,t,Dog F,Male,2021-01-01,Pet,neutered', 'sub-g2,t,Pup C,Male,2026-09-03,Pup,entire', 'sub-m1,t,Dog G,Male,2021-01-01,Pet,neutered',
      'sub-n1,t,Dog H,Male,2021-01-01,Pet,neutered', 'sub-w1,t,Dog I,Male,2021-01-01,Pet,neutered', 'sub-w2,t,Dog J,Male,2021-01-01,Pet,neutered']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['sub-f1', 'sub-p1', 'sub-p2', 'sub-a1', 'sub-g1', 'sub-g2', 'sub-m1', 'sub-n1', 'sub-w1', 'sub-w2']
      .map((id, i) => 's' + i + ',t,' + id + ',' + (id === 'sub-g2' ? 'Collected' : id === 'sub-w2' ? 'off_site_temp' : 'Active'))));
    put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', [
      'o1,t,sub-f1,ar-2,,2025-01-01,,SLA,', 'o2,t,sub-p1,ar-1,,2026-09-03,,,', 'o3,t,sub-a1,ar-1,,2025-01-01,,,',
      'o4,t,sub-g1,,owned_by_family,2025-01-01,,SLA,', 'o5,t,sub-g2,ar-1,,2026-09-03,,,', 'o6,t,sub-m1,ar-3,,2025-01-01,2026-11-01,SLA,', 'o7,t,sub-w1,,temporary,2026-12-01,,,', 'o8,t,sub-w2,ar-3,,2025-01-01,,SLA,']));
    put(w, 'BLD-diet.csv', csv(DIET_HEAD, ['d1,t,sub-p1,Food One,50,4,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z']));
  });
  await page.evaluate(() => go('feeding'));
  const room = (id) => page.locator('[data-fd-room="' + id + '"]');
  await expect(room('ar-1').locator('.fd-a')).toHaveText(['Dog E', 'Pup A']);
  await expect(room('ar-1').locator('.fd-b')).toHaveText(['No diet', 'Food One \u00b7 50g \u00d7 4 = 200g a day']);
  await expect(room('ar-2').locator('.fd-a')).toHaveText(['Dog A']);
  await expect(room('').locator('.fd-a')).toHaveText(['Dog G', 'Dog H', 'Pup B']);
  await expect(page.locator('[data-fd-food="Food One"] .fd-a')).toHaveText(['Pup A']);
  await expect(page.locator('#main .help')).toContainText('5 with no diet.');
  await expect(page.locator('[data-fd-away] h4')).toHaveText('Away today');
  await expect(page.locator('[data-fd-away] .fd-a')).toHaveText(['Dog I', 'Dog J']);
  await expect(page.locator('[data-fd-room="ar-3"]')).toHaveCount(0);
  const same = await page.evaluate(() => ({ here: counts().here.map((d) => d.id).sort(),
    page: Array.from(document.querySelectorAll('[data-fd="room"] a[data-dog-link]')).map((a) => a.getAttribute('href').split('/').pop()).sort() }));
  expect(same.here).toEqual(['sub-a1', 'sub-f1', 'sub-m1', 'sub-n1', 'sub-p1', 'sub-p2', 'sub-w2']);
  expect(same.page).toEqual(same.here.concat('sub-w1').sort());
});

test('Feeding: a failed re-read of the diets never shows the old rows as current; Try again reads them', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('feeding'));
  await expect(page.locator('[data-fd="room"]')).toBeVisible();
  await page.evaluate(() => {
    window.__read = dietRead; dietRead = () => Promise.reject(new Error('pretend'));
    window._driveFiles = window._driveFiles.slice(); go('feeding');
  });
  await expect(page.locator('[data-fd-wait]')).toContainText('Food could not load.');
  await expect(page.locator('[data-fd="room"]')).toHaveCount(0);
  await page.evaluate(() => { dietRead = window.__read; });
  await page.locator('[data-fd-wait] [data-diet-retry]').click();
  await expect(page.locator('[data-fd="room"] [data-fd-room]')).toHaveCount(2);
});

test('Feeding: a read more than 5 minutes old is read again before the page shows', async ({ page, guard }) => {
  await open(page, guard);
  const reads = await page.evaluate(() => {
    let n = 0; const was = load; load = function () { n++; };
    LOAD.storedAt = new Date(Date.now() - 6 * 60000).toISOString(); go('feeding');
    load = was; return n;
  });
  expect(reads).toBe(1);
});

test('Feeding: with no diet file it says Food could not load and lists nobody; a diet file with no rows says No diets set', async ({ page, guard }) => {
  await open(page, guard, []);
  await page.evaluate(() => go('feeding'));
  await expect(page.locator('[data-fd="food"]')).toContainText('No diets set.');
  await expect(page.locator('[data-fd="room"] .fd-b').first()).toHaveText('No diet');
  await page.evaluate(() => { window._driveFiles = window._driveFiles.filter((f) => f.name !== 'BLD-diet.csv'); go('feeding'); });
  await expect(page.locator('[data-fd-missing]')).toContainText('Food could not load.');
  await expect(page.locator('#main')).not.toContainText('No diet');
  await expect(page.locator('[data-fd], [data-fd-print]')).toHaveCount(0);
  await page.locator('[data-fd-missing]').getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-fd="food"]')).toContainText('No diets set.');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('Feeding: the way in from Compliance and from The round is at least 44px high', async ({ page, guard }) => {
    await open(page, guard);
    for (const id of ['compliance', 'round']) {
      await page.evaluate((x) => go(x), id);
      const way = page.locator('#main a[href="#/feeding"]');
      await expect(way).toBeVisible();
      expect((await way.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  });
});
