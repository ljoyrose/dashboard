const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec', DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-07-01T12:00:00Z'));
const LISTS = { subject: [{ id: 'sub-x1', name: 'Dog A' }], check_type: [{ id: 'cty-x2', label: 'Pretend feed' }], area: [{ id: 'area-x3', code: 'Room 1' }] };
test('on the staff page a dose or a job held back as already on file names the animal, what it was and when it was given, never an id or the time it was typed, until OK @regression', async ({ page }) => {
  await page.route(SCRIPT + '**', (route) => {
    const J = (json) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json });
    if (route.request().method() === 'GET') return J({ ok: true, saveEnabled: true, readEnabled: true, tables: [] });
    const b = JSON.parse(route.request().postData());
    return J({ ok: true, result: b.action === 'read' ? { table: b.table, fields: [], rows: LISTS[b.table] || [], role: 'STAFF', name: 'Pretend' } : { status: 'saved' } });
  });
  const at = '2026-07-01T04:10:00.000Z';
  await page.addInitScript(([u, r]) => { localStorage.setItem('bld.device.code', 'FAKE-CODE-1'); localStorage.setItem('bld.scriptUrl', u); if (!sessionStorage.getItem('s')) { localStorage.setItem('bld.outbox.refused', JSON.stringify(r)); sessionStorage.setItem('s', '1'); } }, [SCRIPT, [
    { id: 'r1', at, table: 'dispense', action: 'add', fields: { subject_id: 'sub-x1', given_on: '2026-07-01', product: 'Pretend tablet', dose_volume: '1 tablet' }, code: 'DUPLICATE', message: 'Pretend words.' },
    { id: 'r2', at, table: 'check_log', action: 'add', fields: { check_type_id: 'cty-x2', subject_id: 'sub-x1', area_id: 'area-x3', outcome: 'ok', happened_at: '2026-07-01T07:00:00Z' }, code: 'DUPLICATE', message: 'Pretend words.' }]]);
  await page.goto('cdhub/staff/');
  await expect(page.locator('[data-outbox-refused="r1"]')).toHaveText('Not saved: Dog A, Pretend tablet, 1 tablet, ' + DAY + '. Pretend words. It will not be sent again.');
  await expect(page.locator('[data-outbox-refused="r2"]')).toHaveText(/^Not saved: Pretend feed, Dog A, Room 1, .* 8:00.AM\. Pretend words\./);
  await page.reload();
  await expect(page.locator('[data-outbox-refused]')).toHaveCount(2);
});
