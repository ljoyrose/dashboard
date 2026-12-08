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
    document.querySelectorAll('#compTemps details').forEach((d) => { d.open = true; });
    return dayMinus(t, 1);
  });
  const add = page.locator('#compTemps [data-k="miss"] li[data-day="' + day + '"] a', { hasText: 'Add reading' });
  await expect(add).toHaveAttribute('data-round-day', day);
  await add.click();
  await expect(page).toHaveURL(/#\/round/);
  await expect(page.locator('#rdate')).toHaveValue(day);
  await expect(page.locator('#main [data-area="ar-b"].card .tmin').first()).toBeFocused();
});
