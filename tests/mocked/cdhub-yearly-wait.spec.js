// The yearly print loads its code behind the hub's usual wait card, so a check that waits for that card sees the page itself.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('Yearly print: opened before its code has loaded, it shows the usual wait card, then the page with a card under its heading @regression', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
  // the print's code comes slowly, as on a phone signal: the page must not show itself before it has run
  await page.route(/\/cdhub\/yearly-print\.js(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  const first = await page.evaluate(() => {
    var had = typeof BLDYearlyPrint !== 'undefined';
    go('yearly');
    var w = document.getElementById('cdWait'), m = document.getElementById('main');
    return { had: had, wait: w ? w.getAttribute('data-wait') : '', placeholder: /Getting the print ready/.test(m.textContent) };
  });
  expect(first.had).toBe(false);
  expect(first.placeholder).toBe(false);
  expect(first.wait).toBe('loading');
  // read the page at the moment the wait card leaves: what shows then is what a check that waits for the card sees
  const shown = await (await page.waitForFunction(() => !document.getElementById('cdWait') && { code: typeof BLDYearlyPrint !== 'undefined', placeholder: /Getting the print ready/.test(document.getElementById('main').textContent) }, null, { polling: 'raf' })).jsonValue();
  expect(shown).toEqual({ code: true, placeholder: false });
  const under = await page.evaluate(() => { const h = document.querySelector('#main h2'); let n = h && h.nextElementSibling; while (n && !n.getClientRects().length) n = n.nextElementSibling; return n ? n.matches('.card, .mcard') : false; });
  expect(under).toBe(true);
});
