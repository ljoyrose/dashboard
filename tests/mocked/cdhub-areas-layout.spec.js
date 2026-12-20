// Areas layout (3 Dec 2026, the owner): each cabin card leads with its code, then the dogs in it (name, sex, age) as the main
// line, "Empty" when there are none; one status strip (AM/PM temperature marks, the flap, the headcount); the rest folded
// under Details. Other places are one compact table row each, with no "Limit by age" where no dogs go. A "Find a dog" box
// jumps to and rings the dog's cabin, and the group headers stick. Invented rows only (tests/fixtures/bld).
const { test, expect, HUBS } = require('../fixtures/job34/load');

function emptyCabin(world) {
  const f = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  f.content = f.content.replace(/\s*$/, '\n') + 'area-9,Test Cabin Z,cabins,1,8,yes,invented\n';
  f.size = String(f.content.length);
}

test('Areas: a cabin card shows the code, then its dogs with sex and age, one status strip, and the rest folded @regression @live', async ({ page, guard }) => {
  emptyCabin(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas'));
  const card = page.locator('#main [data-room="area-1"]');
  await expect(card.locator('.acode')).toHaveText('Test Cabin A');
  const order = await card.evaluate((c) => [...c.children].filter((e) => !e.classList.contains('house-fold')).map((e) => e.className.split(' ')[0] || e.tagName.toLowerCase()));   // the house's own fold chevron aside
  expect(order.slice(0, 4)).toEqual(['acode', 'adogs', 'astrip', 'amore']);    // code, dogs, strip, then the fold
  const dog = card.locator('[data-adog="sub-test-dog-1"]');
  await expect(dog).toContainText('Test Dog One');
  await expect(dog).toContainText('female');
  await expect(dog.locator(':scope > .awmeta')).toHaveText(/female · \d+y/);
  const strip = card.locator('[data-strip="area-1"]');
  await expect(strip.locator('select.aacc')).toBeVisible();
  await expect(strip.locator('[data-headcount="area-1"]')).toHaveText(/^1 here( · max \d+)?$/);   // one count (owner OK 20 Dec 2026)
  await expect(strip.locator('.pill:visible', { hasText: /dogs?$/ })).toHaveCount(0);   // no "1/3 dogs" pill on screen
  await expect(strip.locator('[data-tmarks]')).toHaveCount(1);
  const more = card.locator('details.amore');
  await expect(more).not.toHaveAttribute('open', '');
  await expect(card.locator('[data-m2="area-1"]')).toBeHidden();                 // m², history, buttons folded underneath
  await expect(card.locator('[data-print-sign="area-1"]')).toBeHidden();
  await more.locator(':scope > summary').click();
  await expect(card.locator('[data-m2="area-1"]')).toHaveText('12 m²');
  await expect(card.locator('[data-print-sign="area-1"]')).toBeVisible();
  const empty = page.locator('#main [data-in-here="area-9"]');
  await expect(empty.locator('[data-empty]')).toHaveText('Empty');
  await expect(empty.locator('[data-empty]')).toHaveClass(/\bmut\b/);           // grey
  await expect(page.locator('#main [data-headcount="area-9"]')).toHaveText(/^0 here( · max \d+)?$/);
});

test('Areas: other places are one table row each (place, AM, PM, Add reading) and say no Limit by age where no dogs go @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');   // the later tables redraw the page: add the place after them
  await page.evaluate(() => {
    const t = todayISO();
    CD.areas = CD.areas.concat([{ id: 'area-c', code: 'Corridor 1', cabin: 'Corridor 1', group_sort: '9' }]);
    CD.req = (CD.req || []).concat([{ need_type: 'room.no_dogs', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' },
      { need_type: 'room.in_use', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' }]);
    T['BLD-thermometer.csv'] = (T['BLD-thermometer.csv'] || []).concat([{ id: 'th-c', name: 'Pretend C', area_id: 'area-c' }]);
    T['BLD-temperature_band.csv'] = (T['BLD-temperature_band.csv'] || []).concat([{ id: 'tb-p', band: 'Pretend pup', age_from_days: '0', age_to_days: '60', min_temp: '20', max_temp: '26' }]);
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([{ id: 'rd-c', area_id: 'area-c', thermometer_id: 'th-c', min_c: '10.0', max_c: '12.0', period_start: t + 'T08:00:00Z', taken_at: t + 'T08:00:00Z' }]);
    go('areas', false);
  });
  const table = page.locator('[data-other-places] table.oplaces');
  await expect(table.locator('thead th')).toHaveText(['Place', 'AM', 'PM', 'Add reading']);
  const row = table.locator('tr[data-other-place="area-c"]');
  await expect(row.locator('th h4')).toContainText(/takes no \w+/);
  await expect(row.locator('td[data-op-am]')).toContainText('10.0');
  await expect(row.locator('a[data-round-what="temp"]')).toHaveText('Add reading');
  await expect(row).not.toContainText('Limit by age');
});

test('Areas: Find a dog jumps to the dog and rings its cabin; the group headers stick @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 1024, height: 500 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas'));
  const box = page.locator('#main input[data-find-dog]');
  await expect(box).toHaveAttribute('aria-label', 'Find a dog');
  await box.fill('dog two');
  await box.press('Enter');
  const card = page.locator('#main [data-room="area-2"]');
  await expect(card).toHaveClass(/\bafound\b/);
  await expect(card.locator('[data-adog="sub-test-dog-2"]')).toHaveClass(/\bafound\b/);
  await expect(card).toBeInViewport();
  await expect(page.locator('[data-find-dog-msg]')).toHaveText('Test Dog Two is in Test Cabin B.');
  await expect(page.locator('#main [data-room="area-1"]')).not.toHaveClass(/\bafound\b/);
  await box.fill('nobody here');
  await box.press('Enter');
  await expect(page.locator('[data-find-dog-msg]')).toContainText('None called');
  await expect(page.locator('#main .afound')).toHaveCount(0);
  const pos = await page.locator('#main [data-find-group] > h3').first().evaluate((h) => getComputedStyle(h).position);
  expect(pos).toBe('sticky');
});
