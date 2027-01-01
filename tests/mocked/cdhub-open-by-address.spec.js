const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

for (const [width, height] of [[390, 844], [1280, 900]]) {
  test(`every page opens by its address with Google's sign-in file there first, signed out and signed in: ${width} by ${height} @regression`, async ({ page }) => {
    test.setTimeout(240_000);
    let at = '';
    const bad = [];
    page.on('pageerror', (e) => bad.push(at + ': ' + e.message));
    await page.addInitScript(require('../support/gis-stub'));
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(c27.NOW);
    const open = async (id, tag) => { at = tag + ' #/' + id; await page.goto('about:blank'); await page.goto('cdhub/#/' + id); };
    await open('', 'signed out');
    const ids = await page.evaluate(() => Object.keys(PAGES));
    expect(ids).toEqual(expect.arrayContaining(['map', 'dogs', 'yearly', 'compliance']));
    for (const id of ids) {
      await open(id, 'signed out');
      if (!(await expect(page.locator('#signinbtn')).toBeEnabled().then(() => true, () => false))) bad.push(at + ': no Sign in button');
    }
    await page.locator('#signinbtn').click();
    const read = () => page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && !READING, null, { timeout: 15000 }).catch(() => bad.push(at + ': not opened'));
    await read();
    await expect.poll(() => page.evaluate(() => copyGet().then((c) => !!(c && c.tables)))).toBe(true);
    for (const id of ids) {
      await open(id, 'signed in');
      await read();
      if (!(await page.evaluate(() => SHOWN && document.getElementById('main').textContent.trim().length > 0))) bad.push(at + ': nothing drawn');
    }
    expect(bad).toEqual([]);
  });
}
