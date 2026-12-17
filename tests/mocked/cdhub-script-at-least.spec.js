// Owner 17 Dec 2026 (Not needed): a button the save script could refuse is never shown. The hub keeps the live save
// script's version (SW.ver) from the switches answer it already asks for; BLDJobsView.atLeast(SW.ver, min) decides.
const { test, expect } = require('../support/test');

async function open(page, version) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"result":{"status":"saved","id":"x"}}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [], switches: [], version: version }) });
  });
  await page.addInitScript(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
}

test('save script version: kept from the switches answer; Not needed is offered only from 1.5.89, never while unknown @regression', async ({ page }) => {
  await open(page, '1.5.89');
  await page.evaluate(() => gapsLoad('jobs-view.js', 'BLDJobsView'));
  expect(await page.evaluate(() => BLDJobsView.atLeast(SW.ver, '1.5.89'))).toBe(false);   // not asked yet: unknown
  await page.evaluate(() => sinkSwitches());
  expect(await page.evaluate(() => SW.ver)).toBe('1.5.89');
  expect(await page.evaluate(() => BLDJobsView.atLeast(SW.ver, '1.5.89'))).toBe(true);
});

test('save script version: an older save script is not offered Not needed', async ({ page }) => {
  await open(page, '1.5.88');
  await page.evaluate(() => Promise.all([gapsLoad('jobs-view.js', 'BLDJobsView'), sinkSwitches()]));
  expect(await page.evaluate(() => BLDJobsView.atLeast(SW.ver, '1.5.89'))).toBe(false);
});
