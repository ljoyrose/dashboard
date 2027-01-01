const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const F = require('../fixtures/estate/rows.js');

const CONFIG = fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8');
const site = (n, o) => ({ key: `item${n}.example.com`, kind: 'site', company: 'Sample Co', brand: 'Brand A', url_or_domain: `https://item${n}.example.com`, platform: 'Builder A', live_status: 'live', http_code: '200', ...o });
const BEFORE = [1, 2, 3, 4, 5, 6].map((n) => site(n));
const AFTER = BEFORE.map((r) => (r.key === 'item5.example.com' ? { ...r, live_status: 'down', http_code: '' } : r)).concat([site(7)]);

async function open(page, hash, o = {}) {
  const s = { rows: BEFORE, reads: 0 };
  await page.clock.install();
  if (o.old) await page.route(/\/toolkit\.js/, async (route) => { const r = await route.fetch(); const t = await r.text(); expect(t).toContain('steady: steady, '); await route.fulfill({ response: r, body: t.replace('steady: steady, ', '') }); });
  await page.route(/\/config\.js$/, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG.replace(/estate: \{\s*sheetId: '',\s*requestsFolderId: ''/, "estate: {\n      sheetId: 'SHEET_TEST',\n      requestsFolderId: 'REQ_TEST'") }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!/\/values\//.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sheets: [{ properties: { title: 'Properties' } }] }) });
    s.reads++;
    if (s.expired) return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: F.values(F.HEADER, s.rows) }) });
  });
  await page.goto('estate/#/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('[data-found]')).toBeVisible();
  await expect.poll(() => s.reads).toBeGreaterThan(0);
  await page.waitForTimeout(150);
  await page.clock.fastForward(595000);
  s.refresh = async (rows = AFTER) => {
    const n = s.reads;
    s.rows = rows;
    await page.clock.fastForward(10000);
    await expect.poll(() => s.reads).toBeGreaterThan(n);
    await page.waitForTimeout(200);
  };
  return s;
}
const total = (page) => page.locator('[data-count="Live"]');
const down = (page) => page.locator('[data-count="Down"]');
const details = (page, n) => page.locator('details[data-tr-details]').filter({ has: page.locator(`[data-tr-key="item${n}.example.com"]`) });
const fresh = (page) => expect(down(page)).toHaveText('1');
const held = (page) => expect(down(page)).toHaveText('0');

test('nothing going on: a refresh shows at once', async ({ page }) => {
  const s = await open(page, 'all');
  await held(page);
  await s.refresh();
  await fresh(page);
  await expect(total(page)).toHaveText('6');
});

for (const [name, sel] of [['Sort', '[data-sort]'], ['Company', '[data-filter="company"]'], ['Flag', '[data-filter="flag"]']]) {
  test('an open menu stays open through a refresh, which shows when it is left: ' + name, async ({ page }) => {
    const s = await open(page, 'all');
    const menu = await page.locator(sel).elementHandle();
    await menu.click();
    await s.refresh();
    expect(await menu.evaluate((e) => e.isConnected && e === document.activeElement)).toBe(true);
    await held(page);
    await page.evaluate(() => document.activeElement.blur());
    await fresh(page);
  });
}

test('a menu opened by keyboard stays too, and one left open never blocks the refresh for more than a minute', async ({ page }) => {
  const s = await open(page, 'all');
  const menu = await page.locator('[data-sort]').elementHandle();
  await menu.focus();
  await page.keyboard.press('Space');
  await s.refresh();
  expect(await menu.evaluate((e) => e.isConnected)).toBe(true);
  await held(page);
  await page.clock.fastForward(61000);
  await fresh(page);
});

test('choosing from the menu after a refresh works and shows the new rows', async ({ page }) => {
  const s = await open(page, 'all');
  await page.locator('[data-sort]').click();
  await s.refresh();
  await page.locator('[data-sort]').selectOption('domain');
  await expect(page).toHaveURL(/sort=domain/);
  await fresh(page);
});

test('the Add box keeps its text and cursor, and the refresh shows when it is left', async ({ page }) => {
  const s = await open(page, 'all');
  await page.locator('[data-action="addtoggle"]').click();
  const box = page.locator('[data-add="input"]');
  await box.click();
  await page.keyboard.type('abcd');
  await page.keyboard.press('ArrowLeft');
  await s.refresh();
  await held(page);
  await page.keyboard.type('X');
  await expect(box).toHaveValue('abcXd');
  await box.blur();
  await fresh(page);
  await expect(box).toHaveValue('abcXd');
});

