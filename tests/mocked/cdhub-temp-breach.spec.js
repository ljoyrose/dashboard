// Open temperature breaches. A saved reading outside its room's band is an open item on Today and in
// Decide ("<room code> below band 1.0 °C – act or correct") until it carries what was done (mitigation_note) or it is amended;
// Today's checklist has "No temperature out of band" (a cross while one is open, with a link to the first); the band flag and
// its action line show once a slot, not once for min and again for max. Invented rooms and readings (room codes only).
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_temp_breach/exec';

async function open(page, guard) {
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, SCRIPT);
  const sent = [];
  let n = 0;
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + (++n), at: new Date().toISOString() } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later !== 'wait');
  return sent;
}
const rooms = (page) => page.evaluate(() => walkList().map((c) => ({ id: c.area.id, code: c.cabin })));
// a saved morning reading for a room today (more fields: mitigation_note, corrects_id, room_empty...)
const reading = (page, row) => page.evaluate((r) => {
  const t = todayISO();
  T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([Object.assign({ period_start: t + 'T00:00:00+00:00', taken_at: t + 'T08:00:00Z' }, r)]);
  CD._needs = null;
}, row);

test('a saved reading below the room band is an open item on Main, Do and Decide, and the Today checklist shows it with a way to the room @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await reading(page, { id: 'rd-low', area_id: r[1].id, min_c: '1.0', max_c: '1.0' });
  await page.evaluate(() => go('map', false));   // Main: Needs you
  await expect(page.locator('#main', { hasText: r[1].code + ' below band 1.0 °C – act or correct' }).getByRole('link', { name: /The round/ }).first()).toBeVisible();
  await page.evaluate(() => go('work', false));   // Do: the same item, with a way to the room
  const item = page.locator('#needsCard .mrow', { hasText: r[1].code + ' below band 1.0 °C – act or correct' });
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('AM reading');
  await page.evaluate(() => go('today', false));
  const line = page.locator('#todayChecklist .mrow', { hasText: 'No temperature out of band' });
  await expect(line.locator('.mk')).toHaveText('✗');   // a cross as well as the colour
  await expect(line.locator('small')).toHaveText('1 reading to act on or correct');
  await page.evaluate(() => go('decide', false));
  await expect(page.locator('#decideCard .mrow', { hasText: r[1].code + ' below band 1.0 °C – act or correct' })).toHaveCount(1);
  await page.evaluate(() => go('today', false));
  await page.locator('#todayChecklist .mrow', { hasText: 'No temperature out of band' }).getByRole('link', { name: 'The round: No temperature out of band' }).click();
  await expect(page.locator(`#main .card[data-area="${r[1].id}"]`)).toHaveClass(/\brfocus\b/);
});

test('a breach closes once the reading carries what was done, or is amended; an empty room and a reading in band are never one', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  const open1 = () => page.evaluate(() => tempBreaches().map((b) => [b.code, b.dir, b.val, b.slot]));
  await reading(page, { id: 'rd-a', area_id: r[0].id, min_c: '30.5', max_c: '31.0' });
  expect(await open1()).toEqual([[r[0].code, 'above', '31.0', 'am']]);
  await page.evaluate(() => { T['BLD-area_reading.csv'].find((x) => x.id === 'rd-a').mitigation_note = 'Fan on, window open'; });
  expect(await open1()).toEqual([]);
  await reading(page, { id: 'rd-b', area_id: r[1].id, min_c: '2.0', max_c: '3.0' });
  expect(await open1()).toEqual([[r[1].code, 'below', '2.0', 'am']]);
  await reading(page, { id: 'rd-b2', area_id: r[1].id, min_c: '12.0', max_c: '13.0', corrects_id: 'rd-b' });   // amended
  expect(await open1()).toEqual([]);
  await reading(page, { id: 'rd-c', area_id: r[0].id, min_c: '1.0', max_c: '1.0', room_empty: 'yes', period_start: (await page.evaluate(() => todayISO())) + 'T12:00:00+00:00' });
  await reading(page, { id: 'rd-d', area_id: r[1].id, min_c: '18.0', max_c: '20.0', period_start: (await page.evaluate(() => todayISO())) + 'T12:00:00+00:00' });
  expect(await open1()).toEqual([]);
  await page.evaluate(() => go('today', false));
  await expect(page.locator('#todayChecklist .mrow', { hasText: 'No temperature out of band' }).locator('.mk')).toHaveText('✓');
});

