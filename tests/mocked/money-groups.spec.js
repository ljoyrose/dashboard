// Money Hub: one company's page gets a group menu, as on CD Hub's Compliance page (the owner, 17 Dec 2026). Pretend Google and Drive,
// invented sample entities only.
const { test, expect } = require('../support/test');

test.beforeEach(async ({ page }) => {
  await page.goto('money/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
});
const names = async (page) => (await page.locator('#view h2.cg').allTextContents()).map((t) => t.replace(/\s*\d*\s*$/, '')); // the count, or an empty pill for 0

test('one company: Balances, Cash ahead, Tax and dates, To-dos, each counted; Show jumps and resets', async ({ page }) => {
  await page.evaluate(() => { location.hash = '#/e/TESTCO'; });
  await expect(page.locator('#view select[data-sm]')).toBeVisible();
  expect(await names(page)).toEqual(['Balances', 'Cash ahead', 'Tax and dates', 'To-dos']);
  await expect(page.locator('#view h2.cg .cnt')).toHaveCount(4); // each counted; a count of 0 is an empty, hidden pill
  const pick = page.locator('#view select[data-sm]');
  await pick.selectOption({ label: 'Tax and dates' });
  await expect(pick).toHaveValue('');
  await expect(page.locator('#view h3', { hasText: 'Tax and debts' })).toBeInViewport();
});

test('if section-menu.js cannot load, the company page still shows every group under its title', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await page.goto('money/#/e/TESTCO');
  await page.reload(); // a hash change keeps the page, and section-menu.js, that the sign-in already loaded
  await expect(page.locator('#view h3', { hasText: 'Tax and debts' })).toBeVisible();
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  // Plain titles until the menu loads, at the page's own group level (h2; since #1515). The To-dos card keeps its own h3 title.
  for (const n of ['Balances', 'Cash ahead', 'Tax and dates', 'To-dos']) await expect(page.locator('#view h2').filter({ hasText: new RegExp('^' + n + '$') })).toHaveCount(1);
});
