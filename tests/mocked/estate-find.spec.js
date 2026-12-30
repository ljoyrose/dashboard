const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const site = (n, o) => ({ key: `item${n}.example.com`, kind: 'site', company: 'Sample Co', brand: 'Brand A', url_or_domain: `https://www.item${n}.example.com/`, platform: 'Builder A', dns_host: 'Host A', live_status: 'live', http_code: '200', ssl_expires: day(100 + n), domain_expires: day(300 - n), ...o });
const ROWS = Array.from({ length: 12 }, (_, i) => site(i + 1)).concat([
  site(20, { company: 'Second Ltd', brand: 'Brand B', client: 'Client A', platform: 'Builder B', flag: '=1+1', ssl_expires: day(9), domain_expires: day(200), access_note: 'owner: Person A' }),
  site(21, { company: 'Second Ltd', client: 'Client B', platform: 'Builder B', live_status: 'down', http_code: '', ssl_expires: '', domain_expires: day(5) }),
  { key: 'shop.example.org', kind: 'shop', company: 'Sample Co', url_or_domain: 'https://shop.example.org', platform: 'Shopify', live_status: 'live' },
  { key: 'dns-zone:mail.example.net', kind: 'dns-zone', company: 'Zone Co', url_or_domain: 'mail.example.net', dns_host: 'Host Z' },
  { key: 'email-domain:mail.example.net', kind: 'email-domain', company: 'Sample Co', url_or_domain: 'mail.example.net', mx: 'Google Workspace', spf: 'missing', dmarc: 'missing' },
  { key: 'email-domain:post.example.net', kind: 'email-domain', company: 'Sample Co', url_or_domain: 'post.example.net', mx: 'Google Workspace', spf: 'pass', dkim: 'found', dmarc: 'pass' },
]);

async function open(page, hash) {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(HEADER, ROWS) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#view .needs')).toBeVisible();
}
const box = (page) => page.locator('[data-find]');
const found = (page) => page.locator('[data-found]');
const keys = (page) => page.locator('.prop[data-key]').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
async function csv(page) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="csv"]').click()]);
  return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') };
}

test('search ignores capitals, scheme, www and a trailing slash, and needs every word', async ({ page }) => {
  await open(page, 'all');
  await expect(found(page)).toHaveText('18 of 18');
  for (const [q, n] of [['HTTPS://WWW.ITEM20.example.com/', 1], ['item20.example.com', 1], ['builder b', 2], ['item20 second', 1], ['second   ltd', 2], ['host z', 1], ['=1+1', 1], ['shop', 1], ['   ', 18]]) {
    await box(page).fill(q);
    await expect(found(page), q).toHaveText(n + ' of 18');
  }
});

test('typing keeps the cursor in the box, and the search survives refresh, Back and another tab', async ({ page }) => {
  await open(page, 'all');
  await box(page).click();
  await page.keyboard.type('item2', { delay: 20 });
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('item2');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('x');
  await expect(box(page)).toHaveValue('itemx2');
  await box(page).fill('item2');
  await expect(found(page)).toHaveText('3 of 18');
  await page.evaluate(() => { location.hash = '#/access'; });
  await expect(found(page)).toHaveText('18 of 18');
  await page.goBack();
  await expect(box(page)).toHaveValue('item2');
  await expect(found(page)).toHaveText('3 of 18');
  await page.reload();
  await expect(box(page)).toHaveValue('item2');
  await expect(found(page)).toHaveText('3 of 18');
});

test('search works with the dropdowns, says what the tiles count, and leaves the tab numbers alone', async ({ page }) => {
  await open(page, 'all');
  const before = await page.locator('#n-look').textContent();
  await expect(page.locator('[data-tiles-for]')).toHaveCount(0);
  await page.locator('[data-filter="company"]').selectOption('Second Ltd');
  await expect(found(page)).toHaveText('2 of 18');
  await page.locator('[data-filter="company"]').selectOption('');
  await box(page).fill('builder b');
  await expect(page.locator('[data-tiles-for]')).toHaveText('These numbers are for 2 of 18 properties.');
  await expect(page.locator('[data-count="Down"]')).toHaveText('1');
  await expect(page.locator('#n-look')).toHaveText(before);
  await page.locator('[data-filter="client"]').selectOption('Client A');
  await expect(box(page)).toHaveValue('builder b');
  await expect(found(page)).toHaveText('1 of 18');
});

test('no match never looks like an all-clear', async ({ page }) => {
  await open(page, 'look?company=Sample%20Co');
  await box(page).fill('<b>zz</b>');
  const none = page.locator('[data-no-match]');
  await expect(none).toContainText('No match for "<b>zz</b>"');
  await expect(none).toContainText('Filters on: Company: Sample Co');
  await expect(none).toContainText("items are hidden. This doesn't mean all is well.");
  await expect(page.locator('.tiles')).toHaveCount(0);
  await expect(page.locator('#view')).not.toContainText('Nothing needs you');
  await expect(page.locator('[data-action="csv"]')).toBeDisabled();
  await none.locator('[data-action="clearall"]').click();
  await expect(box(page)).toHaveValue('');
  await expect(box(page)).toBeFocused();
  await expect(page.locator('[data-filter="company"]')).toHaveValue('');
  await box(page).fill('item3.');
  await expect(none.locator('a')).toHaveText('1 in All');
  await none.locator('a').click();
  await expect(found(page)).toHaveText('1 of 18');
});

