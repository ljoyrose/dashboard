// End to end on the Round (the owner 17 Dec 2026, priority 1): a reading is saved, its photo is sent and linked, and the
// card then shows the saved numbers and "✓ Photo kept", which opens to the photo itself, also after a fresh read.
// Two paths: the photo is read (min and max filled from it, then Save), and the photo is not read (typed instead).
// A room with two thermometers keeps each photo on its own thermometer. Invented rooms, thermometers and files;
// pretend save script; drawn thermometer screens only, never a real photo.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

function bmp(g, W, H) {
  const row = Math.ceil(W * 3 / 4) * 4, buf = Buffer.alloc(54 + row * H);
  buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(W, 18); buf.writeInt32LE(H, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g[(H - 1 - y) * W + x], o = 54 + y * row + x * 3; buf[o] = v; buf[o + 1] = v; buf[o + 2] = v; }
  return buf;
}
async function screen() {   // a drawn screen (synth.mjs), never a real photo
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = common({ max: '13.2', min: '11.3', now: '12.4', seed: 5 });
  return bmp(s.g, s.W, s.H);
}

/** The Round on 11 Nov 2026 with the keep-photo rule on; every save answered with numbered ids. Optional thermometers. */
async function open(page, guard, thermos) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  let n = 0;
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b); n++;
    const id = b.action === 'file_add' ? 'fil-' + n : b.action === 'link_add' ? 'lnk-' + n : 'ar-' + n;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate(([r, a, th]) => {
    T['BLD-breeding_rule.csv'] = r;
    if (th) T['BLD-thermometer.csv'] = th.map((x) => Object.assign({ area_id: a }, x));
    go('round', false);
  }, [[RULE], area, thermos || null]);
  return { sent, area };
}
/** A fresh read of the records: the file row the save script made is now in BLD-files, and the card is drawn again. */
async function freshRead(page, fileId) {
  await page.evaluate((id) => {
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat([{ id, kind: 'photo', drive_file_id: 'pretend-drive-' + id, mime: 'image/jpeg', name: 'reading.jpg' }]);
    go('round', false);
  }, fileId);
}
const kinds = (sent) => sent.map((b) => b.table || b.action);

test.describe('CD Hub Round: reading, photo and evidence, end to end', () => {
  test('read from the photo, Save, then Keep photo: the card shows the numbers saved and Photo kept, which opens to the photo after a fresh read @regression @live', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard);
    await page.locator(`.rphoto[data-area="${area}"][data-slot="am"]`).click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'screen.bmp', mimeType: 'image/bmp', buffer: await screen() });
    await expect(box.locator('[data-rread-msg]')).toContainText('Photo read min 11.3, max 13.2.');
    await box.getByRole('button', { name: 'Save' }).click();
    const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
    await offer.getByRole('button', { name: 'Keep photo' }).click();
    await expect(offer).toContainText('Photo kept with the reading');
    expect(kinds(sent)).toEqual(['area_reading', 'file_add', 'link_add']);
    const fileId = sent[2].fields.to_id;
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_table: 'files' });
    await freshRead(page, fileId);
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('11.3');   // the saved numbers stay on the card
    await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('13.2');
    await expect(page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`)).toContainText('saved');
    const kept = page.locator(`.tphoto[data-area="${area}"][data-slot="am"] [data-photo-kept]`);
    await expect(kept).toHaveText('\u2713 Photo kept');
    await kept.locator('summary').click();
    await expect(kept.locator('img')).toHaveAttribute('data-gal-id', 'pretend-drive-' + fileId);   // the photo itself, loaded on opening
  });

  test('not read: type min and max, the reading saves, the photo follows by itself, and Photo kept opens to it @regression', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard);
    await page.locator(`.rphoto[data-area="${area}"][data-slot="am"]`).click();
    const box = page.locator(`[data-round-read^="${area}|am"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(box.locator('[data-rread-msg]')).toContainText('Type the morning min and max above');
    const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await min.fill('11.3'); await min.blur(); await max.fill('13.2'); await max.blur();   // the one step: type, and it saves
    await expect.poll(() => kinds(sent)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_id: 'ar-1', role: 'evidence', to_id: sent[2].fields.to_id });
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"] [data-photo-kept]`)).toContainText('\u2713 Photo kept');   // at once
    await freshRead(page, sent[2].fields.to_id);
    const kept = page.locator(`.tphoto[data-area="${area}"][data-slot="am"] [data-photo-kept]`);
    await kept.locator('summary').click();
    await expect(kept.locator('img')).toHaveAttribute('data-gal-id', 'pretend-drive-' + sent[2].fields.to_id);
  });

  test('a room with two thermometers: a photo on the second thermometer is linked to its own reading, and the first stays as it was @regression', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, [{ id: 'th-pa', name: 'Pretend A' }, { id: 'th-pb', name: 'Pretend B' }]);
    const btnB = page.locator(`.rphoto[data-area="${area}"][data-slot="am"][data-th="th-pb"]`);
    await expect(btnB).toHaveCount(1);
    await btnB.click();
    const box = page.locator(`[data-round-read="${area}|am|th-pb"]`);
    await box.locator('input[data-rread="choose"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"][data-th="th-pb"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"][data-th="th-pb"]`);
    await min.fill('12.1'); await min.blur(); await max.fill('14.6'); await max.blur();
    await expect.poll(() => kinds(sent)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[0].fields).toMatchObject({ area_id: area, thermometer_id: 'th-pb', min_c: '12.1', max_c: '14.6' });
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"][data-th="th-pb"] [data-photo-kept]`)).toContainText('\u2713 Photo kept');
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"][data-th="th-pa"]`)).toContainText('Photo');   // the other thermometer: still its own Photo button
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"][data-th="th-pa"] [data-photo-kept]`)).toHaveCount(0);
    await expect(page.locator('#hub-outbox [data-outbox-photos]')).toHaveCount(0);   // nothing left waiting
  });
});
