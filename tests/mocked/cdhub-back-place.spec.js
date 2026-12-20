// No dead ends (1 Dec 2026): Back from a record returns to the same place on the list it was opened from, on every page.
// The link tapped sits below the sticky header, as a person would see it. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('Back from a record returns to the same scroll place on Dogs, Areas, The round and Compliance @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await HUBS.cdhub.open(page, guard);
  for (const id of ['dogs', 'areas', 'round', 'compliance']) {
    await page.evaluate((v) => { location.hash = '#/' + v; }, id);
    await page.waitForFunction((v) => SHOWN === v && document.querySelector('#main a[href^="#/areas/"]'), id);
    if (id === 'compliance') await page.locator('#cgSel').waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});   // its one redraw (group menu)
    await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
    const y = await page.evaluate(() => { const a = Array.from(document.querySelectorAll('#main a[href^="#/areas/"]')).filter((x) => x.offsetParent && x.getBoundingClientRect().top + scrollY > 300)[0];
      a.setAttribute('data-bk', '1'); scrollTo(0, a.getBoundingClientRect().top + scrollY - 250); return Math.round(scrollY); });
    await page.locator('[data-bk="1"]').click();
    await expect(page).toHaveURL(/#\/areas\/.+/);
    await page.goBack();
    await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: id }).toBe(y);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => Math.round(scrollY)), id + ' stays').toBe(y);
  }
});
