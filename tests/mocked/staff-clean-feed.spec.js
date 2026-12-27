// Room cleaning and feeding, the two daily registers with no live-check test (save checklist, 29 Nov 2026). Each saves
// one check_log row through the save script. Pretend rooms, dogs, tags and jobs; fake code and fake save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TYPES = [
  J('nails', 'Nails', 'dog', { every_days: '28', group: 'Grooming' }),
  J('ears', 'Ears', 'dog', { every_days: '28', group: 'Grooming' }),
  J('weigh', 'Weigh', 'dog', { asks_amount: 'true', amount_unit: 'kg' }),
  J('clean', 'Room clean', 'area', { every_days: '1' }),
  J('bowls', 'Bowls', 'none', { every_days: '1', site_scope: 'one_line' }),
  J('walk', 'Walk', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' }),
  J('toys', 'Toys', 'none'),
  J('exercise', 'Exercise', 'area', { every_days: '1', site_scope: 'per_dog' }),
  J('report', 'Report', 'optional', { note_label: 'What happened?' }),
  J('feeding', 'Feeding', 'dog', { every_days: '1' })
];
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: TYPES, check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [],
  qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }, { tag: 'ROOMTAG2', kind: 'area', ref_id: 'area-1', active: 'true' }, { tag: 'SITETAG2', kind: 'site', ref_id: 'site', active: 'true' }]
};

async function setup(page, over) {
  const data = Object.assign({}, TABLES, over || {}), sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }, { key: 'occupancy', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !data[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: data[b.table] || [], tables: data } } });
    }
    sent.push(b);
    const site = b.action === 'add_site' && b.fields.dog_ids;
    return route.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ status: 'saved', id: 'clg-' + sent.length }, site ? { saved: 2, left_out: { isolation: 1, no_room: 0, off_site: 0, repeat: 0 } } : {}) } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return sent;
}

test('a room scan: Done on Room clean saves one check_log row for that room and ticks @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/ROOMTAG2');
  await page.getByRole('button', { name: 'Done: Room clean' }).click();
  await expect(page.locator('[data-job="clean"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-clean', area_id: 'area-1', outcome: 'ok' } });
  expect(sent[0].fields.subject_id || '').toBe('');
});

test('a dog scan: Done on Feeding saves one check_log row for that dog and ticks @live', async ({ page }) => {
  const R = (k, v) => ({ id: 'r-' + k, rule_key: k, value: v, effective_from: '2026-01-01', to_date: '', source: 'test' });
  const sent = await setup(page, { breeding_rule: [R('job.times_per_day.feeding', '2')] });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Feeding' }).click();
  await expect(page.locator('[data-job="feeding"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-feeding', subject_id: 'dog-1', outcome: 'ok' } });
});
