// FEWER, PLAINER WORDS on The round (4 Dec 2026, the owner: "many sentences are not needed"; side notes last). The saving card
// says only what to know, and the one line about this device sits last. Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { openDevice } = require('../support/fold-open');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
test('The round: no sign-in note, the device line last and short, the room limit in one short line @regression', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/#/round');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
  await page.evaluate(() => { history.replaceState(null, '', '#/round'); go('round', false); });
  const main = page.locator('#main');
  await expect(main).not.toContainText('A staff code is not needed');
  await expect(main).not.toContainText('On this device:');
  await expect(main).not.toContainText('one or the other');
  await expect(main).toContainText('Over the limit: 3 medium. Takes 3 small, 2 medium or 1 large.');
  await openDevice(page);
  await expect(page.locator('#devicePanel')).not.toContainText('A staff code is not needed');
  await expect(page.locator('#devicePanel')).not.toContainText('On this device:');
  await expect(page.locator('#devicePanel')).not.toContainText('one or the other');
  const card = page.locator('#sinkcard');
  const line = card.locator('[data-device-line]');
  await expect(line).toHaveText('Saving is not set up on this device.');
  expect(await card.evaluate((c) => c.lastElementChild.hasAttribute('data-device-line'))).toBe(true);
});
