const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx', 'reseller', 'reseller_renewal']);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const long = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1]} ${y}`; };
const site = (n, o) => ({ key: `item${n}.example.com`, kind: 'site', company: 'Sample Co', url_or_domain: `https://item${n}.example.com`, platform: 'Builder A', live_status: 'live', http_code: '200', ...o });
const ROWS = [
  site(1, { ssl_expires: day(11), domain_expires: day(200), checked_uk: '2026-12-29 06:10' }),
  site(2, { ssl_expires: '2020-09-05', checked_uk: '2026-12-29 00:05', reseller: 'Seller A', reseller_renewal: '2031-03-02' }),
  site(3, { domain_expires: '07/08/2031', checked_uk: '29/12/2026 12:00' }),
  site(4, { ssl_expires: 'soon', checked_uk: '2026-12-28' }),
  site(5, { checked_uk: '2026-12-28 23:59' }),
];
async function open(page, hash, noWords) {
  if (noWords) await page.route(/\/date-words\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(HEADER, ROWS) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
}
const row = (page, n) => page.locator(`.prop[data-key="item${n}.example.com"]`);

test('dates read as day, short month and year, times on the 12-hour clock', async ({ page }) => {
  await open(page, 'all');
  await expect(page.locator('[data-last-scanned]')).toHaveText('Last scanned 29 Dec 2026, 6:10 am UK');
  await expect(page.locator('[data-last-scanned]')).toHaveAttribute('data-last-scanned', '2026-12-29 06:10');
  for (const [n, t] of [[1, '29 Dec 2026, 6:10 am'], [2, '29 Dec 2026, 12:05 am'], [3, '29 Dec 2026, 12:00 pm'], [4, '28 Dec 2026'], [5, '28 Dec 2026, 11:59 pm']]) await expect(row(page, n).getByText('Checked ', { exact: false })).toHaveText('Checked ' + t);
  await expect(row(page, 1).locator('[data-expiry="SSL"]')).toHaveText(`SSL${long(day(11))} (11 days)`);
  await expect(row(page, 1).locator('[data-expiry="Domain"]')).toHaveText('Domain' + long(day(200)));
  await expect(row(page, 2).locator('[data-expiry="SSL"]')).toHaveText('SSL5 Sep 2020 (passed)');
  await expect(row(page, 3).locator('[data-expiry="Domain"]')).toHaveText('Domain7 Aug 2031');
  await expect(row(page, 4).locator('[data-expiry="SSL"]')).toHaveText('SSLsoon');
});

test('the month words do not follow the language of the device', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ locale: 'fr-FR', baseURL, serviceWorkers: 'block' })).newPage();
  await page.route(/^https:\/\/accounts\.google\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.goto('estate/');
  expect(await page.evaluate(() => window.BLDDates.long('2026-08-29'))).toBe('29 Aug 2026');
  await page.context().close();
});

test('without the shared date words the dates still show', async ({ page }) => {
  await open(page, 'all', true);
  await expect(page.locator('[data-last-scanned]')).toHaveText('Last scanned 29/12/2026, 6:10 am UK');
});

test('a reseller renewal reads the same way', async ({ page }) => {
  await open(page, 'access');
  await expect(page.locator('[data-card="resellers"]')).toContainText('2 Mar 2031');
});
