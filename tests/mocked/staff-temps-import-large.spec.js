// Large temperature imports (the owner 29 Nov 2026: "the size of the file crashed Chrome"). Generated pretend files only:
// pretend rooms and thermometers, fake code and fake save address.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-a', code: 'Room A', group_sort: '2' }, { id: 'area-h', code: 'Room B', group_sort: '3' }],
  subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  // an OLD slot already filled (entered months ago): only a read of the file's own days can see it
  area_reading: [{ id: 'rdg-old', area_id: 'area-a', thermometer_id: 'thm-a', period_start: '2026-03-01 00:00', taken_at: '2026-03-01T09:00:00Z', min_c: '12.0', max_c: '18.0' }],
  thermometer: [{ id: 'thm-a', name: 'A1', area_id: 'area-a' }, { id: 'thm-b1', name: 'B1', area_id: 'area-h' }, { id: 'thm-b2', name: 'B2', area_id: 'area-h' }],
  requirement: []
};

async function setup(page) {
  const sent = [], lists = [], reads = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }, { key: 'sensor_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      let rows = TABLES[b.table] || [];
      if (b.table === 'area_reading') {
        reads.push(b.filter || null);
        const f = b.filter || {};
        rows = rows.filter((r) => { const d = String(r.taken_at || '').slice(0, 10); return (!f.from || d >= f.from) && (!f.to || d <= f.to); });
      }
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows, tables: TABLES, role: 'OWNER' } } });
    }
    if (b.action === 'add_many') {
      lists.push(b.items.length);
      const items = b.items.map((it) => { sent.push(it); return { request_id: it.request_id, ok: true, result: { status: 'saved', id: 'x' + sent.length } }; });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'many', items } } });
    }
    sent.push(b); lists.push(1);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'x' + sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  return { sent, lists, reads };
}

/** n readings rows, 6 a day (3 thermometers x 2 slots), going back day by day from 11 Nov 2026. */
function readingsCsv(n) {
  const lines = ['date,room,thermometer,slot,min,max,room_empty,note'], end = Date.parse('2026-11-11T12:00:00Z');
  const th = [['Room A', 'A1'], ['Room B', 'B1'], ['Room B', 'B2']];
  for (let i = 0; i < n; i++) {
    const d = new Date(end - Math.floor(i / 6) * 864e5).toISOString().slice(0, 10), t = th[i % 3];
    lines.push([d, t[0], t[1], (i % 6) < 3 ? 'overnight' : 'day', '12.0', '18.5', '', ''].join(','));
  }
  return lines.join('\n') + '\n';
}

