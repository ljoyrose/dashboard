// REMOVED MEANS KEPT ASIDE, staff pages (4 Dec 2026): OK on a save the records refused, and Remove on an old one, used to
// drop it from the phone. They are now kept aside on this phone, never sent, with Undo. Fake code and save address only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
test.use({ viewport: { width: 390, height: 844 } });

test('on the staff page OK on a refused save keeps it aside with Undo, and Undo lists it again @regression', async ({ page }) => {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [] } });
    const b = JSON.parse(route.request().postData());
    return route.fulfill({ headers: CORS, json: String(b.action).indexOf('read') === 0 ? { ok: true, result: { rows: [], tables: {}, role: 'STAFF' } } : { ok: true, result: { status: 'saved' } } });
  });
  const rf = [{ id: 'r-rf-1', at: new Date().toISOString(), table: 'area_reading', action: 'add', fields: { area_id: 'area-a' }, code: 'INVALID', message: 'Say which room.' }];
  await page.addInitScript(([c, u, r]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('bld.outbox.refused', JSON.stringify(r)); sessionStorage.setItem('seeded', '1'); }
  }, ['FAKE-CODE-1', SCRIPT, rf]);
  await page.goto('cdhub/staff/');
  const line = page.locator('#outbox');
  await expect(line.locator('[data-outbox-refused="r-rf-1"]')).toContainText('Not saved');
  await line.getByRole('button', { name: 'OK' }).click();
  await expect(line.locator('[data-outbox-refused]')).toHaveCount(0);
  await expect(line.locator('[data-outbox-aside="1"]')).toContainText('1 removed: kept aside on this device, not sent.');
  const aside = await page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox.aside') || '[]'));
  expect(aside.map((x) => [x.id, x.asideFrom])).toEqual([['r-rf-1', 'refused']]);
  await line.locator('[data-outbox-undo]').click();
  await expect(line.locator('[data-outbox-refused="r-rf-1"]')).toBeVisible();
  await expect(line.locator('[data-outbox-aside]')).toHaveCount(0);
});

test('on the staff page Close hides the removed line and deletes nothing; a later removal shows it again @regression', async ({ page }) => {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [] } });
    const b = JSON.parse(route.request().postData());
    return route.fulfill({ headers: CORS, json: String(b.action).indexOf('read') === 0 ? { ok: true, result: { rows: [], tables: {}, role: 'STAFF' } } : { ok: true, result: { status: 'saved' } } });
  });
  const now = new Date().toISOString();
  const rf = [{ id: 'r-rf-1', at: now, table: 'area_reading', action: 'add', fields: { area_id: 'area-a' }, code: 'INVALID', message: 'Say which room.' },
    { id: 'r-rf-2', at: now, table: 'area_reading', action: 'add', fields: { area_id: 'area-b' }, code: 'INVALID', message: 'Say which room.' }];
  await page.addInitScript(([c, u, r]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('bld.outbox.refused', JSON.stringify(r)); sessionStorage.setItem('seeded', '1'); }
  }, ['FAKE-CODE-1', SCRIPT, rf]);
  await page.goto('cdhub/staff/');
  const line = page.locator('#outbox');
  await expect(line.locator('[data-outbox-refused]')).toHaveCount(2);
  await line.getByRole('button', { name: 'OK' }).first().click();
  await expect(line.locator('[data-outbox-aside="1"]')).toBeVisible();
  await line.locator('[data-outbox-aside-close]').click();
  await expect(line.locator('[data-outbox-aside]')).toHaveCount(0);
  const aside = await page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox.aside') || '[]'));
  expect(aside.map((x) => x.id)).toEqual(['r-rf-1']);   // still kept aside, never deleted
  await page.reload();
  await expect(line.locator('[data-outbox-aside]')).toHaveCount(0);   // stays closed after a refresh
  await page.waitForTimeout(5);
  await line.getByRole('button', { name: 'OK' }).click();
  await expect(line.locator('[data-outbox-aside="2"]')).toBeVisible();   // a later removal shows the line again
});