test('the band flag and its action line show once a slot, not once for min and again for max @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await page.evaluate((id) => {
    CD.tempActions = [{ dir: 'below', at: 5, action: 'EMERGENCY: pretend action for a cold room' }];
    ROUND[roundKey(todayISO(), id)] = Object.assign(ROUND[roundKey(todayISO(), id)] || {}, { t_am: { min: '1.0', max: '1.0', at: new Date().toISOString(), id: 'rd-x' } });
  }, r[1].id);
  await tabClick(page, '#nav button[data-go="round"]');
  const note = page.locator(`.tnote[data-area="${r[1].id}"][data-slot="am"]`);
  await expect(note.locator('.pill.no', { hasText: 'below band' })).toHaveCount(1);
  await expect(note.getByText('EMERGENCY: pretend action for a cold room')).toHaveCount(1);
});

test('typed on the round: kept with What was done? it is not left open; kept with the note empty it is an open item on Today @live', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await tabClick(page, '#nav button[data-go="round"]');
  const type = async (id, v) => {
    const mn = page.locator(`.tmin[data-area="${id}"][data-slot="am"]`), mx = page.locator(`.tmax[data-area="${id}"][data-slot="am"]`), msg = page.locator(`.tmsg[data-area="${id}"][data-slot="am"]`);
    await unfold(mn);
    await mn.fill(v); await mn.blur(); await mx.fill(v); await mx.blur();
    await msg.getByRole('button', { name: 'Keep' }).click();
    return msg;
  };
  let msg = await type(r[0].id, '1.0');
  await msg.locator('[data-tnote-in]').fill('Heater on');
  await msg.getByRole('button', { name: 'Save reading' }).click();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  msg = await type(r[1].id, '2.0');
  await msg.getByRole('button', { name: 'Save reading' }).click();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await page.evaluate(() => go('work', false));
  await expect(page.locator('#needsCard .mrow', { hasText: 'below band' })).toHaveCount(1);
  await expect(page.locator('#needsCard .mrow', { hasText: r[1].code + ' below band 2.0 °C – act or correct' })).toHaveCount(1);
});

test('the two daily readings are called AM and PM on Decide, the same words as Today', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await reading(page, { id: 'rd-pm', area_id: r[0].id, min_c: '1.0', max_c: '1.0', period_start: (await page.evaluate(() => todayISO())) + 'T12:00:00+00:00', taken_at: (await page.evaluate(() => todayISO())) + 'T13:00:00Z' });
  await page.evaluate(() => go('decide', false));
  const item = page.locator('#decideCard .mrow', { hasText: r[0].code + ' below band 1.0 °C – act or correct' });
  await expect(item).toContainText('PM reading');
  await expect(item).not.toContainText(/Afternoon|Evening/);
  await page.evaluate(() => go('today', false));
  await expect(page.locator('#todayChecklist .mrow', { hasText: 'PM temperature in every cabin' })).toHaveCount(1);
});

test('the round Readings table heads its two reading columns AM and PM, the same words as Today', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('round', false));
  await page.locator('#rdate').fill('2026-01-15');   // the fixture day with kept readings, as the Readings card test in cdhub.spec uses
  await page.locator('#rdate').dispatchEvent('change');
  const kept = page.locator('#kept-readings');
  await unfold(kept);
  await expect(kept.locator('tbody tr').first()).toBeVisible();
  await expect(kept.locator('thead th')).toHaveText(['Room', 'AM', 'PM']);
  await expect(kept).not.toContainText(/Morning|Afternoon|Evening/);
});

