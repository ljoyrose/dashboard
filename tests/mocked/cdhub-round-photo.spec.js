// The Round in CD Hub: after a temperature reading or an Empty mark is saved, a photo may be added as evidence.
// The reading is saved first; the photo is optional. Switch: rule row job.temps_keep_photo = yes (no row = no offer).
// Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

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
    await expect(page.locator(`[data-round-photo^="${area}|am"]`)).toHaveCount(0);   // linked: the offer goes; the line has the photo's words (17 Dec 2026)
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
// A drawn screen placed off to one side of a larger picture, as a phone photo often is (2 Dec 2026, room H6).
async function offCentrePicture(cx, cy, frac) {
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = common({ max: '21.4', min: '14.2', now: '18.6', seed: 7 });
  const PW = 1600, PH = 1200, w = Math.round(PW * frac), h = Math.round(w * s.H / s.W), x0 = Math.round(cx * PW - w / 2), y0 = Math.round(cy * PH - h / 2);
  const g = new Float32Array(PW * PH).fill(120);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y0 + y) * PW + x0 + x] = s.g[Math.floor(y * s.H / h) * s.W + Math.floor(x * s.W / w)];
  return bmp(g, PW, PH);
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
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
    await expect(page.getByRole('button', { name: 'Keep photo' })).toHaveCount(0);   // no Keep tap: always kept
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[0].fields).toMatchObject({ area_id: area, min_c: '11.3', max_c: '13.2' });
    expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-11' });
    expect(sent[1].fields.data_base64.length).toBeGreaterThan(1000);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
  });

  // HOW IT WAS READ:
  // the same rule as the staff page. Choose photo = 'photo'; Take photo = 'camera' with camera_value_changed; nothing read = typed.
  const readAndSave = async (page, sent, input, edit) => {
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator(`input[data-rread="${input}"]`).setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('11.3');
    if (edit) await page.locator(`.tmin[data-area="${area}"][data-slot="am"]`).fill(edit);
    await box.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
    return sent.filter((b) => b.table === 'area_reading')[0].fields;
  };
  test('a reading read from a chosen photo is saved as read_method photo @regression', async ({ page, guard }) => {
    const f = await readAndSave(page, await open(page, guard, [RULE]), 'choose');
    expect(f.read_method).toBe('photo');
    expect(f.camera_value_changed).toBeUndefined();
  });
  test('a reading read with Take photo and then changed is saved as camera, changed true; unchanged as changed false @regression', async ({ page, guard }) => {
    const f = await readAndSave(page, await open(page, guard, [RULE]), 'take', '11.0');
    expect(f).toMatchObject({ read_method: 'camera', camera_value_changed: 'true', min_c: '11.0' });
  });
  test('a reading read with Take photo and saved unchanged is camera, changed false', async ({ page, guard }) => {
    const f = await readAndSave(page, await open(page, guard, [RULE]), 'take');
    expect(f).toMatchObject({ read_method: 'camera', camera_value_changed: 'false' });
  });

  test('a later photo that cannot be read leaves no earlier read_method: the typed reading is saved as typed @regression', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    const mn = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), mx = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await box.locator('input[data-rread="take"]').setInputFiles({ name: 'thermo.bmp', mimeType: 'image/bmp', buffer: await thermoPicture() });
    await expect(mn).toHaveValue('11.3');
    await mn.fill(''); await mx.fill('');
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(box.locator('[data-rread-msg]')).toContainText('Couldn\u2019t read the numbers.');
    await mn.fill('11.0'); await mn.blur(); await mx.fill('13.0'); await mx.blur();
    await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
    const f = sent.filter((b) => b.table === 'area_reading')[0].fields;
    expect(f.read_method).toBeUndefined();
    expect(f.camera_value_changed).toBeUndefined();
  });

  test('a display held off to one side of the photo is still read (off-centre windows) @regression', async ({ page, guard }) => {
    test.setTimeout(60_000);
    await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'offcentre.bmp', mimeType: 'image/bmp', buffer: await offCentrePicture(0.32, 0.34, 0.5) });
    await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 14.2, max 21.4.', { timeout: 30000 });
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('14.2');
    await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('21.4');
  });

  // The owner 2 Dec 2026 (room H6): the reader failed, the screen filled with its log, and the photo was lost when she typed
  // the numbers. Now: one plain line, the log in a closed fold, and the photo kept and linked when the typed reading saves.
  test('a photo that cannot be read is kept and linked automatically when the typed reading saves; one plain line, the log closed @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const msg = box.locator('[data-rread-msg]');
    await expect(msg).toContainText('Couldn\u2019t read the numbers. Type min and max below; your photo is kept.');
    await expect(msg).not.toContainText('could not be read');
    const why = box.locator('[data-rread-why]');
    await expect(why.locator('summary')).toHaveText('Details for support');
    await expect(why).not.toHaveAttribute('open', '');   // never open by default
    await expect(why.locator('p')).toBeHidden();
    expect(await why.locator('p').textContent()).toMatch(/photo 1x1 .*tilts: none read/);   // still there for support
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('Photo waiting to send');
    expect(sent).toHaveLength(0);   // nothing sent before the reading
    await typeReading(page);
    await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);   // no extra tap
    expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-11' });
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
    await expect(page.locator('[data-round-photo] [data-ev-photo]')).toHaveCount(0);   // no second offer
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  });

  test('a photo that cannot be read survives a reload before the numbers are typed, then goes with the reading @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    await page.locator(`[data-round-read^="${area}|am"] input[data-rread="choose"]`).setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl).toContainText('Photo waiting to send');
    await page.reload();   // she left the page before typing the numbers
    // Wait for the live read to finish first (after a reload the hub draws its device copy, then reads live and replaces the
    // tables, so a setting put in before that is wiped and the page redrawn). Then set the round up once
    // and give the kept photo the same 15 s to come back. (Redrawing every second restarted the photo's restore, so a slow
    // machine never saw it: flaky on CI.)
    await page.waitForFunction(() => LOAD && LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && READING === 0);
    await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round'); }, [RULE]);
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    await expect(ctl).toContainText('Photo waiting to send', { timeout: 15000 });
    expect(await page.evaluate(() => PQ.length)).toBe(1);
    expect(sent).toHaveLength(0);
    await typeReading(page);
    await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
  });

  test('a photo that cannot be read gives at most two plain tips from what the reader saw', async ({ page }) => {
    await page.goto('cdhub/');
    const tips = await page.evaluate(() => [roundReadTips('crop 0,0,1,1: L0: MAX number runs off the box: move back a little | L1: number runs off the box || crop 0.1: digits too small: move closer'),
      roundReadTips('too dark or too flat | too dark or too flat | decimal point not seen | no digits seen'), roundReadTips('')]);
    expect(tips[0]).toEqual(['Hold the phone a little further back.', 'Fill the frame with the thermometer\u2019s display.']);
    expect(tips[1]).toHaveLength(2);
    expect(tips[1][0]).toBe('Use more light, and avoid glare on the screen.');
    expect(tips[2]).toEqual([]);
  });

  // 1 Dec 2026, from the owner's phone: Photo open on the line, min and max typed and saved, then a picture chosen to keep as
  // proof. The reader ran, said "could not be read", and the keep-photo offer sat beside it: two photo blocks for one slot.
  test('Photo open, then the reading typed and saved: one photo block, the keep offer; nothing says could not be read @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    await expect(page.locator(`[data-round-read^="${area}|am"]`)).toHaveCount(1);
    await typeReading(page);
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await expect(offer).toContainText('Add photo');
    await expect(page.locator('[data-round-photo], [data-round-read]')).toHaveCount(1);   // the reader box made way
    await offer.locator('input[type=file]').first().setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
    await expect(page.locator('body')).not.toContainText('could not be read');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
  });

  test('min and max typed, then a picture chosen in the Photo box: kept as proof, the reader never runs @regression', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    await page.evaluate(() => go('round', false));
    const btn = page.locator('.rphoto[data-slot="am"]').first();
    const area = await btn.getAttribute('data-area');
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await min.fill('18.8'); await min.blur();
    await max.fill('21.8');   // typed, not yet saved
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl).toContainText('Photo waiting to send');   // stored on the phone, waiting for the reading
    await expect(page.locator('body')).not.toContainText('could not be read');
    await max.blur();
    await expect(ctl).toContainText('\u2713 Photo saved');   // sent and linked by itself once the reading saved: no second tap
    await expect(page.locator('[data-round-photo], [data-round-read]')).toHaveCount(0);
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
    expect(sent[0].fields).toMatchObject({ area_id: area, min_c: '18.8', max_c: '21.8' });
  });

  test('a reading saved earlier keeps a Photo button: the picture is kept as proof with that reading, never read @regression', async ({ page, guard }) => {
    const sent = await open(page, guard, [RULE]);
    const area = await typeReading(page);
    await page.evaluate(() => go('round', false));   // drawn again later: the keep offer from the save is gone
    await expect(page.locator('[data-round-photo]')).toHaveCount(0);
    await page.locator(`.rphoto[data-area="${area}"][data-slot="am"]`).click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await expect(box).toHaveAttribute('data-proof', '');
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
    await expect(page.locator('body')).not.toContainText('could not be read');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
  });

  // 1 Dec 2026, the owner on H3: "Saving… (can take up to a minute)" replaced the line's message and the Photo button with it,
  // and a saved line had no way to add proof. The photo control now sits beside the message.
  test('a saved line says Add photo, and Photo kept once an evidence photo is linked to the reading @regression @live', async ({ page, guard }) => {
    await open(page, guard, [RULE]);
    const area = await typeReading(page);
    await page.evaluate(() => go('round', false));
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl.getByRole('button', { name: 'Add photo' })).toBeVisible();
    await page.evaluate(() => { (T['BLD-links.csv'] = T['BLD-links.csv'] || []).push({ id: 'lnk-9', from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_table: 'files', to_id: 'fil-9', from_date: '2026-11-11' }); go('round', false); });
    await expect(ctl).toContainText('\u2713 Photo saved');
    await expect(ctl.locator('.rphoto')).toHaveCount(0);
  });

  test('a reading that waits in the outbox keeps its Photo button; the photo is kept with it when the save is confirmed later @regression @live', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    const sent = await open(page, guard, [RULE]);
    let reachable = false;
    await page.route(SINK, (route) => (reachable ? route.fallback() : route.abort('failed')));   // the phone has no signal
    await page.evaluate(() => go('round', false));
    const min = page.locator('.tmin[data-slot="am"]').first();
    const area = await min.getAttribute('data-area');
    await min.fill('18.8'); await min.blur();
    const max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await max.fill('21.8'); await max.blur();
    await expect(page.locator('#hub-outbox [data-outbox-waiting="1"]')).toBeVisible();   // kept on the phone, not confirmed
    const btn = page.locator(`.tphoto[data-area="${area}"][data-slot="am"] .rphoto`);
    await expect(btn).toBeVisible();   // the message changed; the Photo button did not go with it
    await btn.click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl).toContainText('Photo waiting to send');
    reachable = true;
    await page.evaluate(() => hubFlush());   // what the page does by itself every minute
    await expect(ctl).toContainText('\u2713 Photo saved');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
  });

  // The owner 1 Dec 2026: "Saving is more important with photo." A proof photo is stored on the phone (IndexedDB) before it is
  // sent, so closing the app or reloading never loses it; it is sent and linked when the signal returns.
  test('a proof photo with no signal survives a reload: the line says Photo waiting to send, and it is sent and linked later @regression @live', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    const sent = await open(page, guard, [RULE]);
    const area = await typeReading(page);   // the reading saved (ar-1)
    let reachable = false;
    await page.route(SINK, (route) => (reachable ? route.fallback() : route.abort('failed')));
    await page.evaluate(() => go('round', false));
    await page.locator(`.tphoto[data-area="${area}"][data-slot="am"] .rphoto`).click();
    await page.locator(`[data-round-read^="${area}|am"] input[data-rread="choose"]`).setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl).toContainText('Photo waiting to send');
    await page.reload();   // the app closed and opened again
    // opened with the saved sign-in: wait for the live read to finish (it replaces the device copy's tables and would wipe
    // the photo setting put in before it), then set the Round up once and give the kept photo the same 15 s
    await page.waitForFunction(() => LOAD && LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && READING === 0);
    await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round'); }, [RULE]);
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    await expect(ctl).toContainText('Photo waiting to send', { timeout: 15000 });
    expect(await page.evaluate(() => PQ.length)).toBe(1);
    reachable = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));   // the signal is back
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[1].fields.data_base64.length).toBeGreaterThan(100);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
    expect(await page.evaluate(() => pqTx('readonly', (st) => st.count()))).toBe(0);   // nothing left on the phone
  });

  test('on a phone the section chip row scrolls away: only the top bar stays over the card @regression', async ({ page, guard }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, guard, [RULE]);
    expect(await page.locator('.hchips').first().evaluate((e) => getComputedStyle(e).position)).toBe('static');
    await page.setViewportSize({ width: 1200, height: 800 });
    expect(await page.locator('.hchips').first().evaluate((e) => getComputedStyle(e).position)).toBe('sticky');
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
