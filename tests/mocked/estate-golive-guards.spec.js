// Web Estate go-live guards (JOB 6.3): C3 "Last scanned" line and C4 monitor-only rows get no suggested DNS change.
// Pretend Google; every domain is invented (example.com, example.net). The sheet answers are mocked; nothing is written.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const ROWS = [
  { key: 'email-domain:mine.example.com', kind: 'email-domain', company: 'Sample Co', url_or_domain: 'mine.example.com', mx: 'Google Workspace', spf: 'missing', dmarc: 'missing', checked_uk: '2026-12-28 06:05' },
  { key: 'email-domain:theirs.example.net', kind: 'email-domain', company: 'Other Co', owner_role: 'monitor only', url_or_domain: 'theirs.example.net', mx: 'Google Workspace', spf: 'missing', dmarc: 'missing', checked_uk: '2026-12-29 06:10' },
];

async function open(page, rows) {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(HEADER, rows) }) });
  });
  await page.goto('estate/#/mail');
  await page.locator('#view [data-action="signin"]').click();
}

test('C3: the newest scan time shows; C4: a monitor-only domain gets no suggested change', async ({ page }) => {
  await open(page, ROWS);
  await expect(page.locator('[data-last-scanned]')).toHaveText('Last scanned 2026-12-29 06:10 UK');
  const mine = page.locator('[data-mail-domain="mine.example.com"]');
  const theirs = page.locator('[data-mail-domain="theirs.example.net"]');
  await expect(mine.locator('[data-fix]')).toHaveCount(1);
  await expect(mine.locator('[data-monitor-only]')).toHaveCount(0);
  await expect(theirs.locator('[data-fix]')).toHaveCount(0);
  await expect(theirs.locator('[data-monitor-only]')).toContainText('Monitor only');
  await expect(theirs).toHaveAttribute('data-faults', /[1-9]/);
});

test('C3: rows never scanned say so', async ({ page }) => {
  await open(page, ROWS.map((r) => ({ ...r, checked_uk: '' })));
  await expect(page.locator('[data-last-scanned]')).toHaveText('Not scanned yet');
});
