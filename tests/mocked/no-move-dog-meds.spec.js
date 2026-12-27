// No-move: adding a medicine on the dog card leaves the Save button and everything above or beside it in place, once
// saved and once refused. Invented rows; pretend Drive and save script.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { SINK } = require('../support/dog-photo-world');
const { markAbove, movedSince } = require('../support/no-move');

for (const outcome of ['saved', 'refused']) {
  test('dog card medicines: Save and everything above it stay put once ' + outcome + ' @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource/);
    await HUBS.cdhub.open(page, guard);
    if (outcome === 'refused') await page.route(/upload\/drive\/v3\/files\//, (route) => route.fulfill({ status: 500, body: 'pretend failure' }));
    else {
      await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
      await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-test-9', at: '2026-12-19T09:00:00Z' } }) }));
    }
    await page.evaluate(() => go('dogs/sub-test-dog-1'));
    const card = page.locator('article.dc[data-dog="sub-test-dog-1"]');
    await card.locator('details.meds > summary').click();
    const f = card.locator('details.meds form.dcs-form');
    await f.locator('input[name=product]').fill('Pretend wormer');
    await f.locator('input[name=dose]').fill('1 tablet');
    const save = f.locator('button[type=submit]');
    expect(await markAbove(page, save, 'article.dc[data-dog="sub-test-dog-1"]')).toBeGreaterThan(5);
    await save.click();
    await expect(f.locator('[data-med-msg] [data-saved="' + (outcome === 'saved' ? 'good' : 'bad') + '"]')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);
  });
}
