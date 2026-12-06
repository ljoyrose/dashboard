// Breed Better > More > My system (the owner 4 Dec 2026): her rules in plain words, never rule code ("in:yes|ok", "any",
// "test=...;certainty=..."), and every list shows where Add and Amend will be, disabled with the reason, until saving set-up
// is switched on. Invented animals and rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

test('My system shows answers in plain words and a disabled Add and Amend on every list, with the reason @regression @live', async ({ page }) => {
  await page.goto('cdhub/#/breed/system');
  await page.locator('#signinbtn').click();
  const root = page.locator('#bbRoot');
  await expect(root.locator('h3')).toHaveText('My system');
  for (const d of await root.locator('details.bb-band').all()) await d.locator('summary').click();
  const words = (await root.innerText()).replace(/\s+/g, ' ');
  expect(words).not.toMatch(/\b(is|in|range):|\||;certainty=|\btest=/);
  await expect(root.locator('[data-bb-sys-answer]').first()).toBeVisible();
  for (const what of ['scheme', 'section', 'check', 'answer']) await expect(root.locator(`[data-bb-sys-amend^="${what}:"]`).first()).toBeDisabled();
  for (const what of ['section', 'check', 'answer']) {
    const add = root.locator(`[data-bb-sys-add^="${what}:"]`).first();
    await expect(add).toBeDisabled();
    await expect(add.locator('xpath=..')).toContainText(/Saving set-up is not switched on yet\.|Saving is not set up yet\./);
  }
});
