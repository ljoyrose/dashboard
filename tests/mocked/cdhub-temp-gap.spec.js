// The temperature gap, named. Today's checklist names the rooms still without a reading (room codes,
// at most 3, then +N); its The round opens the round at the first one, outlined; the round marks a due slot "No reading yet";
// a typed reading far off (outside 5-35 °C, or 8 °C or more from the room's other reading that day) asks "Check this reading"
// with Keep / Change and never refuses; kept outside the band, an optional "What was done?" saves with the reading. None of
// it is printed. Invented rooms and readings (room codes only); pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_temp_gap/exec';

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
// the round's rooms, in its order: [{id, code}]
const rooms = (page) => page.evaluate(() => walkList().map((c) => ({ id: c.area.id, code: c.cabin })));

test('Today names the rooms still missing a reading, by room code, at most 3 then +N @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  expect(r.length).toBe(2);
  await page.evaluate((id) => { ROUND[roundKey(todayISO(), id)] = Object.assign(ROUND[roundKey(todayISO(), id)] || {}, { t_am: { min: '18.0', max: '20.0', at: new Date().toISOString(), id: 'rd-x' } }); go('today', false); }, r[0].id);
  const card = page.locator('#todayChecklist');
  await expect(card.locator('.mrow', { hasText: 'AM temperature in every cabin' }).locator('small')).toHaveText('1 of 2 cabins · missing ' + r[1].code);
  await expect(card.locator('.mrow', { hasText: 'PM temperature in every cabin' }).locator('small')).toHaveText('0 of 2 cabins · missing ' + r[0].code + ', ' + r[1].code);
  // five rooms without a reading: three codes, then +2
  await page.evaluate(() => { ['X1', 'X2', 'X3'].forEach((c, i) => CD.areas.push({ id: 'area-x' + i, code: 'Pretend ' + c, cabin: 'Pretend ' + c, group_sort: '9' })); go('today', false); });
  await expect(card.locator('.mrow', { hasText: 'PM temperature in every cabin' }).locator('small')).toHaveText(/^0 of 5 cabins · missing [^,]+, [^,]+, [^,]+ \+2$/);
});

test('its The round opens the round at the first room missing that reading, the card outlined and its box ready @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await open(page, guard);
  const r = await rooms(page);
  await page.evaluate((id) => { ROUND[roundKey(todayISO(), id)] = Object.assign(ROUND[roundKey(todayISO(), id)] || {}, { t_am: { min: '18.0', max: '20.0', at: new Date().toISOString(), id: 'rd-x' } }); go('today', false); }, r[0].id);
  const row = page.locator('#todayChecklist .mrow', { hasText: 'AM temperature in every cabin' });
  await row.getByRole('link', { name: 'The round: AM temperature in every cabin' }).click();
  const card = page.locator(`#main .card[data-area="${r[1].id}"]`);
  await expect(card).toHaveClass(/\brfocus\b/);
  await expect(page.locator(`#main .card[data-area="${r[0].id}"]`)).not.toHaveClass(/\brfocus\b/);
  await expect(page.locator(`.tmin[data-area="${r[1].id}"][data-slot="am"]`)).toBeFocused();
  const top = await card.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(top)).toBeLessThan(80);   // scrolled to it
});

test('the round marks a due slot with no reading "No reading yet" (a clock and words), not a saved one, and not in print @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  await page.evaluate((id) => { ROUND[roundKey(todayISO(), id)] = Object.assign(ROUND[roundKey(todayISO(), id)] || {}, { t_am: { min: '18.0', max: '20.0', at: new Date().toISOString(), id: 'rd-x' } }); }, r[0].id);
  await tabClick(page, '#nav button[data-go="round"]');
  const none = (id, slot) => page.locator(`.tnote[data-area="${id}"][data-slot="${slot}"] [data-tnone]`);
  await expect(none(r[1].id, 'am')).toHaveText('No reading yet');
  await expect(none(r[1].id, 'am').locator('svg')).toHaveCount(1);
  await expect(none(r[0].id, 'am')).toHaveCount(0);   // saved
  // an earlier day: both slots are due
  const yest = await page.evaluate(() => { const d = new Date(todayISO() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); });
  await page.locator('#rdate').fill(yest);
  await page.locator('#rdate').dispatchEvent('change');
  await unfold(none(r[0].id, 'am'));
  await expect(none(r[0].id, 'am')).toBeVisible();
  await expect(none(r[0].id, 'pm')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(none(r[0].id, 'am')).toBeHidden();
});

