// Usability guard on panels that open (2 Dec 2026, a folding phone open is about 600px for its inner screen): the medicine
// add form, a dog's health check, the move list and the medicines import. Each panel is checked on its own: every box and
// tap the house size, nothing on top of anything, labels by their boxes, and every control in sight really reachable (the
// element under its middle is itself). Touch at 412, 600 and 860, a mouse at 1440. Invented 27-animal set, pretend Google
// and Drive.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { usabilityInPage } = require('../support/usability-guard');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
const U = usabilityInPage.toString();
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];

async function signIn(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  return page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
}
async function fresh(page, hash) {
  await page.goto('cdhub/' + hash);
  await page.reload();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  await page.evaluate(() => window.scrollTo(0, 0));
}
async function still(page, root) {
  await page.evaluate((r) => new Promise((done) => {
    let last = '', same = 0;
    (function look() {
      const b = document.querySelector(r).getBoundingClientRect(), now = [b.top, b.left, b.height, window.scrollY].join();
      same = now === last ? same + 1 : 0; last = now;
      if (same >= 15) done(); else requestAnimationFrame(look);
    })();
  }), root);
}
async function hidden(page, name, root) {
  const covered = await page.evaluate((r) => Array.from(document.querySelector(r).querySelectorAll('button, a[href], input, select, textarea, summary')).filter((c) => {
    const b = c.getBoundingClientRect(); if (!b.width || !b.height || b.top < 0 || b.bottom > innerHeight) return false;
    const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return t && !c.contains(t) && !(c.labels && [...c.labels].some((l) => l.contains(t)));
  }).map((c) => (c.getAttribute('aria-label') || c.textContent || c.name || c.tagName).trim().slice(0, 30)), root);
  return covered.map((c) => `${name}: covered: "${c}" is under something else`);
}
async function check(page, name, root) {
  await expect(page.locator(root).first()).toBeVisible();
  await still(page, root);
  const landed = await hidden(page, name + ' as it opens', root);
  await page.evaluate((r) => document.querySelector(r).scrollIntoView({ block: 'center' }), root);
  await still(page, root);
  await page.waitForTimeout(200);
  const found = (await page.evaluate(`(${U})(${JSON.stringify(root)})`)).map((o) => `${name}: ${o.rule}: ${o.el} "${o.text}": ${o.got}`);
  return landed.concat(found, await hidden(page, name, root));
}

for (const run of RUNS) {
  test.describe(`${run.touch ? 'a touch screen' : 'a mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    test(`panels that open, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px: medicine add, health check, move and import are usable @regression`, async ({ page }) => {
      test.setTimeout(120_000);
      const dog = await signIn(page, run.width);
      const bad = [];
      await fresh(page, '#/dogs/' + dog);
      const add = page.locator(`#rows article.dc[data-dog="${dog}"] [data-med-act="add"]`).first();
      await expect(add).toBeAttached();
      await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
      await add.evaluate((b) => b.click());
      await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
      bad.push(...await check(page, 'medicine add', `#rows article.dc[data-dog="${dog}"] form.med-form`));
      await fresh(page, '#/dogs/' + dog);
      await page.evaluate((d) => { BLDLazy.load(['health-check-ui.js']).then(() => BLDHealthCheckUI.open({ dogId: d })); }, dog);
      bad.push(...await check(page, 'health check', '.hck-in'));
      await fresh(page, '#/dogs/' + dog);
      await page.locator('[data-cabin-move]').first().evaluate((b) => b.click());
      bad.push(...await check(page, 'move', '[data-move-panel]'));
      await fresh(page, '#/compliance/compMeds');
      await page.locator('#compMeds [data-med-import]').click({ timeout: 15000 });
      bad.push(...await check(page, 'import', '.mip-in'));
      expect(bad).toEqual([]);
    });
  });
}

for (const [width, height] of [[412, 900], [701, 900], [860, 900], [860, 400], [1440, 900]]) {
  test(`after + Add dose at ${width} by ${height}, the first boxes and the buttons that stay in sight are all reachable @regression`, async ({ page }) => {
    const dog = await signIn(page, width);
    await page.setViewportSize({ width, height });
    await fresh(page, '#/dogs/' + dog);
    const card = page.locator(`#rows article.dc[data-dog="${dog}"] details.meds`);
    await card.locator(':scope > summary').click();
    await card.locator('[data-med-act="add"]').first().click();
    await still(page, 'form.med-form');
    const look = () => card.evaluate((box) => {
      const open = (c) => { const b = c.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!t && c.contains(t); };
      const bar = box.querySelector('.med-bar');
      return {
        boxes: ['on', 'product', 'dose', 'route'].filter((n) => !open(box.querySelector(`form.med-form [name="${n}"]`))),
        stays: getComputedStyle(bar).position === 'sticky',
        buttons: [...bar.querySelectorAll('button')].filter((b) => !open(b)).map((b) => b.textContent),
      };
    });
    const landed = await look();
    expect(landed.boxes).toEqual([]);
    expect(landed.stays).toBe(height > 500);
    if (!landed.stays) return;
    expect(landed.buttons).toEqual([]);
    await page.evaluate(() => window.scrollBy(0, 150));
    await still(page, 'form.med-form');
    expect((await look()).buttons).toEqual([]);
  });
}
