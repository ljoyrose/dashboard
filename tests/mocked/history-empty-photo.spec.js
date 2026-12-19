// Temperature history (the owner 19 Dec 2026: "check image of empty is still permitted and will show, as I may take an image to
// show the room was empty or take a background temp reading"). A photo kept with a slot marked Room empty shows beside it on the
// day view, the same as a photo kept with a reading. Pretend Drive; invented rows and a made-up Drive file id.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const DAY = '2026-01-12';
const PHOTO = 'FILE00000000000000000000E1';

async function open(page, guard) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content, mime) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: mime || 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', 'id,code,group_sort\narea-e,E1,1\n');
  upsert('bld-band', 'BLD-temperature_band.csv', 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n');
  upsert('bld-readings', 'BLD-area_reading.csv', 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,room_empty,read_method,mitigation_note\n'
    + `rd-e1,area-e,${DAY}T09:00:00Z,${DAY}T00:00:00+00:00,,,,yes,,\n`
    + `rd-e2,area-e,${DAY}T14:00:00Z,${DAY}T12:00:00+00:00,15.0,17.0,,yes,camera,\n`);
  upsert(PHOTO, 'empty-room.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  upsert(PHOTO + '2', 'empty-room-2.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  upsert('bld-files', 'BLD-files.csv', `id,drive_file_id,kind\nfil-1,${PHOTO},photo\nfil-2,${PHOTO}2,photo\n`);
  upsert('bld-links', 'BLD-links.csv', 'id,from_table,from_id,role,to_table,to_id,from_date,to_date\n'
    + `lk-1,area_reading,rd-e1,evidence,files,fil-1,${DAY},\nlk-2,area_reading,rd-e2,evidence,files,fil-2,${DAY},\n`);
  await page.clock.setFixedTime(new Date(`${DAY}T20:00:00`));
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
}

test('a photo kept with a slot marked Room empty shows beside it on the day view, with or without numbers @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page, guard);
  const tile = page.locator('.rtile').filter({ hasText: 'E1' });
  await expect(tile.locator(`[data-ev-photo="${PHOTO}"]`)).toHaveCount(1);       // AM: empty, no numbers, photo as proof
  await expect(tile.locator(`[data-ev-photo="${PHOTO}2"]`)).toHaveCount(1);      // PM: empty with a background reading
});
