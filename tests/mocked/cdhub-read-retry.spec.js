// One more try, and a soft failure for a table the first screen does not need (OV13, 3 Dec 2026). The owner's phone
// showed "read failed · updated 8 min ago" while temperature saves were slow. A Drive read that times out or is answered
// busy (429) or with a server error (5xx) is now tried once more; a later table that still fails keeps the copy on
// screen with a soft note; the pill's tooltip and the yellow card name the table and the reason. Invented data only.
const { test, expect } = require('../support/test');

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 60000 });
};
async function fullRead(page) {
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !LOAD.copy, null, { timeout: 60000 });
  await expect.poll(() => page.evaluate(async () => !!(await copyGet()))).toBe(true);
}
const fileOf = (w, name) => w.files.find((x) => x.name === name);

test('Drive busy (429) past the quick retries, then OK: the read tries once more and the hub opens live @regression @live', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(90000);
  allowedConsole.push(/status of 429/);
  const f = fileOf(guard.world, 'BLD-subject.csv');   // a first-screen table
  guard.world.failFor = f.id;
  guard.world.failWith = { status: 429, reason: 'rateLimitExceeded', message: 'Sample busy', times: 4 };   // all of googleFetch's own tries
  await page.goto('cdhub/');
  await page.evaluate(() => { READ_RETRY_MS = 200; });
  await signIn(page);
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 30000 });
  await expect(page.locator('#main')).not.toContainText('could not be read');
  expect(guard.world.calls.filter((c) => c.url.includes(f.id)).length).toBe(5);
  expect(await page.evaluate(() => (T['BLD-subject.csv'] || []).length)).toBeGreaterThan(0);
});

test('a read that times out is tried once more and the hub opens live @regression', async ({ page, guard }) => {
  test.setTimeout(60000);
  const f = fileOf(guard.world, 'BLD-subject.csv');
  let n = 0;
  await page.route((u) => u.pathname.endsWith('/files/' + f.id), async (route) => {
    n++;
    if (n === 1) { await new Promise((r) => setTimeout(r, 2500)); return route.fallback().catch(() => {}); }   // answers after the page gave up
    return route.fallback();
  });
  await page.goto('cdhub/');
  await page.evaluate(() => { BOOT_READ_MS = 1000; READ_RETRY_MS = 200; });
  await signIn(page);
  await expect(page.locator('#livepill')).toContainText(/live/, { timeout: 30000 });
  await expect(page.locator('#main')).not.toContainText('could not be read');
  expect(n).toBe(2);
});

test('a later table that still fails behind the copy keeps the copy, says so softly with the table and the reason, and the read is not flagged failed @regression', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(90000);
  allowedConsole.push(/status of 500/);
  await page.goto('cdhub/');
  await signIn(page);
  await fullRead(page);
  const f = fileOf(guard.world, 'BLD-sale.csv');   // an enquiries table: not needed for the first screen
  f.content += '\n';   // changed in Drive, so it is read again
  guard.world.failFor = f.id;
  guard.world.failWith = { status: 500, reason: 'backendError', message: 'Sample failure' };
  await page.evaluate(() => { READ_RETRY_MS = 200; });
  await page.reload();
  await page.evaluate(() => { READ_RETRY_MS = 200; });
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && !LOAD.copy && !READING, null, { timeout: 60000 });
  const s = await page.evaluate(() => ({ stale: LOAD.stale || '', later: LOAD.later, sale: Array.isArray(T['BLD-sale.csv']) }));
  expect(s).toEqual({ stale: '', later: 'ok', sale: true });
  await expect(page.locator('#livepill')).not.toContainText('read failed');
  await expect(page.locator('#livepill')).toHaveAttribute('title', /Could not read just now: the sale table \(Google error 500\)/);
  await expect(page.locator('[data-soft-read]').first()).toContainText('the sale table (Google error 500)');
});

test('a first-screen table that fails behind the copy: the pill tooltip and the yellow card name the table and the reason @regression', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(90000);
  allowedConsole.push(/status of 500/);
  await page.goto('cdhub/');
  await signIn(page);
  await fullRead(page);
  const f = fileOf(guard.world, 'BLD-subject.csv');
  f.content += '\n';
  guard.world.failFor = f.id;
  guard.world.failWith = { status: 500, reason: 'backendError', message: 'Sample failure' };
  await page.reload();
  await page.evaluate(() => { READ_RETRY_MS = 200; });
  await expect(page.locator('#livepill')).toContainText('read failed', { timeout: 60000 });
  await expect(page.locator('#livepill')).toHaveAttribute('title', /Could not read the subject table: Could not be read \(500/);
  await expect(page.locator('#main')).toContainText('The live read failed on the subject table');
  await expect(page.locator('#main')).toContainText('Showing the copy on this device');
});
