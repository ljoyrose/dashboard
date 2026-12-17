// Today checklist lines are shown whole (17 Dec 2026): on a phone a two-line title used to push its detail line (e.g. the
// rooms still missing a reading) out of the 2-line cap, so it was cut off with "…". Screen and print. Invented rooms.
const { test, expect, HUBS } = require('../fixtures/job34/load');

const cut = (page) => page.locator('#todayChecklist .ckrow .t').evaluateAll((els) => els
  .filter((t) => t.getBoundingClientRect().height > 0 && t.scrollHeight > t.clientHeight + 1)
  .map((t) => t.textContent.trim().slice(0, 40)));

test('Today checklist: on a phone every line shows its title and detail whole, on screen and in print @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later !== 'wait');
  await page.evaluate(() => go('today', false));
  const row = page.locator('#todayChecklist .ckrow', { hasText: 'Morning temperature in every cabin' });
  const detail = row.locator('small');
  await expect(detail).toContainText('missing ');
  expect(await cut(page)).toEqual([]);
  const inside = await row.locator('.t').evaluate((t) => { const s = t.querySelector('small').getBoundingClientRect(), b = t.getBoundingClientRect(); return s.height > 0 && s.bottom <= b.bottom + 1; });
  expect(inside).toBe(true);   // the missing rooms are on screen, not clipped below the cap
  await page.emulateMedia({ media: 'print' });
  expect(await cut(page)).toEqual([]);
});
