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
  await expect(page.locator('[data-job="groom"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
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
  await expect(card.locator('[data-ev-say]')).toHaveText('2 photos');   // read and on the card before Done, as a person sees them
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('main, body').first()).toContainText('2 photos kept on this device');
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
  await expect(card.locator('[data-ev-say]')).toHaveText('2 photos');   // read and on the card before Done, as a person sees them
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('body')).toContainText('2 photos kept on this device: they join the record once the owner approves it.');
  await page.clock.runFor(30 * 60000);                                                // not approved yet: nothing sent, nothing dropped
  expect(did(sent, 'file_add')).toHaveLength(0);
  approved.rows = [{ id: 'clg-q', check_type_id: 'cty-groom', subject_id: 'dog-1', outcome: 'ok' }];   // the owner approves
  // each photo looks again every 10 minutes: move the clock a minute at a time until both have joined
  await expect.poll(async () => { await page.clock.runFor(60000); return did(sent, 'link_add').length; }, { timeout: 30000, intervals: [100] }).toBe(2);
  did(sent, 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-q', role: 'evidence' }));
});

/* 8 Dec 2026: photos added with "+ Photo" after the job was Done sat in page memory: the card said "2 photos" and nothing was
   ever sent, and a refresh lost them. Now a photo picked after today's Done joins today's row at once, through the photo outbox. */
test('Staff jobs: Done first, then + Photo: the photos join the row saved today at once; with no signal they wait on the phone, and a reload still sends them @regression @live', async ({ page }) => {
  const net = { down: false };
  const sent = await setup(page, net);
  const card = () => page.locator('[data-job="groom"]');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(card().locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  const savedId = 'clg-' + (sent.findIndex((b) => b.action === 'add') + 1);
  await card().locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await expect.poll(() => did(sent, 'link_add').length).toBe(2);
  did(sent, 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: savedId, role: 'evidence', to_table: 'files' }));
  await expect(card().locator('[data-ev-sent]')).toHaveText('2 photos saved.');
  await expect(card().locator('.ev-th img')).toHaveCount(0);   // not left waiting for a Done
  // no signal: a third photo is kept on the phone and said so; a reload keeps it, and it joins the same row
  net.down = true;
  await card().locator('[data-ev-file]').setInputFiles([pic(3)]);
  await expect(card().locator('[data-ev-sent]')).toHaveText('1 photo kept on this device, sending when there is signal.');
  net.down = false;
  const before = did(sent, 'link_add').length;
  await page.reload();
  await expect.poll(() => did(sent, 'link_add').length, { timeout: 15000 }).toBe(before + 1);
  expect(did(sent, 'link_add').pop().fields).toMatchObject({ from_id: savedId, role: 'evidence' });
});

test('Staff jobs: a photo picked before Done is kept on the phone: after a reload it is back on its card and goes with the Done @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.locator('[data-job="groom"] [data-ev-file]').setInputFiles([pic(1)]);
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(1);
  await page.waitForTimeout(300);   // held in the photo outbox (IndexedDB)
  expect(sent).toHaveLength(0);
  await page.reload();
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(1);
  await expect(page.locator('[data-job="groom"] [data-ev-say]')).toHaveText('1 photo');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect.poll(() => did(sent, 'link_add').length).toBe(1);
  const savedId = 'clg-' + (sent.findIndex((b) => b.action === 'add') + 1);
  expect(did(sent, 'link_add')[0].fields).toMatchObject({ from_id: savedId, role: 'evidence' });
  expect(did(sent, 'file_add')).toHaveLength(1);   // sent once, not again from a copy
  await expect(page.locator('[data-job="groom"] [data-ev-sent]')).toHaveText('1 photo saved.');
});

// Bugbot on PR 1499: Jobs restored held photos only if the page-start check had already begun loading the photo box. A
// Jobs screen that opened before that check ended (a slow device store) skipped the restore and never tried again.
test('Staff jobs: a held photo is back on its card even when the Jobs screen opens before the page-start photo check ends @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.locator('[data-job="groom"] [data-ev-file]').setInputFiles([pic(1)]);
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(1);
  await page.waitForTimeout(300);   // held in the photo outbox (IndexedDB)
  await page.addInitScript(() => {   // a slow device store: the page-start check (opened with no version) answers late
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, v) {
      const r = open.apply(this, arguments);
      if (name === 'staff-photo-outbox' && v === undefined) {
        let fn = null;
        r.addEventListener('success', (e) => { e.stopImmediatePropagation(); setTimeout(() => fn && fn.call(r, e), 2500); });
        Object.defineProperty(r, 'onsuccess', { set(f) { fn = f; }, get() { return fn; } });
      }
      return r;
    };
  });
  await page.reload();
  await expect(page.locator('[data-job="groom"]')).toBeVisible();
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(1, { timeout: 10000 });
  await expect(page.locator('[data-job="groom"] [data-ev-say]')).toHaveText('1 photo');
  expect(sent).toHaveLength(0);
});

/* 18 Dec 2026 ("nothing lost silently", the owner 17 Dec 2026): a photo the device keeps aside is named on its card, never
   said as sending. A photo whose save is not in the save outbox, not refused or removed, with no row id noted: it used to be
   deleted; it is now kept aside as not joined. The photo is picked (held), then turned in the device's store into each case. */
async function keepAs(page, change) {
  await page.locator('[data-job="groom"] [data-ev-file]').setInputFiles([pic(1)]);
  await expect(page.locator('[data-job="groom"] .ev-th img')).toHaveCount(1);
  await page.waitForTimeout(300);   // held in the photo outbox (IndexedDB)
  await page.evaluate((ch) => new Promise((ok, no) => {
    const r = indexedDB.open('staff-photo-outbox', 1);
    r.onerror = no;
    r.onsuccess = () => { const t = r.result.transaction('jobs', 'readwrite'), st = t.objectStore('jobs'), g = st.getAll();
      g.onsuccess = () => g.result.forEach((j) => st.put(Object.assign(j, { hold: false, rids: ['rid-gone'] }, ch.aside ? { aside: new Date().toISOString() } : {}, ch.set)));
      t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = no; };
  }), change);
  await page.reload();
}
test('Staff jobs: a photo kept aside because its record was not saved is named on its card: kept aside on this device @regression', async ({ page }) => {
  const sent = await setup(page);
  await keepAs(page, { aside: true, set: { why: 'not sent', ns: { 'rid-gone': 1 } } });
  await expect(page.locator('[data-job="groom"] [data-ev-sent]')).toHaveText('1 photo not sent: the record was not saved. Kept aside on this device.');
  expect(did(sent, 'link_add')).toHaveLength(0);
});
test('Staff jobs: a photo whose record came back without an id is kept aside, named on its card, never deleted or joined @regression', async ({ page }) => {
  const sent = await setup(page);
  await keepAs(page, { set: {} });
  await expect(page.locator('[data-job="groom"] [data-ev-sent]')).toHaveText('1 photo not joined to a record. Kept aside on this device.');
  expect(did(sent, 'link_add')).toHaveLength(0);
  const left = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('staff-photo-outbox', 1);
    r.onsuccess = () => { const g = r.result.transaction('jobs').objectStore('jobs').getAll(); g.onsuccess = () => { r.result.close(); ok(g.result.map((j) => j.why)); }; }; }));
  expect(left).toEqual(['no row']);   // still in the device's store
});
