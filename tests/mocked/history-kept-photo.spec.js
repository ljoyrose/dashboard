// Temperature history (29 Nov 2026): a photo staff kept with a reading (a spot check: BLD-links role evidence, from
// area_reading to files) shows as a small thumbnail beside that reading, on the day panel, the round tiles and the month
// report, and opens the full photo in Drive. A reading with no kept photo shows none. Pretend Drive only; invented rows.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const PHOTO = 'drvPhotoKeptAbc123XYZ';
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\narea-r2,R2,2\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note\n'
  + 'rdg-1,area-r1,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,12.0,15.0,,camera,\n'
  + 'rdg-2,area-r2,2026-01-05T09:05:00Z,2026-01-05T00:00:00+00:00,13.0,16.0,,typed,\n'
  + 'rdg-3,area-r2,2026-01-05T16:05:00Z,2026-01-05T12:00:00+00:00,13.5,16.5,,camera,\n';
const FILES = 'id,kind,mime,drive_file_id,taken_on\nfile-1,photo,image/jpeg,' + PHOTO + ',2026-01-05\nfile-2,photo,image/jpeg,drvPhotoEndedLink0001,2026-01-05\n';
// rdg-3's link is ended (to_date), so it shows no photo
const LINKS = 'id,from_table,from_id,role,to_table,to_id,from_date,to_date,set_by\n'
  + 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,,\n'
  + 'lnk-9,area_reading,rdg-1,evidence_checked,files,file-1,2026-01-06,,Staff\n'
  + 'lnk-2,area_reading,rdg-3,evidence,files,file-2,2026-01-05,2026-01-06,\n';

async function open(page, guard, hash) {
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
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html' + (hash || ''));
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
}

test('kept photo @regression @live: a reading with a kept photo shows a thumbnail that opens the full photo; others show none', async ({ page, guard }) => {
  await open(page, guard);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  const tiles = page.locator('.rtile');
  const r1 = tiles.filter({ hasText: 'R1' }), r2 = tiles.filter({ hasText: 'R2' });
  const thumb = r1.locator('a.evph[data-ev-photo="' + PHOTO + '"]');
  await expect(thumb).toHaveCount(1);
  await expect(thumb).toHaveAttribute('href', 'https://drive.google.com/file/d/' + PHOTO + '/view');
  await expect(thumb).toHaveAttribute('target', '_blank');
  await expect(thumb.locator('img')).toHaveAttribute('src', /^blob:/, LOADED);   // bytes read with the signed-in token
  await expect(r2.locator('a.evph')).toHaveCount(0);                              // typed reading, and an ended link: no photo
  // the month report carries it in the result cell, for the print
  await page.getByRole('button', { name: 'Report' }).click();
  const rep = page.locator('#repOut .rep-room[data-unit="area-r1"] tbody tr').first();
  await expect(rep.locator('a.evph[data-ev-photo="' + PHOTO + '"] img')).toHaveAttribute('src', /^blob:/, LOADED);
  await expect(page.locator('#repOut .rep-room[data-unit="area-r2"] a.evph')).toHaveCount(0);
});

test('kept photo @regression: a photo Drive will not give shows the word Photo, still linking to the full photo', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 403/);
  await page.route(new RegExp(PHOTO + '\\?alt=media'), (route) => route.fulfill({ status: 403, body: 'no' }));
  await open(page, guard);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  const thumb = page.locator('.rtile').filter({ hasText: 'R1' }).locator('a.evph');
  await expect(thumb).toHaveText('Photo', LOADED);
  await expect(thumb).toHaveAttribute('href', 'https://drive.google.com/file/d/' + PHOTO + '/view');
});

// The owner 17 Dec 2026: in the printed temperatures report, P opens the photo, and an optional Photo evidence page lists each
// kept photo with its room, date, slot, reading, and who checked it and when. The photos are fetched only for that page.
test('@regression the printed report: P opens the kept photo, and Photo evidence lists it with its reading and who checked it', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => TempsReport.photos());   // the Photo evidence pages are their own file, loaded on Print
  const out = await page.evaluate(() => {
    const rep = document.createElement('div'); rep.id = 'report-test'; document.body.appendChild(rep);
    rep.innerHTML = TempsReport.build({ period: 'month', year: 2026, month: 0, summary: false, table: true, photos: true });
    evLoad(rep);
    return { p: rep.querySelector('[data-rp="table"] td a') && rep.querySelector('[data-rp="table"] td a').getAttribute('href'),
      pages: rep.querySelectorAll('[data-rp="photos"]').length, rows: Array.from(rep.querySelectorAll('.rp-ph')).map((x) => x.textContent) };
  });
  expect(out.p).toBe('https://drive.google.com/file/d/' + PHOTO + '/view');
  expect(out.pages).toBe(1);
  expect(out.rows).toEqual([expect.stringContaining('5 Jan · R1 · AM')]);
  expect(out.rows[0]).toContain('12.0–15.0 °C');
  expect(out.rows[0]).toContain('Checked by Staff, 6 Jan 2026');
  await expect(page.locator('#report-test .rp-ph img')).toHaveAttribute('src', /^blob:/, LOADED);
  /* not ticked: no photo page, and nothing fetched for it */
  const none = await page.evaluate(() => TempsReport.build({ period: 'month', year: 2026, month: 0, summary: false, table: true, photos: false }));
  expect(none).not.toContain('data-rp="photos"');
});

// Bugbot on #1502: the checker is saved as a person's id; the print never shows an id, and a check counts only for the
// reading it was made on.
test('@regression Photo evidence never prints a checker id, and a check on another reading does not count', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => TempsReport.photos());
  const rows = await page.evaluate((ph) => {
    const k = Object.keys(EVCHK)[0]; EVCHK[k] = { by: 'stf-12', on: '2026-01-06' };
    const a = TempsReport.build({ period: 'month', year: 2026, month: 0, summary: false, table: false, photos: true });
    EVCHK = { ['rdg-2|' + ph]: { by: 'Staff', on: '2026-01-06' } };
    const b = TempsReport.build({ period: 'month', year: 2026, month: 0, summary: false, table: false, photos: true });
    const t = (h) => { const d = document.createElement('div'); d.innerHTML = h; return Array.from(d.querySelectorAll('.rp-ph')).map((x) => x.textContent)[0]; };
    return [t(a), t(b)];
  }, PHOTO);
  expect(rows[0]).toContain('Checked, 6 Jan 2026');
  expect(rows[0]).not.toContain('stf-12');
  expect(rows[1]).toContain('Not checked yet');
});

// 18 Dec 2026 (OV13, the speed rule): the Photo evidence pages are their own file, fetched only on a print that asks for them.
test('@regression temps-report-photos.js is not fetched until a print asks for Photo evidence', async ({ page, guard }) => {
  const asked = [];
  page.on('request', (r) => { if (/temps-report-photos\.js/.test(r.url())) asked.push(r.url()); });
  await open(page, guard);
  await page.evaluate(() => TempsReport.build({ period: 'month', year: 2026, month: 0, summary: true, table: true, photos: false }));
  expect(asked).toHaveLength(0);
  /* Print with Photo evidence ticked: the file is fetched, the pages built, the photos loaded, then one print */
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('#rpMonth').selectOption('0');
  await panel.locator('#rpYear').selectOption('2026');
  await panel.locator('#rpPhotos').check();
  await panel.locator('#rpGo').click();
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
  expect(asked).toHaveLength(1);
  await expect(page.locator('#report [data-rp="photos"] .rp-ph')).toHaveCount(1);
  await expect(panel.locator('#rpGo')).toBeEnabled();
});
