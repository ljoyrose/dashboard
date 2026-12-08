// Temperatures on paper with the new record shapes (registers audit, 2 Dec 2026): a reading with a kept photo carries P in
// the room table; a reading taken while the room was empty carries E; a day with every slot marked empty is E in the summary,
// never a tick; a correction keeps the photo kept with its original. The year pack counts only the correction and shows
// "empty" for an empty day. Pretend Drive only; invented rows.
const { test, expect } = require('../support/test');
const Y = require('../../cdhub/yearly-print.js');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const PHOTO = 'drvPhotoKeptAbc123XYZ', PHOTO2 = 'drvPhotoOriginal0002';
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\narea-r2,R2,2\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note,room_empty,corrects_id\n'
  + 'rdg-1,area-r1,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,12.0,15.0,,camera,,,\n'
  + 'rdg-2,area-r2,2026-01-05T09:05:00Z,2026-01-05T00:00:00+00:00,,,,,,yes,\n'
  + 'rdg-3,area-r2,2026-01-05T16:05:00Z,2026-01-05T12:00:00+00:00,,,,,,yes,\n'
  + 'rdg-4,area-r1,2026-01-06T09:00:00Z,2026-01-06T00:00:00+00:00,11.0,14.0,,camera,,,\n'
  + 'rdg-5,area-r1,2026-01-06T11:00:00Z,,13.0,16.0,,typed,,,rdg-4\n'
  + 'rdg-6,area-r2,2026-01-06T09:00:00Z,2026-01-06T00:00:00+00:00,12.5,15.5,,typed,,yes,\n';
const FILES = 'id,kind,mime,drive_file_id,taken_on\nfile-1,photo,image/jpeg,' + PHOTO + ',2026-01-05\nfile-2,photo,image/jpeg,' + PHOTO2 + ',2026-01-06\n';
const LINKS = 'id,from_table,from_id,role,to_table,to_id,from_date,to_date\n'
  + 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,\n'
  + 'lnk-2,area_reading,rdg-4,evidence,files,file-2,2026-01-06,\n';

async function open(page, guard) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content, mimeType) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: mimeType || 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  upsert('bld-links', 'BLD-links.csv', LINKS);
  upsert('bld-files', 'BLD-files.csv', FILES);
  upsert(PHOTO, 'kept-photo.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  upsert(PHOTO2, 'kept-photo-2.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
}

test('Print / PDF: P marks a kept photo, E a reading while empty, an all-empty day is E not a tick, a correction keeps its photo @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('#rpMonth').selectOption('0');
  await panel.locator('#rpYear').selectOption('2026');
  await panel.locator('#rpGo').click();
  const tbl = page.locator('#report [data-rp="table"]');
  const row = (room, slot) => tbl.locator('tbody tr').filter({ has: page.locator('th.sl', { hasText: slot }) }).nth(room);
  const day = (tr, d) => tr.locator('td').nth(d - 1);
  await expect(day(row(0, 'AM'), 5)).toHaveText('12.0–15.0 P');          // kept photo
  await expect(day(row(0, 'AM'), 6)).toHaveText('13.0–16.0 P');          // the correction, with the photo kept with its original
  await expect(day(row(1, 'AM'), 6)).toHaveText('12.5–15.5 E');          // read while the room was empty
  await expect(day(row(1, 'AM'), 5)).toHaveText('empty');
  const cal = page.locator('#report [data-rp="summary"] .rp-cal[data-room="area-r2"]');
  await expect(cal.locator('.rd').nth(4)).toHaveText('E');                // 5 Jan: both slots empty, not a tick
  await expect(cal.locator('.rd').nth(4)).not.toHaveClass(/done/);
});

test('year pack: a corrected reading counts once at its corrected values, and an empty day says empty @regression', () => {
  const rows = READINGS.trim().split('\n'), h = rows[0].split(',');
  const readings = rows.slice(1).map((l) => Object.fromEntries(h.map((k, i) => [k, l.split(',')[i] || ''])));
  const ctx = {
    today: '2026-01-12', kennel: 'K', printed: 'x', types: [], logs: [], dogs: [],
    areas: [{ id: 'area-r1', name: 'R1', onSite: true }, { id: 'area-r2', name: 'R2', onSite: true }],
    tables: { 'BLD-area_reading.csv': readings }, dogName: () => '', areaName: (id) => (id === 'area-r1' ? 'R1' : 'R2')
  };
  const built = Y.build({ period: 'month', year: 2026, month: 0, ids: ['area_reading'], today: '2026-01-12' }, ctx);
  const html = built.html;
  expect(html).toContain('data-day="2026-01-06">13.0–16.0<');   // not 11.0, the corrected-away reading
  expect(html).toContain('data-day="2026-01-05">empty<');
  expect(Y.entryCounts(ctx, { period: 'month', year: 2026, month: 0, today: '2026-01-12' }).area_reading).toBe(5);   // 6 rows, one corrected away
});

test('year pack: a room marked empty on the month check day stays on the sheet, its empty days say empty @regression', () => {
  const rows = READINGS.trim().split('\n'), h = rows[0].split(',');
  const readings = rows.slice(1).map((l) => Object.fromEntries(h.map((k, i) => [k, l.split(',')[i] || ''])));
  const req = [
    { need_type: 'room.in_use', target_table: 'area', target_id: 'area-r2', from_date: '2026-01-01', to_date: '' },
    { need_type: 'room.empty', target_table: 'area', target_id: 'area-r2', from_date: '2026-01-08', to_date: '' }
  ];
  const ctx = {
    today: '2026-01-12', kennel: 'K', printed: 'x', types: [], logs: [], dogs: [],
    areas: [{ id: 'area-r1', name: 'R1', onSite: true }, { id: 'area-r2', name: 'R2', onSite: true }],
    tables: { 'BLD-area_reading.csv': readings, 'BLD-requirement.csv': req }, dogName: () => '', areaName: (id) => (id === 'area-r1' ? 'R1' : 'R2')
  };
  const html = Y.build({ period: 'month', year: 2026, month: 0, ids: ['area_reading'], today: '2026-01-12' }, ctx).html;
  const r2 = html.split('<tr><th>R2</th>')[1];
  expect(r2).toBeTruthy();                                           // not left out
  expect(r2.split('</tr>')[0]).toContain('data-day="2026-01-06">12.5–15.5<');   // its readings before it was empty
  expect(r2.split('</tr>')[0]).toContain('data-day="2026-01-09">empty<');
  expect(r2.split('</tr>')[0]).toContain('data-day="2026-01-13"><');              // a day not yet come stays blank
});

test('room temperature print is records only: no key, no sign-off line, and a year prints only months with readings @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('input[name="rpPeriod"][value="year"]').check();
  await panel.locator('#rpYear').selectOption('2026');
  await panel.locator('#rpGo').click();
  const rep = page.locator('#report');
  await expect(rep.locator('[data-rp="table"]')).toHaveCount(1);   // January only: the other months have no readings
  await expect(rep.locator('[data-rp="summary"]')).toHaveCount(1);
  await expect(rep.locator('.rp-key')).toHaveCount(0);
  await expect(rep).not.toContainText('Checked by');
  await expect(rep).not.toContainText('Signed');
  await expect(rep).not.toContainText('No room readings');
});
