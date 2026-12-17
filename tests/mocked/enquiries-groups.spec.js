// Enquiries long pages get a group menu, as on CD Hub's Compliance page (the owner, 17 Dec 2026). Invented example rows only.
const { test, expect } = require('../support/test');

test.beforeEach(async ({ page }) => {
  await page.goto('enquiries/');
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('[data-count="hot"]')).toBeVisible();
});

test('Home: three counted groups; the Show menu jumps and resets', async ({ page }) => {
  const heads = page.locator('#view .sm-g > h3');
  await expect(heads).toHaveCount(3);
  expect((await heads.allTextContents()).map((t) => t.replace(/\s+\d+\s*$/, ''))).toEqual(['Act now', 'Pipeline', 'Results and litters']);
  for (const t of await heads.allTextContents()) expect(t).toMatch(/\d+\s*$/);
  const pick = page.locator('#view select[data-sm]');
  await pick.selectOption({ label: 'Results and litters' });
  await expect(pick).toHaveValue('');
  await expect(page.locator('[data-card="results"]')).toBeInViewport();
});

test('Results: one group per month with data; the no-data months fold into one line', async ({ page }) => {
  await page.goto('enquiries/#/results');
  const heads = await page.locator('#view .sm-g > h3').allTextContents();
  expect(heads.at(-1)).toMatch(/^No data\s+\d+\s*$/);
  const fold = page.locator('#view details[data-nodata]');
  await expect(fold).toHaveCount(1);
  await expect(fold).not.toHaveAttribute('open', /.*/);
  await expect(fold.locator('summary')).toContainText('Jun 2026');
  await expect(page.locator('#view [data-results-month="2026-03"]')).toBeVisible();
  await expect(page.locator('#view [data-results-month="2026-06"]')).toBeHidden();
});

test('if section-menu.js cannot load, Home and Results still show every group with a counted heading', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await page.goto('enquiries/#/home');
  await page.reload(); // a hash change keeps the page, and section-menu.js, that the sign-in already loaded
  await expect(page.locator('[data-card="hot"]')).toBeVisible();
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  const heads = await page.locator('#view > h3, #view h3').allTextContents();
  expect(heads.map((t) => t.replace(/\s+\d+\s*$/, ''))).toEqual(['Act now', 'Pipeline', 'Results and litters']);
  for (const t of heads) expect(t).toMatch(/\d+\s*$/);
  await page.evaluate(() => { location.hash = '#/results'; });
  await expect(page.locator('#view [data-results-month="2026-03"]')).toBeVisible();
  await expect(page.locator('#view h3', { hasText: /^No data/ })).toHaveCount(1);
});
