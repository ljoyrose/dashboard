// A Round temperature changed while its save is still on the way, and a kept reading refused later (the owner's rule,
// 17 Dec 2026: nothing shows Saved unless the script said so, and nothing is dropped silently). Invented rooms;
// pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

async function open(page, guard, answer) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return answer(route, b, sent.length);
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  const at = (c) => page.locator(`.${c}[data-area="${area}"][data-slot="am"]`);
  return { sent, min: at('tmin'), max: at('tmax'), msg: at('tmsg') };
}
const saved = (n) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'ar-' + n, at: '2026-11-11T09:00:00Z' } }) });

test('a number changed while the save is on the way is not dropped silently, and the boxes end on what was saved @regression @live', async ({ page, guard }) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { sent, min, max, msg } = await open(page, guard, async (route, b, n) => { await gate; return route.fulfill(saved(n)); });
  await min.fill('16.8'); await min.blur();
  await max.fill('19.0'); await max.blur();
  await expect.poll(() => sent.length).toBe(1);   // on its way
  await max.fill('19.3'); await max.blur();
  await expect(msg).toContainText('Not saved yet: still sending 16.8\u201319.0. Wait, then Amend if it is wrong.');
  release();
  await expect(msg).toContainText('Saved');
  await expect(max).toHaveValue('19.0');   // the box shows what was saved, not the later 19.3
  expect(sent).toHaveLength(1);
  expect(sent[0].fields).toMatchObject({ min_c: '16.8', max_c: '19.0' });
});

test.describe('kept then refused', () => {
  test.use({ allowedConsole: [/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::/] });
  test('a kept reading refused later says Not saved on its line, and typing it again saves @regression', async ({ page, guard }) => {
  let mode = 'drop';
  const { sent, min, max, msg } = await open(page, guard, (route, b, n) => {
    if (mode === 'drop') return route.abort('internetdisconnected');
    if (mode === 'refuse') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: 'Please check the highlighted fields.', fields: { max_c: 'Pretend refusal for the test.' } }) });
    return route.fulfill(saved(n));
  });
  await min.fill('16.8'); await min.blur();
  await max.fill('19.0'); await max.blur();
  await expect(msg).toContainText('Not sent yet');   // no signal: kept on this device, retried
  mode = 'refuse';
  await page.evaluate(() => hubFlush());
  await expect(msg).toContainText('Not saved');
  mode = 'save';
  await max.fill('19.3'); await max.blur();
  await expect.poll(() => sent.filter((b) => b.table === 'area_reading' && b.fields.max_c === '19.3').length).toBe(1);   // not stuck busy
  await expect(msg).toContainText('Saved');
});
});
