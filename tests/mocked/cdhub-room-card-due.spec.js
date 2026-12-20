// Room card temperature line (the owner 19 Dec 2026: readings are often taken then entered together later). Today a room with
// no reading shows "AM due" and "PM due" in amber at any hour, never "missed"; a room marked empty for both slots never says due.
// Invented rooms and rows; pretend Drive.
const { test, expect } = require('../support/test');

test('room card at 14:00: an occupied room with no reading shows AM due and PM due in amber, never missed; an empty room shows no due @regression', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-01-12T14:00:00'));
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.later === 'ok');
  const ids = await page.evaluate(() => {
    const t = todayISO(), a = (CD.areas || []).slice(0, 2).map((x) => x.id);
    T['BLD-thermometer.csv'] = a.map((id, i) => ({ id: 'th-' + i, name: 'T' + i, area_id: id }));
    CD.req = (CD.req || []).concat(a.map((id, i) => ({ need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'th-' + i, from_date: '2026-01-01', to_date: '' })));
    T['BLD-area_reading.csv'] = ['00', '12'].map((h) => ({ id: 'r-' + h, area_id: a[1], thermometer_id: 'th-1', min_c: '', max_c: '', room_empty: 'yes', period_start: t + 'T' + h + ':00:00+00:00', taken_at: t + 'T' + h + ':30:00Z' }));
    go('areas', false);
    return a;
  });
  const busy = page.locator(`.tline[data-temp="${ids[0]}"]`), empty = page.locator(`.tline[data-temp="${ids[1]}"]`);
  await expect(busy.locator('[data-tstate="due"]')).toHaveText(['AM due', 'PM due']);
  for (const s of await busy.locator('[data-tstate="due"]').all()) await expect(s).toHaveClass(/\bpill\b.*\bw\b|\bw\b.*\bpill\b/);
  await expect(busy).not.toContainText('missed');
  await expect(empty.locator('[data-tstate="empty"]')).toHaveText(['AM empty', 'PM empty']);
  await expect(empty).not.toContainText('due');
});
