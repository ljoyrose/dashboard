// Staff page My shifts: the phone's own week from duty_assignment, its own holiday, and a holiday request.
// Pretend rows, fake code and fake save address only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const ME = 'sc-stf001';
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [],
  area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [], breeding_rule: [],
  duty_assignment: [
    { id: 'd1', person_id: ME, shift_code: 'DAY', dow: '1', status: 'on' },
    { id: 'd2', person_id: ME, shift_code: 'OVERNIGHT', dow: '3', status: 'on' },
    { id: 'd3', person_id: ME, shift_code: 'OVERNIGHT', on_date: '2026-12-23', status: 'off' }
  ],
  leave: [{ id: 'l1', person_id: ME, leave_type: 'holiday', from_date: '2026-12-28', to_date: '2026-12-28', hours: '9', status: 'requested' }]
};

async function setup(page, refuse) {
  await page.clock.setFixedTime(new Date('2026-12-22T09:30:00Z'));
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'leave', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && (!TABLES[b.table] || (refuse || []).includes(b.table))) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'STAFF', name: 'Staff C', who_id: ME } } });
    }
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lv-' + sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return sent;
}

test('My shifts lists this phone\'s week: Day, Off for a day-off row, and its holiday request', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#m/rota');
  const week = page.locator('[data-rota-mine] li');
  await expect(week).toHaveCount(7);
  await expect(week.nth(0)).toHaveText('Mon 21 Dec: Day');
  await expect(week.nth(2)).toHaveText('Wed 23 Dec: Off');
  await expect(week.nth(1)).toHaveText('Tue 22 Dec: Not on');
  await expect(page.locator('[data-rota-requests]')).toContainText('Mon 28 Dec · 9 h · Asked');
  await expect(page.locator('main')).not.toContainText(/\d{1,2}:\d{2}/);
});

test('asking for holiday sends one requested holiday row for this phone\'s own code id', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#m/rota');
  const f = page.locator('[data-rota-ask]');
  await f.locator('[name=from_date]').fill('2027-01-04');
  await f.locator('[name=to_date]').fill('2027-01-05');
  await f.locator('[name=hours]').fill('18');
  await f.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('[data-rota-msg]')).toContainText('Asked');
  const saves = sent.filter((b) => b.table === 'leave');
  expect(saves).toHaveLength(1);
  expect(saves[0].fields).toMatchObject({ person_id: ME, leave_type: 'holiday', from_date: '2027-01-04', to_date: '2027-01-05', hours: '18', status: 'requested' });
});

test('with the rota off the screen says so and offers no form', async ({ page }) => {
  await setup(page, ['duty_assignment']);
  await page.goto('cdhub/staff/#m/rota');
  await expect(page.locator('[data-rota-off]')).toHaveText('The rota is not on yet.');
  await expect(page.locator('[data-rota-ask]')).toHaveCount(0);
});
