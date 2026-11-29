// The Round in CD Hub: after a temperature reading or an Empty mark is saved, a photo may be added as evidence.
// The reading is saved first; the photo is optional. Switch: rule row job.temps_keep_photo = yes (no row = no offer).
// Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

async function open(page, guard, rules) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; }, rules);
  return sent;
}
async function typeReading(page) {
  const min = page.locator('.tmin[data-slot="am"]').first();
  const area = await min.getAttribute('data-area');
  await min.fill('11.3'); await min.blur();
  const max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
  await max.fill('13.2'); await max.blur();
  return area;
}

test.describe('CD Hub Round: photo after a reading', () => {
  test('a saved reading offers a photo; a chosen photo is kept and linked to the reading @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    const area = await typeReading(page);
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await expect(offer).toContainText('Add photo');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading']);   // the reading is saved before any photo
    await offer.locator('input[type=file]').setInputFiles({ name: 'thermometer.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(offer).toContainText('Photo kept');
    const file = sent.find((b) => b.action === 'file_add'), link = sent.find((b) => b.action === 'link_add');
    expect(file.fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-11' });
    expect(link.fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
  });

  test('Skip leaves the saved reading and sends nothing more', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    const area = await typeReading(page);
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await offer.getByRole('button', { name: 'Skip' }).click();
    await expect(offer).toHaveCount(0);
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading']);
  });

  test('an Empty mark offers a photo too', async ({ page, guard }) => {
    await open(page, guard, [RULE]);
    const empty = page.locator('.rempty[data-slot="am"]').first();
    const area = await empty.getAttribute('data-area');
    await empty.click();
    await expect(page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`)).toContainText('Add photo');
  });

  test('with no job.temps_keep_photo row no photo is offered', async ({ page, guard }) => {
    const sent = await open(page, guard, []);
    const area = await typeReading(page);
    await expect.poll(() => sent.length).toBe(1);
    await expect(page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`)).toContainText(/saved/i);
    await expect(page.locator('[data-round-photo]')).toHaveCount(0);
  });
});

// The owner 29 Nov 2026: read a reading from a photo on the CD Hub Round too, and keep that photo with it.
function bmp(g, W, H) {
  const row = Math.ceil(W * 3 / 4) * 4, buf = Buffer.alloc(54 + row * H);
  buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g[(H - 1 - y) * W + x], o = 54 + y * row + x * 3; buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; }
  return buf;
}
async function thermoPicture() {   // a drawn screen (synth.mjs), never a real photo
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');   // the owner's layout: big value left, MAX/MIN small right
  const s = common({ max: '13.2', min: '11.3', now: '12.4', seed: 5 });
  return bmp(s.g, s.W, s.H);
}
test.describe('CD Hub Round: read and keep a photo', () => {
  test('Photo on a reading line: Choose photo reads min and max, Save sends the reading, the same photo is kept with it @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await expect(box.getByText('Take photo')).toBeVisible();
    await expect(box.locator('input[data-rread="take"]')).toHaveAttribute('capture', 'environment');
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
    await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2. Check them against the photo.');
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('11.3');
    await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('13.2');
    expect(sent).toHaveLength(0);   // nothing is sent until Save
    await box.getByRole('button', { name: 'Save' }).click();
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await expect(offer.getByRole('button', { name: 'Keep photo' })).toBeVisible();
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading']);   // kept only when Keep photo is tapped
    await offer.getByRole('button', { name: 'Keep photo' }).click();
    await expect(offer).toContainText('Photo kept with the reading');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[0].fields).toMatchObject({ area_id: area, min_c: '11.3', max_c: '13.2' });
    expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-11' });
    expect(sent[1].fields.data_base64.length).toBeGreaterThan(1000);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
  });

  test('a photo that cannot be read is kept with the reading typed by hand', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(box.locator('[data-rread-msg]')).toContainText('could not be read. Type min and max: after the save you can keep the photo as a spot check.');
    // which step failed is there for support (29 Nov 2026): picture size, each layout's result, and the tilts read
    await expect(box.locator('[data-rread-why] p')).toContainText(/photo 1x1 .*tilts: none read/);
    await typeReading(page);
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await offer.getByRole('button', { name: 'Keep photo' }).click();
    await expect(offer).toContainText('Photo kept with the reading');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  });

  test('with no job.temps_keep_photo row there is no Photo button on the Round', async ({ page, guard }) => {
    await open(page, guard, []);
    await page.evaluate(() => go('round', false));
    await expect(page.locator('.tmin[data-slot="am"]').first()).toBeVisible();
    await expect(page.locator('.rphoto')).toHaveCount(0);
  });
});

// 29 Nov 2026: a real photo of the owner's unit was not read. Its MAX and MIN show the whole degrees and point in medium
// digits and the tenths half height under the C sign, with tiny MAX / MIN words and a big current value on the left.
async function kennelPicture(max, min) {   // drawn to that description (synth.mjs kennel), never a real photo
  const { kennel } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = kennel({ max, min, now: '20.4', seed: 3 });
  return bmp(s.g, s.W, s.H);
}
test('Round half-tenths unit @regression @live: Choose photo of the unit with half-height tenths under C reads MAX 23.9 and MIN 17.5', async ({ page, guard }) => {
  await open(page, guard, [RULE]);
  await page.evaluate(() => go('round', false));
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await btn.click();
  const box = page.locator(`[data-round-read^="${area}|am"]`);
  await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await kennelPicture('23.9', '17.5') });
  await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 17.5, max 23.9. Check them against the photo.');
  await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('23.9');
  await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('17.5');
});
