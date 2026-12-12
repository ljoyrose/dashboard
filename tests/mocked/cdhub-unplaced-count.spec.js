// The list of dogs not yet placed (Today › Every dog on site is in a cabin): its count opens The round, where they are placed,
// so the "not yet" count is never a chip that opens nothing (usability guard dead rule, 4 Dec 2026). Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test('the count of dogs not yet placed opens The round', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  await page.goto('cdhub/#/today/unplaced');
  const n = page.locator('#tpanel h4 a.cnt');
  await expect(n).toHaveText(/^\d+$/);
  await expect(n).toHaveAttribute('aria-label', /not yet placed: place them on The round$/);
  await n.click();
  await expect(page).toHaveURL(/#\/round$/);
  await expect(page.locator('#main h2', { hasText: 'The round' })).toBeVisible();
});
