// The last off-step spacing on the owner page (8 Dec 2026): SOP rows and link chips, the Acting as strip, the due-job rows and
// the daily calendar use the house steps, and the SOP list has no gap off the steps (0, 2, 4, 6, 8, 12, 16). Rows the fixture does
// not draw are put on the page with the page's own classes and read back. Pretend Google and Drive; every row is invented.
const { test, expect } = require('../support/test');
const { HUBS, go } = require('../support/hubs');

test('owner page: SOP rows and links, the Acting as strip, due rows and the daily calendar sit on the house steps @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page);
  await test.step('live: the SOP list has no off-step spacing', async () => {
    await go(page, 'sops');
    const r = await page.evaluate(() => {
      const row = getComputedStyle(document.querySelector('#sopcard button.sopopen'));
      const steps = new Set([0, 2, 4, 6, 8, 12, 16]), off = [];
      for (const e of document.querySelectorAll('#sopcard, #sopcard *')) {
        if (!e.getClientRects().length || e.matches('input, select, textarea, .cb')) continue;
        const x = getComputedStyle(e);
        for (const v of [x.paddingTop, x.paddingBottom, x.paddingLeft, x.paddingRight, ...(/flex|grid/.test(x.display) ? [x.rowGap, x.columnGap] : [])].map(parseFloat)) if (!isNaN(v) && v < 17 && !steps.has(Math.round(v))) off.push(e.className + ': ' + v);
      }
      return { pad: [row.paddingTop, row.paddingRight, row.paddingBottom, row.paddingLeft], off: [...new Set(off)] };
    });
    expect(r.pad).toEqual(['8px', '12px', '8px', '12px']);
    expect(r.off).toEqual([]);
  });
  await test.step('live: the link chip, the Acting as strip, a due row and the daily calendar', async () => {
    const r = await page.evaluate(() => {
      const box = document.createElement('div'); box.id = 'zz-steps';
      box.innerHTML = '<div class="sopbody"><ul class="soplinks"><li><a class="soplink" href="#">Link</a></li></ul></div><div class="acting">Acting as</div><div class="ddue-row"><span class="ddue-l">Job</span><span>due</span></div><div class="dday-cal">Calendar</div>';
      document.querySelector('#main').prepend(box);
      const g = (s) => getComputedStyle(box.querySelector(s));
      const out = { link: [g('.soplink').paddingTop, g('.soplink').paddingRight], acting: [g('.acting').paddingTop, g('.acting').paddingBottom], due: [g('.ddue-row').rowGap, g('.ddue-row').columnGap], cal: [g('.dday-cal').marginTop, g('.dday-cal').marginBottom] };
      box.remove();
      return out;
    });
    expect(r.link).toEqual(['6px', '12px']);
    expect(r.acting[0], 'the same space above and below the Acting as words').toBe(r.acting[1]);
    expect(r.due).toEqual(['6px', '12px']);
    expect(r.cal[0], 'the daily calendar has the same space above and below').toBe(r.cal[1]);
  });
});
