// No dead ends (1 Dec 2026): an empty list says what belongs there and offers the way to add it.
// Rules: "Add a rule" opens the rule box. Kept photos: points to The round. Videos: points to the form below. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { partsFor } = require('../support/lazy');

test('empty rules, kept photos and videos each offer the way to add one @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'compliance');   // Compliance's on-demand parts, so the page is drawn at once
  await page.evaluate(() => { T['BLD-breeding_rule.csv'] = []; go('compliance', false); document.querySelectorAll('#main details').forEach((d) => { d.open = true; }); });
  await page.locator('[data-ctab="rec"]').click();
  await expect(page.locator('[data-pr-empty] a[href="#/round"]')).toHaveText('Open The round');
  await page.evaluate(() => { document.querySelector('#compAdd details').open = false; });
  await page.locator('[data-ctab="rules"]').click();
  await page.locator('[data-rules-empty] a', { hasText: 'Add a rule' }).click();
  await expect(page.locator('#compAdd details')).toHaveAttribute('open', '');
  await expect(page.locator('#brVal')).toBeFocused();
  await page.evaluate(() => go('dogs', false));
  const vids = page.locator('details[data-k="videos"]').first();
  await vids.locator('summary').click();
  await expect(vids.locator('[data-k="vempty"]')).toHaveText('No video yet. Add one below.');
  await expect(vids.locator('button[type="submit"]', { hasText: 'Add video' })).toBeVisible();
});
