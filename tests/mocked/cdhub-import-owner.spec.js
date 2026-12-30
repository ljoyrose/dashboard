const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

function world(on) {
  const d = buildWorld();
  if (on) d.file('x', 'BLD-field_visibility.csv', 'k\n1\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return d;
}
const asOn = base.extend({ world: async ({}, use) => use(world(true)) });
const asOff = base.extend({ world: async ({}, use) => use(world(false)) });

async function ready(page) {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
}

for (const [who, t, seen] of [['someone who is not the owner is told so', asOff, false], ['the owner gets the page', asOn, true]]) {
  t('Import & export opened by its address: ' + who, async ({ page }) => {
    await ready(page);
    await page.evaluate(() => { location.hash = '#/imports'; });
    if (seen) await expect(page.locator('#impImport')).toBeVisible();
    else await expect(page.locator('#main')).toContainText('Only the owner sees Settings.');
    await expect(page.locator('#main [data-imp-file]')).toHaveCount(seen ? 1 : 0);
  });
}
