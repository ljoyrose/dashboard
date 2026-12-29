// Round photo reading on a photo where the display is small in the frame: the display is found and read; when it is not
// read, the person draws a box round the display and Read reads that box. Drawn thermometer screens, never real photos;
// invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };
const PW = 1200, PH = 900;

function bmp(g, W, H) {
  const row = Math.ceil(W * 3 / 4) * 4, buf = Buffer.alloc(54 + row * H);
  buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g[(H - 1 - y) * W + x], o = 54 + y * row + x * 3; buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; }
  return buf;
}
/* a room photo: a wall with a lighter lower half and the thermometer at (cx, cy), frac of the photo's width */
async function roomPicture(cx, cy, frac) {
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = common({ max: '21.4', min: '14.2', now: '18.6', seed: 7 });
  const w = Math.round(PW * frac), h = Math.round(w * s.H / s.W), x0 = Math.round(cx * PW - w / 2), y0 = Math.round(cy * PH - h / 2);
  const g = new Float32Array(PW * PH);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) g[y * PW + x] = 150 - 40 * (y / PH) + (Math.floor(x / PW * 12) % 2 ? 25 : 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y0 + y) * PW + x0 + x] = s.g[Math.floor(y * s.H / h) * s.W + Math.floor(x * s.W / w)];
  return { buf: bmp(g, PW, PH), box: { x: (x0 - w * 0.1) / PW, y: (y0 - h * 0.1) / PH, w: w * 1.2 / PW, h: h * 1.2 / PH } };
}
async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; }, [RULE]);
  await page.evaluate(() => go('round', false));
  await unfold(page.locator('.tmin[data-slot="am"]').first());
  await expect(page.locator('.tmin[data-slot="am"]').first()).toBeVisible();
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  return { area, box: page.locator(`[data-round-read^="${area}|am"]`) };
}
/* the reader reads nothing on the whole photo, so the drawn box is the only way in; with no worker file the page thread
   reads, so the stand-in below is the reader used */
async function noAutoRead(page) {
  await page.route('**/read-worker.js', (route) => route.fulfill({ status: 404, body: '' }));
  await page.evaluate(async () => {
    const t = await roundReadTools(), real = t.R.readThermoGray;
    window.__autoOff = true;
    t.R.readThermoGray = (g, W, H) => window.__autoOff ? { max: null, min: null, confidence: 0, reason: 'not read' } : real(g, W, H);
  });
}
async function drawBox(page, box, f) {
  const pic = box.locator('[data-rread-box] .rread-pic');
  const img = await pic.locator('img').boundingBox();
  const p = (fx, fy) => ({ clientX: img.x + fx * img.width, clientY: img.y + fy * img.height, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  await pic.dispatchEvent('pointerdown', p(f.x, f.y));
  await pic.dispatchEvent('pointermove', p(f.x + f.w / 2, f.y + f.h / 2));
  await pic.dispatchEvent('pointerup', p(f.x + f.w, f.y + f.h));
}

test('a thermometer a fifth as wide as the photo is found and read with no box drawn @regression', async ({ page, guard }) => {
  test.setTimeout(60_000);
  const { area, box } = await open(page, guard);
  const pic = await roomPicture(0.62, 0.4, 0.2);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'room.bmp', mimeType: 'image/bmp', buffer: pic.buf });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 14.2, max 21.4.', { timeout: 30000 });
  await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('14.2');
  await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('21.4');
});

