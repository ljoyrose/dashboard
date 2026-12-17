// Money Hub long pages get a group menu, as on CD Hub's Compliance page (the owner, 17 Dec 2026). Pretend Google and Drive,
// invented sample entities only.
const { test, expect } = require('../support/test');

test.beforeEach(async ({ page }) => {
  await page.goto('money/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
});
const names = async (page) => (await page.locator('#view .sm-g > h2').allTextContents()).map((t) => t.replace(/\s+\d+\s*$/, ''));

test('one company: Accounts, Cash ahead, Tax and dates, To-dos, each counted; Show jumps and resets', async ({ page }) => {
  await page.evaluate(() => { location.hash = '#/e/TESTCO'; });
  await expect(page.locator('#view select[data-sm]')).toBeVisible();
  expect(await names(page)).toEqual(['Accounts', 'Cash ahead', 'Tax and dates', 'To-dos']);
  for (const t of await page.locator('#view .sm-g > h2').allTextContents()) expect(t).toMatch(/\d+\s*$/);
  const pick = page.locator('#view select[data-sm]');
  await pick.selectOption({ label: 'Tax and dates' });
  await expect(pick).toHaveValue('');
  await expect(page.locator('#view .sm-g').nth(2).locator('h3', { hasText: 'Tax and debts' })).toBeInViewport();
});

test('Control: Files and statements, Checks and jobs, Connections', async ({ page }) => {
  await page.evaluate(() => { location.hash = '#/control'; });
  await expect(page.locator('#view select[data-sm]')).toBeVisible();
  expect(await names(page)).toEqual(['Files and statements', 'Checks and jobs', 'Connections']);
  await expect(page.locator('#view .sm-g').nth(0).locator('h3', { hasText: 'Statements to drop' })).toHaveCount(1);
});

test('if section-menu.js cannot load, the company page still shows every group with a counted heading', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await page.goto('money/#/e/TESTCO');
  await page.reload(); // a hash change keeps the page, and section-menu.js, that the sign-in already loaded
  await expect(page.locator('#view h2').first()).toBeVisible();
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  const heads = await page.locator('#view h2').allTextContents();
  expect(heads.map((t) => t.replace(/\s+\d+\s*$/, ''))).toEqual(['Accounts', 'Cash ahead', 'Tax and dates', 'To-dos']);
  for (const t of heads) expect(t).toMatch(/\d+\s*$/);
});
