// HIDE THE BOX AND CARRY ON (4 Dec 2026, the owner: "ability to reduce the orange box and carry on would be good"). Hide
// shrinks the outbox to its chip for this visit while sending goes on; it opens by itself when there is something to do.
// Invented entries only.
const { test, expect } = require('../support/test');
test.use({ viewport: { width: 390, height: 844 } });

test('Hide while sending keeps sending, chip shows count, reopens on sign-in expiry @regression', async ({ page }) => {
  let release; const gate = new Promise((r) => { release = r; }); const posts = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = route.request().postData() || ''; posts.push(b);
    if (/"action":"read/.test(b)) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"result":{"rows":[]}}' });
    await gate;   // the save is on its way until the test lets it answer
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x' } }) });
  });
  const at = new Date(Date.now() - 60000).toISOString();
  const box = [1, 2, 3].map((n) => ({ id: 'rid-h-' + n, at, body: { table: 'check_log', action: 'add', fields: { check_type_id: 'ct-' + n } } }));
  await page.addInitScript((b) => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1');
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdhub.outbox', JSON.stringify(b)); sessionStorage.setItem('seeded', '1'); }
  }, box);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-hide]').click();
  const chip = bar.locator('[data-outbox-chip]');
  await expect(chip).toHaveText('3 waiting · sending');
  expect(await page.evaluate(() => sessionStorage.getItem('cdhub.outbox.hidden'))).toBe('1');   // this visit only
  const box1 = await chip.boundingBox();
  expect(box1.width).toBeLessThanOrEqual(390);
  // sending carries on while hidden
  await page.evaluate(() => { hubFlush(); });
  await expect.poll(() => posts.filter((p) => p.includes('"check_type_id":"ct-')).length).toBeGreaterThan(0);
  // the sign-in runs out while one is still waiting: the box opens by itself
  await page.evaluate(() => { window.hubCanSend = () => false; hubBoxDraw(); });
  await expect(bar.locator('[data-outbox-chip]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-sign-in]')).toBeVisible();
  await expect(bar.locator('[data-outbox-hide]')).toHaveCount(0);   // no Hide while she must act
  release();
});
