// The owner 2 Dec 2026: "if I'm logged out I should not see [anything] and only see the login screen." An open hub whose
// hour-long Google sign-in ran out went on showing every record. Pretend Google and Drive; invented records only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

async function expire(page) {
  await page.evaluate(() => {
    auth.requestSilent = () => false;   // Google cannot renew it quietly (signed out of Google, or the browser blocks it)
    TOKEN_EXP = Date.now() - 1000;      // the hour has run out
    hubExpiryCheck();                   // what the page does by itself every 15 s and when it is shown again
  });
}

test('an open hub whose Google sign-in runs out shows only the sign-in, and keeps what waits to send @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const cards = page.locator('#rows article.dc');
  await expect(cards.first()).toBeVisible();
  const name = (await cards.first().locator('h3, .nm').first().textContent()).trim();
  await page.evaluate(() => localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'rid-wait-0001', at: new Date().toISOString(), body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-1' } } }])));
  await expire(page);
  await expect(page.locator('html')).toHaveClass(/dash-locked/);
  await expect(page.locator('#signinbtn')).toBeVisible();
  await expect(page.locator('#rows article.dc')).toHaveCount(0);   // the records have left the screen and memory
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(T).length)).toBe(0);
  await expect(page.locator('body')).toContainText('Your Google sign-in has ended');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(1);   // kept, not deleted
  // signing in again brings the hub back
  await page.locator('#signinbtn').click();
  await expect(page.locator('html')).not.toHaveClass(/dash-locked/);
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc').first()).toBeVisible();
});

test('a quiet renewal is asked a few minutes before the hour ends, and the hub stays when it works', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc').first()).toBeVisible();
  const asked = await page.evaluate(() => { let n = 0; auth.requestSilent = () => { n++; return true; }; TOKEN_EXP = Date.now() + 120000; hubExpiryCheck(); hubExpiryCheck(); return n; });
  expect(asked).toBe(1);   // once per sign-in, not every 15 s
  await expect(page.locator('html')).not.toHaveClass(/dash-locked/);
  await expect(page.locator('#rows article.dc').first()).toBeVisible();
});
