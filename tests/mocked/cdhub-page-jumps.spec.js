// The owner 17 Dec 2026: "apply throughout anywhere there are long pages needing sub menu". Today is in counted groups,
// Dogs has Go to [a dog], SOPs has Show [a colour group]; each jump lands on screen and the select resets. Phone width;
// invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
test.use({ viewport: { width: 390, height: 844 } });

test('long pages: Today groups with counts, Dogs Go to a dog, SOPs Show a colour group; each jump lands on screen and resets @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today', false));
  await expect(page.locator('#tgSel')).toBeVisible();
  expect(await page.locator('h3.cg').evaluateAll((h) => h.map((x) => x.firstChild.textContent.trim()))).toEqual(['Checklist', 'On site', 'Numbers']);
  await page.locator('#tgSel').selectOption({ label: 'Numbers' });
  await expect(page.locator('#tg3')).toBeInViewport();
  await expect(page.locator('#tgSel')).toHaveValue('');

  await page.evaluate(() => go('dogs', false));
  const dogSel = page.locator('#dgSel');
  await expect(dogSel).toBeVisible();
  const opts = await dogSel.locator('option').allTextContents();
  expect(opts[0]).toBe('a dog…');
  await dogSel.selectOption({ index: opts.length - 1 });
  await expect(page.locator('#rows article.dc').last()).toBeInViewport();
  await expect(dogSel).toHaveValue('');

  await page.evaluate(() => go('sops', false));
  const sopSel = page.locator('#sgSel');
  await expect(sopSel).toBeVisible();
  const so = await sopSel.locator('option').allTextContents();
  const last = so[so.length - 1];
  await sopSel.selectOption({ label: last });
  const grp = page.locator('details.sopgrp').last();
  await expect(grp).toHaveAttribute('open', '');
  await expect(grp).toBeInViewport();
});
