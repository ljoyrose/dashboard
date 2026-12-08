// Areas page: every area the hub knows appears (1 Dec 2026, print audit). A place that is not an overnight cabin (a corridor)
// is listed under "Other places" with its temperature line, on screen and in print. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('a corridor shows under Other places on the Areas page with its temperature line, also in print @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');   // the later reads rebuild CD.areas: add the corridor after them
  await page.evaluate(() => {
    const t = todayISO();
    CD.areas = CD.areas.concat([{ id: 'area-c', code: 'Corridor 1', cabin: 'Corridor 1', group_sort: '9' }]);
    CD.req = (CD.req || []).concat([{ need_type: 'room.no_dogs', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' },
      { need_type: 'room.in_use', target_table: 'area', target_id: 'area-c', from_date: '2020-01-01', to_date: '' }]);
    T['BLD-thermometer.csv'] = (T['BLD-thermometer.csv'] || []).concat([{ id: 'th-c', name: 'Pretend C', area_id: 'area-c' }]);
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([{ id: 'rd-c', area_id: 'area-c', thermometer_id: 'th-c', min_c: '10.0', max_c: '12.0', period_start: t + 'T08:00:00Z', taken_at: t + 'T08:00:00Z' }]);
    go('areas', false);
  });
  const other = page.locator('[data-other-places] [data-other-place="area-c"]');
  await expect(other.locator('h4')).toContainText('Corridor 1');
  await expect(other.locator('h4')).toContainText(/takes no \w+/);
  await expect(other).toContainText('10.0');
  await expect(page.locator('[data-room="area-c"]')).toHaveCount(0);   // not listed as a cabin
  await page.emulateMedia({ media: 'print' });
  await expect(other).toBeVisible();
});
