const { test, expect } = require('../support/test');

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const cost = (n) => ['CST|SKU-' + n, 'cost', 'Other', 'Sample mug ' + n, JSON.stringify({ item_sku: 'SKU-' + n, suppliers: ['Sample Supplier', 'Second Supplier'], last_supplier: 'Sample Supplier' }), ago(5)];
const PACK = ['PACK-1', 'post', 'Fish Treats', 'Sample fish treats', JSON.stringify({ courier: 'InPost' }), ago(5)];
const post = (n) => ['PO|' + n, 'post', 'Clothes', 'Sample jumper', JSON.stringify({ platform: 'ebay', parcel_id: 'L-07', courier: 'Evri', price: '£22.00' }), ago(5)];

async function start(page, hash, s) {
  s.reads = 0;
  await page.route(/googleapis\.com\/drive\/v3\/files\/[\w-]+\?alt=media/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'listing_id,image_url\n' }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//, async (route) => {
    const req = route.request(), url = decodeURIComponent(req.url());
    const send = (values) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values }) });
    if (req.method() === 'PUT') { if (s.saving) await s.saving; return send([]); }
    if (/Cards!A2:L$/.test(url)) { if (s.late) await s.late; return send(s.cards || []); }
    if (/!A2:L$/.test(url)) { s.reads += 1; return send(s.rows); }
    return send([s.rows[Number(/!A(\d+)/.exec(url)[1]) - 2] || []]);
  });
  await page.goto('marketplace/' + hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator('#view .card [data-note], #view [data-action="pack"]').first()).toBeVisible();
}
const reread = async (page, s) => { const n = s.reads; await page.locator('#refresh').click(); await expect.poll(() => s.reads).toBe(n + 1); };
const box = (page, n) => page.locator(`#view [data-note="CST|SKU-${n}"]`);

test.describe('Marketplace: a background read never loses a tap or typed text', () => {
  test('a tap that starts before the late fish list and ends after it still counts', async ({ page }) => {
    let send; const s = { rows: [post(1), post(2)], cards: [PACK], late: new Promise((r) => { send = r; }) };
    await start(page, '#/do', s);
    const btn = page.locator('#view [data-action="pack"]').first(), at = await btn.boundingBox();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    const arrived = page.waitForResponse((r) => /Cards!A2:L$/.test(decodeURIComponent(r.url())));
    send();
    await arrived;
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect(page.locator('#view [data-action="stoppack"]')).toBeVisible();
    await expect(page.locator('#n-do')).toHaveText('3');
  });

  test('a press that never ends does not hold the new list back for more than a few seconds', async ({ page }) => {
    let send; const s = { rows: [post(1), post(2)], cards: [PACK], late: new Promise((r) => { send = r; }) };
    await start(page, '#/do', s);
    await page.mouse.move(5, 300);
    await page.mouse.down();
    send();
    await expect(page.locator('#n-do')).toHaveText('3');
    await page.mouse.up();
  });

  test('a read that brings nothing new leaves the screen untouched', async ({ page }) => {
    const s = { rows: [cost(1)] };
    await start(page, '#/decide', s);
    await page.waitForLoadState('networkidle');
    const el = await box(page, 1).elementHandle();
    await reread(page, s);
    await page.waitForTimeout(300);
    expect(await el.evaluate((e) => e.isConnected)).toBe(true);
  });

  test('new rows arrive while someone is typing: text, cursor, choice and opened part stay', async ({ page }) => {
    await page.clock.install();
    const s = { rows: [cost(1)] };
    await start(page, '#/decide', s);
    await page.locator('#view details', { hasText: 'More (optional)' }).locator('summary').click();
    await page.locator('#view [data-costcode]').fill('ABC-9');
    await page.locator('#view [data-costcur]').selectOption('USD');
    s.rows = [cost(1), cost(2)];
    await page.evaluate(() => {
      const b = document.querySelector('#view [data-note="CST|SKU-1"]');
      b.focus(); b.value = '4.75'; b.setSelectionRange(2, 2); window.oldBox = b;
      document.getElementById('refresh').click();
    });
    await expect.poll(async () => { await page.clock.runFor(61000); return page.locator('#n-decide').textContent(); }).toBe('2');
    await expect.poll(() => page.evaluate(() => window.oldBox.isConnected)).toBe(false);
    await expect(box(page, 1)).toHaveValue('4.75');
    await expect(box(page, 1)).toBeFocused();
    expect(await box(page, 1).evaluate((e) => e.selectionStart)).toBe(2);
    await expect(page.locator('#view [data-costcode]').first()).toHaveValue('ABC-9');
    await expect(page.locator('#view [data-costcur]').first()).toHaveValue('USD');
    await expect(page.locator('#view [data-costcode]').first()).toBeVisible();
  });

  test('saving one card keeps what is typed on the next one', async ({ page }) => {
    const s = { rows: [cost(1), cost(2)] };
    await start(page, '#/decide', s);
    await page.locator('#view [data-action="all"]').click();
    let done; s.saving = new Promise((r) => { done = r; });
    await box(page, 1).fill('3.10');
    await page.locator('#view .card', { hasText: 'Sample mug 1' }).locator('.btn.yes, .btn.main').first().click();
    await box(page, 2).fill('5.20');
    done();
    await expect(box(page, 1)).toHaveCount(0);
    await expect(box(page, 2)).toHaveValue('5.20');
    await expect(box(page, 2)).toBeFocused();
  });

  test('a menu that was just opened, with nothing chosen yet, is left alone by a read for a minute', async ({ page }) => {
    await page.clock.install();
    const s = { rows: [cost(1)] };
    await start(page, '#/decide', s);
    await page.locator('#view details', { hasText: 'More (optional)' }).locator('summary').click();
    const menu = page.locator('#view [data-costcur]').first();
    await menu.dispatchEvent('pointerdown');
    await menu.focus();
    await menu.dispatchEvent('pointerup');
    await menu.evaluate((e) => { window.oldMenu = e; });
    s.rows = [cost(1), cost(2)];
    const n = s.reads;
    await page.evaluate(() => document.getElementById('refresh').click());
    await expect.poll(() => s.reads).toBe(n + 1);
    await page.waitForTimeout(300);
    await page.clock.runFor(5000);
    expect(await page.evaluate(() => window.oldMenu.isConnected)).toBe(true);
    await page.clock.runFor(61000);
    await expect.poll(() => page.evaluate(() => window.oldMenu.isConnected)).toBe(false);
  });

  test('two cards with the same title: after a new one comes in first, the part that was open is still the one open', async ({ page }) => {
    const twin = (n) => { const r = cost(n); r[3] = 'Sample mug'; return r; };
    const s = { rows: [twin(1), twin(2)] };
    await start(page, '#/decide', s);
    await page.locator('#view [data-action="all"]').click();
    const fold = (n) => page.locator(`#view details:has([data-costcode="CST|SKU-${n}"])`);
    await fold(1).locator('summary').click();
    await expect(fold(1)).toHaveAttribute('open', '');
    s.rows = [twin(3), twin(1), twin(2)];
    await reread(page, s);
    await expect(fold(3)).toHaveCount(1);
    await expect(fold(1)).toHaveAttribute('open', '');
    await expect(fold(3)).not.toHaveAttribute('open', '');
    await expect(fold(2)).not.toHaveAttribute('open', '');
  });
});
