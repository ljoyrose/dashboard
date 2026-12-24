// Keep-photo setting (the owner 16 Nov 2026): a photo is kept with a temperature reading ONLY while the owner's dated rule
// row job.temps_keep_photo = yes is in force. Off by default. Pretend room; fake code, fake save address, fake picture.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED|ERR_FAILED/] });   // one pattern: a second array item would be read as fixture options

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function tables(rules) {
  return {
    area: [{ id: 'area-1', code: 'H1', group_sort: '1' }],
    subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
    temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
    area_reading: [], thermometer: [{ id: 'thm-1', name: 'H1', area_id: 'area-1' }],
    requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-1', from_date: '2025-01-01', to_date: '' }],
    breeding_rule: rules
  };
}

async function setup(page, rules) {
  const sent = [], T = tables(rules);
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !T[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T, role: 'STAFF' } } });
    }
    sent.push(b);
    if (b.action === 'file_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'fil-1' } } });
    if (b.action === 'link_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lnk-1' } } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'rdg-1' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-16T09:00:00Z'));
  return sent;
}

async function saveReading(page) {
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('✓ Saved')).toBeVisible();
}

test('setting off (no row): no photo is offered and only the reading is sent', async ({ page }) => {
  const sent = await setup(page, []);
  await saveReading(page);
  await expect(page.getByText('Now press CLR on the thermometer.')).toBeVisible();
  await expect(page.getByText('Photo for the records')).toHaveCount(0);
  expect(sent.map((b) => b.action)).toEqual(['add']);
});

