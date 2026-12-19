// Web Estate All: grouped by state, Needs a look first then OK, with a Show menu (the owner, 17 Dec 2026: long pages get a group
// menu); Needs a look splits into Down or blocked, Expiring, Email. Company and client cards stay inside. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');
const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');

async function open(page, hash) {
  await page.route(/\/config\.js$/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: ''/, "estate: {\n      sheetId: 'SHEET_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values() }) }));
  await page.goto('estate/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#view .prop').first()).toBeVisible();
}

test('All: Needs a look then OK, counted; every row kept; Show jumps and resets', async ({ page }) => {
  await open(page, '#/all');
  const heads = page.locator('#view h3.cg');
  await expect(heads).toHaveCount(2);
  const t = await heads.allTextContents();
  expect(t[0]).toMatch(/^Needs a look\s+\d+\s*$/);
  expect(t[1]).toMatch(/^OK\s+\d+\s*$/);
  const n = t.map((x) => +x.match(/(\d+)\s*$/)[1]);
  expect(n[0] + n[1]).toBe(F.ROWS.length);
  await expect(page.locator('#view .prop').first()).toHaveAttribute('data-status', 'down');
  await expect(page.locator('#view .card[data-group]').first()).toBeVisible();
  const pick = page.locator('#view select[data-sm]');
  await pick.selectOption({ label: 'OK' });
  await expect(pick).toHaveValue('');
  await expect(heads.nth(1)).toBeInViewport();
});

test('Needs a look: Down or blocked, Expiring, Email, each counted; every row kept', async ({ page }) => {
  await open(page, '#/look');
  await expect(page.locator('#view select[data-sm]')).toBeVisible();
  const t = await page.locator('#view h3.cg').allTextContents();
  expect(t.map((x) => x.replace(/\s+\d+\s*$/, ''))).toEqual(['Down or blocked', 'Expiring', 'Email']);
  const n = t.reduce((a, x) => a + +x.match(/(\d+)\s*$/)[1], 0);
  await expect(page.locator('#view .card[data-group] .prop')).toHaveCount(n); // the alerts card above has its own rows
});

test('one property (#/look?key=): one group, so no menu', async ({ page }) => {
  await open(page, '#/look?key=funnels.example.net');
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  await expect(page.locator('#view .card[data-group] .prop')).toHaveCount(1);
});

test('All: if section-menu.js cannot load, both states still show under their titles and every row', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await open(page, '#/all');
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  for (const n of ['Needs a look', 'OK']) await expect(page.locator('#view h3').filter({ hasText: new RegExp('^' + n + '$') })).toHaveCount(1); // plain titles until the menu loads
  await expect(page.locator('#view .prop')).toHaveCount(F.ROWS.length);
});

// Bugbot on #1493 (19 Dec 2026): Unchecked (not scanned yet) went through the All grouping, so unscanned rows sat under "OK".
test('Unchecked: no groups and no "OK" heading; every unscanned row still shows', async ({ page }) => {
  await open(page, '#/unchecked');
  await expect(page.locator('#view .needs')).toHaveText('Not checked');
  const n = await page.locator('#view .prop').count();
  expect(n).toBeGreaterThan(0);
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  await expect(page.locator('#view :is(h2, h3)').filter({ hasText: /^(OK|Needs a look)\b/ })).toHaveCount(0);
});
