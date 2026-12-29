const { test, expect, HUBS } = require('../fixtures/job34/load');

const chev = (loc) => loc.locator(':scope > .house-fold, :scope > * > .house-fold').first();

test('The round: all rooms sit in one box under the room count, shut on arrival; open it and the rooms still fold one at a time @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate(() => go('round'));
  const box = page.locator('[data-fold-group][data-fold-id="round-rooms"]');
  await expect(box).toHaveCount(1);
  const rooms = box.locator('.rcabins > .card[data-area]');
  const n = await rooms.count();
  expect(n).toBeGreaterThan(1);
  await expect(box.locator(':scope > h3[data-round-count]')).toHaveText(new RegExp('^' + n + ' rooms?'));
  await expect(chev(box)).toHaveAttribute('aria-expanded', 'false');
  await expect(rooms.first()).toBeHidden();
  await chev(box).click();
  await expect(rooms.first()).toBeVisible();
  for (let i = 0; i < n; i++) await expect(chev(rooms.nth(i))).toHaveAttribute('aria-expanded', 'false');
  await chev(rooms.nth(0)).click();
  await expect(chev(rooms.nth(0))).toHaveAttribute('aria-expanded', 'true');
  await chev(rooms.nth(1)).click();
  await expect(chev(rooms.nth(0))).toHaveAttribute('aria-expanded', 'false');
  await expect(chev(box)).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => go('dogs'));
  await page.evaluate(() => go('round'));
  await expect(chev(box)).toHaveAttribute('aria-expanded', 'false');
});

test('DashKit.fold.group: 120 items in one shut box, each item folded, one open at a time @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate(() => {
    const items = Array.from({ length: 120 }, (_, i) => '<div class="card" data-fold-id="t' + i + '"><h4>Item ' + i + '</h4><p>Body ' + i + '</p></div>').join('');
    const host = document.createElement('div');
    host.id = 'fold-many';
    host.setAttribute('data-fold-shut', ''); host.setAttribute('data-fold-one', '');
    host.innerHTML = DashKit.fold.group('many', '120 items', items);
    document.querySelector('.wrap').prepend(host);
    DashKit.fold.run();
  });
  const box = page.locator('#fold-many > [data-fold-group]');
  await expect(chev(box)).toHaveAttribute('aria-expanded', 'false');
  await expect(box.locator('.card').first()).toBeHidden();
  await chev(box).click();
  const items = box.locator(':scope > .card');
  await expect(items).toHaveCount(120);
  await expect(items.nth(119).locator('p')).toBeHidden();
  await chev(items.nth(5)).click();
  await expect(items.nth(5).locator('p')).toBeVisible();
  await chev(items.nth(100)).click();
  await expect(items.nth(100).locator('p')).toBeVisible();
  await expect(items.nth(5).locator('p')).toBeHidden();
  await expect(chev(box)).toHaveAttribute('aria-expanded', 'true');
});
