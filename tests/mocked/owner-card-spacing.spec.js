// Owner page card spacing (8 Dec 2026, house tokens --house-pad / --house-gap): every .mcard pads 12px, and a card under a
// .mcard keeps the 12px gap. Compliance's Data checks card sat 0px above "Needs a look" and the .mcard cards padded 16px.
// Pretend Google and Drive; every row is invented (tests/support/hubs.js).
const { test, expect } = require('../support/test');
const { HUBS, go } = require('../support/hubs');

test('owner page: .mcard pads 12px and the Compliance card gap is 12px, at 1280px and 390px @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await HUBS.cdhub.open(page);
  for (const width of [1280, 390]) await test.step(`${width}px`, async () => {
    await page.setViewportSize({ width, height: 900 });
    await go(page, 'today');
    await go(page, 'compliance');
    await page.locator('[data-ctab="rec"]').click();                                // Data checks and Room temperatures: Records
    const a = page.locator('#checksCard'), b = page.locator('#compTemps');
    await expect(a).toBeVisible();
    await expect(b).toBeVisible();
    await test.step('live: the Compliance card gap is 12 and .mcard padding is 12', async () => {
      const got = await page.evaluate(() => {
        const a = document.querySelector('#checksCard').getBoundingClientRect(), b = document.querySelector('#compTemps').getBoundingClientRect();
        const s = getComputedStyle(document.querySelector('#checksCard'));
        return { gap: Math.round(b.top - a.bottom), pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft] };
      });
      expect(got.gap, 'Data checks → Room temperatures (next in Records, 17 Dec 2026)').toBe(12);
      expect(got.pad).toEqual(['12px', '12px', '12px', '12px']);
    });
    // Two .mcard side by side or stacked in one .mecards grid keep one 12px gap, never 24 (the margin must not double up).
    await go(page, 'today');
    const g = await page.evaluate(() => {
      const c = [...document.querySelectorAll('.mecards > .mcard')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.getBoundingClientRect());
      const out = [];
      for (let i = 1; i < c.length; i++) out.push(Math.round(c[i].top >= c[i - 1].bottom - 1 ? c[i].top - c[i - 1].bottom : c[i].left - c[i - 1].right));
      return out;
    });
    expect(g.length, 'Today shows two .mcard in one grid').toBeGreaterThan(0);
    for (const x of g) expect(x).toBe(12);
  });
});
