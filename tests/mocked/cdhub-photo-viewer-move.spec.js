// PHOTO ON THE WRONG READING (the owner 20 Dec 2026: "Need to be able to remove image when placed on wrong place"): the
// photo viewer removes a photo from any day's reading (the link ends the day before it started, so it was never in force;
// the file stays) and moves it to another reading of the same room, the same day's other slot or a day either side. The
// move adds the new link first and ends the old one after, so the photo is never on no reading. Statuses only from the save
// script. Invented room, readings and files; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });

async function open(page, guard, opts = {}) {
  for (const d of ['DRIVEx', 'DRIVEy']) guard.world.file(d, d + '.png', '', { mimeType: 'image/png' });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'link_end' && opts.failEnd && sent.filter((x) => x.action === 'link_end').length <= opts.failEnd) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK', message: 'No answer from the save script.' }) });
    }
    const id = b.action === 'link_add' ? 'lnk-new-' + sent.length : 'x-' + sent.length;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id } }) });
  });
  const room = await page.evaluate(() => {
    const r = (CD.allAreas || [])[0];
    T['BLD-area_reading.csv'] = [
      { id: 'ar-am', area_id: r.id, period_start: '2026-12-02 00:00', min_c: '11.2', max_c: '12.5' },
      { id: 'ar-pm', area_id: r.id, period_start: '2026-12-02 12:00', min_c: '11.9', max_c: '12.3' },
      { id: 'ar-next', area_id: r.id, period_start: '2026-12-03 00:00', min_c: '11.0', max_c: '12.0' },
      { id: 'ar-old', area_id: r.id, period_start: '2026-12-03 12:00', min_c: '9.0', max_c: '9.5' },
      { id: 'ar-fix', area_id: r.id, period_start: '2026-12-03 12:00', min_c: '11.5', max_c: '12.1', corrects_id: 'ar-old' },
      { id: 'ar-far', area_id: r.id, period_start: '2026-12-09 00:00', min_c: '11.1', max_c: '12.2' },
      { id: 'ar-room2', area_id: (CD.allAreas || [])[1].id, period_start: '2026-12-02 12:00', min_c: '12.0', max_c: '12.6' }];
    T['BLD-files.csv'] = [{ id: 'fil-x', drive_file_id: 'DRIVEx', kind: 'photo' }, { id: 'fil-y', drive_file_id: 'DRIVEy', kind: 'photo' }];
    T['BLD-links.csv'] = [
      { id: 'lnk-pm', from_table: 'area_reading', from_id: 'ar-pm', role: 'evidence', to_table: 'files', to_id: 'fil-x', from_date: '2026-12-02' },
      { id: 'lnk-old', from_table: 'area_reading', from_id: 'ar-old', role: 'evidence', to_table: 'files', to_id: 'fil-y', from_date: '2026-12-03' }];
    return r;
  });
  await page.evaluate(() => BLDLazy.load(['photo-evidence.js']));
  return { sent, room };
}
const viewer = (page) => page.getByRole('dialog', { name: 'Photo kept with the reading' });

test('Remove works on a photo kept weeks ago: the link ends the day before it started and the file is kept @regression', async ({ page, guard }) => {
  const { sent, room } = await open(page, guard);
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-pm', '2026-12-02', a, 'pm', ''), room.id);
  await viewer(page).getByRole('button', { name: 'Remove photo' }).click();
  await expect(viewer(page).locator('[data-pe-msg]')).toContainText('Photo removed from the reading.');
  expect(sent.filter((b) => b.action === 'link_end').map((b) => b.fields)).toEqual([expect.objectContaining({ id: 'lnk-pm', to_date: '2026-12-01' })]);
  expect(sent.some((b) => /file_(end|delete|trash)/.test(b.action || ''))).toBe(false);   // the file stays
});

test('Move lists only this room\'s readings that exist, the same day and a day either side, never a replaced one @regression', async ({ page, guard }) => {
  const { room } = await open(page, guard);
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-pm', '2026-12-02', a, 'pm', ''), room.id);
  await viewer(page).getByRole('button', { name: 'Move to…' }).click();
  const ids = await viewer(page).locator('[data-pe-target] option').evaluateAll((os) => os.map((o) => o.value));
  expect(ids).toEqual(['ar-am', 'ar-next', 'ar-fix', '']);   // not itself, not the replaced ar-old, not 9 Dec; then Another room or day…
});

