// Dogs: no dead ends (1 Dec 2026). On a dog card the room name opens that room, and a pup's dam and sire are links to
// their dog cards (before, the room opened the move picker and the parents were only words in the litter name).
// Invented rows only (tests/fixtures/bld).
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { waitLaterLoaded } = require('../support/later');

test('a dog card: the room name opens the room; Move is its own button; a pup links to its dam and sire @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await HUBS.cdhub.open(page, guard);
  await waitLaterLoaded(page);   // the second batch of records is in (tests/support/later.js)
  await page.evaluate(() => go('dogs/sub-test-pup-1'));
  const pup = page.locator('article.dc[data-dog="sub-test-pup-1"]');
  const parents = pup.locator('[data-k="parents"]');
  await expect(parents.locator('a[data-parent="sub-test-dog-1"]')).toHaveText('Test Dog One');
  await expect(parents.locator('a[data-parent="sub-test-dog-2"]')).toHaveText('Test Dog Two');
  expect((await parents.locator('a').first().boundingBox()).height).toBeGreaterThanOrEqual(44);
  await parents.locator('a[data-parent="sub-test-dog-1"]').click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  const dam = page.locator('article.dc[data-dog="sub-test-dog-1"]');
  const room = dam.locator('.meta a[data-room-open]');
  await expect(room).toHaveText('Test Cabin A');
  await expect(dam.locator('.meta [data-cabin-move]')).toHaveText('Move');
  expect((await room.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const areaId = await room.getAttribute('data-room-open');
  await room.click();
  await expect(page).toHaveURL(new RegExp('#/areas/' + areaId + '$'));
  await expect(page.locator(`#main [data-room="${areaId}"]`)).toHaveCount(1);
});
