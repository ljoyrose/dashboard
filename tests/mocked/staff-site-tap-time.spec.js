// Live 8 Dec 2026: every whole-site tap saved from the staff Jobs page (and the owner page's Done today) had a blank
// happened_at, so the register showed no time for it. A whole-site tap now sends the real time. Pretend rooms, dogs and
// jobs; fake code and fake save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const J = (key, label, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target: 'none', active: 'true', effective_from: '2026-01-01', asks_outcome: 'true' }, extra);
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [],
  check_type: [J('bowls', 'Bowls', { every_days: '1', site_scope: 'one_line' }), J('exercise_all', 'Exercise and play: all dogs', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' })],
  qr_tag: [{ tag: 'SITETAG2', kind: 'site', ref_id: 'site', active: 'true' }]
};

test('a whole-site tap on the staff Jobs page sends the real time as happened_at, one line or per dog @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'clg-' + sent.length, saved: 2 } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const before = Date.now();
  await page.getByRole('button', { name: 'Yes, done: Bowls' }).click();
  await page.getByRole('button', { name: 'Yes, done: Exercise and play: all dogs' }).click();
  await expect.poll(() => sent.filter((b) => b.table === 'check_log').length).toBe(2);
  for (const b of sent.filter((x) => x.table === 'check_log')) {
    expect(b.action).toBe('add_site');
    expect(b.fields.how_recorded).toBe('site_tap');
    const t = Date.parse(b.fields.happened_at);
    expect(t, JSON.stringify(b.fields)).toBeGreaterThanOrEqual(before - 60000);
    expect(t).toBeLessThanOrEqual(Date.now() + 60000);
  }
});
