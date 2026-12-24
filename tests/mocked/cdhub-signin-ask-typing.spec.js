// The "Sign in again" box never opens over a box being typed in: it waits until that box is left, then shows.
// Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.use({ viewport: { width: 390, height: 800 } });

test('the Sign in again box waits while a Round reading is being typed, keeps focus and value, and shows once the box is left @regression', async ({ page, guard }) => {
  await require('../support/dog-photo-world').statusNoVersion(page);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.evaluate(() => go('round'));
  const boxes = page.locator('#main .tmp input');
  const last = boxes.nth((await boxes.count()) - 1);
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await last.type('1');
  const y = await page.evaluate(() => scrollY);
  await page.evaluate(() => { SINK_GOOGLE_NO = true; hubOwnerSignInAsk(); });   // a send found the sign-in ended
  await page.waitForTimeout(500);
  await expect(page.locator('[data-owner-signin]')).toHaveCount(0);
  await expect(last).toBeFocused();
  await last.type('2.5');
  await expect(last).toHaveValue('12.5');
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await page.evaluate(() => document.activeElement.blur());
  await expect(page.locator('[data-owner-signin]')).toHaveCount(1);
  await expect(page.locator('[data-owner-signin] [data-owner-signin-go]')).toBeFocused();
});

test('moving from one reading box to the next keeps the Sign in again box waiting @regression', async ({ page, guard }) => {
  await require('../support/dog-photo-world').statusNoVersion(page);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.evaluate(() => go('round'));
  const boxes = page.locator('#main .tmp input');
  await boxes.nth(0).click();
  await page.evaluate(() => { SINK_GOOGLE_NO = true; hubOwnerSignInAsk(); });
  await boxes.nth(1).click();
  await page.waitForTimeout(700);
  await expect(page.locator('[data-owner-signin]')).toHaveCount(0);
  await expect(boxes.nth(1)).toBeFocused();
});
