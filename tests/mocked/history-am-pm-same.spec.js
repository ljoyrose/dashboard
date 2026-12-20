// AM = PM (20 Dec 2026, the owner, Q2): on the owner's Temperatures register a day whose AM and PM readings are exactly
// the same (both min and max) gets a small muted note, so a copied reading can be looked at. On screen only: never on
// the printed or PDF register. Empty and missed slots never count. Pretend Drive only; every row here is invented.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\n';
const NEEDS = 'id,tenant_id,need_type,target_table,target_id,from_date,to_date,source,set_by,set_on\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const R = [];
const add = (day, slot, min, max) => R.push([day, slot, min, max]);
add('2026-01-05', 'am', '18.0', '22.0'); add('2026-01-05', 'pm', '18.0', '22.0');   // the same: marked
add('2026-01-06', 'am', '18.0', '22.0'); add('2026-01-06', 'pm', '18.0', '22.5');   // max differs: not marked
add('2026-01-07', 'am', '17.0', '22.0'); add('2026-01-07', 'pm', '18.0', '22.0');   // min differs: not marked
add('2026-01-08', 'am', '19.0', '21.0');                                            // PM not read: not marked
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method\n'
  + R.map((r, i) => ['rdg-' + i, 'area-r1', r[0] + 'T' + (r[1] === 'am' ? '09' : '16') + ':00:00Z', r[0] + 'T' + (r[1] === 'am' ? '00' : '12') + ':00:00+00:00', r[2], r[3], '', 'typed'].join(',')).join('\n') + '\n';

async function open(page, guard) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-req', 'BLD-requirement.csv', NEEDS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,reading_kind,max_temp,min_temp,realfeel_max_temp,rain_value,cloud_cover_pct,wind_kmh\n' }));
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.getByRole('button', { name: 'Report' }).click();
  await page.locator('#repMonth').selectOption('2026-0');
}
const dayCell = (page, words) => page.locator('#repOut .rep-room[data-unit="area-r1"] tbody td.rep-d').filter({ hasText: new RegExp('^' + words + '(AM = PM)?$') });
const note = (cell) => cell.evaluate((td) => { const a = getComputedStyle(td, '::after'); return a.display === 'none' ? '' : a.content.replace(/^none$/, ''); });

test('@regression AM = PM: the owner register marks only a day whose AM and PM min and max are exactly the same', async ({ page, guard }) => {
  await open(page, guard);
  await expect(dayCell(page, '5 Jan')).toHaveCount(1);
  expect(await dayCell(page, '5 Jan').evaluate((td) => td.textContent)).toBe('5 Jan');   // the date text itself is unchanged
  expect(await note(dayCell(page, '5 Jan'))).toBe('"AM = PM"');
  for (const d of ['6 Jan', '7 Jan', '8 Jan']) expect(await note(dayCell(page, d))).toBe('');
  await expect(page.locator('#repOut td[data-ampm]')).toHaveCount(1);
});

test('@regression AM = PM: never on the printed or PDF register', async ({ page, guard }) => {
  await open(page, guard);
  expect(await note(dayCell(page, '5 Jan'))).toBe('"AM = PM"');
  await page.emulateMedia({ media: 'print' });
  expect(await note(dayCell(page, '5 Jan'))).toBe('');
  await page.evaluate(() => document.body.classList.add('print-report'));
  expect(await note(dayCell(page, '5 Jan'))).toBe('');
});
