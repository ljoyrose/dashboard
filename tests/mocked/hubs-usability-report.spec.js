// Usability report for the other hubs (2 Dec 2026): the same rules as the CD Hub guard (tests/support/usability-guard.js),
// run on every view of home, money, food, marketplace, factory and studio, every fold open. REPORT ONLY: it lists what it
// finds (the test's annotations and a JSON attachment) and never fails, so each hub's owner can fix their own screens
// without a red build. Turn a hub into a guard (expect no findings) once its list is empty. A finger 44px at 412, 600 and
// 860 (touch emulated), a mouse 36px at 1440. Invented sample data from tests/support/hubs.js.
const { test } = require('../support/test');
const { HUBS, go } = require('../support/hubs');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];
const OTHER = Object.keys(HUBS).filter((h) => h !== 'cdhub');   // the CD Hub has its own guard that does fail

for (const run of RUNS) {
  test.describe(`${run.touch ? 'touch' : 'mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    for (const hub of OTHER) {
      test(`usability report (does not fail): ${hub}, ${run.touch ? 'touch' : 'mouse'} at ${run.width}px`, async ({ page, guard, allowedConsole }) => {
        test.setTimeout(180_000);
        allowedConsole.push(/./);   // a report, not a console check (house-look and the hub specs own those)
        const found = {}, info = test.info();
        try {
          await page.setViewportSize({ width: run.width, height: 900 });
          await HUBS[hub].open(page, guard);
          for (const v of HUBS[hub].views) {
            await go(page, v);
            await page.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); window.scrollTo(0, 0); });
            await page.waitForTimeout(200);
            found[v] = await page.evaluate(`(${U})('body')`);
          }
        } catch (e) {
          info.annotations.push({ type: 'report-error', description: String(e && e.message || e).split('\n')[0] });
        }
        const lines = Object.entries(found).flatMap(([v, list]) => list.map((o) => `${hub} ${v}: ${o.rule}: ${o.el} "${o.text}": ${o.got}`));
        info.annotations.push({ type: 'usability-report', description: lines.length + ' finding(s) in ' + Object.keys(found).length + ' view(s)' });
        lines.forEach((l) => info.annotations.push({ type: 'finding', description: l }));
        await info.attach(`usability-${hub}-${run.width}.json`, { body: JSON.stringify(found, null, 1), contentType: 'application/json' });
        if (lines.length) console.log(lines.join('\n'));
        // report only: page errors and unmocked calls are listed here, not failed on (each hub's own specs fail on them)
        for (const [type, list] of [['page-error', guard.problems], ['outside-call', guard.outside]]) {
          list.forEach((p) => info.annotations.push({ type, description: String(p).slice(0, 200) }));
          list.length = 0;
        }
      });
    }
  });
}
