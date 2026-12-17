// A ROUND PHOTO NEVER WAITS OR VANISHES SILENTLY (17 Dec 2026, the owner: two Round photos taken; one said only "Photo
// waiting to send", and a proof photo for a saved reading in a two-thermometer room left no line and never landed). Each
// photo line now says why it waits (its reading not saved yet, or no answer from the save script), and a picture that
// could not be opened says so on its line instead of vanishing. Invented rooms and thermometers; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const NOT_A_PICTURE = Buffer.from('this is not a picture at all');
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

// answer: 'ok' saves everything; 'no-file' gives file_add no answer (the request is cut before the script)
async function open(page, guard, answer) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (answer.mode === 'no-file' && b.action === 'file_add') return route.abort('failed');
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-' + sent.length;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate(([r, a]) => {
    T['BLD-breeding_rule.csv'] = r;
    T['BLD-thermometer.csv'] = [{ id: 'thm-a', name: 'A', area_id: a }, { id: 'thm-b', name: 'B', area_id: a }];
    go('round', false);
  }, [[RULE], area]);
  return { sent, area };
}
const line = (page, area, slot, th) => page.locator(`.tphoto[data-area="${area}"][data-slot="${slot}"][data-th="${th}"]`);
async function typeReading(page, area, th) {
  const mn = page.locator(`.tmin[data-area="${area}"][data-slot="am"][data-th="${th}"]`), mx = page.locator(`.tmax[data-area="${area}"][data-slot="am"][data-th="${th}"]`);
  await mn.fill('11.2'); await mn.blur(); await mx.fill('21.5'); await mx.blur();
}
async function choose(page, area, th, file) {
  await page.locator(`.rphoto[data-area="${area}"][data-slot="am"][data-th="${th}"]`).click();
  await page.locator(`[data-round-read="${area}|am|${th}"] input[data-rread="choose"]`).setInputFiles(file);
}
const png = { name: 'thermometer.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') };

