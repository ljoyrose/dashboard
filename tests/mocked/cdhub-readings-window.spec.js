// Room temperatures by date: the hub keeps the last 400 days; older rows are read again the first time a page needs them.
// Invented rows only; pretend Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { compOpen } = require('../support/tabs');

const H = 'id,tenant_id,area_id,reading_type,min_c,max_c,spot_c,precision_dp,period_start,taken_at,taken_by,device_id,reset_after_reading,applied_limit_id,in_range,compliant,mitigation_required,corrects_id,mitigation_note';
const dayAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const row = (id, day, min, max) => [id, 'ten-test', 'area-1', 'temperature', min, max, '', '1', day + 'T00:00:00+00:00', day + 'T08:00:00Z', 'Sample Staff', '', '', '', '', '', '', '', ''].join(',');
function put(world, name, content) { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = content; f.size = String(content.length); }
const OLD = dayAgo(500), NEW = dayAgo(10);
function readings(world) {
  put(world, 'BLD-area_reading.csv', [H, row('rdg-new', NEW, '15.0', '22.0'), row('rdg-old', OLD, '23.0', '16.0'), 'rdg-undated,ten-test,area-1,temperature,15.0,22.0,,1,,,Sample Staff,,,,,,,,'].join('\r\n') + '\r\n');
}
const ids = (page) => page.evaluate(() => (T['BLD-area_reading.csv'] || []).map((r) => r.id).sort());
const fileReads = (page, sink) => page.on('request', (r) => { if (/alt=media/.test(r.url()) && r.url().includes(sink.id)) sink.n++; });

test('the hub keeps the last 400 days and undated rows; the manifest count is the whole file @regression', async ({ page, guard }) => {
  readings(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  expect(await ids(page)).toEqual(['rdg-new', 'rdg-undated']);
  expect(await page.evaluate(() => LOAD.rowCounts.area_reading)).toBe(3);
  expect(await page.evaluate(() => RD.all)).toBe(false);
});

test('the window parser gives the same rows as the plain parser for the days it keeps @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(() => {
    const txt = 'id,area_id,period_start,taken_at,note\r\na,x,2020-01-01T00:00:00Z,,"q ""one"", two"\r\nb,x,,2026-12-01T09:00:00Z,  b  \r\nc,x,,,\r\n\r\n';
    return { all: JSON.stringify(parseReadingsFrom(txt, '0000-00-00')) === JSON.stringify(parseCSV(txt)), some: parseReadingsFrom(txt, '2026-01-01').map((x) => x.id), total: RD.total };
  });
  expect(r).toEqual({ all: true, some: ['b', 'c'], total: 3 });
});

test('Today and The round on today read the file once; Yearly print and an older Round date read the older rows first @regression', async ({ page, guard }) => {
  readings(guard.world);
  const f = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv'), reads = { id: f.id, n: 0 };
  fileReads(page, reads);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => go('round'));
  await page.evaluate(() => go('today'));
  expect(reads.n).toBe(1);
  await page.evaluate((d) => { CD._roundDate = d; go('round'); }, OLD);
  await expect(page.locator('#main h2').first()).toHaveText('The round');
  await expect(page.locator('#rdate')).toHaveValue(OLD);
  expect(reads.n).toBe(2);
  expect(await ids(page)).toEqual(['rdg-new', 'rdg-old', 'rdg-undated']);
  await page.evaluate(() => go('yearly'));
  expect(reads.n).toBe(2);   // kept for the visit
});

test('older readings that cannot be read say so, and Try again reads them @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 500/);
  readings(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  const f = guard.world.files.find((x) => x.name === 'BLD-area_reading.csv');
  guard.world.failFor = f.id; guard.world.failWith = { status: 500, reason: 'backendError', message: 'Pretend failure', times: 50 };
  await page.evaluate(() => go('yearly'));
  await expect(page.locator('#cdWait [data-old-fail]')).toHaveText('Older readings could not be read. Try again', { timeout: 20000 });
  guard.world.failWith = null;
  await page.locator('[data-old-retry]').click();
  await expect(page.locator('#cdWait')).toHaveCount(0, { timeout: 20000 });
  expect(await ids(page)).toEqual(['rdg-new', 'rdg-old', 'rdg-undated']);
});