test('an Add box left with the cursor in it: the refresh runs within a minute and the cursor stays', async ({ page }) => {
  const s = await open(page, 'all');
  await page.locator('[data-action="addtoggle"]').click();
  const box = page.locator('[data-add="input"]');
  await box.click();
  await page.keyboard.type('abcd');
  await page.keyboard.press('ArrowLeft');
  await s.refresh();
  await page.clock.fastForward(61000);
  await fresh(page);
  await expect(box).toBeFocused();
  await page.keyboard.type('X');
  await expect(box).toHaveValue('abcXd');
});

test('after a save the Add box stays open with an empty address, other boxes keep their text, and open Traffic details stay open', async ({ page }) => {
  await page.route(/^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"NEWFILE"}' }));
  const s = await open(page, 'all');
  await details(page, 3).locator('summary').click();
  await page.locator('[data-action="addtoggle"]').click();
  await page.locator('[data-add="input"]').fill('new.example.org');
  await page.locator('[data-add="company"]').fill('Sample Co');
  await page.locator('[data-add="client"]').fill('Client A');
  await page.locator('[data-action="add"]').click();
  const settled = async () => {
    await expect(page.locator('#addMsg')).toContainText('Queued: new.example.org');
    await expect(page.locator('details.add')).toHaveAttribute('open', '');
    await expect(page.locator('[data-add="input"]')).toHaveValue('');
    await expect(page.locator('[data-add="company"]')).toHaveValue('Sample Co');
    await expect(page.locator('[data-add="client"]')).toHaveValue('Client A');
    await expect(details(page, 3)).toHaveAttribute('open', '');
    await expect(page.locator('details[data-tr-details][open]')).toHaveCount(1);
  };
  await settled();
  await page.evaluate(() => document.activeElement.blur());
  await s.refresh();
  await fresh(page);
  await settled();
});

test('opening and shutting the Add box, or a refused address, leaves Traffic details open and the text kept', async ({ page }) => {
  await open(page, 'all');
  await details(page, 3).locator('summary').click();
  const box = page.locator('details.add'), toggle = page.locator('[data-action="addtoggle"]');
  await toggle.click();
  await expect(box).toHaveAttribute('open', '');
  await page.locator('[data-add="input"]').fill('not a domain');
  await page.locator('[data-add="company"]').fill('Sample Co');
  await page.locator('[data-action="add"]').click();
  await expect(page.locator('#addMsg')).toContainText('Not added');
  await expect(box).toHaveAttribute('open', '');
  await toggle.click();
  await expect(box).not.toHaveAttribute('open', '');
  await toggle.click();
  await expect(page.locator('[data-add="input"]')).toHaveValue('not a domain');
  await expect(page.locator('[data-add="company"]')).toHaveValue('Sample Co');
  await expect(details(page, 3)).toHaveAttribute('open', '');
});

test('Traffic details that were closed again stay closed after a refresh', async ({ page }) => {
  const s = await open(page, 'all');
  await details(page, 2).locator('summary').click();
  await details(page, 4).locator('summary').click();
  await details(page, 2).locator('summary').click();
  await s.refresh();
  await fresh(page);
  await expect(details(page, 2)).not.toHaveAttribute('open', '');
  await expect(details(page, 4)).toHaveAttribute('open', '');
});

test('a tap held through a refresh still works, and the new rows follow', async ({ page }) => {
  const s = await open(page, 'all');
  const tile = await page.locator('.tile[data-show="live"]').boundingBox();
  await page.mouse.move(tile.x + 20, tile.y + 20);
  await page.mouse.down();
  await s.refresh();
  await held(page);
  await page.mouse.up();
  await expect(page).toHaveURL(/show=live/);
  await fresh(page);
});

test('open Traffic details stay open on the same site when a refresh changes the order', async ({ page }) => {
  const s = await open(page, 'all?sort=cert');
  const d = (n) => details(page, n);
  await d(2).locator('summary').click();
  await s.refresh([site(9, { ssl_expires: '2020-01-01' })].concat(AFTER));
  await fresh(page);
  await expect(page.locator('[data-tr-key]').first()).toHaveAttribute('data-tr-key', 'item9.example.com');
  await expect(d(2)).toHaveAttribute('open', '');
  await expect(page.locator('details[data-tr-details][open]')).toHaveCount(1);
});

