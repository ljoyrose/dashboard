// Medicines on the dog card (1 Dec 2026, no dead ends): a failed save says "Not saved: …" on its own line in the hub's
// words, the button keeps its label, and what was typed stays in the form. Invented rows; pretend Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

test('a medicine that cannot be saved says Not saved on its own line and keeps what was typed @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await HUBS.cdhub.open(page, guard);
  await page.route(/upload\/drive\/v3\/files\//, (route) => route.fulfill({ status: 500, body: 'pretend failure' }));
  await page.evaluate(() => go('dogs/sub-test-dog-1'));
  const card = page.locator('article.dc[data-dog="sub-test-dog-1"]');
  await card.locator('details.meds > summary').click();
  const f = card.locator('details.meds form.dcs-form');
  const label = await f.locator('button[type=submit]').textContent();
  await f.locator('input[name=product]').fill('Pretend wormer');
  await f.locator('button[type=submit]').click();
  await expect(f.locator('[data-med-msg] [data-saved="bad"]')).toContainText('Not saved: the medicines list');
  await expect(f.locator('button[type=submit]')).toHaveText(label);
  await expect(f.locator('button[type=submit]')).toBeEnabled();
  await expect(f.locator('input[name=product]')).toHaveValue('Pretend wormer');
});
