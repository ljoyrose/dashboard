// Features on/off (8 Dec 2026, the owner: "yes build the switch page"). The Settings card only links to the owner page,
// where her own Google account turns parts of the save system on or off. Invented addresses only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const ROOT = path.resolve(__dirname, '..', '..');
const SAVE = 'https://script.google.com/macros/s/SAMPLE-fake-address/exec';
const OWNER = 'https://script.google.com/macros/s/SAMPLE-owner-page/exec';
const SECTION = OWNER + '?page=approve&section=switches';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function ownerWorld() {
  const d = buildWorld();
  d.file('adm-fv', 'BLD-field_visibility.csv',
    'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason\nfv-t1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,rows\n',
    { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return d;
}
const asOwner = base.extend({ world: async ({}, use) => use(ownerWorld()) });

async function openCard(page) {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await tabClick(page, '#nav button[data-go="admin"]');
  await expect(page.locator('[data-adm-open="features"] span').first()).toHaveText('Features on/off');
  await page.locator('[data-adm-open="features"]').click();
}

asOwner('Settings has a Features on/off card that opens the owner page section @regression', async ({ page }) => {
  await openCard(page);
  await page.evaluate((u) => { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.owner.url', u.replace('SAMPLE-fake-address', 'SAMPLE-owner-page')); }, SAVE);
  await page.evaluate(() => go('admin/features', false));
  const link = page.locator('#adm-features a.btn', { hasText: 'Open features on/off' });
  await expect(link).toHaveAttribute('href', SECTION);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(page.locator('#adm-features')).toContainText('Changes apply from the next save. Reload any open screen to see them');
});

asOwner('with no owner page address the card says where to add it, never a dead end', async ({ page }) => {
  await openCard(page);
  await page.evaluate((u) => { localStorage.setItem('cdhub.sink.url', u); go('admin/features', false); }, SAVE);
  await expect(page.locator('#adm-features')).toContainText('Owner page link not set up yet');
  await expect(page.locator('#adm-features [data-go="admin/owner-url"]')).toBeVisible();
});

base('the owner page has the section; neither page names the script settings store', () => {
  const approve = read('cdhub-write/apps-script/ApprovePage.html');
  expect(approve).toContain('id="switches"');
  expect(approve).toContain("section==='switches'");
  expect(approve).toContain('Changes apply from the next save. Reload any open screen to see them.');
  expect(approve).toContain('ui_switchSet');
  for (const rel of ['cdhub-write/apps-script/ApprovePage.html', 'cdhub/admin.js']) {
    expect(read(rel), rel).not.toMatch(/script properties/i);
  }
});
