// The hub's chip row sticks under the whole header (2 Dec 2026, usability guard: with "Acting as" showing, the header is
// taller than 56px and, once scrolled, the chip row covered that line). Invented 27-animal set, pretend Google and Drive.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

for (const width of [860, 1440]) {
  test(`at ${width}px, scrolled down with "Acting as" showing, the chip row sits under the header, covering none of it @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(c27.NOW);
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
    await page.goto('cdhub/#/compliance');
    await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
    await page.evaluate(() => { const a = document.getElementById('actingAs'); a.hidden = false; actingNote('Now acting as Owner. Saves are recorded as Owner.'); });
    await expect(page.locator('#actingAs')).toBeVisible();
    await expect(page.locator('.hchips')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ head: Math.max(document.querySelector('header.top').getBoundingClientRect().bottom, document.getElementById('actingAs').getBoundingClientRect().bottom), chips: document.querySelector('.hchips').getBoundingClientRect().top, y: window.scrollY }));
    expect(r.y, 'the page scrolled').toBeGreaterThan(100);
    expect(r.chips, 'the chips start under the Acting as line').toBeGreaterThanOrEqual(r.head - 1);
  });
}
