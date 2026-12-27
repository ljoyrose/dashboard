// No-move: on the staff Temps form, Save and everything above it keep their place while the save runs and when it answers.
const { test, expect } = require('../support/test');
const { markAbove, movedSince } = require('../support/no-move');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-1', code: 'Area 1', group_sort: '2' }],
  subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  area_reading: [],
  thermometer: [{ id: 'thm-1', name: 'Area 1', area_id: 'area-1' }],
  requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-1', from_date: '2025-01-01', to_date: '' }]
};

async function setup(page, answer) {
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'OWNER' } } });
    await gate;
    return route.fulfill({ headers: CORS, json: answer });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  return () => release();
}

for (const [name, answer] of [
  ['saved', { ok: true, result: { status: 'saved', id: 'rdg-1' } }],
  ['refused', { ok: false, code: 'INVALID', message: 'Check the entry.', fields: { max_c: 'That is very high for a room.', confirm_unusual: 'Save anyway?' } }]
]) {
  test('staff Temps: Save and everything above it stay put while saving and once ' + name + ' @regression', async ({ page }) => {
    const release = await setup(page, answer);
    await page.goto('cdhub/staff/#m/temperature');
    await page.locator('.cards .card .nm').first().click();
    await page.getByLabel('MIN').fill('12.0');
    await page.getByLabel('MAX').fill('18.5');
    const save = page.getByRole('button', { name: 'Save', exact: true });
    expect(await markAbove(page, save, 'body')).toBeGreaterThan(3);
    await save.click();
    await expect(page.getByText(/Saving/)).toBeVisible();
    expect(await movedSince(page)).toEqual([]);
    release();
    if (name === 'saved') await expect(page.locator('.tg-clr')).toBeVisible();
    else await expect(page.getByRole('button', { name: 'Save anyway' })).toBeVisible();
    expect(await movedSince(page)).toEqual([]);
  });
}
