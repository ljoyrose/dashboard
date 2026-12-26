// Staff species words in the last small places: the Where search, the temperature Room empty warning and the rooms
// as-of line. With no words they read exactly as today; with stored words they use them. Pretend rows only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-1', code: 'R1', group_sort: '1' }],
  subject: [{ id: 'sub-1', name: 'Pretend One', dob: '2020-01-01' }],
  occupancy: [{ id: 'occ-1', subject_id: 'sub-1', area_id: 'area-1', moved_in: '2026-11-01' }],
  subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  area_reading: [],
  thermometer: [{ id: 'thm-1', name: 'R1', area_id: 'area-1' }],
  requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-1', from_date: '2026-01-01', to_date: '' }]
};

async function setup(page, words) {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }, { key: 'occupancy', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !TABLES[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'STAFF' } } });
    }
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'x-1' } } });
  });
  await page.addInitScript(([c, u, w]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    if (w) localStorage.setItem('bld.words', w); else localStorage.removeItem('bld.words');
  }, ['FAKE-CODE-1', SCRIPT, words ? JSON.stringify(words) : '']);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
}

async function readAll(page) {
  const seen = {};
  await page.goto('cdhub/staff/#m/where');
  seen.find = await page.locator('#where-find').getAttribute('placeholder');
  seen.findLabel = await page.locator('#where-find').getAttribute('aria-label');
  await page.locator('#where-find').fill('Zzz');
  seen.none = await page.locator('#where-none').innerText();
  await page.goto('cdhub/staff/#m/temperature');
  seen.asof = (await page.locator('[data-lists-asof]').innerText()).replace(/\d{1,2}:\d\d.*$/s, '').trim();
  await page.locator('.cards .card').first().click();
  await page.getByLabel('Room empty').check();
  seen.empty = await page.getByText(/ are recorded in this room\.$/).innerText();
  return seen;
}

test('small places: with no words they read exactly as today @regression @live', async ({ page }) => {
  await setup(page, null);
  expect(await readAll(page)).toEqual({ find: 'Find a dog', findLabel: 'Find a dog', none: "No dog called 'Zzz'", asof: 'Rooms and dogs as of', empty: 'Dogs are recorded in this room.' });
});

test('small places: with stored words they use them @regression', async ({ page }) => {
  await setup(page, { n: 'Wordx', p: 'wordys' });
  expect(await readAll(page)).toEqual({ find: 'Find a wordx', findLabel: 'Find a wordx', none: "No wordx called 'Zzz'", asof: 'Rooms and wordys as of', empty: 'Wordys are recorded in this room.' });
});

test('Where: a save object without words still draws the current text, never a blank screen @regression', async ({ page }) => {
  await setup(page, null);
  await page.goto('cdhub/staff/#m/temperature');
  await expect(page.locator('[data-lists-asof]')).toContainText('Rooms and dogs as of');
  await page.evaluate(() => { delete StaffPage.ctx.save.w; location.hash = '#m/where'; });
  await expect(page.locator('#where-find')).toHaveAttribute('placeholder', 'Find a dog');
  await page.locator('#where-find').fill('Zzz');
  await expect(page.locator('#where-none')).toHaveText("No dog called 'Zzz'");
});
