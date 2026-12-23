// Feeding: one view from Compliance and The round. By area in round order with area totals; by food with grams a day
// and kg a week; live dogs only. Invented dogs, rooms and rows only; clock fixed.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const DIET_HEAD = 'id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at';

async function open(page, guard) {
  const w = guard.world;
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source',
    ['ar-1,t,Room 1,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-2,t,Room 2,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-3,t,Room 3,Block A,1,12,u-m2,yes,,Housing,invented']));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
    'sub-f1,t,Dog A,Female,2021-01-01,Pet,neutered', 'sub-f2,t,Dog B,Male,2021-01-01,Pet,neutered',
    'sub-f3,t,Dog C,Female,2021-01-01,Pet,neutered', 'sub-f4,t,Dog D,Male,2021-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-f1,Active', 's2,t,sub-f2,Active', 's3,t,sub-f3,Active', 's4,t,sub-f4,Active']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', [
    'o1,t,sub-f1,ar-2,,2025-01-01,,SLA,', 'o2,t,sub-f2,ar-2,,2025-01-01,,SLA,', 'o3,t,sub-f3,ar-1,,2025-01-01,,SLA,',
    'o4,t,sub-f4,ar-3,,2025-01-01,2026-11-01,SLA,']));
  put(w, 'BLD-diet.csv', csv(DIET_HEAD, [
    'd1,t,sub-f1,Food One,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z',
    'd2,t,sub-f2,food one,100,3,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z',
    'd4,t,sub-f4,Food Two,200,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z']));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING);
}

test('Feeding by area: round order, each dog with food and grams x meals, room totals; a moved-out dog is not listed', async ({ page, guard }) => {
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
  await expect(page.locator('[data-fd-nodiet]')).toHaveText('1 with no diet.');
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

test('Feeding print: A4 with the date, no Print button or count line on paper, a block never splits, By food on a new page', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; go('feeding'); });
  await page.locator('[data-fd-print]').click();
  expect(await page.evaluate(() => window.__printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#main h2')).toHaveText(/^Feeding · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  await expect(page.locator('[data-fd-print]')).toBeHidden();
  await expect(page.locator('[data-fd-nodiet]')).toBeHidden();
  const css = await page.evaluate(() => ({
    blk: getComputedStyle(document.querySelector('.fd-blk')).breakInside,
    food: getComputedStyle(document.querySelector('[data-fd="food"]')).breakBefore }));
  expect(css).toEqual({ blk: 'avoid', food: 'page' });
  await expect(page.locator('[data-fd="room"] [data-fd-room]')).toHaveCount(2);
});
