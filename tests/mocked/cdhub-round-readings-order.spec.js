// The Round's Readings table (the owner 19 Dec 2026: "the table is not in the order inputted"; a room with no reading was left
// out). The table lists every room in the order its temperatures are typed on the Round, whatever the sheet order, and a room
// with no reading today says due for AM and PM. Invented rooms; pretend Drive and save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');

for (const width of [390, 780]) {
  test(`the Readings table follows the Round's entry order, not the sheet's, and lists a room with no reading as due (${width}px) @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.later === 'ok');
    await tabClick(page, '#nav button[data-go="round"]');
    await page.evaluate(() => { CD.areas = CD.areas.slice().reverse(); go('round', false); });   // the sheet in another order
    const entry = await page.evaluate(() => {
      const seen = []; document.querySelectorAll('#main .tmin[data-area]').forEach((i) => { const a = i.getAttribute('data-area'); if (seen.indexOf(a) < 0) seen.push(a); });
      return seen.map((id) => { const a = CD.areas.find((x) => x.id === id); return a ? (a.code || a.id) : id; });
    });
    expect(entry.length).toBeGreaterThanOrEqual(2);
    const rows = page.locator('#kept-readings tbody tr');
    await expect(rows.locator('td:first-child')).toHaveText(entry);
    const first = rows.first();
    await expect(first.locator('[data-due]')).toHaveText(['due', 'due']);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
  });
}
