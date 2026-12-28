// No-move: on The round, Present or Away on a dog row leaves the row and everything above or beside it in place, while
// saving and once saved. Invented dogs; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { markAbove, movedSince } = require('../support/no-move');

async function open(page, guard, width) {
  await page.setViewportSize({ width, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  let release; const gate = new Promise((r) => { release = r; }); const s = { n: 0 };
  await page.route(SINK, async (route) => {
    s.n++; await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rp-' + s.n, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
  const row = page.locator('#main .drow').filter({ has: page.locator('[data-dog-open="sub-test-dog-1"]') }).first();
  await expect(row.locator('button[data-here]')).toBeVisible();
  return { s, row, release: () => release() };
}

for (const width of [412, 1280]) {
  for (const which of ['data-here', 'data-nothere']) {
    test(`Round dog row: ${which === 'data-here' ? 'Present' : 'Away'} moves nothing above or beside it, at ${width}px @regression`, async ({ page, guard }) => {
      const { s, row, release } = await open(page, guard, width);
      const btn = row.locator(`button[${which}]`);
      expect(await markAbove(page, btn, '#main')).toBeGreaterThan(5);
      await btn.click();
      await expect.poll(() => s.n).toBeGreaterThan(0);
      expect(await movedSince(page)).toEqual([]);
      release();
      await page.waitForTimeout(600);
      expect(await movedSince(page)).toEqual([]);
    });
  }
}
