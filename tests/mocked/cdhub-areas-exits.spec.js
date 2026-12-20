// Areas exits (MASTER 20 Dec 2026, from the Areas usability audit): every way out of Areas comes back to the same place.
// "Add reading" opens The round at that cabin; "Temperature history" opens that cabin's readings (history.html#room=…).
// The device Back from either returns to Areas at the scroll it was left at. Invented rows only; nothing live.
const { test, expect, HUBS } = require('../fixtures/job34/load');

async function areasScrolled(page, guard, aid) {
  await page.setViewportSize({ width: 390, height: 420 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => go('areas'));
  const card = page.locator(`#main [data-room="${aid}"]`);
  await expect(card).toBeVisible();
  const more = card.locator('details.amore').first();
  if (await more.count()) await more.evaluate((d) => { d.open = true; });
  const link = (name) => card.getByRole('link', { name });
  await link('Add reading').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 200));
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(100);
  return { card, link, y };
}
const backAt = async (page, y) => {
  await expect(page).toHaveURL(/cdhub\/(index\.html)?#\/areas$/);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { timeout: 8000 }).toBeGreaterThanOrEqual(y - 2);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
};

test('Areas: Back from Add reading returns to Areas at the same scroll position @regression', async ({ page, guard }) => {
  const { link, y } = await areasScrolled(page, guard, 'area-2');
  await link('Add reading').click();
  await expect(page).toHaveURL(/#\/round$/);
  await page.goBack();
  await backAt(page, y);
});

test('Areas: device Back from a cabin Temperature history returns to Areas at the same scroll @regression', async ({ page, guard }) => {
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
  const { link, y } = await areasScrolled(page, guard, 'area-2');
  await link('Temperature history').click();
  await expect(page).toHaveURL(/history\.html#room=area-2/);
  await page.goBack();                                                                 // the device Back: a whole page load
  await backAt(page, y);
});

test('Areas: a Details closed after Back stays closed when Areas draws again @regression', async ({ page, guard }) => {
  const { link } = await areasScrolled(page, guard, 'area-2');                  // Details open, then a way out
  await link('Add reading').click();
  await expect(page).toHaveURL(/#\/round$/);
  await page.goBack();
  const more = () => page.locator('#main [data-room="area-2"] details.amore').first();
  await expect(more()).toHaveAttribute('open', '');                               // Back: as it was left
  await more().locator('> summary').click();                                     // the person closes it
  await expect(more()).not.toHaveAttribute('open', '');
  await page.evaluate(() => go('areas', false));                                 // a save or late read draws Areas again
  await expect(more()).toBeVisible();
  await expect(more()).not.toHaveAttribute('open', '');
});
