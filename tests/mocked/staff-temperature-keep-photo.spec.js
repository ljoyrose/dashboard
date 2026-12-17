// Keep-photo setting (the owner 16 Nov 2026): a photo is kept with a temperature reading ONLY while the owner's dated rule
// row job.temps_keep_photo = yes is in force. Off by default. Pretend room; fake code, fake save address, fake picture.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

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
  await expect(page.getByRole('button', { name: 'Keep photo' })).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);   // nothing kept until Keep photo is tapped (spot checks)
  await page.getByRole('button', { name: 'Keep photo' }).click();
  await expect(page.getByText('✓ Photo kept with the reading.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[0].fields).toMatchObject({ max_c: '18.9', min_c: '12.5', read_method: 'photo', camera_value_changed: 'false' });
  expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-16' });
  expect(sent[1].fields.data_base64.length).toBeGreaterThan(1000);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence', to_id: 'fil-1' });
});

test('setting on: a photo that cannot be read opens the boxes and is still kept with the typed reading', async ({ page }) => {
  const sent = await setup(page, ON);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByText(/The photo could not be read\. Type the numbers\. After Save you can keep the photo as a spot check\./)).toBeVisible();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Keep photo' })).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);   // nothing kept until Keep photo is tapped (spot checks)
  await page.getByRole('button', { name: 'Keep photo' }).click();
  await expect(page.getByText('✓ Photo kept with the reading.')).toBeVisible();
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
  await expect(page.getByText(/Camera read MAX 18\.9, MIN 12\.5\..*After Save you can keep the photo as a spot check\./)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Keep photo' })).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);   // nothing kept until Keep photo is tapped (spot checks)
  await page.getByRole('button', { name: 'Keep photo' }).click();
  await expect(page.getByText('✓ Photo kept with the reading.')).toBeVisible();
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

test('spot checks: the photo the numbers came from is kept only when Keep photo is tapped; Skip keeps nothing @regression @live', async ({ page }) => {
  const sent = await setup(page, ON);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Keep the photo for a spot check or skip it, then press CLR on the thermometer.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Keep photo' })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(sent.map((b) => b.action)).toEqual(['add']);   // the reading only: no picture stored
});

// Save audit M16 (17 Dec 2026): a photo read for a reading that then waits for approval (queued: no record yet) was
// dropped without a word. Until the staff page can keep it waiting (the hub's photo outbox), it says plainly that the
// photo was not kept, never silence.
test('@regression a photo read for a reading that waits for approval says it was not kept, never silently dropped', async ({ page }) => {
  const sent = await setup(page, ON);
  await page.unroute(SCRIPT);
  const T = tables(ON);
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T, role: 'STAFF' } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'queued', id: '' } } });   // waits for the owner's approval
  });
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.locator('.tg-row input[type=file]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
  await expect(page.getByLabel('MAX')).toHaveValue('18.9');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('✓ Sent')).toBeVisible();
  await expect(page.getByText('The photo was not kept: this reading waits for approval, so there is no record to keep it with yet.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);
});
