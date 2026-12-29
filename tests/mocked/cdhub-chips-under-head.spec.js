// The "Acting as" line and the hub's chip row never cover each other (2 Dec 2026, usability guard: the line hung out of the
// 56px top bar over the chip row, and once scrolled the chips covered it). Invented 27-animal set, pretend Google and Drive.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

for (const width of [412, 600, 860, 1440]) {
  test(`at ${width}px, scrolled down with "Acting as" showing, the chip row sits under the header, covering none of it @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(c27.NOW);
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
    await page.goto('cdhub/#/compliance');
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
    await page.locator('.ctabs').waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});   // its one redraw (group menu)
    await page.evaluate(() => { const a = document.getElementById('actingAs'); a.hidden = false; actingNote('Now acting as Owner. Saves are recorded as Owner.'); });
    await page.getByRole('button', { name: 'This device' }).click();
    await expect(page.locator('#devicePanel #actingAs')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#devicePanel')).toBeHidden();
    await expect(page.locator('#actingAs')).toBeHidden();
    await expect(page.locator('.hchips')).toBeVisible();
    const top = await page.evaluate(() => { const c = document.querySelector('.hchips').getBoundingClientRect(), m = Array.from(document.querySelectorAll('#main > *')).find((e) => e.getBoundingClientRect().height > 0);
      return { acting: Math.max(document.querySelector('header.top').getBoundingClientRect().bottom, document.getElementById('actingAs').getBoundingClientRect().bottom), chips: c.top, chipsEnd: c.bottom, main: m.getBoundingClientRect().top }; });
    expect(top.chips, 'at the top of the page the Acting as line covers none of the chips').toBeGreaterThanOrEqual(top.acting - 1);
    expect(top.main, 'and the chips cover none of the page under them').toBeGreaterThanOrEqual(top.chipsEnd - 1);
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => { const a = document.getElementById('actingAs').getBoundingClientRect(), c = document.querySelector('.hchips');
      const hit = a.bottom > 0 && a.top < innerHeight ? document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2) : null;
      return { y: window.scrollY, shown: !!hit, onLine: !!(hit && hit.closest('#actingAs')), sticky: getComputedStyle(c).position === 'sticky', head: Math.max(document.querySelector('header.top').getBoundingClientRect().bottom, a.bottom), chips: c.getBoundingClientRect().top }; });
    expect(r.y, 'the page scrolled').toBeGreaterThan(100);
    expect(r.shown, 'no Acting as banner over the page').toBe(false);
    if (r.shown) expect(r.onLine, 'where the Acting as line shows, nothing is drawn over it').toBe(true);
    if (r.sticky) expect(r.chips, 'the chips start under the Acting as line').toBeGreaterThanOrEqual(r.head - 1);
  });
}
