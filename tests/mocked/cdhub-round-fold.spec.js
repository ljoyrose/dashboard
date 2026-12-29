const { test, expect, HUBS } = require('../fixtures/job34/load');
const { unfold } = require('../support/fold-open');

async function round(page, guard, width, scale) {
  await page.setViewportSize({ width: width || 412, height: 900 });
  if (scale) await page.addInitScript((k) => {
    document.addEventListener('DOMContentLoaded', () => {
      const r = document.documentElement, cs = getComputedStyle(r);
      for (const t of ['--fs-head', '--fs-figure', '--fs-body', '--fs-small', '--house-min']) {
        const v = parseFloat(cs.getPropertyValue(t)); if (v) r.style.setProperty(t, (v * k).toFixed(1) + 'px');
      }
      r.style.fontSize = (100 * k) + '%';
    });
  }, scale);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate(() => go('round'));
  await expect(page.locator('[data-fold-shut] [data-fold-box]').first()).toBeVisible();
}
const shut = (page) => page.locator('[data-fold-shut] [data-fold-box] > .house-fold[aria-expanded="true"], [data-fold-shut] [data-fold-box] > * > .house-fold[aria-expanded="true"]');
const rooms = (page) => page.locator('.rcabins > .card[data-area]');
const chev = (card) => card.locator('.house-fold');

test('@regression The round opens with every card folded', async ({ page, guard }) => {
  await round(page, guard);
  expect(await page.locator('[data-fold-shut] [data-fold-box]').count()).toBeGreaterThan(1);
  await expect(shut(page)).toHaveCount(0);
  await expect(rooms(page).first().locator('.tmin').first()).toBeHidden();
});

test('@regression The round keeps one card open at a time', async ({ page, guard }) => {
  await round(page, guard);
  await unfold(page.locator('[data-fold-group]'));
  await chev(rooms(page).nth(0)).click();
  await expect(chev(rooms(page).nth(0))).toHaveAttribute('aria-expanded', 'true');
  await chev(rooms(page).nth(1)).click();
  await expect(chev(rooms(page).nth(1))).toHaveAttribute('aria-expanded', 'true');
  await expect(chev(rooms(page).nth(0))).toHaveAttribute('aria-expanded', 'false');
  await chev(page.locator('#kept-readings')).click();
  await expect(chev(rooms(page).nth(1))).toHaveAttribute('aria-expanded', 'false');
  await expect(shut(page)).toHaveCount(1);
});

test('@regression The round is folded again on the next visit', async ({ page, guard }) => {
  await round(page, guard);
  await unfold(page.locator('[data-fold-group]'));
  await chev(rooms(page).nth(0)).click();
  await expect(chev(rooms(page).nth(0))).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => go('dogs'));
  await page.evaluate(() => go('round'));
  await expect(page.locator('[data-fold-group]')).toBeVisible();
  await expect(shut(page)).toHaveCount(0);
  const kept = await page.evaluate(() => localStorage.getItem('dash-fold') || '');
  expect(kept).not.toContain('round');
});

test('@regression The round shows its counts', async ({ page, guard }) => {
  await round(page, guard);
  const n = await rooms(page).count();
  await expect(page.locator('[data-round-count]')).toHaveText(new RegExp('^' + n + ' rooms?( \\u00b7 \\d+ \\S+)*( \\u00b7 \\d+ to do)?$'));
  for (const t of await page.locator('[data-room-n]').allTextContents()) expect(t).toMatch(/^(\d+ \S+( \u00b7 \d+ to do)?|\d+ to do|)$/);
  const take = page.locator('[data-take-n]');
  if (await take.count()) await expect(take).toHaveText(/^[1-9]\d* to take$/);
  expect(await page.locator('#main').innerText()).not.toMatch(/\b0 to (do|take)\b/);
});

test('@regression This device opens from the status dot', async ({ page, guard }) => {
  await round(page, guard);
  await expect(page.locator('#main #sinkcard')).toHaveCount(0);
  const b = page.getByRole('button', { name: 'This device' });
  const box = await b.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(b).toHaveAttribute('aria-expanded', 'false');
  await b.click();
  const p = page.getByRole('dialog', { name: 'This device' });
  await expect(p).toBeVisible();
  await expect(b).toHaveAttribute('aria-expanded', 'true');
  await expect(p.locator('#sinkcard')).toBeVisible();
  await expect(p.locator('[data-house-look] button').first()).toBeVisible();
  await expect(p.locator('[data-acting-who]')).toHaveText(/^Acting as: /);
  await expect(p.getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(/Saves are recorded/);
  for (const c of await p.locator('button:visible, input:visible, select:visible').all()) {
    const r = await c.boundingBox(); expect(r.height, await c.evaluate((e) => e.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press('Escape');
  await expect(p).toBeHidden();
  await expect(b).toBeFocused();
});

test('@regression An open room on a phone has AM and PM side by side, every control 44px', async ({ page, guard }) => {
  await round(page, guard, 412);
  const card = rooms(page).last();
  await unfold(page.locator('[data-fold-group]'));
  await chev(card).click();
  const am = await card.locator('.tmin[data-slot="am"]').first().boundingBox();
  const pm = await card.locator('.tmin[data-slot="pm"]').first().boundingBox();
  expect(Math.abs(am.y - pm.y)).toBeLessThan(2);
  expect(pm.x).toBeGreaterThan(am.x + am.width);
  for (const c of await card.locator('button:visible, input:visible, select:visible').all()) {
    const r = await c.boundingBox(); expect(r.height, await c.evaluate((e) => e.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(44);
  }
});

for (const width of [277, 360, 412, 600]) for (const scale of [0, 1.3]) {
  test(`@regression The round fits ${width}px${scale ? ' at 130% text' : ''}, folded and with a room open`, async ({ page, guard }) => {
    await round(page, guard, width, scale);
    const over = () => page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      return [...document.querySelectorAll('#main *, #devicePanel *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).map((e) => e.tagName + '.' + e.className).slice(0, 5);
    });
    expect(await over()).toEqual([]);
    await unfold(page.locator('[data-fold-group]'));
    await chev(rooms(page).last()).click();
    await expect(rooms(page).last().locator('.tmin').first()).toBeVisible();
    expect(await over()).toEqual([]);
    await page.getByRole('button', { name: 'This device' }).click();
    expect(await over()).toEqual([]);
  });
}
