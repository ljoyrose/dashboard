// The grouped dog card on a phone (the owner approved the design 2 Dec 2026, phone first): both views, every group open,
// a year open: nothing scrolls sideways, every tap is 44px. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard } = require('../support/dog-jobs-world');

async function noSideScroll(page, c) {
  const m = await c.locator('[data-k="daily"]').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  expect(m.sw, 'no side scroll in the jobs').toBeLessThanOrEqual(m.cw);
  expect(m.doc, 'no side scroll on the page').toBeLessThanOrEqual(0);
}

test('grouped with every group open, a year open, and one by one: no sideways scroll and 44px taps on a phone @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  await expect(c).toBeVisible();
  const shut = c.locator('details.dj-grp:not([open]) summary');
  for (let n = await shut.count(); n > 0; n = await shut.count()) await shut.first().click();
  await expect(c.locator('details.dj-grp:not([open])')).toHaveCount(0);
  await c.getByRole('button', { name: 'Year view' }).click();
  await expect(c.locator('[data-dday-year-view]')).toBeVisible();
  await noSideScroll(page, c);
  const small = await c.locator('[data-k="daily"]').evaluate((el) => Array.from(el.querySelectorAll('button, summary, select, input')).filter((b) => b.offsetParent).map((b) => [b.textContent.trim().slice(0, 20) || b.getAttribute('aria-label'), b.getBoundingClientRect().height]).filter((x) => x[1] < 44));
  expect(small, 'every tap 44px tall').toEqual([]);
  await c.getByRole('button', { name: 'One by one' }).click();
  await expect(page.locator('#rows article.dc[data-dog="sub-g1"] [data-dj-shown="one"]')).toBeVisible();
  await noSideScroll(page, page.locator('#rows article.dc[data-dog="sub-g1"]'));
});
