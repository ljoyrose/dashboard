// Areas exits (MASTER 20 Dec 2026, from the Areas usability audit): every way out of Areas comes back to the same place.
// "Add reading" opens The round at that cabin; "Temperature history" opens that cabin's readings (history.html?area=…, with an
// All rooms link). Back from either returns to Areas at the scroll it was left at. Invented rows only; nothing live.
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

test('Areas: Temperature history opens that cabin\'s readings with an All rooms link; Back returns to Areas at the same scroll @regression', async ({ page, guard }) => {
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
  const { link, y } = await areasScrolled(page, guard, 'area-2');
  await link('Temperature history').click();
  await expect(page).toHaveURL(/history\.html\?area=area-2/);
  await expect(page.locator('[data-area-only="area-2"]')).toContainText('only');
  await expect(page.getByRole('link', { name: 'All rooms' })).toHaveAttribute('href', './history.html');
  await page.locator('header #hubBack').click();                                       // the page's own Back
  await backAt(page, y);
});

// Owner-approved (20 Dec 2026, via MASTER): The round's room card has the same Temperature history link; Back restores the place.
test('The round: each room card opens that room history; Back returns to The round at the same scroll @regression', async ({ page, guard }) => {
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
  await page.setViewportSize({ width: 390, height: 420 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => { location.hash = '#/round'; });
  const card = page.locator('#main .card[data-area="area-2"]');
  const link = card.getByRole('link', { name: 'Temperature history' });
  await expect(link).toHaveAttribute('href', './history.html?area=area-2');
  await expect.poll(() => link.evaluate((el) => { scrollTo(0, el.getBoundingClientRect().top + scrollY - 200); return scrollY; })).toBeGreaterThan(100);
  await page.waitForTimeout(300);
  const y = await page.evaluate(() => scrollY);
  await link.click();
  await expect(page).toHaveURL(/history\.html\?area=area-2/);
  await page.locator('header #hubBack').click();
  await expect(page).toHaveURL(/cdhub\/(index\.html)?#\/round$/);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { timeout: 8000 }).toBeGreaterThanOrEqual(y - 2);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
});

test('The round: the room history link stays off the printed round sheet @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { location.hash = '#/round'; });
  const link = page.locator('#main .card[data-area="area-2"]').getByRole('link', { name: 'Temperature history' });
  await expect(link).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(link).toBeHidden();
});
