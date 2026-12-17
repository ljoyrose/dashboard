// Owner 17 Dec 2026 (Not needed): a button the save script could refuse is never shown. scriptAtLeast(m) reads the
// version from the switches answer the hub already asks for; unknown (no answer yet, offline) is false.
const { test, expect } = require('../support/test');

async function open(page, answer) {
  let asks = 0;
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"result":{"status":"saved","id":"x"}}' });
    asks++;
    if (answer === 'down') return route.abort('internetdisconnected');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [], switches: [], version: answer }) });
  });
  await page.addInitScript(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  return () => asks;
}

test('scriptAtLeast: true only when the live save script says that version or later; unknown or offline is false @regression', async ({ page, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  await open(page, '1.5.89');
  expect(await page.evaluate(() => scriptAtLeast('1.5.89'))).toBe(false);   // not asked yet: unknown
  await page.evaluate(() => sinkSwitches());
  expect(await page.evaluate(() => [scriptAtLeast('1.5.89'), scriptAtLeast('1.5.9'), scriptAtLeast('1.5.90'), scriptAtLeast('1.6')])).toEqual([true, true, false, false]);
});

test('scriptAtLeast: an older save script or no answer hides what it cannot save', async ({ page, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  await open(page, '1.5.88');
  await page.evaluate(() => sinkSwitches());
  expect(await page.evaluate(() => scriptAtLeast('1.5.89'))).toBe(false);
  await page.evaluate(() => { SW.list = null; SW.ver = ''; });
  await page.unroute(/^https:\/\/script\.google\.com\/macros\//);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (r) => r.abort('internetdisconnected'));
  await page.evaluate(() => sinkSwitches());
  expect(await page.evaluate(() => scriptAtLeast('1.0'))).toBe(false);
});
