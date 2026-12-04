// Dog card "Show jobs" (4 Dec 2026, the owner: "Grouped / One by one buttons not in style for spacing"): two house buttons
// 8px apart, words centred, the chosen one ticked, 44px on a phone. The weight line says "no change" for a
// weight the same as the last, not "= 0.0". Invented 27-animal set, pretend Google and Drive.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
test.use({ hasTouch: true, isMobile: true });

test('Dog card: Grouped / One by one are 8px apart, centred and the chosen one is marked; a weight with no change says so @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  const dog = await page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
  await page.evaluate((d) => go('dogs/' + d), dog);
  const seg = page.locator('.dj-seg').first();
  await expect(seg).toBeVisible();
  const m = await seg.locator('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b); return { l: r.left, r: r.right, h: r.height, j: s.justifyContent, w: s.fontWeight, pressed: b.getAttribute('aria-pressed'), before: getComputedStyle(b, '::before').content }; }));
  expect(Math.round(m[1].l - m[0].r)).toBe(8);
  m.forEach((b) => { expect(b.j).toBe('center'); expect(b.h).toBeGreaterThanOrEqual(44); });
  const on = m.find((b) => b.pressed === 'true'), off = m.find((b) => b.pressed === 'false');
  expect(on.before).toContain('✓');
  expect(off.before).toBe('none');
  expect(await page.evaluate(() => wtChange(0))).toBe('no change · ');
  expect(await page.evaluate(() => wtChange(0.2))).toBe('↑ 0.2 · ');
});
