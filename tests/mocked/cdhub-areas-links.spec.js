// Rooms: no dead ends (1 Dec 2026). From a room, a dog's chip (44 px) opens the move list, which now has a link to the
// dog's card; room names on the round and in its readings table open the room. Invented rows only (tests/fixtures/bld).
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

test('a room: a dog in it opens the move list with a link to its card; the round links each room @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-test-dog-1'));
  const areaId = await page.locator('article.dc[data-dog="sub-test-dog-1"] a[data-room-open]').getAttribute('data-room-open');
  await page.evaluate((id) => go('areas/' + id), areaId);
  const chip = page.locator(`#main [data-room="${areaId}"] [data-move-dog="sub-test-dog-1"]`);
  expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await chip.click();
  const open = page.locator('[data-move-panel] a[data-move-card="sub-test-dog-1"]');
  await expect(open).toContainText('Test Dog One');
  await open.click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  await page.evaluate(() => go('round'));
  const link = page.locator(`#main [data-area="${areaId}"] h4 a[data-room-link]`);
  await expect(link).toHaveAttribute('href', '#/areas/' + areaId);
});
