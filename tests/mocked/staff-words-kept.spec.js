// Staff species words: the read reply carries them from the script cache; the phone keeps the last ones, a reply
// without them never flips the wording back, and a phone that never had any shows today's words (the caller's fallback). Pretend data only.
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
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
}
const screenText = async (page) => { await expect(page.getByText('No dogs are loaded', { exact: false })).toBeVisible(); return page.locator('#screen').innerText(); };
const word = (page, k, d) => page.evaluate(([k, d]) => BLDSave.create({}).w(k, d), [k, d]);

test('staff words: kept from the read, a reply without them keeps them, never had any reads as today @regression @live', async ({ page }) => {
  const state = { words: null };
  await setup(page, state);
  await page.goto('cdhub/staff/#m/where');
  await page.waitForFunction(() => window.StaffPage);
  const today = await screenText(page);                                    // the screen as it reads today
  expect(await word(page, 'y', 'pups')).toBe('pups');                        // never had words: today's word, unchanged
  state.words = { n: 'wordA', y: 'wordB' };
  await page.reload();
  await page.waitForFunction(() => localStorage.getItem('bld.words'));
  expect(await word(page, 'y', 'pups')).toBe('wordB');
  state.words = null;                                                       // the script cache missed
  await page.reload();
  await page.waitForFunction(() => window.StaffPage);
  expect(await word(page, 'n', 'dog')).toBe('wordA');
  expect(await word(page, 'g', 'litter')).toBe('litter');
  await page.evaluate(() => localStorage.removeItem('bld.words'));         // a phone that never had words, and a miss
  await page.reload();
  expect(await screenText(page)).toBe(today);                              // reads exactly as today
});

test('Where screen: with no words it reads exactly as today; with stored words it uses them, list name included @regression @live', async ({ page }) => {
  const state = { words: null };
  await setup(page, state);
  await page.goto('cdhub/staff/#m/where');
  await expect(page.getByText('No dogs are loaded, so there is nothing to confirm.', { exact: false })).toBeVisible();
  await expect(page.locator('.bs-sub.help')).toHaveText('Tap Moved for any dog that moved. Then All the rest unmoved.');
  await page.getByLabel('Find an area').selectOption({ label: 'R1' });
  await expect(page.getByText('No dogs here today.')).toBeVisible();
  await expect(page.getByText('Saving to "Where the dogs are" is not switched on yet.')).toBeVisible();
  state.words = { n: 'Wordx', p: 'wordys' };
  await page.reload();
  await expect(page.getByText('No wordys are loaded, so there is nothing to confirm.', { exact: false })).toBeVisible();
  await expect(page.locator('.bs-sub.help')).toHaveText('Tap Moved for any wordx that moved. Then All the rest unmoved.');
  await page.getByLabel('Find an area').selectOption({ label: 'R1' });
  await expect(page.getByText('No wordys here today.')).toBeVisible();
  await expect(page.getByText('Saving to "Where the wordys are" is not switched on yet.')).toBeVisible();   // the list name too
  await expect(page.locator('#screen')).not.toContainText(/\bdogs?\b/i);
});