test('the data checks cover the window; Check all years reads older rows and checks them too @regression', async ({ page, guard }) => {
  readings(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  expect(await page.evaluate(() => CD.tempSwaps.map((x) => x.id))).toEqual([]);   // the swapped reading is 500 days old
  await page.evaluate(() => go('compliance'));
  await compOpen(page, 'checksCard');   // its sections sit on Compliance tabs
  const b = page.locator('[data-old-all]').first();
  await expect(b).toHaveText('Check all years');
  await b.click();
  await expect.poll(() => page.evaluate(() => CD.tempSwaps.map((x) => x.id))).toEqual(['rdg-old']);
  await expect(page.locator('[data-old-all]')).toHaveCount(0);
});

test('the copy kept on the device holds the window only, after older rows were read @regression', async ({ page, guard }) => {
  readings(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => readingsAll());
  expect(await ids(page)).toEqual(['rdg-new', 'rdg-old', 'rdg-undated']);
  await page.evaluate(() => copyPut({ at: new Date().toISOString(), tables: tablesForCopy(), rd: { from: RD.from, total: RD.total } }));
  const kept = await page.evaluate(() => copyGet().then((c) => c.tables['BLD-area_reading.csv'].map((r) => r.id).sort()));
  expect(kept).toEqual(['rdg-new', 'rdg-undated']);
});

test('Temperature history holds the year on screen; another year button reads that year, with every year offered @regression', async ({ page, guard }) => {
  const y = 2026, last = '2025-06-15', now = '2026-06-14';
  await page.clock.setFixedTime(new Date('2026-06-15T10:00:00Z'));
  put(guard.world, 'BLD-area_reading.csv', [H, row('rdg-now', now, '15.0', '22.0'), row('rdg-last', last, '15.0', '22.0'), row('rdg-old', (y - 4) + '-03-02', '15.0', '22.0')].join('\r\n') + '\r\n');
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
  await HUBS.cdhub.open(page, guard);
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', { timeout: 20000 });
  const days = () => page.evaluate(() => Object.keys(AREA_DAYS).sort());
  expect(await days()).toEqual([now]);
  await expect(page.locator('.yr-btn[data-yr="' + (y - 4) + '"]')).toHaveCount(1);   // the first year with a reading is still offered
  await page.locator('.yr-btn[data-yr="' + (y - 1) + '"]').click();
  await expect.poll(days, { timeout: 20000 }).toEqual([last]);
  await expect(page.locator('.yr-btn[data-yr="' + (y - 1) + '"]')).toHaveClass(/\bon\b/);
});

test('Temperature history on the first day of a year holds that year and the day either side; the button for the year before reads that year and its edges @regression', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'));
  put(guard.world, 'BLD-area_reading.csv', [H, row('rdg-eve', '2026-12-31', '15.0', '22.0'), row('rdg-new', '2027-01-01', '15.0', '22.0'), row('rdg-mid', '2026-06-15', '15.0', '22.0'), row('rdg-far', '2025-12-30', '15.0', '22.0')].join('\r\n') + '\r\n');
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
  await HUBS.cdhub.open(page, guard);
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', { timeout: 20000 });
  const days = () => page.evaluate(() => Object.keys(AREA_DAYS).sort());
  expect(await days()).toEqual(['2026-12-31', '2027-01-01']);
  await expect(page.locator('.yr-btn[data-yr="2027"]')).toHaveClass(/\bon\b/);
  await page.locator('.yr-btn[data-yr="2026"]').click();
  await expect.poll(days, { timeout: 20000 }).toEqual(['2026-06-15', '2026-12-31', '2027-01-01']);
  await expect(page.locator('.yr-btn[data-yr="2025"]')).toHaveCount(1);
});