test('Move adds the new link first, then ends the old one, and Undo moves it back @regression', async ({ page, guard }) => {
  const { sent, room } = await open(page, guard);
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-pm', '2026-12-02', a, 'pm', ''), room.id);
  const ov = viewer(page);
  await ov.getByRole('button', { name: 'Move to…' }).click();
  await ov.locator('[data-pe-target]').selectOption('ar-am');
  await ov.getByRole('button', { name: 'Move here' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('Moved to ');
  await expect(ov.locator('[data-pe-msg]')).toContainText(/ · (am|pm) · /);   // photo labels say am/pm (owner rule)
  expect(sent.map((b) => b.action)).toEqual(['link_add', 'link_end']);
  expect(sent[0].fields).toMatchObject({ from_id: 'ar-am', role: 'evidence', to_id: 'fil-x', from_date: '2026-12-02' });
  expect(sent[1].fields).toMatchObject({ id: 'lnk-pm', to_date: '2026-12-01' });
  await ov.getByRole('button', { name: 'Undo' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('\u2713 Back on ');
  expect(sent.slice(2).map((b) => b.action)).toEqual(['link_add', 'link_end']);
  expect(sent[2].fields).toMatchObject({ from_id: 'ar-pm', to_id: 'fil-x' });
});

test('a move whose second step fails says the photo is on both readings and finishes on a second try @regression', async ({ page, guard }) => {
  const { sent, room } = await open(page, guard, { failEnd: 1 });
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-pm', '2026-12-02', a, 'pm', ''), room.id);
  const ov = viewer(page);
  await ov.getByRole('button', { name: 'Move to…' }).click();
  await ov.locator('[data-pe-target]').selectOption('ar-am');
  await ov.getByRole('button', { name: 'Move here' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('Not finished: photo on both readings.');
  await ov.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('\u2713 Moved.');
  expect(sent.map((b) => b.action)).toEqual(['link_add', 'link_end', 'link_end']);   // only the end is tried again
});

test('a photo still linked to a replaced reading opens from its correction, with Remove and Move @regression', async ({ page, guard }) => {
  const { room } = await open(page, guard);
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-fix', '2026-12-03', a, 'pm', ''), room.id);
  await expect(viewer(page).getByRole('button', { name: 'Remove photo' })).toBeVisible();
  await expect(viewer(page).getByRole('button', { name: 'Move to…' })).toBeVisible();
});

// A photo filed on the wrong room: "Another room or day…" picks a room and day and lists that room's readings there.
test('Move to another room\'s reading through Another room or day, and Undo brings it back @regression', async ({ page, guard }) => {
  const { sent, room } = await open(page, guard);
  const room2 = await page.evaluate(() => (CD.allAreas || [])[1]);
  await page.evaluate((a) => BLDPhotoEvidence.open('ar-pm', '2026-12-02', a, 'pm', ''), room.id);
  const ov = viewer(page);
  await ov.getByRole('button', { name: 'Move to…' }).click();
  await ov.locator('[data-pe-target]').selectOption('');
  await ov.locator('[data-pe-room]').selectOption(room2.id);
  await ov.locator('[data-pe-day]').fill('2026-12-05');
  await ov.getByRole('button', { name: 'Show readings' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('No reading for ' + (room2.cabin || room2.code) + ' on ');
  await expect(ov.locator('[data-pe-msg]')).toContainText('Nothing changed.');
  expect(sent).toEqual([]);
  await ov.locator('[data-pe-day]').fill('2026-12-02');
  await ov.getByRole('button', { name: 'Show readings' }).click();
  await expect(ov.locator('[data-pe-target]')).toHaveValue('ar-room2');
  await ov.getByRole('button', { name: 'Move here' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('Moved to ' + (room2.cabin || room2.code));
  expect(sent[0].fields).toMatchObject({ from_id: 'ar-room2', to_id: 'fil-x' });
  await ov.getByRole('button', { name: 'Undo' }).click();
  await expect(ov.locator('[data-pe-msg]')).toContainText('\u2713 Back on ');
  expect(sent[2].fields).toMatchObject({ from_id: 'ar-pm', to_id: 'fil-x' });
});
