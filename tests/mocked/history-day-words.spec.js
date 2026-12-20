// Temperature history, today's day view (19 Dec 2026: the table showed "—" alike for a reading not due yet and an empty room).
// An empty room says "Empty" once across its row; a slot not yet entered today says "due", AM and PM alike, at any hour (the
// owner 19 Dec 2026: readings are often entered together later); the tiles and the table agree. Nothing says missed; past days
// stay blank (owner ruling 27 Nov). Pretend Drive; invented rows.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const DAY = '2026-01-12';
const ROOMS = 'id,code,group_sort\narea-e,E1,1\narea-m,M1,2\narea-d,D1,3\n';
const THERMOS = 'id,name,area_id\nthm-e,E1,area-e\nthm-m,M1,area-m\nthm-d,D1,area-d\n';
const REQ = 'id,need_type,target_table,target_id,from_date,to_date\n'
  + 'rq-e,reading.temperature,thermometer,thm-e,2026-01-01,\nrq-m,reading.temperature,thermometer,thm-m,2026-01-01,\nrq-d,reading.temperature,thermometer,thm-d,2026-01-01,\n'
  + 'rq-x,room.empty,area,area-e,2026-01-01,\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const READINGS = 'id,area_id,thermometer_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note\n'
  + `rd-1,area-d,thm-d,${DAY}T09:00:00Z,${DAY}T00:00:00+00:00,12.0,15.0,,camera,\n`
  + `rd-2,area-d,thm-d,${DAY}T14:00:00Z,${DAY}T12:00:00+00:00,13.0,16.0,,camera,\n`;

async function open(page, guard, at) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-thermo', 'BLD-thermometer.csv', THERMOS);
  upsert('bld-req', 'BLD-requirement.csv', REQ);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
}
const tile = (page, code) => page.locator('.rtile').filter({ has: page.locator('.rn', { hasText: code }) });
const row = (page, code) => page.locator('.rtable tbody tr').filter({ has: page.locator('td.nm', { hasText: code }) });

for (const width of [390, 780]) {
  test(`the table says Empty once for an empty room and due for a reading not yet due, never a dash; tiles and table agree (${width}px) @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, guard, `${DAY}T10:00:00`);
    // empty room: one cell, not four dashes
    await expect(row(page, 'E1').locator('td')).toHaveCount(2);
    await expect(row(page, 'E1').locator('td[data-k="empty"]')).toHaveText('Empty');
    await expect(tile(page, 'E1')).toContainText('AM empty');
    // not yet due: the word, in both views
    await expect(tile(page, 'M1')).toContainText('AM due');
    await expect(tile(page, 'M1')).toContainText('PM due');
    await expect(row(page, 'M1').locator('td[data-k="due"]')).toHaveText(['due', 'due']);
    // done: numbers in both views
    await expect(tile(page, 'D1')).toContainText('AM 12.0–15.0');
    await expect(row(page, 'D1').locator('td')).toHaveText(['D1', '12.0', '15.0', '13.0', '16.0']);
    for (const code of ['E1', 'M1']) await expect(row(page, code)).not.toContainText('—');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
  });
}

for (const at of ['14:00', '20:00']) {
  test(`today an occupied room with no reading says due for both AM and PM, never missed; an empty room never says due (${at}) @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, guard, `${DAY}T${at}:00`);
    await expect(tile(page, 'M1')).toContainText('AM due');
    await expect(tile(page, 'M1')).toContainText('PM due');
    await expect(tile(page, 'M1')).not.toContainText('missed');
    await expect(row(page, 'M1').locator('td[data-k="due"]')).toHaveText(['due', 'due']);
    await expect(tile(page, 'E1')).not.toContainText('due');
    await expect(row(page, 'E1')).not.toContainText('due');
    await expect(row(page, 'E1').locator('td[data-k="empty"]')).toHaveText('Empty');
  });
}

test('a past day with no reading stays blank (owner ruling 27 Nov: missed readings are imported later)', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page, guard, '2026-01-13T15:00:00');
  await expect(tile(page, 'M1').locator('span.miss')).toHaveCount(0);
  await expect(row(page, 'M1').locator('td[data-k="miss"]')).toHaveCount(0);
});
