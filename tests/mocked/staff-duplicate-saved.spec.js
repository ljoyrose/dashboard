// A save the script answers DUPLICATE (an earlier press of the same entry got there first) reads as saved, never as a
// refusal with the script's words. Pretend rooms, dogs and jobs; fake code and fake save address only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const DUP = { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.', duplicate_of: 'clg-1' };
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: [J('feed', 'Feed', 'dog', { every_days: '1' }), J('report', 'Report', 'optional', { note_label: 'What happened?' })],
  check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: []
};

async function setup(page) {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    return route.fulfill({ headers: CORS, json: DUP });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
}

test('Problem: a DUPLICATE answer reads as sent, never the script refusal words @regression', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#m/report');
  await page.getByLabel('What happened?').fill('Pretend note');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('✓ Sent')).toBeVisible();
  await expect(page.getByText(/tell the owner/)).toHaveCount(0);
});

test('Checks form: a DUPLICATE answer reads as saved, never the script refusal words @regression', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#m/jobs');
  await expect.poll(() => page.evaluate(() => !!window.BLDChecks && !!window.BLDSave)).toBe(true);
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'chk-host'; document.body.appendChild(host);
    const types = [{ id: 'cty-feed', type_key: 'feed', label: 'Feed', target: 'none', active: 'true', effective_from: '2026-01-01', asks_outcome: 'false' }];
    const save = { TABLES: {}, newRequestId: () => 'rq-dup-1', checkStatus: () => Promise.resolve(), banner: () => ({ canSave: true, text: '' }),
      readMany: () => Promise.resolve({ ok: true, tables: { check_type: types, area: [], subject: [], occupancy: [], subject_status: [], requirement: [] } }),
      submit: () => Promise.resolve({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.' }) };
    BLDChecks.mount(host, save, {});
  });
  const host = page.locator('#chk-host');
  await host.getByRole('button', { name: /Save|Send/ }).first().click();
  await expect(host).toContainText('✓ Saved Feed');
  await expect(host).not.toContainText('tell the owner');
});
