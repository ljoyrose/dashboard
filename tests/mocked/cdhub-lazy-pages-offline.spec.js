// Compliance, Table map and Associations draw from their own files (compliance-page.js, shape-page.js, buyers-page.js),
// loaded when the page opens, not on the first open. The files are in the service worker's install list, so with no
// signal they come from the copy on the device. Invented rows only; pretend Google and Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const FILES = ['compliance-page.js', 'shape-page.js', 'buyers-page.js'];

test('Compliance, Table map and Associations load their own file when they open, never on the first open @regression', async ({ page, guard }) => {
  const got = [];
  page.on('request', (r) => { const f = FILES.find((x) => r.url().endsWith('/cdhub/' + x)); if (f) got.push(f); });
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('load');
  expect(got).toEqual([]);
  for (const [id, f, head] of [['compliance', 'compliance-page.js', 'Compliance'], ['shape', 'shape-page.js', 'Table map'], ['buyers', 'buyers-page.js', null]]) {
    await page.evaluate((v) => go(v), id);
    await expect(page.locator('#cdWait')).toHaveCount(0, { timeout: 20000 });
    if (head) await expect(page.locator('#main h2').first()).toHaveText(head);
    expect(got).toContain(f);
  }
  expect(got.length).toBe(3);   // each file once
});

test.describe('with the service worker running', () => {
  test.use({ serviceWorkers: 'allow' });
  test('after install the three page files are kept on the device and served from it with no signal @regression', async ({ page, guard, context, allowedConsole }) => {
    allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/);
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // the service worker now answers this page's requests
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    const r = await page.evaluate(async (files) => Promise.all(files.map(async (f) => { try { const x = await fetch(f); return x.ok && /function page(Compliance|Shape|Buyers)\(/.test(await x.text()); } catch (e) { return false; } })), FILES);
    await context.setOffline(false);
    expect(r).toEqual([true, true, true]);
  });
});
