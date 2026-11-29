// Staff Temps "Read with camera" on the common black-framed min/max unit (29 Nov 2026: the owner's thermometer said
// "The camera could not read it"). A pretend camera shows a drawn screen of that layout: big 20.2 on the left, MAX 23.9
// top right, MIN 17.5 bottom right, a -50~70 range label above the screen. Drawn pixels only, no photo; fake code and
// fake save address only. The numbers fill the boxes for the person to check; nothing is saved until Save.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-1', code: 'Room A', group_sort: '1' }], subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [],
  area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [], area_reading: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '30' }],
  thermometer: [{ id: 'thm-1', name: 'Room A', area_id: 'area-1' }],
  requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-1', from_date: '2025-01-01', to_date: '' }]
};

async function setup(page) {
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'STAFF' } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'rdg-' + sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  return sent;
}

/** A pretend camera: a 640 x 480 picture with the drawn screen where the page's guide frame sits (the frame is 88% of the
 *  visible width, 2.2:1, centred; the 3:4 view shows the middle 360 px of the 640). */
async function cameraShowing(page, shot) {
  await page.evaluate(({ g, W, H }) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480;
    const cx = c.getContext('2d'), pic = cx.createImageData(W, H);
    for (let i = 0; i < g.length; i++) { pic.data[i * 4] = pic.data[i * 4 + 1] = pic.data[i * 4 + 2] = g[i]; pic.data[i * 4 + 3] = 255; }
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; tmp.getContext('2d').putImageData(pic, 0, 0);
    const draw = () => { cx.fillStyle = '#1c1c1c'; cx.fillRect(0, 0, 640, 480); cx.drawImage(tmp, 162, 168, 316, 144); };
    draw(); setInterval(draw, 40);
    window.__tracks = [];
    navigator.mediaDevices.getUserMedia = () => { const s = c.captureStream(25); window.__tracks.push(...s.getTracks()); return Promise.resolve(s); };
  }, shot);
}

async function drawn(opts) {
  const { common } = await import('../../cdhub/staff/modules/temperature/test/synth.mjs');
  const s = common({ W: 440, H: 200, ...opts });
  return { g: Array.from(s.g), W: s.W, H: s.H };
}

test('Read with camera on the common min/max unit fills MAX 23.9 and MIN 17.5 to check, and saves only on Save @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card .nm', { hasText: 'Room A' }).click();
  await cameraShowing(page, await drawn({ max: '23.9', min: '17.5', now: '20.2' }));
  await page.getByRole('button', { name: 'Read with camera' }).click();
  await expect(page.getByText('Camera read MAX 23.9, MIN 17.5. Check them against the screen.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByLabel('MAX')).toHaveValue('23.9');
  await expect(page.getByLabel('MIN')).toHaveValue('17.5');
  expect(await page.evaluate(() => window.__tracks.every((t) => t.readyState === 'ended')), 'the camera is off once read').toBe(true);
  expect(sent, 'nothing is saved before Save').toHaveLength(0);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ area_id: 'area-1', max_c: '23.9', min_c: '17.5', read_method: 'camera', camera_value_changed: 'false' });
});

test('readThermo on the page reads a still picture of the same unit, for gallery photos and the Round', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card .nm', { hasText: 'Room A' }).click();
  await page.addScriptTag({ path: 'cdhub/staff/modules/temperature/reader.js' });
  const shot = await drawn({ max: '23.9', min: '17.5', tilt: 4 });
  const r = await page.evaluate(async ({ g, W, H }) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const pic = c.getContext('2d').createImageData(W, H);
    for (let i = 0; i < g.length; i++) { pic.data[i * 4] = pic.data[i * 4 + 1] = pic.data[i * 4 + 2] = g[i]; pic.data[i * 4 + 3] = 255; }
    c.getContext('2d').putImageData(pic, 0, 0);
    return window.BLDTempReader.readThermo(c);
  }, shot);
  expect(r).toMatchObject({ max: '23.9', min: '17.5' });
  expect(r.confidence).toBeGreaterThan(0);
});
