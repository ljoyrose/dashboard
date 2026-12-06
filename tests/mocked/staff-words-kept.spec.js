// Staff species words: the read reply carries them from the script cache; the phone keeps the last ones, a reply
// without them never flips the wording back, and a phone that never had any uses the neutral words. Pretend data only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-r1', code: 'R1', group_sort: '1' }], subject: [{ id: 'sub-1', name: 'Pretend One' }],
  occupancy: [], subject_status: [], requirement: []
};

async function setup(page, state) {
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      const result = { rows: TABLES[b.table] || [], tables: TABLES };
      if (state.words) result.words = state.words;
      return route.fulfill({ headers: CORS, json: { ok: true, result } });
    }
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'x-1' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
}
const word = (page, k, d) => page.evaluate(([k, d]) => BLDSave.create({}).w(k, d), [k, d]);

test('staff words: kept from the read, a reply without them keeps them, never had any gives neutral @regression @live', async ({ page }) => {
  const state = { words: null };
  await setup(page, state);
  await page.goto('cdhub/staff/#m/where');
  await page.waitForFunction(() => window.StaffPage);
  expect(await word(page, 'y', 'young')).toBe('young');                     // never had words: neutral
  state.words = { n: 'wordA', y: 'wordB' };
  await page.reload();
  await page.waitForFunction(() => localStorage.getItem('bld.words'));
  expect(await word(page, 'y', 'young')).toBe('wordB');
  state.words = null;                                                       // the script cache missed
  await page.reload();
  await page.waitForFunction(() => window.StaffPage);
  expect(await word(page, 'n', 'animal')).toBe('wordA');
  expect(await word(page, 'g', 'birth group')).toBe('birth group');
});
