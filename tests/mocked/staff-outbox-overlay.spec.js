// The staff pages' outbox line (#outbox, "1 waiting to send. Kept on this phone") lies over the page above the bottom tabs.
// It used to be put above the screen, so while a save was on its way everything below moved down; Chrome's scroll anchoring
// hid that, Safari has none, so on an iPhone the page jumped on every save. overflow-anchor: none makes Chromium behave like
// Safari here. Pretend rooms and thermometers; fake code and fake save address only.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-a', code: 'Room A', group_sort: '1' }],
  subject: [], occupancy: [], subject_status: [], check_type: [], check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], qr_tag: [],
  temperature_band: [{ id: 'tb-1', band: 'Rest', age_from_days: '0', age_to_days: '', min_temp: '10', max_temp: '20' }],
  area_reading: [],
  thermometer: [{ id: 'thm-a', name: 'Room A', area_id: 'area-a' }],
  requirement: [{ id: 'req-1', need_type: 'reading.temperature', target_table: 'thermometer', target_id: 'thm-a', from_date: '2025-01-01', to_date: '' }]
};

test('the staff outbox line overlays the page: the screen stays put while a temperature save is on its way and after (no scroll anchoring) @live', async ({ page }) => {
  let answer; const held = new Promise((r) => { answer = r; });
  const sent = [];
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'area_reading', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES, role: 'STAFF' } } });
    sent.push(b);
    await held;   // the save is on its way until the test lets it answer
    if (b.action === 'add_many') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'many', items: b.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'rdg-' + i } })) } } });
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'rdg-1' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('cdhub/staff/#m/temperature');
  await page.locator('.cards .card').first().click();
  await page.getByLabel('MAX').fill('18.5');
  await page.getByLabel('MIN').fill('12.0');
  await page.addStyleTag({ content: 'html,body{overflow-anchor:none}' });   // as Safari: nothing keeps the view in place
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; window.scrollTo(0, 400); });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  const top = () => page.evaluate(() => document.getElementById('screen').getBoundingClientRect().top);
  const t1 = await top();
  await page.evaluate(() => [...document.querySelectorAll('#screen button')].find((b) => b.textContent.trim() === 'Save').click());   // no scroll into view
  await expect.poll(() => sent.length).toBe(1);
  const box = page.locator('#outbox');
  await expect(box.locator('[data-outbox-waiting="1"]')).toBeVisible();     // the line shows while the save is on its way
  expect(Math.abs((await top()) - t1)).toBeLessThanOrEqual(2);
  await expect(box).toHaveAttribute('role', 'status');
  await expect(box).toHaveAttribute('aria-live', 'polite');
  // it sits above the bottom tabs and inside the screen
  const r = await box.boundingBox(), tabs = await page.locator('#tabs').boundingBox();
  expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(390);
  expect(r.y + r.height).toBeLessThanOrEqual(tabs.y);
  // scrolled to the end, the last of the screen clears the line and the tabs (the page leaves room to scroll past it)
  const pad = await page.evaluate(() => { const s = document.getElementById('screen'); return parseFloat(getComputedStyle(s).paddingBottom); });
  expect(pad).toBeGreaterThanOrEqual(tabs.height + r.height + 8);
  answer();
  await expect(box).toBeHidden();
  expect(Math.abs((await top()) - t1)).toBeLessThanOrEqual(2);
});

// Where is everyone? keeps "All the rest unmoved" stuck to the bottom of the screen. At 390 px the tabs covered it, and the
// outbox line would too while a save is on its way; it now sits above both (--bottom-cover).
test('the sticky "All the rest unmoved" button is above the tabs and the outbox line, not under them @live', async ({ page }) => {
  const W = {
    area: [{ id: 'ar-p1', code: 'P1', grouping: 'P - Place', group_sort: '1' }, { id: 'ar-p2', code: 'P2', grouping: 'P - Place', group_sort: '1' }],
    subject: [{ id: 'dog-1', name: 'Dog A' }, { id: 'dog-2', name: 'Dog B' }, { id: 'dog-3', name: 'Dog C' }],
    occupancy: [
      { id: 'occ-1', subject_id: 'dog-1', area_id: 'ar-p1', moved_in: '2026-11-01T09:00:00+00:00' },
      { id: 'occ-2', subject_id: 'dog-2', area_id: 'ar-p2', moved_in: '2026-11-01T09:00:00+00:00' },
      { id: 'occ-3', subject_id: 'dog-3', area_id: 'ar-p2', moved_in: '2026-11-01T09:00:00+00:00' }],
    subject_status: [], requirement: [], area_capacity: []
  };
  let answer; const held = new Promise((r) => { answer = r; });
  const sent = [];
  await page.route(SCRIPT, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'occupancy', on: true, mode: 'direct' }, { key: 'occupancy_check', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: W[b.table] || [], tables: W } } });
    sent.push(b);
    await held;
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'x-1' } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.clock.setFixedTime(new Date('2026-11-12T09:00:00Z'));
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('cdhub/staff/#m/where');
  await expect(page.locator('[data-dog]')).toHaveCount(3);
  // 8 Dec 2026 (owner: the bar covered a card): it now sits in the page under the list; at the end of the page it is clear
  const onTop = () => page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const b = document.querySelector('.bs-sticky .bs-rest'); if (!b || !b.offsetParent) return 'none';
    const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit && b.contains(hit) ? 'button' : (hit && (hit.id || hit.className)); });
  expect(await onTop()).toBe('button');                                         // not under the tabs
  await page.getByRole('button', { name: /All the rest unmoved/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(page.locator('#outbox [data-outbox-waiting="1"]')).toBeVisible();   // a save on its way shows the line
  expect(await onTop()).toBe('button');                                         // and the button stays clear of it
  answer();
  await expect(page.locator('#outbox')).toBeHidden();
});
