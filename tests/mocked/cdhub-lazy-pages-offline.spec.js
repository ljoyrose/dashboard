// Compliance, Table map and Associations draw from their own files (compliance-page.js, shape-page.js, buyers-page.js),
// loaded when the page opens, not on the first open. Compliance's file saves, so it is kept at install (SHELL); the two
// that only draw are in LATER, kept ahead by the warm-up. Invented rows only; pretend Google and Drive.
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
  test('with no signal, the three page files come from the copy kept on the device: Compliance\'s from install, the two others from the warm-up @regression', async ({ page, guard, context, allowedConsole }) => {
    allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::ERR/);
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // the service worker now answers this page's requests
    await page.waitForFunction(() => !!navigator.serviceWorker.controller && window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
    // no-store: only the service worker's kept copy can answer, never the browser's own cache
    const kept = (files) => page.evaluate(async (fs) => Promise.all(fs.map(async (f) => { try { const x = await fetch(f, { cache: 'no-store' }); return x.ok && /function page(Compliance|Shape|Buyers)\(/.test(await x.text()); } catch (e) { return false; } })), files);
    // online, until the warm-up has kept them (going offline meanwhile would cut a fetch it is making)
    await expect.poll(() => page.evaluate(async (fs) => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return fs.filter((f) => out.some((u) => u.endsWith('/cdhub/' + f))).length; }, FILES), { timeout: 60000 }).toBe(3);
    await context.setOffline(true);
    const r = await kept(FILES);
    await context.setOffline(false);
    expect(r).toEqual([true, true, true]);
    expect(await page.evaluate(() => typeof pageShape + typeof pageBuyers)).toBe('undefinedundefined');   // kept, not run
  });
});