test('a large readings file: a short preview, an old filled slot is found, rows go 25 at a time with progress @regression @live', async ({ page }) => {
  test.setTimeout(120000);
  const net = await setup(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('cdhub/staff/#m/temperature');
  await page.getByRole('button', { name: 'Import readings', exact: true }).click();
  const n = 3000;   // 500 days back to 30 Jun 2025; includes the filled 1 Mar 2026 overnight slot for A1
  await page.locator('[data-timp-file]').setInputFiles({ name: 'readings.csv', mimeType: 'text/csv', buffer: Buffer.from(readingsCsv(n)) });
  await expect(page.locator('[data-timp-count]')).toHaveText((n - 1) + ' of ' + n + ' rows ready to import; the others show the reason and will not be saved. Each is saved as typed; its entry time shows it was entered later.', { timeout: 60000 });
  await expect(page.locator('[data-timp-why]')).toHaveText('Not imported: already recorded for that slot 1.');
  // the page draws a bounded preview, never one row per line (main drew all 3000)
  const shown = await page.locator('.tg-tab tbody tr').count();
  expect(shown).toBeLessThanOrEqual(250);
  await expect(page.locator('.tg-tab tbody tr[data-ok="0"]')).toContainText('already recorded for that slot');
  await expect(page.locator('[data-timp-more]')).toHaveText((n - shown) + ' more rows checked and not shown.');
  // which slots are filled was read for the file's own days, in blocks, from the first day to today
  const windows = net.reads.filter((f) => f && f.from && f.to && f.to <= '2026-11-12');
  expect(windows.map((f) => f.from).sort()[0]).toBe('2025-06-30');
  expect(windows.map((f) => f.to).sort().pop()).toBe('2026-11-12');
  expect(windows.length).toBeGreaterThan(20);   // 3-week blocks, so no read is cut short at the script's row limit
  expect(net.sent).toHaveLength(0);   // nothing saved before the press
  await page.locator('[data-timp-go]').click();
  await expect(page.locator('[data-timp-done]')).toHaveText('Imported ' + (n - 1) + ' of ' + (n - 1) + '.', { timeout: 90000 });
  expect(net.sent).toHaveLength(n - 1);
  expect(Math.max(...net.lists)).toBe(25);            // list saves of 25, never one request per row
  expect(net.lists.length).toBe(Math.ceil((n - 1) / 25));
  expect(net.sent.every((it) => it.table === 'area_reading')).toBe(true);
  // a row a week or more old goes with the script's "save anyway"; this week's rows do not
  expect(net.sent.filter((it) => it.fields.period_start < '2026-11-05').every((it) => it.fields.confirm_unusual === 'yes')).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a large sensor file (50,000 lines): one row per day, a short preview, saved 25 days at a time @regression', async ({ page }) => {
  test.setTimeout(120000);
  const net = await setup(page);
  await page.goto('cdhub/staff/#m/temperature');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const lines = ['Timestamp for sample frequency every 1 min min,Temperature_Celsius,Relative_Humidity'], start = Date.parse('2026-08-01T00:00:00Z');
  for (let i = 0; i < 50000 * 3; i += 3) lines.push(new Date(start + i * 60000).toISOString().replace('T', ' ').slice(0, 19) + ',' + (12 + (i % 70) / 10).toFixed(1) + ',55.0');
  await page.getByLabel('Room').selectOption('area-a');
  await page.getByLabel('File to import').setInputFiles({ name: 'sensor.csv', mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n') + '\n') });
  await expect(page.getByText('105 days.')).toBeVisible({ timeout: 60000 });
  expect(await page.locator('.tg-tab tbody tr').count()).toBe(50);
  await expect(page.getByText('55 more days read and not shown.')).toBeVisible();
  await page.getByRole('button', { name: 'Save 105 days' }).click();
  await expect(page.getByText('105 saved.')).toBeVisible({ timeout: 60000 });
  expect(net.lists).toEqual([25, 25, 25, 25, 5]);
  expect(net.sent[0].fields).toMatchObject({ area_id: 'area-a', day: '2026-08-01', source: 'govee' });
});

// OVERSEER 13 acceptance (29 Nov 2026): a 12-month Govee export at real density (one sample a minute, 525,600 lines) reads
// on a phone-sized Chrome without crashing; time and memory are measured (Chrome's own counters, CPU slowed 4x like a
// phone). The file is built in the page as a Blob (outside the page's memory, like a file picked on a phone), so the
// numbers are what the import itself uses.
test('a 12-month sensor file at one sample a minute reads on a phone-sized screen; time and memory measured @regression', async ({ page }) => {
  test.setTimeout(240000);
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto('cdhub/staff/#m/temperature');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const size = await page.evaluate(() => {
    const parts = ['Timestamp for sample frequency every 1 min min,Temperature_Celsius,Relative_Humidity\n'], start = Date.parse('2025-11-01T00:00:00Z');
    let chunk = '';
    for (let i = 0; i < 525600; i++) {
      chunk += new Date(start + i * 60000).toISOString().replace('T', ' ').slice(0, 19) + ',' + (12 + (i % 70) / 10).toFixed(1) + ',55.0\n';
      if (chunk.length > 1e6) { parts.push(new Blob([chunk])); chunk = ''; }
    }
    parts.push(chunk);
    window.__govee = new File(parts, 'sensor.csv', { type: 'text/csv' });
    return window.__govee.size;
  });
  expect(size).toBeLessThan(20 * 1024 * 1024);   // under the screen's 20 MB file limit
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const heap = async () => { const m = (await cdp.send('Performance.getMetrics')).metrics; return m.find((x) => x.name === 'JSHeapUsedSize').value; };
  const before = await heap();
  let peak = before;
  const poll = setInterval(() => { heap().then((v) => { if (v > peak) peak = v; }, () => {}); }, 100);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.evaluate(() => {
    const inp = document.querySelector('input[type=file][aria-label="File to import"]'), dt = new DataTransfer();
    dt.items.add(window.__govee); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('365 days.')).toBeVisible({ timeout: 180000 });
  const ms = Date.now() - t0;
  clearInterval(poll);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.send('HeapProfiler.collectGarbage');
  const after = await heap();
  console.log('12-month Govee on phone: ' + (size / 1e6).toFixed(1) + ' MB file, ' + ms + ' ms (CPU 4x slower), JS heap ' + Math.round(before / 1e6) + ' MB before, peak ' + Math.round(peak / 1e6) + ' MB, ' + Math.round(after / 1e6) + ' MB kept after');
  expect(await page.locator('.tg-tab tbody tr').count()).toBe(50);
  expect(peak - before).toBeLessThan(120e6);   // read a piece at a time: never the whole file and its lines at once
  expect(after - before).toBeLessThan(10e6);   // only one row per day is kept
  expect(ms).toBeLessThan(60000);
});
