// The usability guard's "wide" rule (3 Dec 2026, the owner: "some are cut off as too wide"): a control that runs past its card
// or the screen is found; a table in a sideways scroll box and a bar fixed to the screen are not.
const { test, expect } = require('@playwright/test');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const PAGE = `<!doctype html><html><body style="margin:0;font:14px sans-serif"><main id="main">
  <section class="card" style="width:300px;border:1px solid"><select style="width:400px;height:44px"><option>A very long option</option></select></section>
  <div style="overflow-x:auto;width:300px"><table style="width:600px"><tr><td>A wide table that scrolls</td></tr></table></div>
  <div style="position:fixed;left:0;right:0;bottom:0"><button style="height:44px;width:200px">Tab</button></div></main></body></html>`;

test('usability guard: a box past its card is found as too wide; a scrolling table and a fixed bar are not @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await page.setContent(PAGE);
  const wide = (await page.evaluate(`(${U})('#main')`)).filter((o) => o.rule === 'wide');
  expect(wide.map((o) => o.text)).toEqual(['A very long option']);
  expect(wide[0].got).toBe('99px past section.card');
});
