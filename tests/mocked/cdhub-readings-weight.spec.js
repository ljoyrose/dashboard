// Room temperatures at size: the hub's first screen and memory, and Temperature history's, with 35,000 and 100,000
// readings, 390 px wide, CPU 4x slower. Invented rows only; pretend Drive.
const { test, expect } = require('../support/test');

const AREAS = Array.from({ length: 26 }, (_, i) => 'area-' + (i + 1));
const AREA_CSV = 'id,code,grouping,group_sort,area_value,m2_confirmed,m2_note\r\n' + AREAS.map((a, i) => a + ',Test Room ' + (i + 1) + ',cabins,1,10,yes,invented').join('\r\n') + '\r\n';
const H = 'id,tenant_id,area_id,reading_type,min_c,max_c,spot_c,precision_dp,period_start,taken_at,taken_by,device_id,reset_after_reading,applied_limit_id,in_range,compliant,mitigation_required,corrects_id,mitigation_note,thermometer_id,read_method';
function readings(n) {
  const out = [H]; let i = 0;
  for (let d = 0; i < n; d++) {
    const day = new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
    for (const a of AREAS) for (const s of ['am', 'pm']) { if (i >= n) break; i++;
      out.push(['rdg-' + i, 'ten-test', a, 'temperature', (14 + (i % 50) / 10).toFixed(1), (22 + (i % 40) / 10).toFixed(1), '', '1',
        day + (s === 'am' ? 'T00:00:00+00:00' : 'T12:00:00+00:00'), day + (s === 'am' ? 'T08:12:00Z' : 'T17:40:00Z'), 'Sample Staff', '', '', '', '', '', '', '', '', 'th-' + a, 'typed'].join(',')); }
  }
  return out.join('\r\n') + '\r\n';
}
function put(world, name, content) { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = content; f.size = String(content.length); }
async function heapWatch(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Performance.enable');
  const w = { peak: 0, stop: false };
  w.done = (async () => { while (!w.stop) { try { const m = await cdp.send('Performance.getMetrics'); w.peak = Math.max(w.peak, m.metrics.find((x) => x.name === 'JSHeapUsedSize').value); } catch (e) { /* closing */ } await new Promise((r) => setTimeout(r, 100)); } })();
  return w;
}
const MB = 1048576;

// limits: today's file (35,000) and about five years at today's rate (100,000); heap in MB, first screen in ms
for (const [n, heap, first] of [[35000, 90, 5000], [100000, 100, 5000]]) {
  test(`hub with ${n} readings: first screen under ${first / 1000} s and memory under ${heap} MB, also when opened again from the copy @regression`, async ({ page, guard }) => {
    test.setTimeout(180000);
    put(guard.world, 'BLD-area.csv', AREA_CSV); put(guard.world, 'BLD-area_reading.csv', readings(n));
    await page.setViewportSize({ width: 390, height: 844 });
    const w = await heapWatch(page);
    await page.goto('cdhub/');
    await expect(page.locator('#signinbtn')).toBeEnabled({ timeout: 60000 });
    const t0 = Date.now();
    await page.locator('#signinbtn').click();
    await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && document.querySelector('#main h2'), null, { timeout: 60000 });
    const t = Date.now() - t0;
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok', null, { timeout: 60000 });
    expect(await page.evaluate(() => T['BLD-area_reading.csv'].length)).toBeLessThan(26 * 2 * 402);
    await page.waitForTimeout(1500);   // the copy is written after the read
    await page.reload();
    await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !LOAD.copy, null, { timeout: 60000 }).catch(() => {});
    w.stop = true; await w.done;
    expect(t, 'first screen, ms').toBeLessThan(first);
    expect(Math.round(w.peak / MB), 'heap peak, MB').toBeLessThan(heap);
  });
}

for (const [n, heap, open] of [[35000, 125, 7000], [100000, 135, 7000]]) {
  test(`Temperature history with ${n} readings: open under ${open / 1000} s and memory under ${heap} MB @regression`, async ({ page, guard }) => {
    test.setTimeout(180000);
    put(guard.world, 'BLD-area.csv', AREA_CSV); put(guard.world, 'BLD-area_reading.csv', readings(n));
    await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'date,time,room,temp\n' }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 60000 });
    const w = await heapWatch(page);
    const t0 = Date.now();
    await page.goto('cdhub/history.html');
    await expect(page.locator('#livepill')).toHaveText('Up to date', { timeout: 60000 });
    const t = Date.now() - t0;
    w.stop = true; await w.done;
    expect(t, 'open, ms').toBeLessThan(open);
    expect(Math.round(w.peak / MB), 'heap peak, MB').toBeLessThan(heap);
  });
}
