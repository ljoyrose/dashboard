// SAVE IS THE ONLY STEP on the staff pages too (the owner 17 Dec 2026, 18:22: "if I pressed save i shouldn't need send").
// A fresh save waiting under a minute on a device that is online says only "Sending…" (and do not type it again), with
// no Send now. Send now comes once it has waited over a minute, or the device is offline. Pretend room and thermometer;
// fake code and fake save address that holds the save open.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-a', code: 'Room A', group_sort: '1' }],
  subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  area_reading: [],
  thermometer: [{ id: 'thm-a', name: 'Room A', area_id: 'area-a' }],
  requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-a', from_date: '2025-01-01', to_date: '' }]
};

async function saveOne(page) {
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'STAFF' } } });
    await new Promise(() => {});   // the save is on its way and never answers
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.install({ time: new Date('2026-11-12T09:00:00Z') });
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.evaluate(() => [...document.querySelectorAll('#screen button')].find((b) => b.textContent.trim() === 'Save').click());
  return page.locator('#outbox');
}

test('@regression staff: a fresh save waiting under a minute says only Sending, with no Send now; after a minute Send now comes back', async ({ page }) => {
  const box = await saveOne(page);
  await expect(box.locator('[data-outbox-waiting="1"]')).toHaveText('Sending\u2026 Kept on this device: do not type again.');
  await expect(box.locator('[data-outbox-send]')).toHaveCount(0);
  await page.clock.runFor(61000);
  await expect(box.locator('[data-outbox-send]')).toBeVisible();
  await expect(box.locator('[data-outbox-waiting="1"]')).toContainText('waiting to send');
});

test('@regression staff: a fresh save on a device that goes offline shows Send now at once', async ({ page, context }) => {
  const box = await saveOne(page);
  await expect(box.locator('[data-outbox-waiting="1"]')).toBeVisible();
  await expect(box.locator('[data-outbox-send]')).toHaveCount(0);
  await context.setOffline(true);
  await expect(box.locator('[data-outbox-send]')).toBeVisible();
  await context.setOffline(false);
});