test.describe('on a 390 px touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('a photo not read: Select the display, a box drawn by finger round the display, Read fills min and max @regression', async ({ page, guard }) => {
    test.setTimeout(60_000);
    const { area, box } = await open(page, guard);
    await noAutoRead(page);
    const pic = await roomPicture(0.4, 0.55, 0.3);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'room.bmp', mimeType: 'image/bmp', buffer: pic.buf });
    const msg = box.locator('[data-rread-msg]');
    await expect(msg).toContainText('Couldn\u2019t read the numbers.', { timeout: 30000 });
    await msg.getByRole('button', { name: 'Select the display' }).click();
    await expect(box.locator('[data-rread-box]')).toContainText('Draw a box round the display.');
    const read = box.getByRole('button', { name: 'Read', exact: true });
    await expect(read).toBeDisabled();   // nothing drawn yet
    await page.evaluate(() => { window.__autoOff = false; });
    await drawBox(page, box, pic.box);
    await expect(read).toBeEnabled();
    await read.click();
    await expect(msg).toContainText('Photo read min 14.2, max 21.4. Check them against the photo.', { timeout: 15000 });
    await expect(box.locator('[data-rread-box]')).toHaveCount(0);
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('14.2');
    await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('21.4');
  });
  test('a box round no display is not read and changes nothing; another box can be drawn @regression', async ({ page, guard }) => {
    test.setTimeout(60_000);
    const { area, box } = await open(page, guard);
    await noAutoRead(page);
    const pic = await roomPicture(0.4, 0.55, 0.3);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'room.bmp', mimeType: 'image/bmp', buffer: pic.buf });
    await expect(box.locator('[data-rread-msg]')).toContainText('Couldn\u2019t read the numbers.', { timeout: 30000 });
    await box.getByRole('button', { name: 'Select the display' }).click();
    await page.evaluate(() => { window.__autoOff = false; });
    await drawBox(page, box, { x: 0.7, y: 0.05, w: 0.25, h: 0.2 });
    const read = box.getByRole('button', { name: 'Read', exact: true });
    await read.click();
    await expect(box.locator('[data-rread-boxmsg]')).toHaveText('Not read. Type min and max.', { timeout: 15000 });
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('');
    await expect(read).toBeEnabled();
  });
});

test('the photo reader runs in a worker, so the page is not held while a photo is read @regression', async ({ page, guard }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => { const P = Worker.prototype.postMessage; window.__posts = 0; Worker.prototype.postMessage = function () { window.__posts++; return P.apply(this, arguments); }; });
  const { area, box } = await open(page, guard);
  await page.evaluate(() => roundReadTools().then((t) => { window.__mainReads = 0; const real = t.R.readThermoGray; t.R.readThermoGray = function () { window.__mainReads++; return real.apply(this, arguments); }; }));
  const pic = await roomPicture(0.62, 0.4, 0.2);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'room.bmp', mimeType: 'image/bmp', buffer: pic.buf });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 14.2, max 21.4.', { timeout: 30000 });
  await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('21.4');
  expect(await page.evaluate(() => [window.__posts > 0, window.__mainReads])).toEqual([true, 0]);   // read in the worker, never on the page
});

test.describe('while the photo is still being read', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('Select the display is offered at once, and a box read during the search fills min and max; the search then changes nothing @regression', async ({ page, guard }) => {
    test.setTimeout(90_000);
    // a slow worker: each read answers after 1.5 s, so the search is still going when the box is drawn
    await page.route('**/read-worker.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body:
      "self.importScripts('reader.js'); self.onmessage = function (e) { var m = e.data; setTimeout(function () { self.postMessage({ id: m.id, r: self.BLDTempReader.readThermoGray(m.gray, m.W, m.H) }); }, 1500); };" }));
    const { area, box } = await open(page, guard);
    const pic = await roomPicture(0.4, 0.55, 0.3);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'room.bmp', mimeType: 'image/bmp', buffer: pic.buf });
    const msg = box.locator('[data-rread-msg]');
    await expect(msg).toContainText('Reading the photo');
    await msg.getByRole('button', { name: 'Select the display' }).click();
    await drawBox(page, box, pic.box);
    await box.getByRole('button', { name: 'Read', exact: true }).click();
    await expect(msg).toContainText('Photo read min 14.2, max 21.4. Check them against the photo.', { timeout: 30000 });
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('14.2');
    await page.waitForTimeout(4000);   // the search's later answers come and go
    await expect(msg).toContainText('Photo read min 14.2, max 21.4. Check them against the photo.');
    await expect(msg.getByRole('button', { name: 'Save' })).toHaveCount(1);
  });
});
