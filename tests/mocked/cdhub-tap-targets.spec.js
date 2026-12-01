// No dead ends (1 Dec 2026): on a phone every link, button and box on the main hub pages is at least 44px tall.
// A text link inside a sentence is exempt; a search box counts by its 44px label. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('hub pages on a phone: every tap target is at least 44px tall @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await HUBS.cdhub.open(page, guard);
  for (const id of ['today', 'dogs', 'areas', 'litters', 'buyers', 'round', 'sops', 'compliance', 'yearly', 'work']) {
    await page.evaluate((v) => { go(v, false); document.querySelectorAll('#main details').forEach((d) => { d.open = true; }); }, id);
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('#main a[href], #main button, #main select, #main input:not([type=hidden]):not([type=checkbox]):not([type=radio]), #main summary'))
      .filter((el) => {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.height >= 44) return false;
        if (el.tagName === 'A' && !el.className && el.closest('p, li, td, small, .mut')) return false;   // a link in a sentence (a grey .mut line too)
        const lab = el.tagName === 'INPUT' && el.closest('label'); if (lab && lab.getBoundingClientRect().height >= 44) return false;
        return true; })
      .map((el) => el.tagName + ' ' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + ' ' + Math.round(el.getBoundingClientRect().height) + 'px'));
    expect(small, id).toEqual([]);
  }
});
