// CD Hub reads its records in two batches: the page shows after the first, and the second (LOAD.later) lands a moment
// later and draws the page again. A test that signs out, or measures several boxes, before it lands can fail now and
// then: the sign-out makes that read fail, and the redraw can swap an element between two measurements (17 Dec 2026).
// Use only where a test does one of those; most tests should keep seeing the page before the second batch is in.
async function waitLaterLoaded(page) {
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.later === 'ok');
}
// Several boxes measured in one step, so a redraw can never land between them. Each locator must match one element.
async function boxesAtOnce(page, locators) {
  const els = [];
  for (const l of locators) els.push(await l.elementHandle());
  return page.evaluate((list) => list.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }), els);
}
module.exports = { waitLaterLoaded, boxesAtOnce };
