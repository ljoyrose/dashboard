// The usability guard's "touch" rule and a button covered by a fixed bar (17 Dec 2026): Breed's age chip sat behind the fixed
// Breed tabs and house bar at load, 0.8px beside a tab, and was read as a touching pair. A pair where one button is covered
// at its centre is not two buttons a finger can reach side by side, so it is skipped. The same pair with nothing over it is
// still found (the control), so the rule is no looser.
const { test, expect } = require('@playwright/test');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const B = 'height:44px;width:80px;padding:0;border:1px solid #888;border-radius:12px;background:#fff;font:14px sans-serif;box-sizing:border-box';
// A tab ending at x 120 and a chip starting at x 120.8, both at y 700. With the bar, the chip is under the fixed bar.
const page = (bar) => `<!doctype html><html><body style="margin:0;font:14px sans-serif;height:2000px"><main id="main">
  <button style="${B};position:absolute;left:120.8px;top:700px">Adult 3</button>
  ${bar ? '<div style="position:fixed;left:0;right:0;top:690px;height:64px;background:#fff;z-index:5"></div>' : ''}
  <nav style="position:fixed;left:40px;top:700px;z-index:6"><button style="${B};margin-left:0">Animals</button></nav>
</main></body></html>`;
const touch = async (p) => (await p.evaluate(`(${U})('#main')`)).filter((o) => o.rule === 'touch').map((o) => o.text + ': ' + o.got);

test('usability guard: a button covered by a fixed bar is not read as touching the tab beside it @regression', async ({ page: p }) => {
  await p.setViewportSize({ width: 412, height: 800 });
  await p.setContent(page(true));
  expect(await touch(p)).toEqual([]);
});

test('usability guard: the same pair 0.8px apart with nothing over it is still found (control)', async ({ page: p }) => {
  await p.setViewportSize({ width: 412, height: 800 });
  await p.setContent(page(false));
  expect(await touch(p)).toEqual(['Animals: 0.8px from button "Adult 3"']);
});

// Bugbot on #1521 (19 Dec 2026): a bar over both centres can leave the facing edges in reach, and an overflow clip can hide a
// centre while the edge beside the neighbour shows. The rule looks at the facing edges, so those pairs are still found.
test('usability guard: a bar over both centres but not the facing edges: the touching pair is still found', async ({ page: p }) => {
  await p.setViewportSize({ width: 412, height: 800 });
  await p.setContent(`<!doctype html><html><body style="margin:0;height:2000px"><main id="main">
    <button style="${B};position:absolute;left:40px;top:700px">Left</button>
    <button style="${B};position:absolute;left:120.8px;top:700px">Right</button>
    <div style="position:fixed;left:0;width:72px;top:690px;height:64px;background:#fff;z-index:5"></div>
    <div style="position:fixed;left:150px;width:262px;top:690px;height:64px;background:#fff;z-index:5"></div>
  </main></body></html>`);
  expect(await touch(p)).toEqual(['Right: 0.8px from button "Left"']);
});

test('usability guard: a button clipped by its box at the centre but showing beside its neighbour is still found', async ({ page: p }) => {
  await p.setViewportSize({ width: 412, height: 800 });
  await p.setContent(`<!doctype html><html><body style="margin:0"><main id="main">
    <button style="${B};position:absolute;left:40px;top:100px">Left</button>
    <div style="position:absolute;left:120.8px;top:100px;width:20px;height:44px;overflow:hidden"><button style="${B}">Right</button></div>
  </main></body></html>`);
  expect(await touch(p)).toEqual(['Right: 0.8px from button "Left"']);
});

// Bugbot on #1521 (19 Dec 2026): a vertical clip can hide the rows a few fixed samples land on while the facing edges still
// show (here only the top 8px of the pair). The facing edges are walked every 4px, so the visible strip is still found.
test('usability guard: a pair clipped to a thin visible strip is still found on that strip', async ({ page: p }) => {
  await p.setViewportSize({ width: 412, height: 800 });
  await p.setContent(`<!doctype html><html><body style="margin:0"><main id="main"><div style="position:absolute;left:40px;top:100px;width:200px;height:8px;overflow:hidden">
    <button style="${B};position:absolute;left:0;top:0">Left</button><button style="${B};position:absolute;left:80.8px;top:0">Right</button>
  </div></main></body></html>`);
  expect(await touch(p)).toEqual(['Right: 0.8px from button "Left"']);
});
