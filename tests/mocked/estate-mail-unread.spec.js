const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const FULL = { mx: 'Google Workspace', spf: 'pass', dkim: 'found', dmarc: 'reject' };
const mail = (name, o) => ({ key: `email-domain:${name}.example.net`, kind: 'email-domain', company: 'Sample Co', url_or_domain: `${name}.example.net`, checked_uk: '2026-12-28 06:05', ...FULL, ...o });

async function open(page, rows, header = HEADER, hash = 'mail') {
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(header, rows) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
}
const card = (page, name) => page.locator(`[data-mail-domain="${name}.example.net"]`);
const pill = (page, name) => card(page, name).locator('.badge.st');

async function notChecked(page, name) {
  await expect(pill(page, name)).toHaveText('Not checked');
  await expect(pill(page, name)).not.toHaveClass(/\b(ok|no|soon)\b/);
}

test('all four mail checks read and no fault: All clear', async ({ page }) => {
  await open(page, [mail('full')]);
  await expect(pill(page, 'full')).toHaveText('All clear');
  await expect(pill(page, 'full')).toHaveClass(/\bok\b/);
});

for (const id of ['dkim', 'dmarc', 'spf', 'mx']) {
  test(`only ${id} not read: Not checked, never All clear`, async ({ page }) => {
    await open(page, [mail('part', { [id]: '' })]);
    await notChecked(page, 'part');
  });
}

test('nothing read: Not checked', async ({ page }) => {
  await open(page, [mail('none', { mx: '', spf: '', dkim: '', dmarc: '' })]);
  await notChecked(page, 'none');
});

test('a fault found wins over a check not read', async ({ page }) => {
  await open(page, [mail('fault', { spf: 'missing', dkim: '', mx: '' })]);
  await expect(pill(page, 'fault')).toHaveText('1 to fix');
  await expect(pill(page, 'fault')).toHaveClass(/\bno\b/);
});

test('a lookup that failed is not a pass: the check and the card both read as not checked', async ({ page }) => {
  const x = 'not checked';
  await open(page, [mail('failed', { mx: x, spf: x, dkim: x, dmarc: x })]);
  await notChecked(page, 'failed');
  for (const id of ['dkim', 'dmarc', 'spf', 'mx']) {
    const c = card(page, 'failed').locator(`[data-check="${id}"]`);
    await expect(c).toHaveAttribute('data-level', 'unread');
    await expect(c).not.toHaveClass(/\bok\b/);
    await expect(c).toHaveText(`${id.toUpperCase()}not checked`);
  }
});

test('a sheet with no mx column: Not checked', async ({ page }) => {
  await open(page, [mail('nocol')], F.HEADER);
  await notChecked(page, 'nocol');
});

test('forwarding with no known target, and a domain that sends no mail, can both be All clear', async ({ page }) => {
  await open(page, [mail('fwd', { mx: 'Namecheap email forwarding', dkim: 'not found' }), mail('quiet', { mx: 'none (sends no mail)', dkim: 'not found' }), mail('nomx', { mx: 'none' })]);
  await expect(pill(page, 'fwd')).toHaveText('All clear');
  await expect(pill(page, 'quiet')).toHaveText('All clear');
  await expect(card(page, 'quiet').locator('[data-check="mx"]')).toHaveText('MXnone');
  await expect(pill(page, 'nomx')).toHaveText('1 to fix');
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '1');
});

test('watched-only domains: Not checked when unread, All clear when read, Monitor only with a fault', async ({ page }) => {
  const w = { owner_role: 'monitor only', company: 'Other Co' };
  await open(page, [mail('wpart', { ...w, dkim: '' }), mail('wfull', w), mail('wfault', { ...w, spf: 'missing', dkim: '' })]);
  await notChecked(page, 'wpart');
  await expect(pill(page, 'wfull')).toHaveText('All clear');
  await expect(pill(page, 'wfault')).toHaveText('Monitor only');
});

test('a single domain page says the same, and a card not read is not counted as faulty', async ({ page }) => {
  await open(page, [mail('part', { dkim: '' }), mail('full')], HEADER, 'mail?d=part.example.net');
  await expect(page.locator('[data-mail-domain]')).toHaveCount(1);
  await notChecked(page, 'part');
  await expect(page.locator('[data-mail-faulty]')).toHaveAttribute('data-mail-faulty', '0');
});

test('when the owner list does not load, no domain gets a suggested change and faults still show', async ({ page }) => {
  await page.route(/\/ownership\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await open(page, [mail('mine', { spf: 'missing' }), mail('theirs', { spf: 'missing', owner_role: 'monitor only', company: 'Other Co' })]);
  for (const n of ['mine', 'theirs']) {
    await expect(pill(page, n)).toHaveText('1 to fix');
    await expect(card(page, n).locator('.mfaults')).toContainText('SPF missing');
    await expect(card(page, n).locator('[data-fix]')).toHaveCount(0);
  }
});

test('when the owner list loads, only a domain of our own gets a suggested change', async ({ page }) => {
  await open(page, [mail('mine', { spf: 'missing' }), mail('theirs', { spf: 'missing', owner_role: 'monitor only', company: 'Other Co' })]);
  await expect(card(page, 'mine').locator('[data-fix]')).toHaveCount(1);
  await expect(card(page, 'theirs').locator('[data-fix]')).toHaveCount(0);
});
