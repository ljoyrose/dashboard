// No-move: Save in Arrange Main leaves the Save button and everything above or beside it in place while saving and once
// refused. Once saved, Main leaves Arrange and is drawn again. Invented rows; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { markAbove, movedSince } = require('../support/no-move');

test('Arrange Main: Save and everything above it stay put while saving and once refused @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('map'));
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => { await gate; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'pretend refusal' }) }); });
  await page.locator('[data-home-arrange]').click();
  await page.locator('[data-home-add="round"]').click();
  const save = page.locator('[data-home-save]');
  expect(await markAbove(page, save, '#homeEdit')).toBeGreaterThan(3);
  await save.click();
  await page.waitForTimeout(300);
  expect(await movedSince(page)).toEqual([]);   // while saving
  release();
  await expect(page.locator('#homeMsg')).not.toHaveText(/^\s*$/);
  await page.waitForTimeout(300);
  expect(await movedSince(page)).toEqual([]);   // once refused
});
