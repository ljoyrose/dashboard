// The record card's alerts (only what needs doing, each opening its section) and its row of section chips (each opens
// and jumps to its section). Both stay off the paper. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard } = require('../support/dog-jobs-world');

test('@regression record card alerts: late and due jobs show at the top; selecting one opens Repeating', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const al = c.locator('[data-k="alerts"]');
  await expect(al.locator('[data-card-go]')).toHaveText(['2 late', '1 due']);
  await expect(c.locator('details.dj-rep')).not.toHaveAttribute('open', '');
  await al.getByRole('button', { name: '2 late' }).click();
  await expect(c.locator('details.dj-rep')).toHaveAttribute('open', '');
  await expect(c.locator('[data-ddue="brush_bath_clip"]')).toBeVisible();
});

test('@regression record card chips: one row of the sections there are; each opens and jumps to its section', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  const chips = c.locator('[data-k="chips"] [data-card-go]');
  await expect(chips).toHaveText(['Today', 'Repeating', 'Medicines', 'Weight', 'Notes', 'Vaccines', 'Records', 'Links']);   // no photos: no Photos chip
  await expect(c.locator('details[data-k="records"]')).not.toHaveAttribute('open', '');
  await c.locator('[data-k="chips"]').getByRole('button', { name: 'Records' }).click();
  await expect(c.locator('details[data-k="records"]')).toHaveAttribute('open', '');
  await expect(c.locator('[data-k="records"] [data-k="chip"]')).toBeInViewport();
  await c.locator('[data-k="chips"]').getByRole('button', { name: 'Medicines' }).click();
  await expect(c.locator('details.meds')).toHaveAttribute('open', '');
});

test('@regression record card at 412px: chips and alerts are 44px taps that wrap inside the card, nothing scrolls sideways, and neither prints', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  const c = await openCard(page, HUBS, guard);
  const box = await c.boundingBox();
  const tops = await c.locator('[data-k="chips"] [data-card-go]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.height, r.left, r.right]; }));
  expect(tops.length).toBe(8);
  for (const t of tops) { expect(t[0]).toBeGreaterThanOrEqual(44); expect(t[1]).toBeGreaterThanOrEqual(box.x); expect(t[2]).toBeLessThanOrEqual(box.x + box.width); }
  for (const b of await c.locator('[data-k="alerts"] [data-card-go]').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.emulateMedia({ media: 'print' });
  await expect(c.locator('[data-k="chips"]')).toBeHidden();
  await expect(c.locator('[data-k="alerts"]')).toBeHidden();
});
