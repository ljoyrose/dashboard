// Health check photos (17 Dec 2026, save audit): a photo is never dropped or claimed without the script saying so.
// Ticking every point back to normal still sends the photo; a row waiting for the owner's approval keeps its photo waiting in
// the hub's photo outbox and joins it once approved (a link to a row not yet in the records is refused; 18 Dec 2026: never
// dropped); a DUPLICATE answer links the photo only to the record the script names (duplicate_of).
// Invented dogs and rows only (Dog A, Room A); pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { tabClick } = require('../support/tabs');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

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
    await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M · all fine\. The photo is on its way\.$/);
  });
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', to_id: 'fil-1' });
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

// 18 Dec 2026 (the owner: a photo is never lost): each answer that leaves the row waiting for approval keeps the photo in the
// hub's photo outbox, waiting for that row, and joins it once approved. Before, each of these dropped the photo.
const links = (sent) => sent.filter((b) => b.action === 'link_add' || b.action === 'file_add');
async function approve(page, id) {   // the owner approves: a fresh read has the row with no _queued mark
  await page.evaluate((x) => { (T['BLD-check_log.csv'] || []).forEach((r) => { if (r.id === x) delete r._queued; }); return pqRun(); }, id);
}
test('health check: a save queued for approval keeps its photo waiting and joins the row once approved @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: true, result: { status: 'queued', id: 'clg-9' } }));
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Sent, waiting for approval. Photo waiting to send (kept on this device).');
  await page.waitForTimeout(500);
  expect(links(sent)).toEqual([]);                 // no link to a row not yet in the records
  expect(await page.evaluate(() => PQ.length)).toBe(1);
  await approve(page, 'clg-9');
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-9', to_id: 'fil-1' });
});

test('health check: already in the records but that record is waiting for approval keeps the photo waiting for it @regression', async ({ page, guard }) => {
  const { sent, p } = await open(page, guard, () => ({ ok: false, code: 'DUPLICATE', message: 'Already saved.', duplicate_of: 'clg-q' }));
  await page.evaluate(() => { (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-q', _queued: true }); });
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Already in the records. That record is waiting for approval. Photo waiting to send (kept on this device).');
  await page.waitForTimeout(500);
  expect(links(sent)).toEqual([]);
  await approve(page, 'clg-q');
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_id: 'clg-q' });
});

test('health check: a save kept on the device and delivered as queued keeps its photo waiting, and the kept copy goes only once it is stored @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, saved);
  await page.evaluate(() => {
    localStorage.setItem('cdhub.health.proof', JSON.stringify({ 'rq-1': { date: '2026-12-03', files: [{ kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'ear.jpg' }] } }));
    (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-d', _queued: true });
    BLDHealthCheckUI.delivered({ body: { request_id: 'rq-1' } }, { ok: true, result: { status: 'queued', id: 'clg-d' } });
  });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(1);   // stored in the photo outbox first
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-1'])).toBeUndefined();
  expect(links(sent)).toEqual([]);
  await approve(page, 'clg-d');
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_id: 'clg-d' });
});

// Bugbot on PR 1444: the hub's photo outbox answers even when the device's store fails (the photo then lives in memory only,
// j.mem). The panel must not say it is kept, and the device's kept copy of a delivered save must stay.
test('health check: when the device store fails the photo is not said to be kept, and the kept copy of a delivered save stays @regression', async ({ page, guard }) => {
  const { p } = await open(page, guard, () => ({ ok: true, result: { status: 'queued', id: 'clg-m' } }));
  await page.evaluate(() => { window.pqTx = () => Promise.reject(new Error('store failed')); });
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Sent, waiting for approval. The photo could not be kept on this device: add it to the record once it is approved.');
  await page.evaluate(() => {
    localStorage.setItem('cdhub.health.proof', JSON.stringify({ 'rq-2': { date: '2026-12-03', files: [{ kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'ear.jpg' }] } }));
    BLDHealthCheckUI.delivered({ body: { request_id: 'rq-2' } }, { ok: true, result: { status: 'queued', id: 'clg-m2' } });
  });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-2'])).toBeTruthy();   // never deleted while only in memory
});

