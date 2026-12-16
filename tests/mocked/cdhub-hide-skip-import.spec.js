// IMPORT ROWS ARE NOT SENT AGAIN ON HIDE (16 Dec 2026, overseer; live 00:23-00:29Z: during an import, 20 rows were refused
// as already saved in 13 s and one lone check waited 8.9 s for its turn). Send-on-hide hands every kept entry to the
// browser again as the page is hidden; Import rows still waiting or on their way in the import lane went twice. Import
// rows now stay for the import's own send; every other kept entry (a staff save that a device may cut off) still goes.
// Invented entries only.
const { test, expect } = require('../support/test');

async function setUp(page) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) }));
  const at = new Date(Date.now() - 60000).toISOString();
  const row = (id, ct) => ({ id, at, body: { v: 1, request_id: id, table: 'check_log', action: 'add', fields: { check_type_id: ct } } });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  // count what the hide hands to the browser (keepalive), nothing else; the two kept entries go in after the page is up
  await page.evaluate((b) => {
    window.__hidden = [];
    window.hubCanSend = () => true;
    window.fetch = (u, o) => { if (o && o.keepalive) window.__hidden.push(String(o.body || '')); return new Promise(() => {}); };
    localStorage.setItem('cdhub.outbox', JSON.stringify(b));
    SINK_BULK['rid-imp-0000001'] = 1;   // an Import row still in the import lane
    hubInFlight['rid-own-0000001'] = 1;   // a staff save on its way
  }, [row('rid-imp-0000001', 'ct-import'), row('rid-own-0000001', 'ct-staff')]);
}

test('an import row still in the import lane is not sent again on hide @regression', async ({ page }) => {
  await setUp(page);
  await page.evaluate(() => hubSendOnHide());
  const sent = await page.evaluate(() => window.__hidden);
  expect(sent.filter((b) => b.includes('rid-imp-0000001'))).toHaveLength(0);
});

test('a staff save on its way is still sent again on hide (the device may cut it off) @live', async ({ page }) => {
  await setUp(page);
  const n = await page.evaluate(() => hubSendOnHide());
  const sent = await page.evaluate(() => window.__hidden);
  expect(sent.filter((b) => b.includes('rid-own-0000001'))).toHaveLength(1);
  expect(n).toBe(1);
  // the import row stays kept for its own send: nothing leaves the box
  const box = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox')).map((x) => x.id).sort());
  expect(box).toEqual(['rid-imp-0000001', 'rid-own-0000001']);
});
