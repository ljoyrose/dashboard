// CD Hub on-demand parts (4 Dec 2026): Items and, later, other heavy views load the first time a page that uses them opens
// (LAZY_FOR in cdhub/index.html), and until then go() draws a short wait card. A test that draws a page and reads it in the
// same breath loads that page's parts first, so it reads the page and not the wait card.
async function partsFor(page, id) {
  await page.evaluate((v) => BLDLazy.load([].concat.apply([], (LAZY_FOR[v] || []).map((k) => LAZY[k].src))), id);
}
module.exports = { partsFor };
