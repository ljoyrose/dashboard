// The staff round says when a reading's photo is kept (the owner 17 Dec 2026, priority 1): a done room whose reading has an
// open evidence link shows "\u2713 Photo kept". The links are read after the round is drawn, so the round never waits for
// them. Pretend rooms, thermometers, readings and files.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const base = () => ({
  area: [{ id: 'area-h', code: 'H5/6', group_sort: '1' }, { id: 'area-s', code: 'S1', group_sort: '2' }],
  subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [], requirement: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  area_reading: [],
  thermometer: [{ id: 'th-h6', name: 'H6', area_id: 'area-h' }, { id: 'th-h5', name: 'H5', area_id: 'area-h' }, { id: 'th-s', name: 'S1', area_id: 'area-s' }]
});

async function setup(page, tables, store) {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0 && b.table === 'links' && tables._linksDelay) return new Promise((r) => setTimeout(r, tables._linksDelay)).then(() => { tables._linksAt = Date.now(); return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables.links || [], tables, role: 'OWNER' } } }); });
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: tables[b.table] || [], tables, role: 'OWNER' } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'rdg-' + sent.length, who: 'Staff A', at: '2026-01-12T09:14:00+00:00' } } });
  });
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  await page.addInitScript(([c, u, s, now]) => {
    localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u);
    Object.keys(s || {}).forEach((k) => localStorage.setItem(k, JSON.stringify(Object.assign({ at: now }, s[k]))));
  }, ['FAKE-CODE-1', SCRIPT, store || {}, new Date('2026-11-12T09:00:00Z').getTime()]);
  return sent;
}

test('a done room on the staff round shows Photo kept once its evidence link is read, and the round never waits for the links @regression', async ({ page }) => {
  const t = base();
  t.area_reading = [{ id: 'r-s', area_id: 'area-s', thermometer_id: 'th-s', period_start: '2026-11-12T00:00:00+00:00', min_c: '12.0', max_c: '15.5', taken_at: '2026-11-12T08:50:00+00:00' },
    { id: 'r-h6', area_id: 'area-h', thermometer_id: 'th-h6', period_start: '2026-11-12T00:00:00+00:00', min_c: '13.0', max_c: '16.0', taken_at: '2026-11-12T08:55:00+00:00' }];
  t.links = [{ id: 'l-1', from_table: 'area_reading', from_id: 'r-s', role: 'evidence', to_table: 'files', to_id: 'f-1', from_date: '2026-11-12' }];
  t._linksDelay = 1500;
  await setup(page, t);
  await page.goto('cdhub/staff/#m/temperature');
  const s1 = page.locator('.cards .card', { hasText: 'S1' });
  await expect(s1).toContainText('12.0\u201315.5');   // the round is drawn ...
  const drawnAt = Date.now();
  expect(t._linksAt || Infinity).toBeGreaterThan(drawnAt - 50);   // ... before the links have answered
  await expect(s1.locator('[data-photo-kept]')).toHaveText('\u2713 Photo kept');
  await expect(page.locator('.cards .card', { hasText: 'H5/6 \u00b7 H6' }).locator('[data-photo-kept]')).toHaveCount(0);   // no link: no tag
  console.log('links read finished ' + (t._linksAt - drawnAt) + ' ms after the round was drawn');
});
