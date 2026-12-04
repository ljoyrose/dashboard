// Reads on a weak phone link (OV13 follow-up, 3 Dec 2026): the owner's phone said "This is taking too long" on 4G with
// one bar, with up to 10 Drive exports under way at once. Each request's clock now starts when it is sent; the small
// files are read before the two big logs, fewer at once on a slow link; and while the pill says "read failed" the read is
// tried again every few minutes, only while the page is visible, until one succeeds. Invented data only.
const { test, expect } = require('../support/test');

const fileOf = (w, name) => w.files.find((x) => x.name === name);
const oneFile = (f) => (u) => u.pathname.endsWith('/files/' + f.id) || u.pathname.endsWith('/files/' + f.id + '/export');

test('the clock starts when a request is sent: a read answered after a busy back-off still gets its full time @regression', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(60000);
  allowedConsole.push(/status of 503/);
  const f = fileOf(guard.world, 'BLD-subject.csv');
  let n = 0;
  await page.route(oneFile(f), async (route) => {
    n++;
    if (n === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 503, message: 'Sample hiccup', errors: [{ reason: 'backendError' }] } }) });
    await new Promise((r) => setTimeout(r, 600));   // answers well inside its own 1 s, but after the 1 s back-off
    return route.fallback();
  });
  await page.goto('cdhub/');
  await page.evaluate(() => { BOOT_READ_MS = 1000; READ_RETRY_MS = 30000; });
  await page.locator('#signinbtn').click();
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 15000 });
  expect(n).toBe(2);
});

test('time waiting in the read queue is not on the clock: one read at a time, every file still read', async ({ page }) => {
  test.setTimeout(90000);
  await page.route((u) => /\/drive\/v3\/files\/[^/]+(\/export)?$/.test(u.pathname), async (route) => {
    await new Promise((r) => setTimeout(r, 120));
    return route.fallback();
  });
  await page.goto('cdhub/');
  await page.evaluate(() => { READ_AT_ONCE = 1; BOOT_READ_MS = 1500; });
  await page.locator('#signinbtn').click();
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 60000 });
  await page.waitForFunction(() => LOAD.later === 'ok', null, { timeout: 60000 });
  expect(await page.evaluate(() => LOAD.stale || LOAD.laterErr || '')).toBe('');
});

test('on a slow link the small files are read first, the two big logs last, and no more than 3 at once @regression @live', async ({ page, guard }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ effectiveType: '3g', downlink: 0.8 }) }); });
  const byId = {}; guard.world.files.forEach((f) => { byId[f.id] = f.name; });
  const order = []; let now = 0, max = 0;
  await page.route((u) => /\/drive\/v3\/files\/[^/]+(\/export)?$/.test(u.pathname), async (route) => {
    const id = /\/files\/([^/?]+)/.exec(new URL(route.request().url()).pathname)[1];
    order.push(byId[decodeURIComponent(id)] || id);
    now++; max = Math.max(max, now);
    await new Promise((r) => setTimeout(r, 80));
    now--;
    return route.fallback();
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 60000 });
  await page.waitForFunction(() => LOAD.later === 'ok', null, { timeout: 60000 });
  const first = await page.evaluate(() => WANT.filter((t) => !LATER[t]));
  const firstRead = order.filter((t) => first.includes(t));
  const big = ['BLD-check_log.csv', 'BLD-area_reading.csv'].filter((t) => firstRead.includes(t));
  expect(big.length).toBeGreaterThan(0);
  expect(firstRead.slice(firstRead.length - big.length).sort()).toEqual(big.sort());
  expect(max).toBeLessThanOrEqual(3);
  expect(max).toBeGreaterThan(1);
});

test('while the pill says read failed the read is tried again by itself, only while the page is visible, and stops after a good read @regression', async ({ page, guard }) => {
  test.setTimeout(60000);
  const f = fileOf(guard.world, 'BLD-subject.csv');
  let n = 0;
  await page.route(oneFile(f), async (route) => {
    n++;
    if (n <= 2) { await new Promise((r) => setTimeout(r, 3000)); return route.fallback().catch(() => {}); }   // both tries time out
    return route.fallback();
  });
  await page.goto('cdhub/');
  await page.evaluate(() => { BOOT_READ_MS = 800; READ_RETRY_MS = 100; STALE_RETRY_MS = 2500; });
  await page.locator('#signinbtn').click();
  await expect(page.locator('#livepill')).toHaveText('read failed', { timeout: 15000 });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
  const seen = n;
  await page.waitForTimeout(4000);
  expect(n).toBe(seen);   // hidden: no read
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 15000 });
  const after = n;
  await page.waitForTimeout(3500);
  expect(n).toBe(after);   // stopped after the good read
  expect(await page.evaluate(() => !!LOAD.failedAt)).toBe(false);
});
