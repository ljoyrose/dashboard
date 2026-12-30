const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec', DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-07-01T12:00:00Z'));
const LISTS = { subject: [{ id: 'sub-x1', name: 'Dog A' }], check_type: [{ id: 'cty-x2', label: 'Pretend feed' }], area: [{ id: 'area-x3', code: 'Room 1' }] };
test('on the staff page a dose or a job held back because one is on file names the animal, what it was and when it was given, never an id or the time it was typed; Send sends it, Remove keeps it aside @regression', async ({ page }) => {
  await page.route(SCRIPT + '**', (route) => {
    const J = (json) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json });
    if (route.request().method() === 'GET') return J({ ok: true, saveEnabled: true, readEnabled: true, tables: [] });
    const b = JSON.parse(route.request().postData());
    return J({ ok: true, result: b.action === 'read' ? { table: b.table, fields: [], rows: LISTS[b.table] || [], role: 'STAFF', name: 'Pretend' } : { status: 'saved' } });
  });
  const at = '2026-07-01T04:10:00.000Z', saved = [];
  page.on('request', (q) => { if (q.method() === 'POST' && q.url().startsWith(SCRIPT)) { const b = JSON.parse(q.postData() || '{}'); if (b.action === 'add') saved.push(b.request_id); } });
  await page.addInitScript(([u, r]) => { localStorage.setItem('bld.device.code', 'FAKE-CODE-1'); localStorage.setItem('bld.scriptUrl', u); if (!sessionStorage.getItem('s')) { localStorage.setItem('bld.outbox', JSON.stringify(r)); sessionStorage.setItem('s', '1'); } }, [SCRIPT, [
    { id: 'r1-kept-01', at, onFile: true, body: { request_id: 'r1-kept-01', table: 'dispense', action: 'add', fields: { subject_id: 'sub-x1', given_on: '2026-07-01', product: 'Pretend tablet', dose_volume: '1 tablet' } } },
    { id: 'r2-kept-02', at, onFile: true, tried: true, body: { request_id: 'r2-kept-02', table: 'check_log', action: 'add', fields: { check_type_id: 'cty-x2', subject_id: 'sub-x1', area_id: 'area-x3', outcome: 'ok', happened_at: '2026-07-01T07:00:00Z' } } }]]);
  await page.goto('cdhub/staff/');
  const dose = page.locator('[data-outbox-on-file="r1-kept-01"]'), job = page.locator('[data-outbox-on-file="r2-kept-02"]'), row = (x) => page.locator('#outbox .row', { has: x });
  await expect(dose).toHaveText('Not sent: Dog A, Pretend tablet, 1 tablet, ' + DAY + '. A dose of this medicine is already on file for that day. Send only if this was another dose.');
  await expect(job).toHaveText(/^Not sent: Pretend feed, Dog A, Room 1, .* 8:00.AM\. This job is already on file for that day\. Could not send\. Press Send again\.$/);
  await page.reload();
  await expect(dose).toContainText('Dog A');
  expect(saved).toEqual([]);
  await row(job).getByRole('button', { name: 'Remove' }).click();
  await expect(job).toHaveCount(0);
  await expect(page.locator('[data-outbox-aside="1"]')).toBeVisible();
  await row(dose).getByRole('button', { name: 'Send' }).click();
  await expect(dose).toHaveCount(0);
  expect(saved).toEqual(['r1-kept-01']);
});
