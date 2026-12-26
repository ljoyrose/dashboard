// Print "Areas and dogs": today on the sheet (1 Dec 2026, print audit). Each area shows today's temperature readings and the
// checks done in it today; each dog shows its checks and notes today, and a Litter note shows under the dam. A place that
// takes no dogs (a corridor) is listed for its temperatures. Yesterday's rows and a reading that was corrected do not show.
// Today's rows are read with the "from" filter. Invented rows only; nothing is written.
const { test, expect } = require('../fixtures/job34/load');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const DAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const at = (hh) => DAY + 'T' + hh + ':00:00Z';
const YESTERDAY = new Date(Date.parse(DAY + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10) + 'T09:00:00Z';
const IN_USE = (id) => ({ id: 'rq-' + id, need_type: 'room.in_use', target_table: 'area', target_id: id, from_date: '2020-01-01' });
const tables = {
  area: [{ id: 'ar-1', code: 'Room 1', group_sort: '1', area_value: '4' }, { id: 'ar-c', code: 'Corridor 1', group_sort: '2', area_value: '' }],
  requirement: ['ar-1', 'ar-c'].map(IN_USE).concat([{ id: 'rq-nd', need_type: 'room.no_dogs', target_table: 'area', target_id: 'ar-c', from_date: '2020-01-01' }]),
  area_access: [], area_capacity: [], breeding_rule: [], qr_tag: [], weight: [], microchip: [], subject_status: [],
  subject: [{ id: 'd1', name: 'Dog A01', sex: 'Female' }, { id: 'd2', name: 'Dog A02', sex: 'Male' }],
  litter: [{ id: 'lit-1', dam_subject_id: 'd1', sire_subject_id: 'd2', born_on: '2026-10-01' }],
  occupancy: [{ subject_id: 'd1', area_id: 'ar-1', moved_in: '2026-01-01' }, { subject_id: 'd2', area_id: 'ar-1', moved_in: '2026-01-01' }],
  check_type: [{ id: 'ct-clean', type_key: 'clean', label: 'Clean the room' }, { id: 'ct-feed', type_key: 'feed', label: 'Feeding' },
    { id: 'ct-dn', type_key: 'dog_note', label: 'Dog note' }, { id: 'ct-ln', type_key: 'litter_note', label: 'Litter note' }],
  area_reading: [
    { id: 'r1', area_id: 'ar-1', period_start: at('08'), taken_at: at('08'), min_c: '12.0', max_c: '15.0' },
    { id: 'r2', area_id: 'ar-c', period_start: at('09'), taken_at: at('09'), min_c: '9.0', max_c: '11.0' },
    { id: 'r3', area_id: 'ar-c', period_start: at('09'), taken_at: at('09'), min_c: '10.0', max_c: '11.0', corrects_id: 'r2' },
    { id: 'r0', area_id: 'ar-1', period_start: YESTERDAY, taken_at: YESTERDAY, min_c: '1.0', max_c: '2.0' }],
  check_log: [
    { id: 'c1', check_type_id: 'ct-clean', area_id: 'ar-1', outcome: 'ok', happened_at: at('10') },
    { id: 'c2', check_type_id: 'ct-feed', area_id: 'ar-1', subject_id: 'd2', outcome: 'ok', item: 'Sample kibble', happened_at: at('10') },
    { id: 'c3', check_type_id: 'ct-dn', subject_id: 'd2', outcome: 'recorded', note: 'Limping on the left hind', happened_at: at('11') },
    { id: 'c4', check_type_id: 'ct-ln', litter_id: 'lit-1', outcome: 'recorded', note: 'Eyes opening', happened_at: at('11') },
    { id: 'c0', check_type_id: 'ct-dn', subject_id: 'd1', outcome: 'recorded', note: 'Old note', happened_at: YESTERDAY }]
};

test('Areas and dogs print shows today: temperatures, room checks, checks and notes per dog, and a corridor @regression @live', async ({ page }) => {
  const reads = [];
  let release; const held = new Promise((r) => { release = r; });
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    reads.push(b);
    if (b.action && b.action !== 'read') throw new Error('nothing is written');
    if (b.table === 'check_log') await held;   // today's checks arrive late
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [] } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-OWNER', SCRIPT]);
  await page.goto('cdhub/staff/print/');
  await page.getByRole('button', { name: 'Areas and dogs (by cabin)' }).click();
  const sheet = page.locator('.sheet.areadogs');
  // while today's rows load, the sheet says so and Print is off: nothing prints half-loaded
  await expect(sheet.locator('[data-ad-today-state]')).toHaveText('Loading today\u2019s records\u2026');
  await expect(page.locator('[data-print-go]')).toBeDisabled();
  release();
  await expect(sheet.locator('[data-ad-today-state]')).toHaveText(/^Today\u2019s records to \d{1,2}:\d\d [AP]M$/);
  await expect(page.locator('[data-print-go]')).toBeEnabled();
  const room = sheet.locator('[data-ad-area="ar-1"]');
  await expect(room.locator('[data-k="temps"]')).toHaveText(/^Temperatures today: \d{1,2}:00 [AP]M 12\.0–15\.0 °C$/);
  await expect(room.locator('[data-k="checks"]')).toHaveText(/^Checks today: Clean the room \d{1,2}:00 [AP]M: done$/);
  await expect(room.locator('[data-ad-dog-today="d2"] small')).toHaveText([/^Feeding \d{1,2}:00 [AP]M: done \(Sample kibble\)$/, /^Note \d{1,2}:00 [AP]M: Limping on the left hind$/]);
  await expect(room.locator('[data-ad-dog-today="d1"] small')).toHaveText([/^Litter note \d{1,2}:00 [AP]M: Eyes opening$/]);
  // the corridor is listed for its temperatures; the corrected reading is replaced
  const cor = sheet.locator('[data-ad-area="ar-c"]');
  await expect(cor.locator('h3')).toHaveText('Corridor 1');
  await expect(cor).toContainText('Takes no dogs.');
  await expect(cor.locator('[data-k="temps"]')).toHaveText(/^Temperatures today: \d{1,2}:00 [AP]M 10\.0–11\.0 °C$/);
  // today's rows were asked for with the from filter
  expect(reads.filter((b) => b.table === 'check_log' || b.table === 'area_reading').every((b) => b.filter && b.filter.from === DAY)).toBe(true);
});

test('Areas and dogs print: a failed read of the checks says the records are not loaded @regression @live', async ({ page }) => {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (b.table === 'check_log') return route.fulfill({ headers: CORS, json: { ok: false, code: 'READ_FAILED', message: 'Pretend failure.' } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [] } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-OWNER', SCRIPT]);
  await page.goto('cdhub/staff/print/');
  await page.getByRole('button', { name: 'Areas and dogs (by cabin)' }).click();
  const sheet = page.locator('.sheet.areadogs');
  await expect(sheet.locator('[data-ad-today-state="failed"]')).toHaveText('Today\u2019s records not loaded');
  await expect(sheet.locator('[data-ad-area="ar-1"] [data-k="checks"]')).toHaveText('Checks: could not be read.');
  await expect(page.locator('[data-print-go]')).toBeEnabled();
});
