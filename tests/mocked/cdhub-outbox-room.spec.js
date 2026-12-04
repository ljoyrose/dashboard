// The outbox line ("1 not sent yet…") lies over the page above the bottom tabs. It covered the end of a card, so the last
// buttons could not be reached (the owner 2 Dec 2026, a folding phone). The page now keeps room at its foot as tall as the
// line, and gives it back when the line goes. Invented 27-animal set, pretend Google and Drive; nothing is sent.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

async function open(page, width, waiting) {
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(c27.NOW);
  if (waiting) await page.addInitScript((at) => { try { localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'ob-1', at, action: 'add', table: 'area_reading', fields: {} }])); } catch (e) { /* private mode */ } }, c27.NOW.toISOString());
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
}
const lastAndBanner = (page) => page.evaluate(() => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const b = document.getElementById('hub-outbox'), br = b && !b.hidden && b.offsetHeight ? b.getBoundingClientRect() : null;
  const last = Array.from(document.querySelectorAll('#main button, #main input, #main a, #main summary')).filter((e) => e.offsetParent && (!e.checkVisibility || e.checkVisibility())).pop();   // not what a shut fold hides
  return { top: br ? Math.round(br.top) : null, last: Math.round(last.getBoundingClientRect().bottom), pad: getComputedStyle(document.body).paddingBottom };
});

for (const width of [412, 860]) {
  for (const [name, hash] of [['dog card', 'dogs/DOG'], ['Areas', 'areas'], ['Compliance', 'compliance']]) {
    test(`${width}px, ${name}: with a save waiting, the outbox line covers nothing at the end of the page @regression`, async ({ page }) => {
      await open(page, width, true);
      const dog = await page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
      await page.evaluate((h) => go(h), hash.replace('DOG', dog));
      await expect(page.locator('#hub-outbox [data-outbox-waiting]')).toBeVisible();
      await page.waitForTimeout(300);
      const m = await lastAndBanner(page);
      expect(m.top, 'the outbox line shows').not.toBeNull();
      expect(m.last, 'the last control ends above the outbox line').toBeLessThanOrEqual(m.top);
    });
  }
}

test('no save waiting: the page keeps no extra room at its foot @regression', async ({ page }) => {
  await open(page, 412, false);
  const m = await lastAndBanner(page);
  expect(m.top).toBeNull();
  expect(m.pad).toBe('0px');
});
