// 8 Dec 2026, the owner: the general settings list is not about breeding (about 130 settings, 3 on breeding), and the app
// is for any business. What the app SHOWS for that table now says "Setting", not "Breeding rule". Labels only: the file
// name and the save route are unchanged. Invented entries only.
const { test, expect } = require('../support/test');

test('a kept settings save says Setting in the outbox, never Breeding rule @regression @live', async ({ page }) => {
  const at = new Date(Date.now() - 5 * 60000).toISOString();
  const box = [{ id: 'rid-setlbl-0001', at, body: { v: 1, request_id: 'rid-setlbl-0001', table: 'breeding_rule', action: 'add', fields: { rule_key: 'test.key', value: '1', effective_from: '2026-12-08' } } }];
  await page.addInitScript((b) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdhub.outbox', JSON.stringify(b)); sessionStorage.setItem('seeded', '1'); } }, box);
  await page.goto('cdhub/');
  // step 1: the outbox names the kind of entry
  expect(await page.evaluate(() => hubWhatOf(JSON.parse(localStorage.getItem('cdhub.outbox'))[0].body))).toBe('Setting');
  // step 2: a read problem names the table in plain words
  expect(await page.evaluate(() => tableLabel('BLD-breeding_rule.csv'))).toBe('the settings');
  // step 3: no screen text calls it a breeding rule
  expect(await page.evaluate(() => tableWord('breeding_rule'))).not.toMatch(/breeding/i);
});

test('the staff line names a refused settings save as setting, never breeding_rule @regression @live', async ({ page, baseURL }) => {
  await page.setContent('<!doctype html><html><body><main><p id="here">page</p></main></body></html>');
  // the file comes from the site under test (8 Dec 2026, live-site-red #1336: a local path loaded nothing live, so the live
  // run tested nothing): the mocked run serves this checkout, the live run the deployed file
  await page.addScriptTag({ url: new URL('cdhub/staff/lib/outbox-line.js', baseURL).href });
  // step 1: a phone holding one refused settings save
  const text = await page.evaluate(() => {
    const rf = [{ id: 'rid-setlbl-0002', at: '2026-12-08T09:30:00Z', table: 'breeding_rule', fields: { rule_key: 'test.key' }, message: 'Refused.' }];
    const save = { outbox: { items: () => [], refused: () => rf, flush: () => Promise.resolve(), dismiss: () => {}, onChange: () => {} } };
    BLDOutboxLine.mount(save, document.getElementById('here'));
    return document.body.innerText;
  });
  // step 2: it says setting, not the table key
  expect(text).toContain('Not saved: setting');
  expect(text).not.toMatch(/breeding/i);
});
