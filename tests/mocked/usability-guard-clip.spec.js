// The usability guard's overlap rule sees only what is drawn (2 Dec 2026): rows scrolled out of view inside a scroll box are
// clipped by it, so they are not "text on" the fold line below; a real overlap outside a scroll box is still found.
const { test, expect } = require('@playwright/test');
const { usabilityInPage } = require('../support/usability-guard');

const U = usabilityInPage.toString();
const rows = Array.from({ length: 8 }, (_, i) => `<li style="height:40px"><b>File ${i + 1}</b> <span>Protected, never binned</span></li>`).join('');
const page1 = (extra) => `<!doctype html><html><body style="margin:0;font:14px sans-serif">
  <div style="max-height:120px;overflow:auto"><ul style="list-style:none;margin:0;padding:0">${rows}</ul></div>
  <details open><summary style="min-height:44px">Why can't these be binned?</summary><p>Because.</p></details>${extra || ''}</body></html>`;

test('usability guard: rows scrolled out of view in a scroll box are not counted as drawn over the next fold line @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await page.setContent(page1());
  const found = await page.evaluate(`(${U})('body')`);
  expect(found.filter((o) => o.rule === 'over')).toEqual([]);
  // the same text really drawn over a control is still found
  await page.setContent(page1('<span style="position:absolute;top:130px;left:8px">Protected, never binned</span>'));
  const real = await page.evaluate(`(${U})('body')`);
  expect(real.filter((o) => o.rule === 'over').map((o) => o.text)).toContain('Protected, never binned');
});

// A date picker wrapped in a button-style label is pressed, not typed in (3 Dec 2026): it is a tap the house height across
// and down, not a 72px typing box. A bare narrow date box is still a box.
test('usability guard: a date picker wrapped in a label is judged as a tap, not a typing box @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  const lab = (w) => `<label style="box-sizing:border-box;display:inline-flex;align-items:center;width:${w}px;height:44px;border:1px solid #999;border-radius:12px;overflow:hidden">📅<input type="date" style="position:absolute;opacity:0;width:1px;height:1px"></label>`;
  const run = async (html) => { await page.setContent('<!doctype html><html><body style="margin:0;font:14px sans-serif;position:relative">' + html + '</body></html>'); return page.evaluate(`(${U})('body')`); };
  expect((await run(lab(44))).filter((o) => o.rule === 'box' || o.rule === 'tap')).toEqual([]);                 // a 44px picker label passes
  expect((await run(lab(26))).map((o) => o.rule + ' ' + o.got)).toContain('tap 26×44');                          // too narrow: a tap finding, not a box
  expect((await run('<input type="date" style="width:40px;height:44px">')).map((o) => o.rule)).toContain('box');  // a bare date box is still a box
});