test('setting off outside its dates: no photo is offered', async ({ page }) => {
  await setup(page, [{ rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-11-20', to_date: '2026-11-22' }]);
  await saveReading(page);
  await page.waitForTimeout(300);
  await expect(page.getByText('Photo for the records')).toHaveCount(0);
});

test('setting on: a chosen photo is stored (file_add) and linked to the reading as evidence (link_add)', async ({ page }) => {
  const sent = await setup(page, [{ rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-11-16', to_date: '' }]);
  await saveReading(page);
  await expect(page.getByText('Photo for the records')).toBeVisible();
  await expect(page.getByText('Take the photo first, then press CLR on the thermometer.')).toBeVisible();
  await page.locator('.tg-evidence input[type=file]').setInputFiles({ name: 'thermo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByText('✓ Photo kept with the reading.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-16' });
  expect(sent[1].fields.data_base64.length).toBeGreaterThan(20);
  expect(sent[2].fields).toEqual({ from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: '2026-11-16' });
});

test('setting on: Skip leaves the reading saved and sends nothing more', async ({ page }) => {
  const sent = await setup(page, [{ rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-11-01', to_date: '' }]);
  await saveReading(page);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Photo for the records')).toHaveCount(0);
  expect(sent.map((b) => b.action)).toEqual(['add']);
});

// The owner 29 Nov 2026: Read with camera kept no photo, and there was no way to read a photo from the phone.
// With the setting on, Choose photo reads a picture of the thermometer and keeps that picture with the reading; the
// frame the live camera read is kept the same way. The picture below is a drawn screen (synth.mjs), never a real photo.
function bmp(g, W, H) {
  const row = Math.ceil(W * 3 / 4) * 4, buf = Buffer.alloc(54 + row * H);
  buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g[(H - 1 - y) * W + x], o = 54 + y * row + x * 3; buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; }
  return buf;
}
async function thermoPicture() {
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');   // the owner's unit layout
  const s = common({ max: '18.9', min: '12.5', now: '16.2', seed: 5, slant: 0 });   // inside the pretend room's 10-20 C limit
  return bmp(s.g, s.W, s.H);
}
const ON = [{ rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-11-16', to_date: '' }];

test('setting on: Choose photo reads MAX and MIN off the picture and keeps that picture with the reading @regression @live', async ({ page }) => {
  const sent = await setup(page, ON);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  const choose = page.getByRole('button', { name: 'Choose photo' });
  await expect(choose).toBeVisible();
  await expect(page.getByRole('button', { name: 'Read with camera' })).toBeVisible();   // beside it
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await expect(page.getByLabel('MIN')).toHaveValue('12.5');
  await expect(page.getByText(/Photo read MAX 18\.9, MIN 12\.5\. Check them against the photo\./)).toBeVisible();
  expect(sent).toHaveLength(0);   // nothing is sent before Save
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-photo-status]')).toHaveText('✓ Photo saved');   // kept with no tap (the owner 17 Dec 2026)
  await expect(page.getByRole('button', { name: 'Keep photo' })).toHaveCount(0);
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[0].fields).toMatchObject({ max_c: '18.9', min_c: '12.5', read_method: 'photo', camera_value_changed: 'false' });
  expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-16' });
  expect(sent[1].fields.data_base64.length).toBeGreaterThan(1000);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence', to_id: 'fil-1' });
});

test('setting on: Save pressed while the chosen photo is still being read keeps the photo and the numbers as typed @regression', async ({ page }) => {
  const sent = await setup(page, ON);
  // a slow reader: each answer comes after 3 s, so Save is pressed before the photo has been read
  await page.route('**/read-worker.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body:
    "self.importScripts('reader.js'); self.onmessage = function (e) { var m = e.data; setTimeout(function () { self.postMessage({ id: m.id, r: self.BLDTempReader.readThermoGray(m.gray, m.W, m.H) }); }, 3000); };" }));
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-photo-status]')).toHaveText('\u2713 Photo saved', { timeout: 15000 });
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[0].fields).toMatchObject({ max_c: '18.5', min_c: '12.0' });
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence', to_id: 'fil-1' });
  await page.waitForTimeout(4000);   // the read answers after the save
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);   // nothing sent again
});

test('setting on: a photo that cannot be read opens the boxes and is still kept with the typed reading', async ({ page }) => {
  const sent = await setup(page, ON);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByText(/The photo could not be read\. Type the numbers\. The photo is kept with the reading\./)).toBeVisible();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-photo-status]')).toHaveText('✓ Photo saved');
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[0].fields.read_method).toBe('photo');
});

test('setting on: the frame the live camera read is kept with the reading @regression', async ({ page }) => {
  const sent = await setup(page, ON);
  const pic = (await thermoPicture()).toString('base64');
  await page.addInitScript((b64) => {
    navigator.mediaDevices.getUserMedia = () => new Promise((ok) => {
      const img = new Image();
      img.onload = () => {
        // a portrait camera frame with the thermometer screen in the middle, as a person holds it inside the guide
        const c = document.createElement('canvas'); c.width = 720; c.height = 960;
        const g = c.getContext('2d');
        const draw = () => { g.fillStyle = '#333'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 168, 354, 384, 252); };   // inside the 2.2:1 guide (88% wide, centred)
        draw(); setInterval(draw, 50);
        ok(c.captureStream(20));
      };
      img.src = 'data:image/bmp;base64,' + b64;
    });
  }, pic);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await expect(page.getByRole('button', { name: 'Choose photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Read with camera' }).click();
  await expect(page.getByText(/Camera read MAX 18\.9, MIN 12\.5\..*The photo is kept with the reading\./)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-photo-status]')).toHaveText('✓ Photo saved');
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[0].fields).toMatchObject({ read_method: 'camera' });
});

test('setting off: no Choose photo, and Read with camera keeps no picture', async ({ page }) => {
  await setup(page, []);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await expect(page.getByRole('button', { name: 'Read with camera' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Choose photo' })).toHaveCount(0);
});

// The owner 17 Dec 2026: a photo taken for a reading is ALWAYS kept. Kept only on a Keep tap, one was found "literally not saved
// anywhere - it says saved". The reading's own Saved never covers the photo: the photo has its own line.
test('a photo the numbers were read from is kept and linked with no tap, and says saved only once its link is saved @regression @live', async ({ page }) => {
  const sent = await setup(page, ON);
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(SCRIPT, async (route) => {   // hold the link's answer: the line must not say saved before it
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action === 'link_add') { await gate; }
    return route.fallback();
  });
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('✓ Saved')).toBeVisible();
  await expect(page.locator('[data-photo-status]')).toHaveText('Photo saving\u2026');
  await expect(page.getByRole('button', { name: 'Keep photo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  release();
  await expect(page.locator('[data-photo-status]')).toHaveText('✓ Photo saved');
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence', to_id: 'fil-1' });
});

// M16 (17 Dec 2026): a reading kept on this phone (no signal) or waiting for the owner's approval has no record yet; its
// photo was dropped. It now waits in the page's photo outbox and is sent once the row is in the records.
const KEEP = [{ rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-11-16', to_date: '' }];
async function setupWith(page, answerAdd) {
  const sent = [], T = tables(KEEP), net = { down: false };
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !T[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T, role: 'STAFF' } } });
    }
    if (net.down) return route.abort('internetdisconnected');
    sent.push(b);
    if (b.action === 'file_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'fil-1' } } });
    if (b.action === 'link_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lnk-1' } } });
    return route.fulfill({ headers: CORS, json: answerAdd(b) });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-16T09:00:00Z'));
  return { sent, T, net };
}
async function typeAndSave(page) {
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
}
const pick = (page) => page.locator('.tg-evidence input[type=file]').last().setInputFiles({ name: 'thermo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });

test('a reading kept on this phone (no signal): its photo waits with it, named in the outbox line, and joins the reading once it is saved @regression', async ({ page }) => {
  const { sent, net } = await setupWith(page, () => ({ ok: true, result: { status: 'saved', id: 'rdg-k' } }));
  net.down = true;
  await typeAndSave(page);
  await expect(page.getByText('Photo for the records')).toBeVisible();
  await pick(page);
  await expect(page.getByText('Photo waiting to send (kept on this device)')).toBeVisible();
  await expect(page.locator('#outbox [data-outbox-photo]')).toHaveCount(1);
  await expect(page.locator('#outbox [data-outbox-photo]')).toContainText('H1');
  expect(sent).toEqual([]);
  net.down = false;
  await page.locator('#outbox [data-outbox-send]').click();
  await expect.poll(() => sent.map((b) => b.action), { timeout: 15000 }).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-k', role: 'evidence', to_id: 'fil-1' });
  await expect(page.locator('#outbox [data-outbox-photo]')).toHaveCount(0);
});

test('a reading waiting for the owner\'s approval: its photo is kept and sent once that row is in the records @regression', async ({ page }) => {
  const { sent, T } = await setupWith(page, () => ({ ok: true, result: { status: 'queued', id: 'rdg-q', pending_id: 'pnd-1' } }));
  await typeAndSave(page);
  await expect(page.getByText('Photo for the records')).toBeVisible();
  await pick(page);
  await expect(page.getByText('Photo waiting to send (kept on this device)')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);   // nothing sent for a row not in the records yet
  T.area_reading.push({ id: 'rdg-q', area_id: 'area-1', period_start: '2026-11-16T00:00:00+00:00', min_c: '12.0', max_c: '18.5' });   // the owner approves
  await page.evaluate(() => { const b = BLDPhotoOutbox.shared(); b.jobs().forEach((j) => { j.checkedAt = 0; }); return b.run(); });
  await expect.poll(() => sent.map((b) => b.action), { timeout: 15000 }).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-q', role: 'evidence' });
});

test('a waiting photo: Remove keeps it aside and sends nothing; Undo puts it back and it is sent @regression', async ({ page }) => {
  const { sent, net } = await setupWith(page, () => ({ ok: true, result: { status: 'saved', id: 'rdg-k' } }));
  net.down = true;
  await typeAndSave(page);
  await pick(page);
  const row = page.locator('#outbox [data-outbox-photo]');
  await expect(row).toHaveCount(1);
  await page.locator('#outbox [data-outbox-photo]').locator('xpath=..').getByRole('button', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
  await expect(page.locator('#outbox [data-outbox-photo-aside="1"]')).toBeVisible();
  net.down = false;
  await page.locator('#outbox [data-outbox-send]').click();
  await expect.poll(() => sent.map((b) => b.action)).toEqual(['add']);
  await page.waitForTimeout(500);
  expect(sent.map((b) => b.action)).toEqual(['add']);   // the photo stays aside: never sent
  await page.locator('#outbox [data-outbox-photo-aside]').locator('xpath=..').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sent.map((b) => b.action), { timeout: 15000 }).toEqual(['add', 'file_add', 'link_add']);
});

// The photo outbox loads only when needed (17 Dec 2026, M16): a page with nothing waiting never fetches it; a photo already
// waiting on this device loads it at page start and is sent from any screen, not only Jobs.
test('nothing waiting on this device: the page never loads the photo outbox @regression', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (/photo-outbox\.js/.test(r.url())) asked.push(r.url()); });
  await setupWith(page, () => ({ ok: true, result: { status: 'saved', id: 'rdg-1' } }));
  await page.goto('cdhub/staff/#m/temperature');
  await expect(page.locator('.cards .card').first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});

test('a job photo already waiting on this device is sent while the staff page shows Temps, not only Jobs @regression', async ({ page }) => {
  const { sent } = await setupWith(page, () => ({ ok: true, result: { status: 'saved', id: 'rdg-1' } }));
  await page.goto('cdhub/staff/#m/temperature');
  await expect(page.locator('.cards .card').first()).toBeVisible();
  await page.evaluate((png) => new Promise((ok, no) => {   // a job photo left waiting by an earlier visit
    const r = indexedDB.open('staff-photo-outbox', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('jobs', { keyPath: 'id' }); };
    r.onsuccess = () => { const db = r.result, t = db.transaction('jobs', 'readwrite');
      t.objectStore('jobs').put({ id: 'po-test-1', at: '2026-11-16T08:00:00Z', fromTable: 'check_log', ids: ['chk-1'], rids: [], awaits: [], date: '2026-11-16',
        file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'job.png', taken_on: '2026-11-16' }, fileId: '', linked: [], err: '', checkedAt: 0, key: '', hold: false, thumb: '', label: 'Brush' });
      t.oncomplete = () => { db.close(); ok(); }; t.onerror = () => no(t.error); };
    r.onerror = () => no(r.error);
  }), PNG);
  await page.reload();
  await expect.poll(() => sent.map((b) => b.action), { timeout: 15000 }).toEqual(['file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ from_table: 'check_log', from_id: 'chk-1', role: 'evidence', to_id: 'fil-1' });
  await expect(page).toHaveURL(/#m\/temperature/);
});

// Never silently dropped (M16): a photo read for a reading kept on this device (no signal) waits with it, says so, is never
// shown saved, and is sent and joined once there is signal. Remove sets it aside; Undo sends it on.
test('no signal: the photo the reading came from is never shown saved until it is; it waits on this device and is sent later @regression', async ({ page }) => {
  const { sent, net } = await setupWith(page, () => ({ ok: true, result: { status: 'saved', id: 'rdg-k' } }));
  net.down = true;
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
  const line = page.locator('[data-photo-status]');
  await expect(line).toHaveText('Photo waiting to send (kept on this device)');
  await expect(page.locator('#outbox [data-outbox-photo]')).toHaveCount(1);
  const rm = line.locator('xpath=..').getByRole('button', { name: 'Remove' });
  await rm.click();
  await expect(line).toHaveText('Photo removed. It stays on this device for 8 days.');
  await line.locator('xpath=..').getByRole('button', { name: 'Undo' }).click();
  await expect(line).toHaveText('Photo waiting to send (kept on this device)');
  expect(sent).toEqual([]);
  net.down = false;
  await page.locator('#outbox [data-outbox-send]').click();
  await expect.poll(() => sent.map((b) => b.action), { timeout: 15000 }).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-k', role: 'evidence', to_id: 'fil-1' });
  await expect(line).toHaveText('✓ Photo saved');
});

// Bugbot on PR 1499: the picture was cleared before the photo outbox code had loaded; if that load failed it was lost.
test('the photo outbox code cannot load: the picture stays on the screen with Try again, and is kept once it loads @regression', async ({ page }) => {
  const sent = await setup(page, ON);
  let block = true;
  await page.route(/staff\/lib\/photo-outbox\.js/, (route) => (block ? route.abort('failed') : route.fallback()));
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await page.getByRole('button', { name: 'Save' }).click();
  const line = page.locator('[data-photo-status]');
  await expect(line).toHaveText('Photo not sent yet: it is still on this screen. Select Try again.');
  block = false;
  await line.locator('xpath=..').getByRole('button', { name: 'Try again' }).click();
  await expect(line).toHaveText('✓ Photo saved');
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
});

// Bugbot on PR 1499: Remove pressed while the photo's last link is already on its way. The link saves, so the photo IS in
// the records: the line says so, not "removed".
test('Remove pressed while the photo is already being linked: the line says it was saved, not removed @regression', async ({ page }) => {
  const sent = await setup(page, ON);
  let release, linking;
  const gate = new Promise((r) => { release = r; }), asked = new Promise((r) => { linking = r; });
  await page.route(SCRIPT, async (route) => {
    const b = route.request().method() === 'POST' ? JSON.parse(route.request().postData()) : {};
    if (b.action === 'link_add') { linking(); await gate; }
    return route.fallback();
  });
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await page.getByRole('button', { name: 'Save' }).click();
  await asked;
  const line = page.locator('[data-photo-status]');
  await line.locator('xpath=..').getByRole('button', { name: 'Remove' }).click();
  release();
  await expect(line).toHaveText('✓ Photo saved: it was already sent before Remove.');
  await expect(line.locator('xpath=..').getByRole('button', { name: 'Undo' })).toBeHidden();
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
});
