// A proof photo added to a reading saved EARLIER (read from the records, not typed on this page): the file is sent, then
// joined straight to that reading's id. One link only: a link already in the records, or the save script's DUPLICATE
// ("That link is already there"), counts as done, and the line says Photo saved, never "Photo waiting to send" for ever.
// Invented rooms, readings and files; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };
const DAY = '2026-11-11';

async function open(page, guard, link) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'link_add' && link === 'duplicate') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'That link is already there.' }) });
      return;
    }
    if (b.action === 'link_add' && link === 'down') { await route.abort('failed'); return; }
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-new';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: DAY + 'T13:00:00Z' } }) });
  });
  const area = await page.evaluate(([r, day]) => {
    T['BLD-breeding_rule.csv'] = r;
    go('round', false);
    const a = document.querySelector('.tmin[data-slot="am"]').getAttribute('data-area');
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).filter((x) => x.area_id !== a).concat([
      { id: 'rdg-am1', area_id: a, min_c: '11.2', max_c: '12.5', period_start: isoAt(day, '00'), taken_at: day + 'T07:30:00Z' },
      { id: 'rdg-pm1', area_id: a, min_c: '12.1', max_c: '12.5', period_start: isoAt(day, '12'), taken_at: day + 'T15:30:00Z' }]);
    showTables();
    return a;
  }, [[RULE], DAY]);
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round', false); }, [RULE]);
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  await unfold(page.locator('.tmin[data-slot="am"]').first());
  await expect(page.locator('.tmin[data-slot="am"]').first()).toBeVisible();
  return { sent, area };
}
async function addPhoto(page, area, slot) {
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="${slot}"]`);
  await ctl.getByRole('button', { name: 'Add photo' }).click();
  await page.locator(`[data-round-read^="${area}|${slot}"] input[data-rread="choose"]`).setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  return ctl;
}

for (const slot of ['am', 'pm']) {
  test(`${slot}: a photo added after the reading was saved is sent, then linked straight to that reading; the line says Photo saved @live`, async ({ page, guard }) => {
    const { sent, area } = await open(page, guard, 'ok');
    const ctl = await addPhoto(page, area, slot);
    await expect(ctl).toContainText('✓ Photo saved');
    expect(sent.map((b) => b.table || b.action)).toEqual(['file_add', 'link_add']);   // no new reading: the saved one is used
    expect(sent[1].fields).toMatchObject({ from_table: 'area_reading', from_id: 'rdg-' + slot + '1', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: DAY });
    expect(await page.evaluate(() => PQ.length)).toBe(0);
  });
}

test('the save script says the link is already there (DUPLICATE): the photo counts as linked, nothing waits @regression', async ({ page, guard }) => {
  const { sent, area } = await open(page, guard, 'duplicate');
  const ctl = await addPhoto(page, area, 'pm');
  await expect(ctl).toContainText('\u2713 Photo saved');
  await expect(ctl).not.toContainText('waiting');
  expect(await page.evaluate(() => PQ.length)).toBe(0);
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(1);
});

test('a link already in the records (written by hand) is not sent again: the waiting photo clears with no second link @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  const { sent, area } = await open(page, guard, 'down');   // the file lands, the link does not
  const ctl = await addPhoto(page, area, 'pm');
  await expect(ctl).toContainText('Photo waiting to send');
  await page.evaluate((day) => { (T['BLD-links.csv'] = T['BLD-links.csv'] || []).push({ id: 'lnk-hand', from_table: 'area_reading', from_id: 'rdg-pm1', role: 'evidence', to_table: 'files', to_id: 'fil-1', from_date: day }); }, DAY);
  const before = sent.filter((b) => b.action === 'link_add').length;
  await page.evaluate(() => pqRun());
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  await expect(ctl).toContainText('✓ Photo saved');
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(before);   // nothing more sent
});
