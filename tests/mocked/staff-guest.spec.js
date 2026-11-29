// Guest (visitor) temperature page. Fake guest code and fake save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };

test('a guest code opens the room temperature form with the room list, and nothing is saved by opening it', async ({ page }) => {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'guest_reading', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (b.action === 'read') return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: b.table === 'area' ? [{ id: 'area-1', code: 'R1' }] : [] } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'grd-1' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.guest.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKEGUESTCODE', SCRIPT]);
  await page.goto('cdhub/staff/guest/');
  await expect(page.getByText('R1').first()).toBeVisible();
  expect(sent).toHaveLength(0);
});

// Save audit 29 Nov 2026: BLD-guest_reading had no row live, so the guest save itself is checked on the deployed page.
test('a guest saves a room reading: one guest_reading row with the room and both values, never an area_reading @live', async ({ page }) => {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'guest_reading', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (b.action === 'read') return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: b.table === 'area' ? [{ id: 'area-1', code: 'R1' }] : [] } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'grd-' + sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.guest.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKEGUESTCODE', SCRIPT]);
  await page.goto('cdhub/staff/guest/');
  await page.locator('.cards .card').filter({ hasText: 'R1' }).first().click();
  await page.getByLabel('MAX').fill('19.0');
  await page.getByLabel('MIN').fill('14.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'guest_reading', fields: { area_id: 'area-1', max_c: '19.0', min_c: '14.5' } });
  expect(sent.some((b) => b.table === 'area_reading')).toBe(false);
});
