// Dog card height (3 Dec 2026, the owner: "surely Amend and Move can be one line"): Amend sits at the right of the name row on
// a phone and a tablet (under 1024px; a computer's photo sits beside the name); the colour is on the age and DOB line; the room link and Move share one
// line; Amend and Move stay 44px tall on a phone. Invented dogs only (tests/fixtures/bld).
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { waitLaterLoaded, boxesAtOnce } = require('../support/later');

const top = (l) => l.evaluate((e) => e.getBoundingClientRect().top);
const mid = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });

test('Dog card: Amend on the name row, the colour on the age line, the room and Move on one line, on a phone and a tablet @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await waitLaterLoaded(page);   // the second batch of records is in (tests/support/later.js)
  await page.evaluate(() => go('dogs'));
  for (const width of [412, 600, 840, 1023]) {
    await page.setViewportSize({ width, height: 900 });
    const card = page.locator('#rows article.dc[data-dog="sub-test-dog-1"]');
    await expect(card).toBeVisible();
    const nm = card.locator('.nmrow > .nm'), ed = card.locator('.nmrow > .dedit');
    expect(Math.abs((await top(ed)) - (await top(nm))), width + 'px: Amend on the name row').toBeLessThan(12);
    const [row, eb] = await boxesAtOnce(page, [card.locator('.nmrow'), ed]);
    expect(row.x + row.width - (eb.x + eb.width), width + 'px: Amend at the right').toBeLessThan(2);
    const room = card.locator('.meta a[data-room-open]'), mv = card.locator('.meta [data-cabin-move]');
    expect(Math.abs((await mid(mv)) - (await mid(room))), width + 'px: room and Move on one line').toBeLessThan(12);
    if ((await card.locator('.dfacts').boundingBox()).width >= 320) {   // a narrower line may wrap: only when it must
      const age = card.locator('.dfacts .age'), col = card.locator('.dfacts [data-k="colour"]');
      expect(Math.abs((await mid(col)) - (await mid(age))), width + 'px: colour on the age line').toBeLessThan(6);
    }
    if (width === 412) for (const b of [ed, mv]) expect((await b.boundingBox()).height, width + 'px: a finger tap').toBeGreaterThanOrEqual(44);
  }
});
