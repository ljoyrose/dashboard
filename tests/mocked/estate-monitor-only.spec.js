const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const mail = { mx: 'Google Workspace', spf: 'missing', dmarc: 'missing' };
const MINE = { key: 'email-domain:mine.example.com', kind: 'email-domain', company: 'Sample Co', url_or_domain: 'mine.example.com', ...mail };
const THEIRS = [
  { key: 'email-domain:theirs.example.net', kind: 'email-domain', company: 'Other Co', url_or_domain: 'theirs.example.net', ...mail },
  { key: 'theirs.example.net', kind: 'site', company: 'Other Co', owner_role: 'monitor only', url_or_domain: 'https://theirs.example.net', live_status: 'live', http_code: '200' },
];

async function open(page, rows, view) {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(HEADER, rows) }) });
  });
  await page.goto('estate/#/' + view);
  await page.locator('#view [data-action="signin"]').click();
}

test('a monitor-only domain has a neutral label and is left out of the mail count', async ({ page }) => {
  await open(page, [MINE, ...THEIRS], 'mail');
  const mine = page.locator('[data-mail-domain="mine.example.com"] .badge.st');
  const theirs = page.locator('[data-mail-domain="theirs.example.net"] .badge.st');
  await expect(mine).toHaveText(/to fix$/);
  await expect(mine).toHaveClass(/\bno\b/);
  await expect(theirs).toHaveText('Monitor only');
  await expect(theirs).not.toHaveClass(/\b(no|ok|soon)\b/);
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '1');
  await expect(page.locator('#n-mail')).toHaveText('1');
});

test('its mail checks do not count in Do, the tile or the alerts', async ({ page }) => {
  await open(page, [MINE, ...THEIRS], 'look');
  await expect(page.locator('#n-look')).toHaveText('1');
  await expect(page.locator('[data-count="Email checks failing"]')).toHaveText('1');
  await expect(page.locator('[data-akey="email-domain:mine.example.com"]').first()).toBeVisible();
  await expect(page.locator('[data-akey="email-domain:theirs.example.net"]')).toHaveCount(0);
  await expect(page.locator('.prop[data-key="email-domain:theirs.example.net"]')).toHaveCount(0);
});

test('it still counts when its site is down', async ({ page }) => {
  await open(page, [THEIRS[0], { ...THEIRS[1], live_status: 'down', http_code: '' }], 'look');
  await expect(page.locator('#n-look')).toHaveText('1');
  await expect(page.locator('.prop[data-key="theirs.example.net"]')).toHaveAttribute('data-status', 'down');
});

test('the home list leaves its mail checks out', async ({ page }) => {
  await open(page, [MINE, ...THEIRS], 'home');
  await expect(page.locator('#view')).toContainText('mine.example.com');
  await expect(page.locator('#view')).not.toContainText('theirs.example.net');
});

test('a subdomain of a monitor-only domain follows it on every page; down and expiry still show', async ({ page }) => {
  const sub = { key: 'email-domain:shop.theirs.example.net', kind: 'email-domain', company: 'Other Co', url_or_domain: 'shop.theirs.example.net', ...mail };
  const site = { key: 'www.theirs', kind: 'site', company: 'Other Co', url_or_domain: 'https://app.theirs.example.net', live_status: 'down', domain_expires: '2020-01-01', ...mail };
  await open(page, [MINE, ...THEIRS, sub, site], 'mail');
  const label = page.locator('[data-mail-domain="shop.theirs.example.net"] .badge.st');
  await expect(label).toHaveText('Monitor only');
  await expect(label).not.toHaveClass(/\b(no|ok|soon)\b/);
  await expect(page.locator('#n-mail')).toHaveText('1');
  await page.goto('estate/#/look');
  await expect(page.locator('[data-count="Email checks failing"]')).toHaveText('1');
  await expect(page.locator('[data-akey="email-domain:shop.theirs.example.net"]')).toHaveCount(0);
  await expect(page.locator('[data-akey="www.theirs"]')).toHaveText([/down/, /domain passed/]);
  await expect(page.locator('.prop[data-key="www.theirs"]')).toHaveAttribute('data-status', 'down');
});