test('search: typing carries on through a refresh, which then shows; open details stay', async ({ page }) => {
  const s = await open(page, 'all');
  await details(page, 5).locator('summary').click();
  const box = page.locator('[data-find]');
  await box.click();
  await page.keyboard.type('item');
  await expect(details(page, 5)).toHaveAttribute('open', '');
  await s.refresh();
  await held(page);
  await page.clock.fastForward(61000);
  await fresh(page);
  await expect(box).toBeFocused();
  await expect(details(page, 5)).toHaveAttribute('open', '');
  await page.keyboard.type('5');
  await expect(page.locator('[data-found]')).toHaveText('1 of 7');
});

test('rows that change and change back are never left stale after a search', async ({ page }) => {
  const s = await open(page, 'all');
  await page.locator('[data-find]').fill('x');
  await s.refresh();
  await page.clock.fastForward(61000);
  await page.locator('[data-find]').fill('');
  await fresh(page);
  await page.locator('[data-find]').blur();
  s.rows = BEFORE;
  await page.clock.fastForward(600000);
  await held(page);
});

test('phone: the filter panel and the scroll position are kept', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const s = await open(page, 'all');
  await page.locator('[data-house-filter]').click();
  await page.evaluate(() => window.scrollTo(0, 300));
  const y = await page.evaluate(() => scrollY);
  await s.refresh();
  await fresh(page);
  await expect(page.locator('[data-filter="company"]')).toBeVisible();
  expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(3);
});

test('an older saved toolkit without the guard still shows and refreshes the page', async ({ page }) => {
  const s = await open(page, 'all', { old: true });
  await page.locator('[data-find]').fill('item');
  await s.refresh();
  await fresh(page);
  await expect(page.locator('[data-find]')).toBeFocused();
});

const gone = async (page) => {
  await expect(page.locator('#view [data-action="signin"]')).toBeVisible({ timeout: 2000 });
  await expect(page.locator('#view')).not.toContainText('item1.example.com');
  await expect(page.locator('.prop')).toHaveCount(0);
};
for (const [name, sel, silent] of [['Search', '[data-find]'], ['the Add box', '[data-add="input"]'], ['Search, in a browser that does not say the box was left', '[data-find]', true]]) {
  test('a sign-in that expires while someone types in ' + name + ' clears the rows at once, without waiting', async ({ page, allowedConsole }) => {
    allowedConsole.push(/status of 401/);
    const s = await open(page, 'all');
    if (/add/.test(sel)) await page.locator('[data-action="addtoggle"]').click();
    await page.locator(sel).click();
    await page.keyboard.type('item');
    await expect(page.locator('#view')).toContainText('item1.example.com');
    if (silent) await page.evaluate(() => window.addEventListener('focusout', (e) => e.stopImmediatePropagation(), true));
    s.expired = true;
    const n = s.reads;
    await page.clock.fastForward(10000);
    await expect.poll(() => s.reads).toBeGreaterThan(n);
    await gone(page);
    await page.clock.fastForward(61000);
    await gone(page);
  });
}

test('Sign out while typing clears the rows at once', async ({ page }) => {
  await open(page, 'all');
  await page.locator('[data-find]').click();
  await page.keyboard.type('item');
  await expect(page.locator('#view')).toContainText('item1.example.com');
  await page.evaluate(() => document.querySelector('[data-action="signout"]').click());
  await gone(page);
});

for (const [name, typed] of [['Search', { '[data-find]': 'item5.example' }], ['the Add box', { '[data-add="company"]': 'New Co', '[data-add="input"]': 'half-typed.exam' }]]) {
  test('text half typed in ' + name + ' comes back after the sign-in expires and is renewed', async ({ page, allowedConsole }) => {
    allowedConsole.push(/status of 401/);
    const s = await open(page, 'all');
    if (name !== 'Search') await page.locator('[data-action="addtoggle"]').click();
    for (const k of Object.keys(typed)) { await page.locator(k).click(); await page.keyboard.type(typed[k]); }
    s.expired = true;
    const n = s.reads;
    await page.clock.fastForward(10000);
    await expect.poll(() => s.reads).toBeGreaterThan(n);
    await gone(page);
    s.expired = false;
    await page.locator('#view [data-action="signin"]').click();
    await expect(page.locator('#view')).toContainText('item5.example.com');
    for (const k of Object.keys(typed)) {
      await expect(page.locator(k)).toBeVisible();
      await expect(page.locator(k)).toHaveValue(typed[k]);
    }
  });
}
