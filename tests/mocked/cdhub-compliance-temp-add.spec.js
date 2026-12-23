// Compliance temperatures: no dead ends (1 Dec 2026). A missing reading offers "Add reading", which opens The round on
// that day with the cursor in that room's temperature box. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { partsFor } = require('../support/lazy');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const AREA = csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', [
  'ar-a,t,Room A,A,1,10,u-m2,yes,,Housing with free access,Pretend list 2026',
  'ar-b,t,Room B,A,1,8,u-m2,yes,,,'
]);
const REQ = csv('id,tenant_id,need_type,target_table,target_id,from_date,to_date,source,set_by,set_on', [
  'req-2,t,room.in_use,area,ar-b,2020-01-01,,Pretend,,'
]);

function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

test('compliance temperatures: a missing reading offers Add reading on The round for that day and room @regression @live', async ({ page, guard }) => {
  put(guard.world, 'BLD-area.csv', AREA);
  put(guard.world, 'BLD-requirement.csv', REQ);
  await page.clock.setFixedTime(new Date(new Date().toISOString().slice(0, 10) + 'T09:00:00Z'));
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'compliance');   // Compliance's on-demand parts, so the page is drawn at once
  const day = await page.evaluate(() => {
    const t = todayISO();
    T['BLD-area_reading.csv'] = [];
    T['BLD-thermometer.csv'] = [{ id: 'th-b', name: 'Pretend B', area_id: 'ar-b' }];
    T['BLD-breeding_rule.csv'] = [{ id: 'b0', rule_key: 'compliance.look_back_days', value: '3', effective_from: '2020-01-01', source: 'Pretend week' }];
    go('compliance', false);
    compTabShow('rec');   // Room temperatures sits on the Records tab
    document.querySelectorAll('#compTemps details').forEach((d) => { d.open = true; });
    return dayMinus(t, 1);
  });
  const add = page.locator('#compTemps [data-k="miss"] li[data-day="' + day + '"] a[data-round-slot="am"]', { hasText: 'Add reading' });
  await expect(add).toHaveAttribute('data-round-day', day);
  await add.click();
  await expect(page).toHaveURL(/#\/round/);
  await expect(page.locator('#rdate')).toHaveValue(day);
  await expect(page.locator('#main [data-area="ar-b"].card .tmin').first()).toBeFocused();
});

// 16 Dec 2026: a day counted as covered once ANY reading was entered, so a missed evening reading showed nowhere.
test('compliance temperatures: a missed evening reading is listed even when the morning was entered @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-area.csv', AREA);
  put(guard.world, 'BLD-requirement.csv', REQ);
  await page.clock.setFixedTime(new Date(new Date().toISOString().slice(0, 10) + 'T09:00:00Z'));
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'compliance');
  const day = await page.evaluate(() => {
    const t = todayISO(), y = dayMinus(t, 1);
    T['BLD-area_reading.csv'] = [{ id: 'rdg-1', area_id: 'ar-b', thermometer_id: 'th-b', min_c: '12.0', max_c: '18.0', period_start: y + 'T00:00:00+00:00', taken_at: y + 'T08:00:00Z' },
      { id: 'rdg-2', area_id: 'ar-b', thermometer_id: 'th-b', min_c: '12.0', max_c: '18.0', period_start: t + 'T00:00:00+00:00', taken_at: t + 'T08:00:00Z' }];
    T['BLD-thermometer.csv'] = [{ id: 'th-b', name: 'Pretend B', area_id: 'ar-b' }];
    T['BLD-breeding_rule.csv'] = [{ id: 'b0', rule_key: 'compliance.look_back_days', value: '2', effective_from: '2020-01-01', source: 'Pretend week' }];
    go('compliance', false);
    compTabShow('rec');   // Room temperatures sits on the Records tab
    document.querySelectorAll('#compTemps details').forEach((d) => { d.open = true; });
    return y;
  });
  const miss = page.locator('#compTemps [data-k="miss"] li[data-day]');
  await expect(miss).toHaveCount(1);   // yesterday evening only: yesterday morning and today morning have readings; today's evening is not due before 12:00
  await expect(miss.first()).toHaveAttribute('data-day', day);
  await expect(miss.first()).toContainText('evening');
  await expect(miss.first().locator('a', { hasText: 'Add reading' })).toHaveAttribute('data-round-slot', 'pm');
});