test('a typed reading far off asks "Check this reading"; Change goes back to the box; Keep saves it as typed, with an optional What was done? when outside the band @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const r = await rooms(page);
  await tabClick(page, '#nav button[data-go="round"]');
  const a = r[1].id, mn = page.locator(`.tmin[data-area="${a}"][data-slot="am"]`), mx = page.locator(`.tmax[data-area="${a}"][data-slot="am"]`);
  const msg = page.locator(`.tmsg[data-area="${a}"][data-slot="am"]`);
  await unfold(msg);
  await mn.fill('1.0'); await mn.blur(); await mx.fill('1.0'); await mx.blur();
  const ask = msg.getByRole('alertdialog', { name: 'Check this reading' });
  await expect(ask).toContainText('Check this reading: 1.0 °C?');
  await expect(msg.locator('.rempty')).toHaveCount(1);   // the room's empty button stays beside the question
  expect(sent.filter((b) => b.table === 'area_reading')).toEqual([]);   // asked first, nothing sent yet
  await page.emulateMedia({ media: 'print' });
  await expect(ask).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await ask.getByRole('button', { name: 'Change' }).click();
  await expect(mn).toBeFocused();
  await expect(msg.locator('.rempty')).toHaveCount(1);   // and after Change
  expect(sent.filter((b) => b.table === 'area_reading')).toEqual([]);
  await mn.blur();   // the same numbers again: asked again
  await ask.getByRole('button', { name: 'Keep' }).click();
  const note = msg.locator('[data-tnote-in]');
  await expect(note).toBeFocused();   // 1.0 is below the room's band: what was done? (optional)
  await note.fill('Heater on, door closed');
  await msg.getByRole('button', { name: 'Save reading' }).click();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  const s = sent.filter((b) => b.table === 'area_reading');
  expect(s).toHaveLength(1);
  expect(s[0].fields).toMatchObject({ area_id: a, min_c: '1.0', max_c: '1.0', mitigation_note: 'Heater on, door closed' });
  // a usual reading saves at once, no question
  const b = r[0].id;
  await unfold(page.locator(`.tmin[data-area="${b}"][data-slot="am"]`));
  await page.locator(`.tmin[data-area="${b}"][data-slot="am"]`).fill('18.0'); await page.locator(`.tmin[data-area="${b}"][data-slot="am"]`).blur();
  await page.locator(`.tmax[data-area="${b}"][data-slot="am"]`).fill('20.5'); await page.locator(`.tmax[data-area="${b}"][data-slot="am"]`).blur();
  await expect(page.locator(`.tmsg[data-area="${b}"][data-slot="am"] [data-saved="good"]`)).toBeVisible();
  expect(sent.filter((x) => x.table === 'area_reading')[1].fields).not.toHaveProperty('mitigation_note');
});

test('Keep with an empty What was done? still saves; a reading 8 °C or more from the room’s other reading that day asks too', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const r = await rooms(page);
  const a = r[0].id;
  await page.evaluate((id) => { ROUND[roundKey(todayISO(), id)] = Object.assign(ROUND[roundKey(todayISO(), id)] || {}, { t_pm: { min: '19.0', max: '21.0', at: new Date().toISOString(), id: 'rd-p' } }); }, a);
  await tabClick(page, '#nav button[data-go="round"]');
  const mn = page.locator(`.tmin[data-area="${a}"][data-slot="am"]`), mx = page.locator(`.tmax[data-area="${a}"][data-slot="am"]`), msg = page.locator(`.tmsg[data-area="${a}"][data-slot="am"]`);
  await unfold(msg);
  await mn.fill('19.0'); await mn.blur(); await mx.fill('30.0'); await mx.blur();   // 9 °C above this afternoon's max
  await expect(msg.getByRole('alertdialog')).toContainText('Check this reading: 30.0 °C?');
  await msg.getByRole('button', { name: 'Keep' }).click();
  const save = msg.getByRole('button', { name: 'Save reading' });
  if (await save.count()) await save.click();   // outside this room's band: the note box, left empty
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  const s = sent.filter((b) => b.table === 'area_reading');
  expect(s.map((b) => [b.fields.min_c, b.fields.max_c, b.fields.mitigation_note])).toEqual([['19.0', '30.0', undefined]]);
});

