// The Round never shows a number that was not saved (the owner 17 Dec 2026, room H5): "19" typed on the way to "19.3"
// was saved as 19.0, then the box showed 19.3 under "Saved". Now a whole number is not saved (1 decimal place, as the
// thermometer shows), and once a reading is saved its boxes show the saved numbers; a typed change is put back and the
// line says it was not used. Invented rooms; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'ar-' + sent.length, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  const at = (c) => page.locator(`.${c}[data-area="${area}"][data-slot="am"]`);
  await unfold(at('tmin'));
  return { sent, min: at('tmin'), max: at('tmax'), msg: at('tmsg') };
}

test('typing 19 then .3 saves 19.3, never 19.0: a whole number is not saved, it asks for 1 decimal place @regression @live', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('16.8'); await min.blur();
  await max.fill('19'); await max.blur();   // a pause mid-typing: the box loses focus at "19"
  await expect(page.locator('#house-toast .ht-t')).toHaveText('Max: 1 decimal place only, e.g. 18.5');
  expect(sent).toEqual([]);   // nothing saved at "19"
  await max.fill('19.3'); await max.blur();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ min_c: '16.8', max_c: '19.3' });
  await expect(max).toHaveValue('19.3');
});

test('after a save, a box typed over shows the saved number again and says Not saved; nothing is sent @regression', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('16.8'); await min.blur();
  await max.fill('19.0'); await max.blur();
  await expect.poll(() => sent.length).toBe(1);
  await max.fill('19.3'); await max.blur();
  await expect(max).toHaveValue('19.0');   // the box shows what is saved
  await expect(page.locator('#house-toast .ht-t')).toContainText('19.3 not used. Saved:');
  expect(sent).toHaveLength(1);
});

test('a saved box blurred unchanged stays quiet, a cleared box gets its number back, and 0.0 over a blank side is not kept @regression', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await page.evaluate(() => {   // a saved reading as the records hold it: whole and two-place numbers, and a blank side
    const area = document.querySelector('.tmin[data-slot="am"]').dataset.area, rk = roundKey('2026-11-11', area);
    ROUND[rk] = Object.assign(ROUND[rk] || { areaId: area, date: '2026-11-11', access: '' }, { t_am: { min: '11', max: '', at: '2026-11-11T09:00:00Z', id: 'ar-old' } });
    go('round', false);
  });
  await min.focus(); await min.blur();
  await expect(page.locator('#house-toast .ht-t')).not.toContainText('not used');
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await min.fill(''); await min.blur();
  await expect(min).toHaveValue('11');   // cleared: the saved number comes back
  await expect(page.locator('#house-toast .ht-t')).toContainText('blank not used. Saved:');
  await max.fill('0.0'); await max.blur();
  await expect(max).toHaveValue('');   // a blank saved side is not 0.0
  await expect(page.locator('#house-toast .ht-t')).toContainText('0.0 not used. Saved:');
  expect(sent).toEqual([]);
});

test('19.0 and -1.5 are one decimal place and save @regression', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('-1.5'); await min.blur();
  await max.fill('19.0'); await max.blur();
  // -1.5 is below 5 °C: the second look asks first (temp-pair.js odd); Keep saves it as typed
  await expect(msg.locator('.tcheck')).toContainText('Check this reading: -1.5 °C?');
  expect(sent).toEqual([]);
  await msg.locator('[data-tcheck="keep"]').click();
  const note = msg.locator('[data-tnote-save]');   // outside the room's band: an optional What was done?, left empty
  await expect(note).toBeVisible(); await note.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ min_c: '-1.5', max_c: '19.0' });
});

test('a box retyped as a whole number drops its earlier number: blurring the other box does not save the old one @regression', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('16.8'); await min.blur();
  await min.fill('17'); await min.blur();   // refused: whole number
  await expect(page.locator('#house-toast .ht-t')).toHaveText('Min: 1 decimal place only, e.g. 18.5');
  await max.fill('19.0'); await max.blur();
  await expect(page.locator('#house-toast .ht-t')).toHaveText('type min too, then it saves');
  expect(sent).toEqual([]);   // the refused box's earlier 16.8 was not saved
});

test('after Not saved, leaving the box unchanged later goes back to the saved line @regression', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('16.8'); await min.blur();
  await max.fill('19.0'); await max.blur();
  await expect.poll(() => sent.length).toBe(1);
  await max.fill('19.3'); await max.blur();
  await expect(page.locator('#house-toast .ht-t')).toContainText('19.3 not used. Saved:');
  await page.waitForTimeout(50);
  await max.focus(); await max.blur();   // nothing typed this time
  await expect(page.locator('#house-toast .ht-t')).not.toContainText('not used');
  await expect(page.locator('#house-toast .ht-t'), 'back to the saved reading').toHaveText(/^Saved: /);
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
});
