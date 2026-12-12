// Rooms: no dead ends (1 Dec 2026). An empty room says so and offers "Add a dog", which opens the round at that room
// with its "add a dog" list ready; a room's temperature line offers "Add reading" and never leaves a blank.
// Invented rows only (tests/fixtures/bld).
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

// one more invented cabin with nobody in it
function emptyCabin(world) {
  const f = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  f.content = f.content.replace(/\s*$/, '\n') + 'area-9,Test Cabin Z,cabins,1,8,yes,invented\n';
  f.size = String(f.content.length);
}

test('an empty room offers Add a dog, which opens the round at that room ready to pick @regression @live', async ({ page, guard }) => {
  emptyCabin(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas'));
  const add = page.locator('#main a[data-round-focus][data-round-what="add"]').first();
  await expect(add).toBeVisible();
  const area = await add.getAttribute('data-round-focus');
  await expect(page.locator(`#main [data-in-here="${area}"]`)).toContainText('Empty');   // 3 Dec 2026: an empty cabin says Empty, in grey
  expect((await add.boundingBox()).height).toBeGreaterThanOrEqual(36);
  await add.click();
  await expect(page).toHaveURL(/#\/round$/);
  const pick = page.locator(`#main [data-area="${area}"].card .radd`);
  await expect(pick).toBeFocused();
});

test('every room shows a temperature line or says it has no thermometer; a line offers Add reading', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas'));
  const rooms = page.locator('#main [data-room]');
  const n = await rooms.count();
  for (let i = 0; i < n; i++) {
    const r = rooms.nth(i);
    expect((await r.locator('[data-temp], [data-temp-none]').count()), 'room ' + i).toBeGreaterThan(0);
  }
  const line = page.locator('#main [data-temp]').first();
  if (await line.count()) await expect(line.locator('a[data-round-what="temp"]')).toHaveText('Add reading');
});