test('@regression a reading waiting on Check this reading keeps its numbers through a redraw and asks the same question again', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const r = await rooms(page);
  await tabClick(page, '#nav button[data-go="round"]');
  const a = r[1].id, q = `[data-area="${a}"][data-slot="am"]`;
  await unfold(page.locator('.tmin' + q));
  await page.locator('.tmin' + q).fill('1.0'); await page.locator('.tmin' + q).blur();
  await page.locator('.tmax' + q).fill('1.0'); await page.locator('.tmax' + q).blur();
  await expect(page.locator('.tmsg' + q).getByRole('alertdialog', { name: 'Check this reading' })).toBeVisible();
  await page.evaluate(() => go('round', false));                               // a redraw while it waits
  await expect(page.locator('.tmin' + q)).toHaveValue('1.0');
  await expect(page.locator('.tmax' + q)).toHaveValue('1.0');
  const msg = page.locator('.tmsg' + q);
  await expect(msg.getByRole('alertdialog', { name: 'Check this reading' })).toBeVisible();   // the same question, no new words
  await expect(page.locator('.tnote' + q + ' [data-tnone]')).toHaveCount(0);
  expect(sent.filter((b) => b.table === 'area_reading')).toEqual([]);
  await msg.getByRole('alertdialog', { name: 'Check this reading' }).getByRole('button', { name: 'Keep' }).click();
  await msg.getByRole('button', { name: 'Save reading' }).click();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  expect(sent.filter((b) => b.table === 'area_reading')).toHaveLength(1);
});

test('@regression a reading kept on this device for sending shows its numbers and Not sent yet, never No reading yet', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  const a = r[1].id;
  await page.evaluate((id) => {
    hubStop = true;                                                            // held: nothing is sent during the check
    const t = todayISO();
    localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'rid-kept-1', at: Date.now(), body: { action: 'add', table: 'area_reading', request_id: 'rid-kept-1', fields: { area_id: id, min_c: '18.0', max_c: '20.0', period_start: t + 'T00:00:00+00:00' } } }]));
    go('round', false);
  }, a);
  const q = `[data-area="${a}"][data-slot="am"]`;
  await expect(page.locator('.tmin' + q)).toHaveValue('18.0');
  await expect(page.locator('.tmax' + q)).toHaveValue('20.0');
  await expect(page.locator('.tmsg' + q + ' [data-saved="wait"]')).toHaveText('Kept');
  await expect(page.locator('.tmsg' + q + ' [data-saved="wait"]')).toHaveAttribute('title', /^Not sent yet/);
  await expect(page.locator('.tmsg' + q)).toHaveAttribute('data-rid', 'rid-kept-1');   // its later answer lands on this line
  await expect(page.locator('.tnote' + q + ' [data-tnone]')).toHaveCount(0);
});

test('@regression a reading kept for sending, then refused or taken out of the outbox, shows No reading yet and can be typed again', async ({ page, guard }) => {
  await open(page, guard);
  const r = await rooms(page);
  const a = r[1].id;
  await page.evaluate((id) => {
    hubStop = true;
    TYPED[roundKey(todayISO(), id) + '__am'] = { min: '18.0', max: '20.0', busy: true };   // kept on this device; the outbox no longer holds it
    go('round', false);
  }, a);
  const q = `[data-area="${a}"][data-slot="am"]`;
  await expect(page.locator('.tmin' + q)).toHaveValue('');
  await expect(page.locator('.tnote' + q + ' [data-tnone]')).toHaveCount(1);
});

test('@regression a redraw while What was done? is open saves nothing and asks Check this reading again', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const r = await rooms(page);
  await tabClick(page, '#nav button[data-go="round"]');
  const a = r[1].id, q = `[data-area="${a}"][data-slot="am"]`, msg = page.locator('.tmsg' + q);
  await unfold(msg);
  await page.locator('.tmin' + q).fill('1.0'); await page.locator('.tmin' + q).blur();
  await page.locator('.tmax' + q).fill('1.0'); await page.locator('.tmax' + q).blur();
  await msg.getByRole('alertdialog', { name: 'Check this reading' }).getByRole('button', { name: 'Keep' }).click();
  await expect(msg.locator('[data-tnote-in]')).toBeFocused();
  await page.evaluate(() => go('round', false));                               // a redraw before Save reading
  await expect(msg.getByRole('alertdialog', { name: 'Check this reading' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(sent.filter((b) => b.table === 'area_reading')).toEqual([]);         // nothing saved without a tap
});