test.describe('CD Hub Round: a photo never waits or vanishes silently', () => {
  test('a photo taken before its reading says it goes once this reading is saved @regression', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, { mode: 'ok' });
    await choose(page, area, 'thm-a', png);   // the reader cannot read a 1-pixel picture: kept, waiting for the reading
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo waiting to send: it goes once this reading is saved');
    expect(sent).toHaveLength(0);
  });

  test('a proof picture that cannot be opened says Photo not kept on its line, even after the round is drawn again @regression', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, { mode: 'ok' });
    await typeReading(page, area, 'thm-b');
    await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
    await page.evaluate(() => go('round', false));   // the keep offer from the save is gone; the line keeps its Add photo
    await choose(page, area, 'thm-b', { name: 'broken.png', mimeType: 'image/png', buffer: NOT_A_PICTURE });
    await expect(line(page, area, 'am', 'thm-b')).toContainText('Photo not kept: the picture could not be opened.');
    await page.evaluate(() => go('round', false));
    await expect(line(page, area, 'am', 'thm-b')).toContainText('Photo not kept: the picture could not be opened.');
    await expect(line(page, area, 'am', 'thm-b').locator('.rphoto')).toHaveText('Add photo');   // try again from the same line
    expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);
    // a good picture then goes at once and the warning goes
    await choose(page, area, 'thm-b', png);
    await expect(line(page, area, 'am', 'thm-b')).toContainText('\u2713 Photo kept');
    await expect(line(page, area, 'am', 'thm-b')).not.toContainText('not kept');
  });

  test('a photo send with no answer from the save script says so and is tried again @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/);   // the request is cut on purpose
    const { sent, area } = await open(page, guard, { mode: 'no-file' });
    await typeReading(page, area, 'thm-b');
    await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
    await page.evaluate(() => go('round', false));
    await choose(page, area, 'thm-b', png);
    await expect(line(page, area, 'am', 'thm-b')).toContainText('Photo waiting to send: no answer from the save script yet; tried again each minute');
    expect(await page.evaluate(() => PQ.length)).toBe(1);   // kept on this device
  });

  test('a picture that cannot be opened, then one that reads, drops the Photo not kept line @regression', async ({ page, guard }) => {
    const { area } = await open(page, guard, { mode: 'ok' });
    await choose(page, area, 'thm-a', { name: 'broken.png', mimeType: 'image/png', buffer: NOT_A_PICTURE });
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo not kept: the picture could not be opened.');
    await page.evaluate(() => { window.BLDTempEvidence.readFile = (f, R, cb) => cb({ photo: 'AAAA', read: { min: '11.0', max: '20.0' } }); });
    await page.locator(`[data-round-read="${area}|am|thm-a"] input[data-rread="choose"]`).setInputFiles(png);
    await expect(line(page, area, 'am', 'thm-a')).not.toContainText('not kept');
  });

  test('a photo reader that cannot load says so, not that the picture could not be opened @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED|reader\.js|evidence\.js|Failed to load/);
    const { area } = await open(page, guard, { mode: 'ok' });
    await page.route(/staff\/modules\/temperature\/(reader|evidence)\.js/, (r) => r.abort('failed'));
    await choose(page, area, 'thm-a', png);
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo not kept: the photo reader could not load.');
  });

  test('a photo waiting for a reading kept on this device still says it goes once the reading is saved, and a send failure keeps the keep this page open note @regression', async ({ page, guard }) => {
    const { area } = await open(page, guard, { mode: 'ok' });
    await choose(page, area, 'thm-a', png);
    await expect(line(page, area, 'am', 'thm-a')).toContainText('it goes once this reading is saved');
    await page.evaluate(([a]) => {   // the reading is kept on this device: it has a time but no saved id yet; the photo store failed too
      const k = roundKey('2026-11-11', a); ROUND[k] = ROUND[k] || { areaId: a, date: '2026-11-11', access: '' };
      ROUND[k]['t_am@thm-a'] = { min: '11.2', max: '21.5', at: '2026-11-11T09:00:00Z', id: '' };
      roundPhotoCtlRedraw(a, 'am', 'thm-a', '2026-11-11');
    }, [area]);
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo waiting to send: it goes once this reading is saved');
    await page.evaluate(([a]) => { PQ[0].mem = true; PQ[0].err = 'no answer'; roundPhotoCtlRedraw(a, 'am', 'thm-a', '2026-11-11'); }, [area]);
    await expect(line(page, area, 'am', 'thm-a')).toContainText('no answer (keep this page open');
  });

  test('two thermometers in one room: a failed read waits on A, B is typed and its proof photo goes at once and links to B @live', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, { mode: 'ok' });
    await choose(page, area, 'thm-a', png);   // A am: not read, waits for its reading
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo waiting to send');
    await typeReading(page, area, 'thm-b');
    await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
    expect(sent[0].fields).toMatchObject({ thermometer_id: 'thm-b' });
    const offer = page.locator(`[data-round-photo="${area}|am|thm-b"] [data-ev-photo]`);
    await offer.locator('input[type=file]').setInputFiles(png);
    await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
    await expect(line(page, area, 'am', 'thm-a')).toContainText('Photo waiting to send');   // A still waits, not B's photo
    expect(await page.evaluate(() => PQ.map((j) => j.th))).toEqual(['thm-a']);
  });

  test('a photo kept by an older page (no reason fields) still sends once its reading is saved @live', async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, { mode: 'ok' });
    await page.evaluate((a) => {   // the job as an older build stored it
      PQ.push({ id: 'pqold0001', at: '2026-11-11T08:00:00Z', fromTable: 'area_reading', area: a, slot: 'am', th: 'thm-b', date: '2026-11-11', fromId: '', fileId: '', err: '',
        file: { kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'reading.jpg', taken_on: '2026-11-11', source: 'Round reading' } });
    }, area);
    await typeReading(page, area, 'thm-b');
    await page.evaluate(() => pqRun());
    await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    expect(sent[1].request_id).toBe('pqold0001-f');
  });
});