// Bugbot on PR 1444, round 2. (1) A delivered-as-queued save whose photo the store could not keep stayed as a kept copy that
// nothing read again: it is now tried again when the panel opens in a later visit. (2) The late photo line of one check
// landed on the next check opened (or threw once the panel was closed): it is written only to its own check.
async function openAgain(page) {
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.evaluate(() => BLDLazy.load(['health-check-ui.js']).then(() => BLDHealthCheckUI.open({ dogId: 'sub-a' })));
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: 'Dog A: health check' })).toBeVisible();
  return p;
}
test('health check: a kept copy the device store could not hold is tried again when the panel opens on a later visit @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, saved);
  await page.evaluate(() => {
    window.pqTx = () => Promise.reject(new Error('store failed'));
    localStorage.setItem('cdhub.health.proof', JSON.stringify({ 'rq-3': { date: '2026-12-03', files: [{ kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'ear.jpg' }] } }));
    BLDHealthCheckUI.delivered({ body: { request_id: 'rq-3' } }, { ok: true, result: { status: 'queued', id: 'clg-r' } });
  });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-3'])).toBeTruthy();
  await page.reload();   // a later visit: the store works again, the memory copy is gone
  await expect(page.locator('#nav')).toBeVisible();
  await openAgain(page);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-3'])).toBeUndefined();
  expect(await page.evaluate(() => PQ.filter((j) => (j.awaits || []).indexOf('clg-r') >= 0).length)).toBe(1);
  await page.evaluate(() => { (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-r' }); return pqRun(); });   // approved
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_id: 'clg-r' });
});

test('health check: the late photo line of a queued check is never written onto the next check opened @regression', async ({ page, guard }) => {
  const { p } = await open(page, guard, () => ({ ok: true, result: { status: 'queued', id: 'clg-s' } }));
  await page.evaluate(() => { const tx = window.pqTx; window.pqTx = function () { const a = arguments; return new Promise((ok) => setTimeout(ok, 1500)).then(() => tx.apply(null, a)); }; });
  await addPhoto(p);
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Sent, waiting for approval. Keeping the photo\u2026');
  await p.locator('[data-hck-close]').first().click();
  const p2 = await openAgain(page);
  await page.waitForTimeout(2500);   // the first check's photo is stored meanwhile
  await expect(p2.locator('[data-hck-msg]')).toHaveText('');
});

test('health check: a kept copy offered again after its photo was stored never makes a second outbox job or a second send @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, saved);
  const copy = { 'rq-4': { date: '2026-12-03', waitFor: 'clg-k', files: [{ kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'ear.jpg' }] } };
  await page.evaluate((c) => {
    localStorage.setItem('cdhub.health.proof', JSON.stringify(c));
    (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-k', _queued: true });
    BLDHealthCheckUI.delivered({ body: { request_id: 'rq-4' } }, { ok: true, result: { status: 'queued', id: 'clg-k' } });
  }, copy);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-4'])).toBeUndefined();
  await page.evaluate((c) => localStorage.setItem('cdhub.health.proof', JSON.stringify(c)), copy);   // the kept copy is still there on the next visit
  await page.reload();
  await expect(page.locator('#nav')).toBeVisible();
  await openAgain(page);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.health.proof') || '{}')['rq-4'])).toBeUndefined();
  expect(await page.evaluate(() => PQ.filter((j) => (j.awaits || []).indexOf('clg-k') >= 0).length)).toBe(1);
  await page.evaluate(() => { (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-k' }); return pqRun(); });
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'file_add').length).toBe(1);
  expect(sent.filter((b) => b.action === 'link_add').length).toBe(1);
});
