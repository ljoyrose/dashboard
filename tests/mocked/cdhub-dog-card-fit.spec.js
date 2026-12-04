// Dog card boxes and spacing (3 Dec 2026, the owner: "some are cut off as too wide, others have inconsistent spacing between"):
// a long dog name in "Choose a dog" ran 280px past the card; button rows used 6px here and 8px elsewhere; the weight row sat 4px
// in from the other section rows. Now no box runs past its card, button rows share the 8px gap and the section rows one inset.
// Invented dogs only (tests/fixtures/bld plus one long invented name).
const { test, expect, HUBS } = require('../fixtures/job34/load');

function longDog(world) {
  const add = (name, line) => { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = f.content.replace(/\n?$/, '\n') + line + '\n'; f.size = String(f.content.length); };
  add('BLD-subject.csv', 'sub-long-1,Pretend Exceptionally Longnamed Dog Of Featherstonehaugh Manor,F,2022-01-01,medium,fleece,Adult,entire,invented,dog,Sample Breed,,,,,,,,');
  add('BLD-subject_status.csv', 'sub-long-1,active');
}

test('Dog card: no box runs past the card, button rows share one gap, section rows one inset, at 360 to 1024px @regression @live', async ({ page, guard }) => {
  longDog(guard.world);
  await page.setViewportSize({ width: 360, height: 1200 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  for (const width of [360, 412, 600, 840, 1024]) {
    await page.setViewportSize({ width, height: 1200 });
    await page.evaluate(() => document.querySelectorAll('#main .dc details').forEach((d) => { d.open = true; }));
    await page.waitForTimeout(150);
    const m = await page.locator('#rows article.dc[data-dog="sub-test-dog-1"]').evaluate((c) => {
      const r = c.getBoundingClientRect();
      const wide = [...c.querySelectorAll('select, input:not([type=checkbox]):not([type=radio]), textarea, label, button')]
        .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > Math.min(r.right, innerWidth) + 1; })
        .map((e) => e.tagName + ' ' + (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20)));
      const gaps = [...new Set([...c.querySelectorAll('.dcs-row, .med-acts')].map((x) => getComputedStyle(x).columnGap))];
      const insets = [...c.querySelectorAll('.dc-sects > details.dcs > summary')].map((s) => Math.round(s.getBoundingClientRect().left - r.left));
      return { wide, gaps, insets };
    });
    expect(m.wide, width + 'px: boxes past the card').toEqual([]);
    expect(m.gaps, width + 'px: one gap in button rows').toEqual(['8px']);
    expect(Math.max(...m.insets) - Math.min(...m.insets), width + 'px: section rows start at one place (More keeps its 1px frame)').toBeLessThanOrEqual(1);
  }
});
