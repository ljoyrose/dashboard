// Staff Jobs board, job evidence photos (4 Dec 2026, the owner: "a group of items with frequency and evidence as normal,
// nothing specific"). A job whose check_type row says evidence = optional or required shows "+ Photo" by its Done: several
// photos, each removable. Required: Done waits for one. After the save each photo is kept (file_add) and joined to the
// saved row (link_add, role evidence); with no signal the Done and its photos wait on the phone and join once it is sent.
// Pretend rooms, dogs and jobs; fake code, fake save address.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED/] });   // the no-signal test cuts sends off on purpose

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pic = (n) => ({ name: 'pretend-' + n + '.png', mimeType: 'image/png', buffer: PNG });
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TYPES = [
  J('groom', 'Groom', 'dog', { every_days: '7', evidence: 'optional' }),
  J('ears', 'Ears', 'dog', { every_days: '28', evidence: 'required' }),
  J('nails', 'Nails', 'dog', { every_days: '28' })
];
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: TYPES, check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], breeding_rule: [],
  qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }]
};

async function setup(page, net) {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    sent.push(b);
    if (net && net.down) return route.abort('internetdisconnected');
    if (b.action === 'file_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'fil-' + sent.length } } });
    if (b.action === 'link_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lnk-' + sent.length } } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'clg-' + sent.length, at: new Date().toISOString() } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.locator('[data-job="groom"]')).toBeVisible();
  return sent;
}
const did = (sent, a) => sent.filter((b) => b.action === a);

test('Staff jobs: an optional job takes several photos by its Done, each kept and joined to the saved row; no evidence setting, no photo step @regression @live', async ({ page }) => {
  const sent = await setup(page);
  const card = page.locator('[data-job="groom"]');
  await expect(page.locator('[data-job="nails"] [data-ev-pick]')).toHaveCount(0);
  await card.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await expect(card.locator('.ev-th img')).toHaveCount(2);
  await card.locator('[data-ev-rm]').first().click();
  await card.locator('[data-ev-file]').setInputFiles([pic(3)]);
  await expect(card.locator('[data-ev-say]')).toHaveText('2 photos');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('[data-job="groom"] .done-line')).toContainText(/Done \d\d:\d\d/);
  await expect.poll(() => did(sent, 'link_add').length).toBe(2);
  expect(did(sent, 'file_add')).toHaveLength(2);
  const saved = sent.find((b) => b.action === 'add'), savedId = 'clg-' + (sent.indexOf(saved) + 1);
  did(sent, 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: savedId, role: 'evidence', to_table: 'files' }));
  await expect(page.locator('[data-job="groom"] [data-ev-photo]')).toHaveCount(0);   // no older single-photo offer as well
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(0);        // the picker is empty for the next time
});

test('Staff jobs: a required job will not save Done without a photo, then saves with one @regression', async ({ page }) => {
  const sent = await setup(page);
  const card = page.locator('[data-job="ears"]');
  await expect(card.locator('[data-ev-say]')).toHaveText('A photo is needed for Done');
  await page.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(card).toContainText('Add a photo first: this job needs one.');
  expect(sent).toHaveLength(0);
  await card.locator('[data-ev-file]').setInputFiles([pic(1)]);
  await page.getByRole('button', { name: 'Done: Ears' }).click();
  await expect.poll(() => did(sent, 'link_add').length).toBe(1);
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
});

test('Staff jobs: with no signal the Done and its photos wait on the phone, and the photos join the row once it is sent @regression', async ({ page }) => {
  const net = { down: true };
  const sent = await setup(page, net);
  const card = page.locator('[data-job="groom"]');
  await card.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('main, body').first()).toContainText('2 photos kept on this phone');
  expect(did(sent, 'file_add')).toHaveLength(0);                                       // nothing of the photos sent yet
  // the signal comes back: the kept Done goes, then both photos join the row it made
  net.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => did(sent, 'link_add').filter((b) => b.fields).length, { timeout: 15000 }).toBe(2);
  const adds = sent.filter((b) => b.action === 'add');
  const savedId = 'clg-' + (sent.lastIndexOf(adds[adds.length - 1]) + 1);
  did(sent, 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: savedId, role: 'evidence' }));
});

test('Staff jobs: photos for a Done that waits for approval stay on the phone and join the record once it is approved @regression', async ({ page }) => {
  await page.clock.install();
  const sent = [], approved = { rows: [] };
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'queue' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: b.table === 'check_log' ? approved.rows : (TABLES[b.table] || []), tables: TABLES } } });
    sent.push(b);
    if (b.action === 'file_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'fil-q' } } });
    if (b.action === 'link_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lnk-q' } } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'queued', id: 'clg-q', pending_id: 'pnd-1', at: new Date().toISOString() } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-job="groom"]');
  await card.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('body')).toContainText('2 photos kept on this phone: they join the record once the owner approves it.');
  await page.clock.runFor(30 * 60000);                                                // not approved yet: nothing sent, nothing dropped
  expect(did(sent, 'file_add')).toHaveLength(0);
  approved.rows = [{ id: 'clg-q', check_type_id: 'cty-groom', subject_id: 'dog-1', outcome: 'ok' }];   // the owner approves
  // each photo looks again every 10 minutes: move the clock a minute at a time until both have joined
  await expect.poll(async () => { await page.clock.runFor(60000); return did(sent, 'link_add').length; }, { timeout: 30000, intervals: [100] }).toBe(2);
  did(sent, 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-q', role: 'evidence' }));
});
