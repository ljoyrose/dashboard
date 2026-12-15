// Dog card spacing on the house steps (8 Dec 2026): the card body, its header and every section body pad --house-pad (12px), and no
// spacing inside the card uses an off step (3, 5, 7 or 10px): gaps and paddings are 0, 2, 4, 6, 8 or 12. Pretend Google and Drive;
// every row is invented.
const { test, expect } = require('../support/test');
const { HUBS, go } = require('../support/hubs');

test('dog card: header, body and sections pad 12px and every gap is on the house steps, at 412px and 1280px @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await HUBS.cdhub.open(page);
  await go(page, 'dogs');
  const card = page.locator('#main article.dc').first();
  for (const width of [412, 1280]) {
    await test.step(`live: the dog card at ${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      const n = await card.locator('details.dcs').count();
      const bad = [];
      for (let i = -1; i < n; i++) {
        if (i >= 0) { await card.evaluate((c, k) => c.querySelectorAll('details.dcs').forEach((d, j) => { d.open = j === k; }), i); await page.waitForTimeout(80); }
        bad.push(...await card.evaluate((c) => {
          const out = [], steps = new Set([0, 2, 4, 6, 8, 12]);
          const pad = (s) => { const e = c.querySelector(s); if (!e || !e.getClientRects().length) return; const x = getComputedStyle(e); [x.paddingTop, x.paddingRight, x.paddingBottom, x.paddingLeft].forEach((p) => { if (p !== '12px') out.push(`${s} pads ${p}`); }); };
          pad('.dc-top'); pad('details[open] > .dcs-bd');
          for (const e of c.querySelectorAll('.dc-top, .dc-top *, .dcs > summary, details[open] .dcs-bd, details[open] .dcs-bd *, .dcs-line, .dcs-link')) {
            if (!e.getClientRects().length || e.closest('details:not([open]) > :not(summary)') || e.matches('input, select, textarea, button')) continue;   // a control's own text padding is the house control, not card spacing
            const x = getComputedStyle(e), d = x.display;
            const vals = [x.paddingTop, x.paddingRight, x.paddingBottom, x.paddingLeft, ...(/flex|grid/.test(d) ? [x.rowGap, x.columnGap] : [])].map(parseFloat).filter((v) => !isNaN(v));
            for (const v of vals) if (!steps.has(Math.round(v)) && v < 13) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 2).join('.')}: ${v}px`);
          }
          return out;
        }));
      }
      expect([...new Set(bad)], width + 'px').toEqual([]);
    });
  }
});
