const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const site = (n, o) => ({ key: `item${n}.example.com`, kind: 'site', company: 'Sample Co', brand: 'Brand A', url_or_domain: `https://www.item${n}.example.com/`, platform: 'Builder A', dns_host: 'Host A', live_status: 'live', http_code: '200', ssl_expires: day(100 + n), domain_expires: day(300 - n), ...o });

const b = (n, o) => ({ key: 'case' + n, kind: 'site', company: 'Sample Co', client: 'Client A', url_or_domain: `https://case${n}.example.com`, live_status: 'live', ssl_expires: '2027-03-04', ...o });
const ROWS = [b(1, { ssl_expires: '04/03/2027', checked_uk: '29/10/2026 09:00' }), b(2, { brand: '007' }), b(3, { brand: '1E5' }), b(4, { brand: '12345678901234567890' }), b(5, { brand: '1-2' }), b(6, { brand: 'Plain 007' })];
async function open(page, hash, rows = ROWS) {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(HEADER, rows) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#view .needs')).toBeVisible();
}

test('on a phone the client view keeps its tiles above the rows', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, 'client?client=Client%20A');
  await expect.poll(() => page.evaluate(() => {
    const top = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; };
    const tiles = top('.tiles'), rows = top('[data-group]');
    return tiles === null || rows === null ? 'not drawn' : tiles < rows ? 'above' : 'below';
  })).toBe('above');
});

test('the CSV writes dates one way and keeps number-like names as text', async ({ page }) => {
  await open(page, 'all');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="csv"]').click()]);
  const text = fs.readFileSync(await d.path(), 'utf8');
  expect(text).toContain('"2027-03-04"');
  expect(text).not.toContain('04/03/2027');
  expect(text).toContain('"2026-10-29 09:00"');
  for (const v of ['007', '1E5', '12345678901234567890', '1-2']) expect(text).toContain(`"'${v}"`);
  expect(text).toContain('"Plain 007"');
});

test('the mail CSV says not checked, never a pass, for a check that was not read', async ({ page }) => {
  const m = (n, o) => ({ key: 'email-domain:' + n, kind: 'email-domain', company: 'Sample Co', url_or_domain: n, spf: 'pass', dkim: 'found', dmarc: 'reject', mx: 'Google Workspace', ...o });
  await open(page, 'mail', [m('read.example.com'), m('unread.example.com', { mx: 'not checked', spf: 'lookup failed' })]);
  await expect(page.locator('[data-mail-domain]')).toHaveCount(2);
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="csv"]').click()]);
  const lines = fs.readFileSync(await d.path(), 'utf8').split('\r\n');
  expect(lines[0]).toContain('"domain","faults","dkim","dmarc","spf","mx"');
  expect(lines.find((l) => l.startsWith('"read.'))).toContain('"read.example.com","","found","reject","pass","present · Google Workspace"');
  expect(lines.find((l) => l.startsWith('"unread.'))).toContain('"unread.example.com","","found","reject","not yet read","not checked"');
});
