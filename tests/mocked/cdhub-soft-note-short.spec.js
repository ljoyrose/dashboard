// The soft note is one short line (OV13, 3 Dec 2026: on weak 4G it listed ~25 tables one by one and filled the phone
// screen). "N tables could not be read (reasons grouped). Everything else is up to date." with Try again; the tables are
// behind "Show which"; the pill's tooltip says the same short line. Invented data only.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });   // the owner's phone: 44 px taps

test('many later tables failing behind the copy: one short line with grouped reasons, Try again, and the list behind Show which @regression', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(120000);
  allowedConsole.push(/Failed to load resource/, /net::ERR_FAILED/);
  await page.goto('cdhub/');
  // enough tables the first screen does not need: invented one-row files for those the pretend folder lacks
  const want = await page.evaluate(() => WANT.filter((t) => LATER[t]));
  want.filter((t) => !guard.world.files.some((f) => f.name === t)).slice(0, 25).forEach((t, i) => guard.world.file('bld-later-' + i, t, 'id\nx-' + i + '\n', { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !LOAD.copy, null, { timeout: 60000 });
  await expect.poll(() => page.evaluate(async () => !!(await copyGet()))).toBe(true);
  const later = await page.evaluate(() => WANT.filter((t) => LATER[t]));
  const files = guard.world.files.filter((f) => later.includes(f.name)).slice(0, 25);
  expect(files.length).toBe(25);
  files.forEach((f) => { f.content += '\n'; });   // changed in Drive, so each is read again
  const slow = new Set(files.slice(0, 3).map((f) => f.id)), dead = new Set(files.slice(3).map((f) => f.id));
  let go = false;
  await page.route((u) => u.pathname === '/drive/v3/files', async (route) => {   // the folder list waits until the short clocks are set
    while (!go) await new Promise((r) => setTimeout(r, 50));
    return route.fallback();
  });
  await page.route((u) => /\/drive\/v3\/files\/[^/]+(\/export)?$/.test(u.pathname), async (route) => {
    const id = decodeURIComponent(/\/files\/([^/?]+)/.exec(new URL(route.request().url()).pathname)[1]);
    if (dead.has(id)) return route.abort('failed');
    if (slow.has(id)) { await new Promise((r) => setTimeout(r, 2500)); return route.fallback().catch(() => {}); }
    return route.fallback();
  });
  await page.reload();
  await page.evaluate(() => { BOOT_READ_MS = 800; READ_RETRY_MS = 100; });
  go = true;
  const note = page.locator('[data-soft-read]').first();
  await expect(note).toBeVisible({ timeout: 60000 });
  const n = files.length;
  const line = note.locator('p').first();
  await expect(line).toContainText(n + ' tables could not be read (');
  await expect(line).toContainText((n - 3) + ' connection failed');
  await expect(line).toContainText('3 timed out');
  await expect(line).toContainText('Everything else is up to date.');
  await expect(line).not.toContainText(' and the ');
  await expect(note.locator('button[data-reload]')).toHaveText('Try again');
  const sum = note.locator('details > summary');
  await expect(sum).toHaveText('Show which');
  expect((await sum.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect((await note.locator('button[data-reload]').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(note.locator('details li')).toHaveCount(n);
  await expect(note.locator('details li').first()).not.toBeVisible();
  await sum.click();
  await expect(note.locator('details li').first()).toBeVisible();
  const title = await page.locator('#livepill').getAttribute('title');
  expect(title).toContain(n + ' tables could not be read (');
  expect(title).not.toContain(' and the ');
});
