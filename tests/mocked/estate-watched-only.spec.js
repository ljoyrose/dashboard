const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');
const M = require('../../estate/mail.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const HEADER = F.HEADER.concat(['mx']);
const mail = (domain, owner_role) => ({ key: 'email-domain:' + domain, kind: 'email-domain', company: 'Sample Co', url_or_domain: domain, owner_role: owner_role || '', spf: 'missing', dkim: 'found (google)', dmarc: 'reject', mx: 'Google Workspace', checked_uk: '2026-12-28 06:05' });
const step = (domain) => [domain, 'brand alias'].concat(Array.from({ length: 10 }, (_, i) => (i < 4 ? 'done' : 'todo')), ['', '', '']);

async function open(page, rows, moving, script) {
  const tabs = { Properties: F.values(HEADER, rows), 'Mail switch': [M.MAIL_SWITCH_COLUMNS].concat(moving.map(step)) };
  if (script !== undefined) await page.route(/\/ownership\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: script }));
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: Object.keys(tabs).map((title) => ({ properties: { title } })) }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: tabs[/\/values\/([^?]+)/.exec(url)[1]] }) });
  });
  await page.goto('estate/#/mail');
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('[data-mail-tab="Mail switch"]')).toHaveCount(0);
}
const card = (page, d) => page.locator(`[data-mail-domain="${d}"]`);
async function watched(page, d, yes) {
  await expect(card(page, d)).toHaveAttribute('data-faults', '1');
  await expect(card(page, d).locator('[data-monitor-only]')).toHaveCount(yes ? 1 : 0);
  await expect(card(page, d).locator('[data-fix]')).toHaveCount(yes ? 0 : 1);
  await expect(card(page, d).locator('[data-switch]')).toHaveCount(yes ? 0 : 1);
}

test('a watched-only domain on the move list shows no step; our own still does', async ({ page }) => {
  await open(page, [mail('theirs.example.net', 'monitor only'), mail('mine.example.com')], ['theirs.example.net', 'mine.example.com']);
  await watched(page, 'theirs.example.net', true);
  await watched(page, 'mine.example.com', false);
  await expect(card(page, 'mine.example.com').locator('[data-switch]')).toContainText('step 5 of 10');
});

test('subdomains follow a watched-only domain at any depth, unless their own row says otherwise', async ({ page }) => {
  await open(page, [mail('example.net', 'monitor only'), mail('a.example.net'), mail('b.a.example.net'), mail('own.example.net', 'owned'), mail('x.own.example.net'), mail('notexample.net'), mail('example.com')], []);
  for (const d of ['example.net', 'a.example.net', 'b.a.example.net']) await watched(page, d, true);
  for (const d of ['own.example.net', 'x.own.example.net', 'notexample.net', 'example.com']) await watched(page, d, false);
});

test('a watched-only subdomain does not make the domain above it, or the one beside it, watched-only', async ({ page }) => {
  await open(page, [mail('example.org'), mail('a.example.org', 'monitor only'), mail('b.example.org')], []);
  await watched(page, 'a.example.org', true);
  await watched(page, 'example.org', false);
  await watched(page, 'b.example.org', false);
});

test('when the owner list does not load, no domain shows a step or a suggested change', async ({ page }) => {
  await open(page, [mail('theirs.example.net', 'monitor only'), mail('mine.example.com')], ['theirs.example.net', 'mine.example.com'], '');
  for (const d of ['theirs.example.net', 'mine.example.com']) {
    await expect(card(page, d)).toHaveAttribute('data-faults', '1');
    await expect(card(page, d).locator('[data-fix], [data-switch]')).toHaveCount(0);
  }
});
