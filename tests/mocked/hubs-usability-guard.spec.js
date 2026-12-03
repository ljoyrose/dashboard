// Usability guard for the other hubs (2 Dec 2026 report; a guard from 3 Dec 2026, once every hub read clean): the same rules
// as the CD Hub guard (tests/support/usability-guard.js), run on every view of home, money, food, marketplace, factory and
// studio, every fold open. Any finding fails, so a new small tap, squeezed box or overlap is caught the day it lands. A finger
// 44px at 412, 600 and 860 (touch emulated), a mouse 36px at 1440. Invented sample data from tests/support/hubs.js.
const { test, expect } = require('../support/test');
const { HUBS, go } = require('../support/hubs');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];
const OTHER = Object.keys(HUBS).filter((h) => h !== 'cdhub');   // the CD Hub has its own guard (cdhub-usability-guard.spec.js)

for (const run of RUNS) {
  test.describe(`${run.touch ? 'touch' : 'mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    for (const hub of OTHER) {
      test(`usability guard: ${hub}, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px, every view, every fold open @regression`, async ({ page, guard, allowedConsole }) => {
        test.setTimeout(180_000);
        allowedConsole.push(/./);   // console checks belong to house-look and the hub specs
        await page.setViewportSize({ width: run.width, height: 900 });
        await HUBS[hub].open(page, guard);
        const found = [];
        for (const v of HUBS[hub].views) {
          await go(page, v);
          await page.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); window.scrollTo(0, 0); });
          await page.waitForTimeout(200);
          const list = await page.evaluate(`(${U})('body')`);
          list.forEach((o) => found.push(`${hub} ${v}: ${o.rule}: ${o.el} "${o.text}": ${o.got}`));
        }
        expect(found, 'controls too small, boxes too narrow, or something drawn over a control').toEqual([]);
      });
    }
  });
}
