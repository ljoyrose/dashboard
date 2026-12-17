// A room with two thermometers on the Round (the owner 17 Dec 2026, H5/H6): the second thermometer's name sat under the
// first one's afternoon Photo line, above the divider, so that Photo looked like it belonged to the second thermometer and
// a photo meant for one went to the other. Now each thermometer's block starts with the divider, then its name, and in
// such a room each Photo control says whose it is ("Photo · Pretend A pm"). Invented rooms and thermometers.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

test('two thermometers in one room: each block starts with the line and then its name, and each Photo names its thermometer and half day @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'ar-1', at: '2026-11-11T09:00:00Z' } }) }));
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate(([a, r]) => {
    T['BLD-breeding_rule.csv'] = r;
    T['BLD-thermometer.csv'] = [{ id: 'thm-a', name: 'Pretend A', area_id: a }, { id: 'thm-b', name: 'Pretend B', area_id: a }];
    go('round', false);
  }, [area, [RULE]]);
  const block = (th) => page.locator(`.tmp[data-th="${th}"]`);
  for (const [th, name] of [['thm-a', 'Pretend A'], ['thm-b', 'Pretend B']]) {
    await expect(block(th).locator('.tline')).toHaveText(name);   // the name is inside its own block, first
    const pos = await block(th).evaluate((b) => { const n = b.querySelector('.tline'); return { line: b.getBoundingClientRect().top, name: n.getBoundingClientRect().top, border: getComputedStyle(b).borderTopWidth }; });
    expect(pos.border).toBe('1px');   // the divider is the block's own top line
    expect(pos.name).toBeGreaterThan(pos.line);   // and the name sits below it
  }
  await expect(block('thm-a').locator('.rphoto[data-slot="pm"]')).toHaveText('Photo \u00b7 Pretend A pm');
  await expect(block('thm-b').locator('.rphoto[data-slot="am"]')).toHaveText('Photo \u00b7 Pretend B am');
  // a photo on Pretend A's afternoon line waits under that name, not the other thermometer's
  await block('thm-a').locator('.rphoto[data-slot="pm"]').click();
  await page.locator(`[data-round-read="${area}|pm|thm-a"] input[data-rread="choose"]`).setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(block('thm-a').locator('.tphoto[data-slot="pm"]')).toContainText('Photo waiting to send \u00b7 Pretend A pm');
  await expect(block('thm-b').locator('[data-photo-waiting]')).toHaveCount(0);
});

test('a long thermometer name (even one long word) wraps inside the Photo button and never runs off the room card, wide or on a device @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate(([a, r]) => {
    T['BLD-breeding_rule.csv'] = r;
    T['BLD-thermometer.csv'] = [{ id: 'thm-a', name: 'Pretendthermometerfarwallnorth', area_id: a }, { id: 'thm-b', name: 'Pretend B', area_id: a }];
    go('round', false);
  }, [area, [RULE]]);
  for (const width of [1280, 760, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const over = await page.locator('.tmp[data-th="thm-a"]').evaluate((b) => {
      const card = b.getBoundingClientRect().right;
      // the button, and the words inside it, end inside the card
      return Array.from(b.querySelectorAll('.rphoto')).map((x) => Math.round(Math.max(x.getBoundingClientRect().right, x.getBoundingClientRect().left + x.scrollWidth) - card));
    });
    expect(over.length, 'width ' + width).toBe(2);
    for (const o of over) expect(o, 'width ' + width).toBeLessThanOrEqual(0);
  }
});
