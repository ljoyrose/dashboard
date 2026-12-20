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

test('a room: Temperature history opens that room only and comes back to it; the round links each room\'s history @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-test-dog-1'));
  const areaId = await page.locator('article.dc[data-dog="sub-test-dog-1"] a[data-room-open]').getAttribute('data-room-open');
  await page.evaluate((id) => { T['BLD-thermometer.csv'] = [{ id: 'th-x', name: 'Pretend X', area_id: id }]; go('areas/' + id); }, areaId);
  const card = page.locator(`#main [data-room="${areaId}"] a[data-dog-open="sub-test-dog-1"]`);   // the name opens the card (#1533)
  await expect(card).toContainText('Test Dog One');
  const hist = page.locator(`#main a[data-thist="${areaId}"]`).first();
  const back = encodeURIComponent('/areas/' + areaId);
  await expect(hist).toHaveAttribute('href', `./history.html#room=${encodeURIComponent(areaId)}&back=${back}`);
  await card.click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  await page.evaluate(() => go('round'));
  const rooms = await page.locator('#main .card[data-area] a[data-thist]').evaluateAll((as) => as.map((a) => [a.closest('[data-area]').getAttribute('data-area'), a.getAttribute('href')]));
  expect(rooms).toEqual([[areaId, `./history.html#room=${encodeURIComponent(areaId)}&back=%2Fround`]]);   // only a room with a thermometer
});

test('The round: a temperature-only place (a corridor) also links to its own history @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate(() => {
    CD.areas = CD.areas.concat([{ id: 'area-c', code: 'Corridor 1', cabin: 'Corridor 1', group_sort: '9' }]);
    CD.req = (CD.req || []).concat([{ need_type: 'room.no_dogs', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' },
      { need_type: 'room.in_use', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' }]);
    T['BLD-thermometer.csv'] = [{ id: 'th-c', name: 'Pretend C', area_id: 'area-c' }];
    go('round');
  });
  await expect(page.locator('#main .card[data-temp-only][data-area="area-c"] a[data-thist="area-c"]')).toHaveAttribute('href', './history.html#room=area-c&back=%2Fround');
});