test('@regression a breach link opens The round on the reading\'s day for that visit only; leaving the round puts today back', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  const days = await page.evaluate(() => { const t = new Date(todayISO() + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return { today: todayISO(), y: t.toISOString().slice(0, 10) }; });
  await reading(page, { id: 'rd-old', area_id: r[1].id, min_c: '1.0', max_c: '1.0', period_start: days.y + 'T00:00:00+00:00', taken_at: days.y + 'T08:00:00Z' });
  await page.evaluate(() => go('decide', false));
  const link = page.locator(`#decideCard a[data-round-focus="${r[1].id}"][data-round-day="${days.y}"]`).first();
  await link.click();
  await expect(page.locator('#rdate')).toHaveValue(days.y);                   // the round opens on the reading's day
  await page.evaluate(() => go('today', false));
  expect(await page.evaluate(() => CD._roundDate || todayISO())).toBe(days.today);   // Today and the counts are on today again
  await page.evaluate(() => go('round', false));
  await expect(page.locator('#rdate')).toHaveValue(days.today);
  await page.locator('#rdate').fill(days.y);                                 // a day picked on the round itself is kept, as before
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate(() => go('today', false));
  expect(await page.evaluate(() => CD._roundDate)).toBe(days.y);
});

// Breaches only from readings entered live (saved within 24 h), not back-filled.
test('@regression a back-filled out-of-band reading is no breach; one typed live, or the next morning from a photo, still is', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  const d = await page.evaluate(() => { const t = todayISO(), at = (n) => { const x = new Date(t + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); }; return { t, y: at(1), old: at(3) }; });
  await reading(page, { id: 'rd-back', area_id: r[0].id, min_c: '1.0', max_c: '1.0', period_start: d.old + 'T00:00:00+00:00', taken_at: d.t + 'T08:00:00Z' });
  await reading(page, { id: 'rd-live', area_id: r[1].id, min_c: '1.0', max_c: '1.0' });   // AM today, typed at 08:00
  await reading(page, { id: 'rd-photo', area_id: r[1].id, min_c: '1.0', max_c: '1.0', period_start: d.y + 'T12:00:00+00:00', taken_at: d.t + 'T08:00:00Z' });
  await page.evaluate(() => go('decide', false));
  await expect(page.locator('#decideCard .mrow', { hasText: r[1].code + ' below band 1.0 °C – act or correct' })).toHaveCount(2);
  await expect(page.locator('#decideCard .mrow', { hasText: r[0].code + ' below band 1.0 °C – act or correct' })).toHaveCount(0);
});

test('@regression a reading kept with What was done? and delivered later is not an open breach', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await page.evaluate((id) => {
    const t = todayISO();
    hubDelivered({ id: 'rid-late-1', body: { action: 'add', table: 'area_reading', request_id: 'rid-late-1', fields: { area_id: id, min_c: '1.0', max_c: '1.0', period_start: t + 'T00:00:00+00:00', mitigation_note: 'heater on' } } },
      { ok: true, result: { status: 'saved', id: 'rd-late-1', at: new Date().toISOString() } });
    go('decide', false);
  }, r[1].id);
  await expect(page.locator('#decideCard')).toBeVisible();
  await expect(page.locator('#decideCard .mrow', { hasText: r[1].code + ' below band 1.0 °C – act or correct' })).toHaveCount(0);
});

test('@regression the 24 h for a live reading run from the slot end on the local clock, so clock-change days are right', async ({ page, guard }) => {
  await open(page, guard);
  const got = await page.evaluate(() => [
    ['2026-10-25T00:00:00+01:00', '2026-10-26T11:30:00Z'],   // AM on the autumn change day (13 h long): typed next day 11:30, still live
    ['2026-10-25', '2026-10-26T23:30:00Z'],                  // a day with no slot on that day ends at local midnight
    ['2026-03-29T00:00:00+00:00', '2026-03-30T11:30:00Z'],   // spring change day: the next day's 12:30 local is past it
  ].map(([p, t]) => enteredLive({ period_start: p, taken_at: t })));
  expect(got).toEqual([true, true, false]);
});
