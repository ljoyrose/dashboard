const { test, expect } = require('../support/test');
test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });

test('412px: Send now, Stop sending and Hide share one row, each 44px tall, and the box stays low', async ({ page }) => {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = route.request().postData() || '';
    if (/"action":"read/.test(b)) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"result":{"rows":[]}}' });
    await new Promise(() => {});
  });
  const at = new Date(Date.now() - 60000).toISOString();
  const box = [1, 2].map((n) => ({ id: 'rid-row-' + n, at, body: { table: 'check_log', action: 'add', fields: { check_type_id: 'ct-' + n } } }));
  await page.addInitScript((b) => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1');
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdhub.outbox', JSON.stringify(b)); sessionStorage.setItem('seeded', '1'); }
  }, box);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  const bar = page.locator('#hub-outbox');
  await page.evaluate(() => { hubInFlight = {}; hubFlushing = false; hubBoxDraw(); });
  const btns = [bar.locator('[data-outbox-send]'), bar.locator('[data-outbox-stop]'), bar.locator('[data-outbox-hide]')];
  for (const b of btns) await expect(b).toBeVisible();
  const { rects, h, spans } = await bar.evaluate((e) => {
    const r = (q) => { const b = e.querySelector(q).getBoundingClientRect(); return { y: b.y, height: b.height }; };
    return { rects: ['[data-outbox-send]', '[data-outbox-stop]', '[data-outbox-hide]'].map(r), h: e.getBoundingClientRect().height, spans: Array.from(e.querySelectorAll('.hob-row > span')).map((x) => x.getBoundingClientRect().bottom) };
  });
  for (const r of rects) expect(r.height).toBeGreaterThanOrEqual(44);
  for (const r of rects) expect(Math.abs(r.y - rects[0].y)).toBeLessThanOrEqual(2);
  expect(h).toBeLessThan(124);
  for (const s of spans) expect(s).toBeLessThanOrEqual(rects[0].y + 1);
});