test('sorting by a date puts the soonest first and rows with no date last', async ({ page }) => {
  await open(page, 'all');
  const sort = page.locator('[data-sort]');
  await sort.selectOption('expiry');
  await expect(page.locator('[data-sorted]')).toHaveCount(2);
  expect((await keys(page)).slice(0, 3)).toEqual(['item21.example.com', 'item20.example.com', 'item1.example.com']);
  await sort.selectOption('cert');
  await expect.poll(async () => (await keys(page))[0]).toBe('item20.example.com');
  await expect(page.locator('[data-sorted="No date"] .prop[data-key="item21.example.com"]')).toHaveCount(1);
  await sort.selectOption('domain');
  await expect.poll(async () => (await keys(page)).slice(0, 2)).toEqual(['item21.example.com', 'item20.example.com']);
  await page.reload();
  await expect(sort).toHaveValue('domain');
});

test('DNS & Email finds a domain by any of its rows and still shows the whole card', async ({ page }) => {
  await open(page, 'mail');
  const total = (await found(page).textContent()).split(' of ')[1];
  await box(page).fill('host z');
  await expect(found(page)).toHaveText('1 of ' + total);
  await expect(page.locator('[data-mail-domain="mail.example.net"] [data-check="spf"]')).toContainText('missing');
  await box(page).fill('zzz');
  await expect(page.locator('[data-no-match]')).toBeVisible();
});

test('Shops and Access have the search too', async ({ page }) => {
  await open(page, 'shops');
  await expect(found(page)).toHaveText('1 of 1');
  await box(page).fill('zzz');
  await expect(page.locator('[data-no-match]')).toContainText("1 item is hidden. This doesn't mean all is well.");
  await page.evaluate(() => { location.hash = '#/access?q=item20'; });
  await expect(page.locator('[data-access]')).toHaveCount(1);
  await expect(found(page)).toHaveText('1 of 18');
});

test('the CSV holds the found rows, guards formulas and leaves the access note out', async ({ page }) => {
  await open(page, 'all?q=builder%20b');
  const f = await csv(page);
  const lines = f.text.replace(/^\ufeff/, '').trim().split('\r\n');
  expect(f.name).toMatch(/^web-estate-all-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(lines).toHaveLength(3);
  expect(f.text).toContain('"\'=1+1"');
  expect(f.text).not.toMatch(/access_note|Person A/);
});

test('client view: no search, a search in the address changes nothing, and the CSV holds that client only', async ({ page }) => {
  await open(page, 'client?client=Client%20A&q=item21');
  await expect(box(page)).toHaveCount(0);
  expect(await keys(page)).toEqual(['item20.example.com']);
  const f = await csv(page);
  expect(f.text.replace(/^\ufeff/, '').trim().split('\r\n')).toHaveLength(2);
  expect(f.text).toContain('item20.example.com');
  expect(f.text).not.toMatch(/item21|Client B|Second Ltd|Brand B|=1\+1|Person A|flag|source|owner_role|company/);
});

test('on a phone the found rows come before the tiles, with no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, 'all');
  await expect(page.locator('.tiles')).toBeVisible();
  await box(page).fill('item20');
  await expect(page.locator('.tiles')).toBeHidden();
  await expect(page.locator('details.add')).toHaveCount(0);
  await expect(page.locator('.prop[data-key="item20.example.com"]')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await box(page).fill('');
  await expect(page.locator('.tiles')).toBeVisible();
});

test('on a phone the dropdowns fold behind one button, and a filter in use shows while it is closed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, 'all');
  const button = page.locator('[data-house-filter="wfilters"]');
  const company = page.locator('[data-filter="company"]');
  await expect(button).toHaveText('Filter');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(company).toBeHidden();
  await expect(page.locator('[data-filters-on]')).toHaveCount(0);
  await button.click();
  await expect(company).toBeInViewport();
  await expect(page.locator('[data-filter="flag"]')).toBeInViewport();
  await company.selectOption('Second Ltd');
  await expect(found(page)).toHaveText('2 of 18');
  await expect(company).toBeVisible();
  await expect(button.locator('.cnt')).toHaveText('1');
  await button.click();
  await expect(company).toBeHidden();
  const on = page.locator('[data-filters-on]');
  await expect(on).toBeInViewport();
  await expect(on).toContainText('Filters on: Company: Second Ltd');
  await page.setViewportSize({ width: 580, height: 780 });
  await expect(company).toBeHidden();
  await expect(on).toBeVisible();
  await on.locator('button').click();
  await expect(found(page)).toHaveText('18 of 18');
  await expect(on).toHaveCount(0);
});

test('on a desktop the dropdowns stay open with no Filter button', async ({ page }) => {
  await open(page, 'all?company=Second%20Ltd');
  await expect(page.locator('[data-house-filter="wfilters"]')).toBeHidden();
  await expect(page.locator('[data-filter="company"]')).toBeVisible();
  await expect(page.locator('[data-filters-on]')).toBeHidden();
});

for (const view of ['look', 'shops', 'access', 'mail']) {
  test('on a phone the first found row is on screen: ' + view, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, view);
    await box(page).fill({ look: 'item21', shops: 'shop', access: 'item20', mail: 'host z' }[view]);
    await expect(page.locator({ look: '.prop[data-alert]', shops: '[data-shop]', access: '[data-access]', mail: '[data-mail-domain]' }[view]).first()).toBeInViewport();
  });
}
