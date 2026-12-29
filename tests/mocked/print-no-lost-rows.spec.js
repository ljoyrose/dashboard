const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-02-12T20:00:00');
let ROOMS_N = 20, VALUES = '4.0,30.0';

function world() {
  let rooms = 'id,code,group_sort\n';
  for (let i = 1; i <= ROOMS_N; i++) rooms += 'area-r' + i + ',Room ' + i + ',' + i + '\n';
  const bands = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
  let rd = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note,room_empty,corrects_id\n', n = 0;
  for (let d = 1; d <= 31; d++) {
    const day = '2026-01-' + String(d).padStart(2, '0');
    for (let i = 1; i <= ROOMS_N; i++) {
      for (const [h, ps] of [['09', '00'], ['16', '12']]) {
        n++;
        rd += 'rdg-' + n + ',area-r' + i + ',' + day + 'T' + h + ':00:00Z,' + day + 'T' + ps + ':00:00+00:00,' + VALUES + ',,typed,Heater checked and door closed then rechecked an hour later,,\n';
      }
    }
  }
  return { rooms, bands, rd, n };
}

async function open(page, guard) {
  const w = world();
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', w.rooms);
  upsert('bld-readings', 'BLD-area_reading.csv', w.rd);
  upsert('bld-band', 'BLD-temperature_band.csv', w.bands);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  return w;
}

test('temperature print, a very full month: every outside reading line reaches the paper', async ({ page, guard }) => {
  const w = await open(page, guard);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('#rpMonth').selectOption('0');
  await panel.locator('#rpYear').selectOption('2026');
  await panel.locator('#rpGo').click();
  await page.emulateMedia({ media: 'print' });
  const res = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#report .rp-page').forEach((pg) => {
      const box = pg.getBoundingClientRect();
      const items = pg.querySelectorAll('li, tbody tr, .rp-foot');
      let lost = 0, last = null;
      items.forEach((el) => { const r = el.getBoundingClientRect(); if (r.bottom > box.bottom + 0.5) lost++; last = r.bottom; });
      out.push({ kind: pg.dataset.rp, cont: !!pg.dataset.rpCont, items: items.length, lost, zoom: Number(pg.style.zoom || '1'), pageBottom: box.bottom, lastBottom: last });
    });
    return out;
  });
  const lis = await page.locator('#report [data-rp="table"] li').count();
  expect(lis).toBe(w.n);
  for (const p of res) {
    expect(p.lost, JSON.stringify(p)).toBe(0);
    expect(p.zoom, JSON.stringify(p)).toBeGreaterThanOrEqual(0.7);
  }
  expect(res.filter((p) => p.cont).length).toBeGreaterThan(1);
  await expect(page.locator('#report [data-rp-cont] .rp-out > b').first()).toHaveText('Outside the limit, and what was done (continued)');
});

test('temperature print, a light month: one table page, not shrunk, no continued page', async ({ page, guard }) => {
  ROOMS_N = 2; VALUES = '12.0,15.0';
  await open(page, guard);
  ROOMS_N = 20; VALUES = '4.0,30.0';
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-rp-open]').click();
  const panel = page.locator('#rpPanel');
  await panel.locator('#rpMonth').selectOption('0');
  await panel.locator('#rpYear').selectOption('2026');
  await panel.locator('#rpGo').click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#report [data-rp="table"]')).toHaveCount(1);
  await expect(page.locator('#report [data-rp-cont]')).toHaveCount(0);
  expect(await page.locator('#report [data-rp="table"]').evaluate((pg) => pg.style.zoom || '')).toBe('');
});
