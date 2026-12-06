// Staff species words in the room space check (staff/lib/capacity.js spaceNeed on the Where area card): with no words
// it reads exactly as today; with stored words the count word follows them. Pretend data only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const R = (k, v) => ({ rule_key: k, value: v, effective_from: '2026-01-01', source: 'Pretend rule' });
const TABLES = {
  area: [{ id: 'ar-p1', code: 'P1', grouping: 'P - Place', group_sort: '1', area_value: '4' },
    { id: 'ar-p2', code: 'P2', grouping: 'P - Place', group_sort: '2', area_value: '4' },
    { id: 'ar-p3', code: 'P3', grouping: 'P - Place', group_sort: '3', area_value: '' }],
  subject: [{ id: 'dog-1', name: 'Dog A' }, { id: 'dog-2', name: 'Dog B' }, { id: 'dog-3', name: 'Dog C' }, { id: 'dog-4', name: 'Dog D' }, { id: 'dog-5', name: 'Dog E' }],
  occupancy: [
    { id: 'o1', subject_id: 'dog-1', area_id: 'ar-p1', moved_in: '2026-11-01T09:00:00+00:00' },
    { id: 'o2', subject_id: 'dog-2', area_id: 'ar-p1', moved_in: '2026-11-01T09:00:00+00:00' },
    { id: 'o3', subject_id: 'dog-3', area_id: 'ar-p2', moved_in: '2026-11-01T09:00:00+00:00' },
    { id: 'o4', subject_id: 'dog-4', area_id: 'ar-p2', moved_in: '2026-11-01T09:00:00+00:00' },
    { id: 'o5', subject_id: 'dog-5', area_id: 'ar-p3', moved_in: '2026-11-01T09:00:00+00:00' }],
  subject_status: [], requirement: [], area_capacity: [], litter: [],
  area_access: [{ area_id: 'ar-p1', access_type: 'limited', from_date: '2020-01-01' }, { area_id: 'ar-p2', access_type: 'limited', from_date: '2020-01-01' }],
  microchip: [{ subject_id: 'dog-1', chip_number: '900000000000001' }],
  weight: [{ subject_id: 'dog-1', performed_on: '2026-11-01', weight_kg: '8' }, { subject_id: 'dog-2', performed_on: '2026-11-01', weight_kg: '9' },
    { subject_id: 'dog-3', performed_on: '2026-11-01', weight_kg: '15' }, { subject_id: 'dog-4', performed_on: '2026-11-01', weight_kg: '18' }],
  breeding_rule: [R('size_from_kg.medium', '10'), R('size_from_kg.large', '25'), R('space.limited.adult.small.2', '3.5'), R('space.limited.adult.medium.2', '6')]
};

async function areaP3(page, words) {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'occupancy', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !TABLES[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    }
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'x-1' } } });
  });
  await page.addInitScript(([c, u, w]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    if (w) localStorage.setItem('bld.words', w); else localStorage.removeItem('bld.words');
  }, ['FAKE-CODE-1', SCRIPT, words ? JSON.stringify(words) : '']);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  await page.goto('cdhub/staff/#m/where');
  await expect(page.locator('[data-dog]')).toHaveCount(5);
  await page.getByLabel('Find an area').selectOption({ label: 'P3' });
  return page.locator('[data-where-area="ar-p3"] [data-k="space"]').innerText();
}

test('room space check: with no words it reads exactly as today @regression @live', async ({ page }) => {
  expect(await areaP3(page, null)).toBe('Floor not set · Needed not known · Not known: size not set for 1 dog');
});

test('room space check: with stored words the count word follows them @regression', async ({ page }) => {
  expect(await areaP3(page, { n: 'Wordx', p: 'wordys' })).toBe('Floor not set · Needed not known · Not known: size not set for 1 wordx');
});
