// Engine v11.13: a second eBay seller, read only. Seller cards show on Insights with no buttons; a post card marked
// detail.readonly shows its why line but no label, QR or tracking steps, and keeps Posted to clear it; the people chips
// filter by detail.owner. Pretend Google only; every row here is invented.
const { test, expect } = require('../support/test');
const fs = require('fs'), path = require('path');
// Owners come from the page's own chip list at run time, so no person's initials are written here.
const PEOPLE = JSON.parse(/var PEOPLE = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(__dirname, '../../marketplace/index.html'), 'utf8'))[1].replace(/'/g, '"'));
const SELLER = PEOPLE[2], OTHER = PEOPLE[3];
const SHEETS = /^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//;
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const ROWS = [
  ['SELLER|1', 'seller', 'Other', 'Sample seller listing A', JSON.stringify({ owner: SELLER, platform: 'ebay', price: '£5.00', why: 'Listed on the other account.' }), ago(5)],
  ['SELLER|2', 'seller', 'Other', 'Sample seller listing B', JSON.stringify({ owner: SELLER, platform: 'ebay', price: '£7.00' }), ago(5)],
  ['PO|ebay|11-00001-00001', 'post', 'Other', 'Sample readonly parcel', JSON.stringify({ owner: SELLER, platform: 'ebay', readonly: true, found: true, qr: 'QR-TEST-1', courier: 'Sample courier', tracking: 'TRK-TEST-1', label_expiry: 'Fri 1 Jan', email_url: 'https://example.test/label-email', order_id: '11-00001-00001', why: 'Sold on the other account. That seller posts it.' }), ago(5)],
  ['PO|ebay|11-00002-00002', 'post', 'Other', 'Sample own parcel', JSON.stringify({ platform: 'ebay', found: true, qr: 'QR-TEST-2', courier: 'Sample courier', order_id: '11-00002-00002' }), ago(5)],
];

async function sheets(page) {
  const writes = [];
  await page.route(/googleapis\.com\/drive\/v3\/files\/[\w-]+\?alt=media/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'listing_id,image_url\n' }));
  await page.route(SHEETS, async (route) => {
    const req = route.request(), url = decodeURIComponent(req.url());
    if (req.method() === 'PUT') { writes.push({ range: /values\/([^?]+)/.exec(url)[1], body: JSON.parse(req.postData()) }); return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
    if (/values:batchGet/.test(url)) {
      const ranges = new URL(req.url()).searchParams.getAll('ranges');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ valueRanges: ranges.map((r) => ({ range: r, values: [] })) }) });
    }
    if (/!A2:L$/.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: ROWS }) });
    const n = Number(/!A(\d+)/.exec(url)[1]);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [(ROWS[n - 2] || []).slice()] }) });
  });
  return { writes };
}
async function open(page, hash) {
  await page.goto('marketplace/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#people')).toBeVisible();
}
const cardOf = (page, title) => page.locator('#view .card').filter({ hasText: title });

test.describe('Marketplace hub: second seller, read only (engine v11.13)', () => {
  test('seller cards show on Insights with the read-only line and no buttons @regression', async ({ page }) => {
    await sheets(page); await open(page, '#/insights');
    await expect(page.locator('#view .grp', { hasText: 'Other seller eBay · 2' })).toBeVisible();
    await expect(page.locator('#view [data-readonly]', { hasText: 'never changes that account' })).toBeVisible();
    const a = cardOf(page, 'Sample seller listing A');
    await expect(a).toBeVisible(); await expect(a).toContainText('Listed on the other account.');
    await expect(a.locator('button, a.btn, input')).toHaveCount(0);
    await expect(cardOf(page, 'Sample seller listing B').locator('button, a.btn, input')).toHaveCount(0);
  });

  test('a readonly post card shows its why line, hides label, QR and tracking steps, keeps Posted @regression', async ({ page }) => {
    const s = await sheets(page); await open(page, '#/do');
    const ro = cardOf(page, 'Sample readonly parcel');
    await expect(ro).toContainText('That seller posts it.');
    await expect(ro.locator('[data-readonly]')).toBeVisible();
    for (const gone of ['[data-qr]', '.cband', '.allsteps', '.nextstep', '[data-v="Found"]', '.pidin', 'a.btn']) await expect(ro.locator(gone)).toHaveCount(0);
    await expect(ro).not.toContainText('Label valid until');
    await expect(ro.locator('[data-v="Posted"]')).toHaveCount(1);
    const own = cardOf(page, 'Sample own parcel');   // an ordinary post card keeps its steps and QR
    await expect(own.locator('[data-qr]')).toHaveCount(1); await expect(own.locator('.allsteps')).toHaveCount(1);
    await ro.locator('[data-v="Posted"]').click();
    await expect.poll(() => s.writes.length).toBe(1);
    expect(s.writes[0].range).toBe('Marketplace!G4:J4'); expect(s.writes[0].body.values[0][0]).toBe('Posted');
  });

  test('packing mode: a readonly parcel has no drop-off code, QR or Found, only Posted @regression', async ({ page }) => {
    await sheets(page); await open(page, '#/do?pack');
    const card = page.locator('#view .card').filter({ hasText: 'Sample readonly parcel' });
    if (!(await card.count())) await page.locator('#view [data-action="nextpack"]').click();
    await expect(card).toBeVisible();
    for (const gone of ['.dropcode', '[data-qr]', '.cband', '[data-v="Found"]']) await expect(page.locator('#view ' + gone)).toHaveCount(0);
    await expect(page.locator('#view [data-v="Posted"]')).toHaveCount(1);
  });

  test('people chips filter by detail.owner', async ({ page }) => {
    await sheets(page); await open(page, '#/insights');
    await page.locator('#people [data-who="' + OTHER + '"]').click();
    await expect(page.locator('#view .grp', { hasText: 'Other seller eBay' })).toHaveCount(0);
    await page.locator('#people [data-who="' + SELLER + '"]').click();
    await expect(page.locator('#view .grp', { hasText: 'Other seller eBay · 2' })).toBeVisible();
    await page.evaluate(() => { location.hash = '#/do'; });
    await expect(cardOf(page, 'Sample readonly parcel')).toBeVisible();
    await expect(cardOf(page, 'Sample own parcel')).toHaveCount(0);
  });
});
