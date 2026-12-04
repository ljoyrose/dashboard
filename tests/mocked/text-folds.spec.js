// FEWER, PLAINER WORDS inside the Compliance folds (4 Dec 2026, the owner: "many sentences are not needed, others nonsense").
// With every fold open, each help line is 20 words or fewer and names no internals. Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
test('Compliance folds: every help line is short, plain and names no internals @regression', async ({ page }) => {
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/#/compliance');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait', null, { timeout: 20000 });
  await page.evaluate(() => { history.replaceState(null, '', '#/compliance'); go('compliance', false); });
  await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
  const main = page.locator('#main');
  for (const gone of ['A room takes one alternative', 'meds.given_by.default', 'Every column is printed', '(Daily jobs, Non-daily jobs', 'confirmed as matching it',
    'earlier litters stay judged by the old one']) await expect(main, gone).not.toContainText(gone);
  for (const now of ['Medicines given, for an inspector.', 'Check records for one month, for an inspector.', 'Nothing saves until you press Import.',
    'An inspector sees a photo only after you approve it.', 'Only the owner can save.']) await expect(main, now).toContainText(now);
  const helps = await page.evaluate(() => Array.from(document.querySelectorAll('#main .help')).map((e) => e.innerText.trim()).filter(Boolean));
  for (const t of helps) {
    expect(t.split(/\s+/).length, t).toBeLessThanOrEqual(20);
    expect(t, t).not.toMatch(/\bBLD-|\.csv\b|\bsave script\b|\b[a-z]+_[a-z_]+\b|\b[a-z]+\.[a-z_]+\.[a-z_]+\b/);
  }
});
