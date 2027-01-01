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

const g = { spf: 'pass', dkim: 'found', dmarc: 'reject', mx: 'Google Workspace' };
const m = (n, o) => ({ key: 'email-domain:' + n, kind: 'email-domain', company: 'Sample Co', client: 'Client A', url_or_domain: n + '.example.com', ...g, ...o });
async function saved(page) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-action="csv"]').first().click()]);
  const lines = fs.readFileSync(await d.path(), 'utf8').replace(/^\ufeff/, '').trim().split('\r\n').map((l) => l.slice(1, -1).split('","'));
  return lines.slice(1).map((l) => Object.fromEntries(lines[0].map((h, i) => [h, l[i]])));
}
const row = (list, n) => list.find((r) => (r.domain || r.url_or_domain).includes(n + '.example.com'));

test('the mail CSV says in faults what the card says', async ({ page }) => {
  await open(page, 'mail', [m('good'), m('lost', { mx: 'Namecheap email forwarding' }), m('no', { spf: 'no' }), m('gap', { mx: 'not checked', dkim: '' }), m('watched', { owner_role: 'monitor only', dmarc: 'missing' }), m('nokey', { mx: 'Zoho', dkim: 'not found' }), m('quiet', { mx: 'none (sends no mail)', dkim: 'not found' }), m('fault', { spf: 'missing' }), m('both', { mx: 'Namecheap email forwarding', dmarc: 'missing' })]);
  await expect(page.locator('[data-mail-domain]')).toHaveCount(9);
  const list = await saved(page);
  const want = { good: '', lost: 'Not checked; Forward target unknown, needs registrar export', no: 'Not checked', gap: 'Not checked', watched: 'Monitor only; DMARC missing', nokey: 'Not checked', quiet: '', fault: 'SPF missing', both: 'DMARC missing; Forward target unknown, needs registrar export' };
  for (const n of Object.keys(want)) {
    const c = page.locator(`[data-mail-domain="${n}.example.com"]`), r = row(list, n), pill = await c.locator('.badge.st').innerText();
    expect(r.faults, n).toBe(want[n]);
    expect(r.faults === '', n).toBe(pill === 'All clear');
    if (/Not checked/.test(r.faults)) expect(pill).toBe('Not checked');
    for (const id of ['dkim', 'dmarc', 'spf', 'mx']) await expect(c.locator(`[data-check="${id}"]`)).toHaveText(id.toUpperCase() + r[id]);
  }
  expect(row(list, 'gap').mx).toBe('not checked');
  expect(row(list, 'gap').dkim).toBe('not yet read');
});

test('no other CSV shows something unknown as a blank', async ({ page }) => {
  const rows = [m('mailbox', { mx: '', dkim: '' }), { key: 'plain', kind: 'site', company: 'Sample Co', client: 'Client A', url_or_domain: 'https://plain.example.com' },
    { key: 'shop', kind: 'shop', company: 'Sample Co', url_or_domain: 'https://shop.example.com', live_status: 'live' }, { key: 'pass', kind: 'site', company: 'Sample Co', url_or_domain: 'https://pass.example.com', live_status: 'live', access_note: 'password: abc' }];
  await open(page, 'all', rows);
  for (const h of ['all', 'client?client=Client%20A']) {
    await page.goto('estate/#/' + h);
    await expect(page.locator('.prop[data-key="plain"]').first()).toBeVisible();
    const list = await saved(page);
    expect(row(list, 'plain').live_status).toBe('Not checked');
    expect(row(list, 'plain').spf).toBe('');
    expect(row(list, 'mailbox').dkim).toBe('not yet read');
  }
  await page.goto('estate/#/shops');
  await expect(page.locator('[data-shop="shop"] [data-f="Feed"]')).toHaveText('Feednot reported');
  expect((({ feed, merchant_center }) => [feed, merchant_center])(row(await saved(page), 'shop'))).toEqual(['not reported', 'not reported']);
  await page.goto('estate/#/access');
  await expect(page.locator('[data-access="plain"]')).toContainText('no roles noted');
  const acc = await saved(page);
  expect(row(acc, 'plain').roles).toBe('no roles noted');
  expect(row(acc, 'pass').roles).toBe('no roles noted; 1 hidden (looked like a login)');
});
