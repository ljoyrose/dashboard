// The Round never shows a number that was not saved (the owner 17 Dec 2026, room H5): "19" typed on the way to "19.3"
// was saved as 19.0, then the box showed 19.3 under "Saved". Now a whole number is not saved (1 decimal place, as the
// thermometer shows), and once a reading is saved its boxes show the saved numbers; a typed change is put back and the
// line says it was not saved. Invented rooms; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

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
  return { sent, min: at('tmin'), max: at('tmax'), msg: at('tmsg') };
}

test('typing 19 then .3 saves 19.3, never 19.0: a whole number is not saved, it asks for 1 decimal place @regression @live', async ({ page, guard }) => {
  const { sent, min, max, msg } = await open(page, guard);
  await min.fill('16.8'); await min.blur();
  await max.fill('19'); await max.blur();   // a pause mid-typing: the box loses focus at "19"
  await expect(msg.locator('.tsay')).toHaveText('1 decimal place only, e.g. 18.5');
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
  await expect(msg).toContainText('Not saved: 19.3.');
  expect(sent).toHaveLength(1);
});
