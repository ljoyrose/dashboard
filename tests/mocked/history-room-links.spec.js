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
