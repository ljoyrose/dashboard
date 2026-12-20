// Staff species words on the scan-and-move screens: with no words they read exactly as today; with stored words they
// use them. Pretend data only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-r1', code: 'R1', group_sort: '1' }, { id: 'area-r2', code: 'R2', group_sort: '1' }, { id: 'area-c1', code: 'Hall C', group_sort: '1' }],
  subject: [{ id: 'sub-1', name: 'Pretend One' }, { id: 'sub-2', name: 'Pretend Two', birth_litter_id: 'lit-1' }],
  occupancy: [{ id: 'occ-1', subject_id: 'sub-1', area_id: 'area-r1', moved_in: '2026-11-01T09:00:00+00:00' }],
  subject_status: [], area_capacity: [], area_access: [], capacity_setting: [],
  litter: [{ id: 'lit-1', dam_subject_id: 'sub-1' }],
  qr_tag: [{ id: 'qr-1', tag: 'TAGRTWO2', kind: 'area', ref_id: 'area-r2', active: 'true' }, { id: 'qr-2', tag: 'TAGHALL3', kind: 'area', ref_id: 'area-c1', active: 'true' },
    { id: 'qr-3', tag: 'TAGONE45', kind: 'subject', ref_id: 'sub-1', active: 'true' }, { id: 'qr-4', tag: 'TAGLIT67', kind: 'litter', ref_id: 'lit-1', active: 'true' }],
  requirement: [{ id: 'req-1', need_type: 'room.no_dogs', target_table: 'area', target_id: 'area-c1', from_date: '2026-11-03', to_date: '' }]
};

async function setup(page, words) {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'occupancy', on: true, mode: 'direct' }, { key: 'occupancy_out', on: true, mode: 'pending' }] } });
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
}

async function scanAll(page) {
  const seen = {};
  await page.goto('cdhub/staff/#mv/TAGHALL3');
  seen.hall = await page.getByText(/Hall C: \w+ are not placed here\./).innerText();
  await page.goto('cdhub/staff/#mv/TAGRTWO2');
  seen.empty = await page.getByText(/^No \w+ recorded here\.$/).innerText();
  await page.goto('cdhub/staff/#mv/TAGONE45');                            // listed in another room: open the card, no move
  await page.locator('[data-listed-in]').getByRole('button', { name: 'Open card' }).click();
  seen.out = await page.locator('summary').filter({ hasText: /out of its room/ }).innerText();
  await page.goto('cdhub/staff/#mv/TAGLIT67');
  seen.group = await page.getByRole('heading', { level: 2 }).filter({ hasText: /Pretend One/ }).innerText();
  return seen;
}

test('scan and move: with no words every message reads exactly as today @regression @live', async ({ page }) => {
  await setup(page, null);
  expect(await scanAll(page)).toEqual({ hall: 'Hall C: dogs are not placed here.', empty: 'No dogs recorded here.', out: 'Take this dog out of its room', group: 'Litter of Pretend One' });
});

test('scan and move: with stored words the messages use them @regression', async ({ page }) => {
  await setup(page, { n: 'Wordx', p: 'wordys', g: 'grp' });
  expect(await scanAll(page)).toEqual({ hall: 'Hall C: wordys are not placed here.', empty: 'No wordys recorded here.', out: 'Take this wordx out of its room', group: 'Grp of Pretend One' });
});
