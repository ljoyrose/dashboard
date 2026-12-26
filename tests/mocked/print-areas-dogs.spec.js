// Print "Areas and dogs (by cabin)": each room in use in the site's order, its dogs today (name, sex, chip, size), and the
// space check from the owner's space rules by the shared helper (staff/lib/capacity.js spaceNeed). Nothing is guessed:
// a dog with no size says "size not set", a room with no size says so. Off-site dogs are listed at the end. Invented rows only.
const { test, expect } = require('../fixtures/job34/load');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const RULES = [
  { rule_key: 'size_from_kg.medium', value: '10', effective_from: '2026-01-01', source: 'Pretend rule' },
  { rule_key: 'size_from_kg.large', value: '25', effective_from: '2026-01-01', source: 'Pretend rule' },
  { rule_key: 'space.limited.adult.small.2', value: '3.5', effective_from: '2026-01-01' },
  { rule_key: 'space.limited.adult.medium.2', value: '6', effective_from: '2026-01-01' },
  { rule_key: 'space.free.adult.medium.1', value: '2', effective_from: '2026-01-01' }];
const IN_USE = (id) => ({ id: 'rq-' + id, need_type: 'room.in_use', target_table: 'area', target_id: id, from_date: '2020-01-01' });
const tables = {
  area: [
    { id: 'ar-2', code: 'Room 2', group_sort: '2', area_value: '4' },
    { id: 'ar-1', code: 'Room 1', group_sort: '1', area_value: '4' },
    { id: 'ar-3', code: 'Room 3', group_sort: '3', area_value: '' },
    { id: 'ar-z', code: 'ZZ_Old room', group_sort: '4', area_value: '9' }],
  requirement: ['ar-1', 'ar-2', 'ar-3', 'ar-z'].map(IN_USE),
  area_access: [{ area_id: 'ar-1', access_type: 'limited', from_date: '2020-01-01' }, { area_id: 'ar-2', access_type: 'limited', from_date: '2020-01-01' },
    { area_id: 'ar-3', access_type: 'free', from_date: '2020-01-01' }],
  area_capacity: [], litter: [],
  subject: [
    { id: 'd1', name: 'Dog A01', sex: 'Female' }, { id: 'd2', name: 'Dog A02', sex: 'Male' },
    { id: 'd3', name: 'Dog A03', sex: 'Female' }, { id: 'd4', name: 'Dog A04', sex: 'Male' },
    { id: 'd5', name: 'Dog A05', sex: 'Female' }, { id: 'd6', name: 'Dog A06', sex: 'Male' }],
  subject_status: [],
  weight: [{ subject_id: 'd1', performed_on: '2026-11-01', weight_kg: '8' }, { subject_id: 'd2', performed_on: '2026-11-01', weight_kg: '9' },
    { subject_id: 'd3', performed_on: '2026-11-01', weight_kg: '15' }, { subject_id: 'd4', performed_on: '2026-11-01', weight_kg: '18' },
    { subject_id: 'd6', performed_on: '2026-11-01', weight_kg: '12' }],
  microchip: [{ subject_id: 'd1', chip_number: '900000000000001' }],
  occupancy: [
    { subject_id: 'd1', area_id: 'ar-1', moved_in: '2026-01-01' }, { subject_id: 'd2', area_id: 'ar-1', moved_in: '2026-01-01' },
    { subject_id: 'd3', area_id: 'ar-2', moved_in: '2026-01-01' }, { subject_id: 'd4', area_id: 'ar-2', moved_in: '2026-01-01' },
    { subject_id: 'd5', area_id: 'ar-3', moved_in: '2026-01-01' },
    { subject_id: 'd6', area_id: 'ar-1', moved_in: '2026-01-01', off_site_kind: 'temporary' }],
  qr_tag: [], breeding_rule: RULES
};

