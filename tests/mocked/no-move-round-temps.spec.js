// No-move: on The round, a temperature save leaves the boxes and everything above or beside them in place, while saving
// and once saved. Invented rooms; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { markAbove, movedSince } = require('../support/no-move');

async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  let release; const gate = new Promise((r) => { release = r; }); const s = { n: 0 };
  await page.route(SINK, async (route) => {
    s.n++; await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'ar-' + s.n, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  const at = (c) => page.locator(`.${c}[data-area="${area}"][data-slot="am"]`);
  return { s, at, release: () => release() };
}

for (const where of ['page']) {
  test('Round temperature row: a save moves nothing above or beside the boxes, on the ' + where + ' @regression', async ({ page, guard }) => {
    const { s, at, release } = await open(page, guard);
    await at('tmin').fill('16.8');
    expect(await markAbove(page, at('tmax'), '#main')).toBeGreaterThan(5);
    await at('tmax').fill('19.3'); await at('tmax').blur();
    await expect.poll(() => s.n).toBe(1);
    expect(await movedSince(page)).toEqual([]);
    release();
    await expect(at('tmsg').locator('[data-saved="good"]')).toBeVisible();
    expect(await movedSince(page)).toEqual([]);
  });
}
