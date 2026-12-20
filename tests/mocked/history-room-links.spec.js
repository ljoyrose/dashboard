// Temperature history: no dead ends (1 Dec 2026). A room name on the round tiles and in the table opens that room in the
// CD Hub, and a date with no readings offers "Add a reading on The round". Pretend Drive only; invented rows.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\narea-r2,R2,2\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note\n'
  + 'rdg-1,area-r1,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,12.0,15.0,,camera,\n';

async function open(page, guard) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
}

test('temperature history: a room name opens the room in the hub; a date with none offers Add a reading @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, guard);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  const link = page.locator('.rtile a[data-room-link="area-r1"]');
  await expect(link).toHaveText('R1');
  await expect(link).toHaveAttribute('href', './index.html#/areas/area-r1');
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.locator('#rdate').fill('2025-06-01');
  await page.locator('#rdate').dispatchEvent('change');
  const add = page.locator('a[data-add-reading]').first();
  await expect(add).toHaveAttribute('href', './index.html#/round');
});

test('temperature history: every button, list and date box is at least 44px tall on a phone @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, guard);
  const small = async () => page.evaluate(() => Array.from(document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden]), a.btn'))
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44; })
    .map((el) => (el.className || el.tagName) + ': ' + (el.textContent || el.id || '').trim().slice(0, 30)));
  for (const name of ['The round', 'Heat map', 'Year strip', 'Month cards', 'Report']) {
    await page.locator('.tab-row .tab', { hasText: name }).click();
    expect(await small(), name).toEqual([]);
  }
});

test('temperature history for one room: only that room is shown, Back returns to where it was opened, a bad Back is ignored @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, guard);
  await page.goto('cdhub/history.html?one#room=area-r1&back=%2Fareas%2Farea-r1');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await expect(page.locator('[data-only-room]')).toContainText('Showing R1 only');
  await expect(page.locator('[data-only-room] a')).toHaveAttribute('href', './history.html');
  await expect(page.locator('a[data-back]')).toHaveAttribute('href', './index.html#/areas/area-r1');
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  await expect(page.locator('.rtile a[data-room-link="area-r1"]')).toHaveCount(1);
  await expect(page.locator('.rtile a[data-room-link="area-r2"]')).toHaveCount(0);
  await page.goto('cdhub/history.html?bad#room=area-r1&back=javascript%3Aalert(1)');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await expect(page.locator('a[data-back]')).toHaveCount(0);
  await expect(page.locator('a.btn[href="./index.html#/round"]')).toHaveText('Back to the round');
});

test('temperature history for one room: another room\'s flagged reading (min above max) does not colour the calendar @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, guard);
  const f = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv');
  f.content = READINGS + 'rdg-2,area-r2,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,40.0,30.0,,camera,\n'; f.size = String(f.content.length);
  await page.goto('cdhub/history.html?all');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  expect(await page.evaluate(() => areaStatus('2026-01-05'))).not.toBe('ok');   // all rooms: R2 is flagged
  await page.goto('cdhub/history.html?one#room=area-r1&back=%2Fround');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  expect(await page.evaluate(() => areaStatus('2026-01-05'))).toBe('ok');   // R1 only: within its limit
});

test('temperature history for one room: a day with no reading for that room is not shown as in limit because another room was read @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, guard);
  expect(await page.evaluate(() => areaStatus('2026-01-05'))).toBe('ok');   // all rooms: R1 was read, in limit
  await page.goto('cdhub/history.html?two#room=area-r2&back=%2Fround');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  expect(await page.evaluate(() => areaStatus('2026-01-05'))).toBe('');   // R2 only: no reading that day
});
