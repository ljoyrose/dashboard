// The round on a phone (3 Dec 2026, the owner: "no button alone on its own line"): a dog's chip and its present / not here
// buttons share one line; the chip's words wrap inside it and every tap stays 44px. Invented dogs only (tests/fixtures/bld).
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

test('The round on a phone: a dog chip and present / not here share one line, 44px taps @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');   // the second batch of records redraws the page when it lands
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
  const row = page.locator('#main .drow').filter({ has: page.locator('[data-dog-open="sub-test-dog-1"]') }).first();
  const here = row.locator('button[data-here]');
  await unfold(here);
  await expect(here).toBeVisible();
  // all four measured in one step, so a redraw can never land between them
  const [c, h, n, m] = await row.evaluate((r) => ['.dchip', 'button[data-here]', 'button[data-nothere]', '.herebtns button[data-dmenu]'].map((q) => { const b = r.querySelector(q).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }));
  expect(h.y, 'present beside the chip').toBeLessThan(c.y + c.height);
  expect(Math.abs(h.y - n.y)).toBeLessThan(2);
  expect(Math.abs(h.y - m.y), 'the dog\'s \u22ef on the same line').toBeLessThan(2);
  for (const b of [c, h, n, m]) expect(b.height).toBeGreaterThanOrEqual(44);
  expect(n.x + n.width).toBeLessThanOrEqual(412);
  expect(m.x + m.width).toBeLessThanOrEqual(412);
  // a chosen Present or Away keeps the same line: the tick does not widen the button
  const [c2, h2, m2] = await row.evaluate((r) => { r.querySelector('.herebtns').classList.add('on'); r.querySelector('button[data-here]').setAttribute('aria-pressed', 'true'); return null; }).then(() => row.evaluate((r) => ['.dchip', 'button[data-here]', '.herebtns button[data-dmenu]'].map((q) => { const b = r.querySelector(q).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })));
  expect(h2.y, 'present still beside the chip once chosen').toBeLessThan(c2.y + c2.height);
  expect(Math.abs(h2.y - m2.y)).toBeLessThan(2);
  expect(m2.x + m2.width).toBeLessThanOrEqual(412);
});
