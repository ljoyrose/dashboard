// Dog card wording (1 Dec 2026, no dead ends): a change button says Amend; empty parts say what to do. Invented rows only.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

test('a dog card says Amend, not Edit; an empty chip says Add chip; no weighings says what to do', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-test-pup-1'));
  await expect(page.locator('article.dc[data-dog="sub-test-pup-1"]')).toBeVisible();
  await page.evaluate(() => { const d = CD._byId['sub-test-pup-1']; d.chip = ''; d.weights = []; drawDogs(); });
  const card = page.locator('article.dc[data-dog="sub-test-pup-1"]');
  await expect(card.locator('[data-dog-edit]')).toHaveText('Amend');
  await expect(card.locator('[data-k="chip"] button')).toHaveText('Add chip');
  await expect(card.locator('[data-k="wempty"]')).toHaveText('No weighings yet. Add the first one below.');
  await card.locator('[data-dog-edit]').click();
  await expect(card.getByRole('button', { name: 'Save amendment' })).toBeVisible();
});
