// Litters: no dead ends (30 Nov 2026). A litter row and its pup count open that litter's card; the card links the dam,
// the sire and every pup to their dog cards, and a pup's dog card links back to its birth litter. Invented rows only
// (tests/fixtures/bld: lit-test-1, Test Dog One x Test Dog Two, Test Pup One).
const { test, expect } = require('../support/test');
const { tabClick } = require('../support/tabs');

async function signIn(page) {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
}

test('a litter row opens its card: dam, sire and pups link to dog cards, and a pup links back to its litter @regression @live', async ({ page }) => {
  await signIn(page);
  await tabClick(page, '#nav button[data-go="litters"]');
  const open = page.locator('#lrows a[data-lit-open="lit-test-1"]');
  await expect(open).toBeVisible();
  await open.click();
  await expect(page).toHaveURL(/#\/litters\/lit-test-1$/);
  const card = page.locator('section.litcard[data-litter="lit-test-1"]');
  await expect(card).toBeVisible();
  await expect(card.locator('a[data-lit-dog="sub-test-dog-1"]')).toHaveText('Test Dog One');
  await expect(card.locator('a[data-lit-dog="sub-test-dog-2"]')).toHaveText('Test Dog Two');
  await expect(card.locator('h4')).toHaveText('Pups (1)');
  await card.locator('a[data-lit-pup="sub-test-pup-1"]').click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-pup-1$/);
  const back = page.locator('article.dc[data-dog="sub-test-pup-1"] a[data-birth-litter="lit-test-1"]');
  await expect(back).toContainText('Born in:');
  await back.click();
  await expect(page.locator('section.litcard[data-litter="lit-test-1"]')).toBeVisible();
  await page.locator('section.litcard a[data-lit-back]').click();
  await expect(page).toHaveURL(/#\/litters$/);
  await expect(page.locator('section.litcard')).toHaveCount(0);
});

test('the pup count opens the same card; every litter link is at least 44 px tall', async ({ page }) => {
  await signIn(page);
  await tabClick(page, '#nav button[data-go="litters"]');
  await page.locator('#lrows a[aria-label="1 pups: open the litter"]').click();
  await expect(page.locator('section.litcard[data-litter="lit-test-1"]')).toBeVisible();
  for (const loc of [page.locator('#lrows a.litopen').first(), page.locator('section.litcard a.litdog').first(), page.locator('section.litcard a[data-lit-back]')]) {
    const box = await loc.boundingBox();
    expect(box.height, 'tap target').toBeGreaterThanOrEqual(44);
  }
});

test('an unknown litter address shows the list, never a blank card', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => { location.hash = '#/litters/lit-not-there'; });
  await expect(page.locator('#lrows tr')).not.toHaveCount(0);
  await expect(page.locator('section.litcard')).toHaveCount(0);
});
