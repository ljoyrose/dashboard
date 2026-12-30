const { test, expect } = require('../support/test');

const SINK = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
test('the signal comes back while the failing first try is still ending: the kept entry goes at once after it, once, with the same request id @regression', async ({ page, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  let cut; const held = new Promise((r) => { cut = r; }), sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const q = route.request(), J = (x) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (q.method() !== 'POST') return J({ ok: true, saveEnabled: true, readEnabled: true, tables: [] });
    const b = JSON.parse(q.postData() || '{}');
    if (b.action === 'read') return J({ ok: true, result: { rows: [], truncated: false } });
    sent.push(b.request_id);
    if (sent.length === 1) { await held; return route.abort('internetdisconnected'); }
    return J({ ok: true, result: { status: 'saved', id: 'x' } });
  });
  await page.addInitScript((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'test-code-1'); }, SINK);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => { sinkSend({ table: 'check_log', action: 'add', request_id: 'rid-first-0001', fields: { check_type_id: 'j1', outcome: 'ok' } }); });
  await expect.poll(() => sent.length).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(200);
  cut();
  await expect.poll(() => sent, { timeout: 5000 }).toEqual(['rid-first-0001', 'rid-first-0001']);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(2);
});
