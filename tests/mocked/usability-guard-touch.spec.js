// The usability guard's "touch" rule (4 Dec 2026, the owner: "Grouped / One by one buttons not in style for spacing"): two
// buttons side by side with under 4px between them are found; buttons 8px apart, and one joined control whose buttons
// draw no side lines of their own, are not.
const { test, expect } = require('@playwright/test');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const B = 'height:44px;padding:0 12px;border:1px solid #888;border-radius:12px;background:#fff;font:14px sans-serif';
const PAGE = `<!doctype html><html><body style="margin:0;font:14px sans-serif"><main id="main">
  <div style="display:flex"><button style="${B}">Grouped</button><button style="${B}">One by one</button></div>
  <div style="display:flex;gap:8px;margin-top:16px"><button style="${B}">Add BFF</button><button style="${B}">Add frienemy</button></div>
  <div style="display:flex;margin-top:16px;border:1px solid #888;border-radius:12px;overflow:hidden"><button style="height:44px;border:0;padding:0 12px">Day</button><button style="height:44px;border:0;border-left:0;padding:0 12px">Week</button></div>
</main></body></html>`;

test('usability guard: buttons touching side by side are found; 8px apart or one joined control is fine @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await page.setContent(PAGE);
  const touch = (await page.evaluate(`(${U})('#main')`)).filter((o) => o.rule === 'touch');
  expect(touch.map((o) => o.text)).toEqual(['One by one']);
  expect(touch[0].got).toBe('0px from button "Grouped"');
});
