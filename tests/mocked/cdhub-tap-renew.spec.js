// In the last 10 minutes of the sign-in, the next tap on the page (not in a box being typed in) renews it quietly, once per
// sign-in, in a browser tab and in the installed app. Invented rooms; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { unfold } = require('../support/fold-open');

async function open(page, guard, app) {
  if (app) await page.addInitScript(() => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: *standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q)); });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('round'));
}
const calls = (page) => page.evaluate(() => window.__GIS_CALLS.request);
const nearEnd = (page) => page.evaluate(() => { TOKEN_EXP = Date.now() + 8 * 60000; });

test('browser tab: a tap in the last 10 minutes renews the sign-in quietly @regression', async ({ page, guard }) => {
  await open(page, guard, false);
  await page.evaluate(() => { window.__GIS_MODE = 'silent-ok'; });
  await nearEnd(page);
  const before = await calls(page);
  await page.locator('#main h2').first().click();
  await expect.poll(() => calls(page)).toBe(before + 1);
  await expect.poll(() => page.evaluate(() => TOKEN_EXP - Date.now() > 50 * 60000)).toBe(true);
});

test('installed app: a tap in the last 10 minutes renews the sign-in; a refused try is tried once only and noted as installed app @regression', async ({ page, guard }) => {
  await open(page, guard, true);
  await nearEnd(page);
  const before = await calls(page);
  await page.locator('#main h2').first().click();
  await expect.poll(() => calls(page)).toBe(before + 1);   // refused: the pretend Google refuses a silent try by default
  await expect.poll(() => page.evaluate(() => hubRenewing)).toBe(false);
  await page.locator('#main h2').first().click();
  await page.waitForTimeout(300);
  expect(await calls(page)).toBe(before + 1);   // once per sign-in
  expect(await page.evaluate(() => renewFailText())).toMatch(/\(installed app\)$/);
});

test('a tap into a reading box, or one long before the end, never starts a renewal @regression', async ({ page, guard }) => {
  await open(page, guard, false);
  await page.evaluate(() => { window.__GIS_MODE = 'silent-ok'; });
  await page.waitForFunction(() => LOAD.later === 'ok');
  await unfold(page.locator('#main .tmp input'));
  const before = await calls(page);
  await page.locator('#main h2').first().click();   // 10 minutes or more left
  await nearEnd(page);
  await page.locator('#main .tmp input').first().click();   // typing a reading
  await page.waitForTimeout(300);
  expect(await calls(page)).toBe(before);
});
