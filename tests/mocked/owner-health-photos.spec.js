// Health check photos (17 Dec 2026, save audit): a photo is never dropped or claimed without the script saying so.
// Ticking every point back to normal still sends the photo; a queued answer says the photo was not added (a link to a row not
// yet in the records is refused); a DUPLICATE answer links the photo only to the record the script names (duplicate_of).
// Invented dogs and rows only (Dog A, Room A); pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { tabClick } = require('../support/tabs');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function open(page, guard, answer) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', ['o1,t,sub-a,ar-a,,,,Breeding Bitch,']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,asks_outcome,active,effective_from,every_days,site_scope,not_in_areas', ['cty-hc,t,health_check_all,Health check: all dogs,none,true,true,2026-01-01,1,per_dog,none']));
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    localStorage.setItem('cdhub.google.saves', '1');
  }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const body = b.action === 'file_add' ? { ok: true, result: { status: 'saved', id: 'fil-1' } }
      : b.action === 'link_add' ? { ok: true, result: { status: 'saved', id: 'lnk-1' } } : answer(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.evaluate(() => BLDLazy.load(['health-check-ui.js']).then(() => BLDHealthCheckUI.open({ dogId: 'sub-a' })));
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: 'Dog A: health check' })).toBeVisible();
  return { sent, p };
}
async function addPhoto(p) {
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="ears"]').uncheck();
  await p.locator('[data-hck-note]').fill('Checked ears.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').last().setInputFiles({ name: 'ear.png', mimeType: 'image/png', buffer: PNG });
  await expect(p.locator('[data-k="hck-files"]')).toContainText('ear.jpg');
}
const saved = (b) => ({ ok: true, result: { status: 'saved', id: 'clg-1', session: true, saved: 1, at: '2026-12-03T08:40:00Z', covered_ids: 'sub-a', exceptions: '' } });

test('health check: a photo taken then every point ticked back to normal is still sent with the all fine save @regression @live', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, saved);
  await addPhoto(p);
  await p.locator('[data-hck-pt="ears"]').check();   // back to normal: the photo stays in view and goes with the save
  await expect(p.locator('[data-k="hck-files"]')).toContainText('ear.jpg');
  await test.step('live: ticking a point back to normal still sends the photo, and the message says so', async () => {
    await p.locator('[data-hck-save]').click();
    await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{2}:\d{2} · all fine\. The photo is on its way\.$/);
  });
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', to_id: 'fil-1' });
});

test('health check: a queued save says the photo was not added and sends no link to the row not yet written @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: true, result: { status: 'queued', id: 'clg-9' } }));
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Sent, waiting for approval. The photo was not added: add it to the record once it is approved.');
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'link_add' || b.action === 'file_add')).toEqual([]);
});

test('health check: already in the records links the photo only to the record the script names @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: false, code: 'DUPLICATE', message: 'Already saved.', duplicate_of: 'clg-7' }));
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Already in the records. The photo is on its way to that record.');
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-7', to_id: 'fil-1' });
});

test('health check: already in the records with no record named never guesses one for the photo @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: false, code: 'DUPLICATE', message: 'Already saved.' }));
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Already in the records. The photo was not added: add it from that record.');
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'link_add' || b.action === 'file_add')).toEqual([]);
});

test('health check: already in the records, named, but that record is waiting for approval: no photo link to it @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: false, code: 'DUPLICATE', message: 'Already saved.', duplicate_of: 'clg-q' }));
  await page.evaluate(() => { (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-q', _queued: true }); });
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Already in the records. That record is waiting for approval: add the photo to it once it is approved.');
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'link_add' || b.action === 'file_add')).toEqual([]);
});

test('health check: a save that waited and then came back queued sends no photo link to the row not yet written @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, saved);
  await page.evaluate(() => {
    localStorage.setItem('cdhub.health.proof', JSON.stringify({ 'rq-1': { date: '2026-12-03', files: [{ kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'ear.jpg' }] } }));
    BLDHealthCheckUI.delivered({ body: { request_id: 'rq-1' } }, { ok: true, result: { status: 'queued', id: 'clg-q' } });
  });
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'link_add' || b.action === 'file_add')).toEqual([]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-1'])).toBeUndefined();
});
