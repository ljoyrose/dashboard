const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-02-12T20:00:00');

function world(o) {
  let rooms = 'id,code,group_sort\n';
  for (let i = 1; i <= o.rooms; i++) rooms += 'area-r' + i + ',Room ' + i + ',' + i + '\n';
  const bands = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
  let rd = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note,room_empty,corrects_id\n', n = 0, out = 0;
  let files = 'id,kind,mime,drive_file_id,taken_on\n', links = 'id,from_table,from_id,role,to_table,to_id,from_date,to_date\n';
  for (let d = 1; d <= 31; d++) {
    const day = '2026-01-' + String(d).padStart(2, '0');
    for (let i = 1; i <= o.rooms; i++) {
      for (const [h, ps] of [['09', '00'], ['16', '12']]) {
        n++;
        const bad = d <= o.badDays;
        if (bad) out++;
        rd += 'rdg-' + n + ',area-r' + i + ',' + day + 'T' + h + ':00:00Z,' + day + 'T' + ps + ':00:00+00:00,' + (bad ? '4.0,30.0' : '12.0,15.0') + ',,typed,' + (bad ? 'Heater checked and door closed then rechecked an hour later' : '') + ',,\n';
        if (n <= (o.photos || 0)) {
          files += 'file-' + n + ',photo,image/jpeg,drvPhotoKept' + String(n).padStart(8, '0') + 'X,' + day + '\n';
          links += 'lnk-' + n + ',area_reading,rdg-' + n + ',evidence,files,file-' + n + ',' + day + ',\n';
        }
      }
    }
  }
  return { rooms, bands, rd, out, files, links };
}

async function open(page, guard, o) {
  const w = world(o);
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content, mimeType) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: mimeType || 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', w.rooms);
  upsert('bld-readings', 'BLD-area_reading.csv', w.rd);
  upsert('bld-band', 'BLD-temperature_band.csv', w.bands);
  if (o.photos) {
    upsert('bld-links', 'BLD-links.csv', w.links);
    upsert('bld-files', 'BLD-files.csv', w.files);
    for (let i = 1; i <= o.photos; i++) upsert('drvPhotoKept' + String(i).padStart(8, '0') + 'X', 'kept-' + i + '.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  }
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('#rpMonth').selectOption('0');
  await panel.locator('#rpYear').selectOption('2026');
  if (o.photos) await panel.locator('#rpPhotos').check();
  await panel.locator('#rpGo').click();
  await page.emulateMedia({ media: 'print' });
  return w;
}

async function paper(page) {
  const pages = await page.evaluate(() => [...document.querySelectorAll('#report .rp-page')].map((pg) => {
    const cs = getComputedStyle(pg), box = pg.getBoundingClientRect();
    const items = pg.querySelectorAll('li, tbody tr, .rp-foot, .rp-ph');
    const lost = [...items].filter((el) => el.getBoundingClientRect().bottom > box.bottom + 0.5).length;
    return { kind: pg.dataset.rp, cont: !!pg.dataset.rpCont, overflow: cs.overflowY, height: cs.height, minHeight: cs.minHeight, zoom: Number(pg.style.zoom || '1'), lost, foot: pg.querySelectorAll('.rp-foot').length };
  }));
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  return { pages, sheets };
}

for (const [rooms, badDays] of [[20, 31], [40, 1], [45, 1], [60, 1], [20, 2]]) {
  test(`temperature print, ${rooms} rooms with ${badDays} bad day(s): no line is cut, no page is hidden-overflow, shrink stays at 85% or more`, async ({ page, guard }) => {
    const w = await open(page, guard, { rooms, badDays });
    await expect(page.locator('#report [data-rp="table"] li')).toHaveCount(w.out);
    const r = await paper(page);
    for (const p of r.pages) {
      expect(p.overflow, JSON.stringify(p)).not.toBe('hidden');
      expect(p.lost, JSON.stringify(p)).toBe(0);
      expect(p.zoom, JSON.stringify(p)).toBeGreaterThanOrEqual(0.85);
      expect(p.foot, JSON.stringify(p)).toBe(1);
    }
    expect(r.sheets).toBeGreaterThanOrEqual(r.pages.length);
  });
}

test('temperature print, a long list: continued pages carry the heading with "(continued)"', async ({ page, guard }) => {
  await open(page, guard, { rooms: 20, badDays: 31 });
  expect(await page.locator('#report [data-rp-cont]').count()).toBeGreaterThan(1);
  await expect(page.locator('#report [data-rp-cont] .rp-out > b').first()).toHaveText('Outside the limit, and what was done (continued)');
});

test('temperature print, a light month: one table page, not shrunk, no continued page', async ({ page, guard }) => {
  await open(page, guard, { rooms: 2, badDays: 0 });
  await expect(page.locator('#report [data-rp="table"]')).toHaveCount(1);
  await expect(page.locator('#report [data-rp-cont]')).toHaveCount(0);
  expect(await page.locator('#report [data-rp="table"]').evaluate((pg) => pg.style.zoom || '')).toBe('');
});

test('temperature print, more than 8 kept photos: every photo is on a page and none is cut', async ({ page, guard }) => {
  await open(page, guard, { rooms: 4, badDays: 0, photos: 11 });
  await expect(page.locator('#report [data-rp="photos"] .rp-ph')).toHaveCount(11);
  await expect(page.locator('#report [data-rp="photos"]')).toHaveCount(2);
  const r = await paper(page);
  for (const p of r.pages) { expect(p.overflow).not.toBe('hidden'); expect(p.lost, JSON.stringify(p)).toBe(0); }
});

for (const rooms of [0, 2]) {
  test(`temperature print, ${rooms} rooms in the month: as many sheets in the PDF as pages, no blank sheet`, async ({ page, guard }) => {
    await open(page, guard, { rooms, badDays: 0 });
    const r = await paper(page);
    expect(r.sheets).toBe(r.pages.length);
  });
}