test('Areas and dogs print lists the dogs in each room with chip and size, and the space check @regression @live', async ({ page }) => {
  const writes = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (b.action && b.action !== 'read') writes.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [] } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-OWNER', SCRIPT]);
  await page.goto('cdhub/staff/print/');
  await page.getByRole('button', { name: 'Areas and dogs (by cabin)' }).click();
  const sheet = page.locator('.sheet.areadogs');
  await expect(sheet.locator('[data-ad-printed]')).toHaveText(/^Printed \d{1,2} [A-Z][a-z]{2} \d{4} at \d{1,2}:\d\d [AP]M$/);
  // the site's order (group_sort), retired room hidden, off-site block last
  await expect(sheet.locator('[data-ad-area]')).toHaveCount(4);
  expect(await sheet.locator('[data-ad-area] h3').allTextContents()).toEqual(['Room 1', 'Room 2', 'Room 3', 'Off site or no room recorded']);
  const room = (id) => sheet.locator(`[data-ad-area="${id}"]`);
  // Room 1: two small, limited: 3.5 m² needed of 4: OK. Chip printed; the off-site dog is not here
  await expect(room('ar-1').locator('[data-ad-dog]')).toHaveCount(2);
  await expect(room('ar-1').locator('[data-ad-dog="d1"] [data-k="chip"]')).toHaveText('900 000 000 000 001');
  await expect(room('ar-1').locator('[data-ad-dog="d1"] [data-k="size"]')).toHaveText('Small');
  await expect(room('ar-1').locator('[data-k="floor"] dd')).toHaveText('4 m²');
  await expect(room('ar-1').locator('[data-k="need"] dd')).toHaveText('3.5 m²');
  await expect(room('ar-1').locator('[data-k="check"] dd')).toHaveText('OK');
  // Room 2: two medium, limited: 6 m² needed of 4: Over
  await expect(room('ar-2')).toHaveAttribute('data-status', 'over');
  await expect(room('ar-2').locator('[data-k="need"] dd')).toHaveText('6 m²');
  await expect(room('ar-2').locator('[data-k="check"] dd')).toHaveText('Over');
  // Room 3: a dog with no weight: size not set, never a guess; the room has no size either
  await expect(room('ar-3').locator('[data-ad-dog="d5"] [data-k="size"]')).toHaveText('size not set');
  await expect(room('ar-3').locator('[data-k="floor"] dd')).toHaveText('room size not set');
  await expect(room('ar-3').locator('[data-k="check"] dd')).toHaveText('Not known: size not set for 1 dog');
  // off site at the end
  await expect(room('away').locator('[data-ad-dog="d6"]')).toContainText('Dog A06');
  await expect(sheet).not.toContainText('Old room');
  expect(writes).toEqual([]);   // read only: no code or row is saved
});

test('the shared space helper: largest size counts for all, pups with their dam are not counted, missing figures say which', async ({ page }) => {
  await page.goto('cdhub/');
  const r = await page.evaluate((rules) => {
    const sp = BLDCapacity.spaceRules(rules.concat([{ rule_key: 'space.limited.mum_with_pups.medium.1', value: '5', effective_from: '2026-01-01' }]), '2026-11-29');
    const n = (o) => { const x = BLDCapacity.spaceNeed(Object.assign({ space: sp }, o)); return [x.status, x.need_m2, x.why]; };
    return {
      mixed: n({ m2: 7, access: 'limited', dogs: [{ id: 'a', size: 'small' }, { id: 'b', size: 'medium' }] }),
      mum: n({ m2: 4, access: 'limited', dogs: [{ id: 'm', size: 'medium' }, { id: 'p', size: '', damId: 'm' }] }),
      noRule: n({ m2: 9, access: 'limited', dogs: [{ id: 'a', size: 'large' }] }),
      empty: n({ m2: '', access: 'free', dogs: [] }),
      otherUnit: n({ m2: 40, unit: 'u-ft2', access: 'limited', dogs: [{ id: 'a', size: 'small' }, { id: 'b', size: 'small' }] }),
      blankAccess: n({ m2: 9, access: '', dogs: [{ id: 'a', size: 'medium' }] })
    };
  }, RULES);
  expect(r.mixed).toEqual(['ok', 6, '']);
  expect(r.mum).toEqual(['over', 5, '']);
  expect(r.noRule).toEqual(['unknown', null, 'no space rule for 1 large with limited access']);
  expect(r.empty).toEqual(['ok', 0, '']);
  expect(r.otherUnit).toEqual(['unknown', 3.5, 'room size not in m²']);   // a size in another unit is never read as m²
  expect(r.blankAccess).toEqual(['unknown', null, 'no space rule for 1 medium']);   // limited has no 1-medium figure: stricter unknown
});
