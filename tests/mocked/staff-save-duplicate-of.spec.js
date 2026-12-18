// Staff save answers keep the record a DUPLICATE names (17 Dec 2026, save audit): the health check panel on the staff page
// joins its photo to that record only when the answer names it, so the staff save wrapper must pass duplicate_of through.
// Pretend data only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };

test('staff save: a DUPLICATE answer keeps duplicate_of for the caller @regression', async ({ page }) => {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: [], tables: {} } } });
    return route.fulfill({ headers: CORS, json: { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.', duplicate_of: 'clg-7' } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.goto('cdhub/staff/#m/where');
  await page.waitForFunction(() => window.StaffPage);
  const r = await page.evaluate(() => {
    StaffPage.ctx.addTable('check_log', { label: 'Checks', file: 'BLD-check_log.csv', fields: { check_type_id: { type: 'text' }, outcome: { type: 'text' }, how_recorded: { type: 'text' }, dog_ids: { type: 'text' } } });   // as the jobs screen adds it
    return StaffPage.ctx.save.submit('check_log', { check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-a' }, { action: 'add_site' });
  });
  expect(r).toMatchObject({ ok: false, code: 'DUPLICATE', duplicate_of: 'clg-7' });
});
