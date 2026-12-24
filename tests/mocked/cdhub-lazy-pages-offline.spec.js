// Compliance, Table map and Associations draw from their own files (compliance-page.js, shape-page.js, buyers-page.js),
// loaded when the page opens, not on the first open. Compliance's file saves, so it is kept at install (SHELL); the two
// that only draw are kept the first time they are used (LATER). Invented rows only; pretend Google and Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const FILES = ['compliance-page.js', 'shape-page.js', 'buyers-page.js'];

test('Compliance, Table map and Associations load their own file when they open, never on the first open @regression', async ({ page, guard }) => {
  const got = [];
  page.on('request', (r) => { const f = FILES.find((x) => r.url().endsWith('/cdhub/' + x)); if (f) got.push(f); });
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('load');
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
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
  test('with no signal, Compliance\'s file comes from the copy kept at install; Table map\'s and Associations\' once they have been opened @regression', async ({ page, guard, context, allowedConsole }) => {
    allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/);
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // the service worker now answers this page's requests
    await page.waitForFunction(() => !!navigator.serviceWorker.controller && window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
    // no-store: only the service worker's kept copy can answer, never the browser's own cache
    const kept = (files) => page.evaluate(async (fs) => Promise.all(fs.map(async (f) => { try { const x = await fetch(f, { cache: 'no-store' }); return x.ok && /function page(Compliance|Shape|Buyers)\(/.test(await x.text()); } catch (e) { return false; } })), files);
    await context.setOffline(true);
    expect(await kept(FILES)).toEqual([true, false, false]);   // shape and buyers are kept on first use, not at install
    await context.setOffline(false);
    for (const [id, fn] of [['shape', 'pageShape'], ['buyers', 'pageBuyers']]) {
      await page.evaluate((v) => go(v), id);
      await page.waitForFunction((f) => typeof window[f] === 'function', fn);   // its file has run
      await expect(page.locator('#cdWait')).toHaveCount(0, { timeout: 20000 });
    }
    await expect.poll(async () => { await context.setOffline(true); const r = await kept(FILES); await context.setOffline(false); return r; }, { timeout: 10000 }).toEqual([true, true, true]);
  });
});
