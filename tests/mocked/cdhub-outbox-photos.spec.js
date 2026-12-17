// The outbox line counts photos kept on this phone (the photo outbox), not only saves. A photo whose reading is not typed
// yet says so; a photo ready to send has its own Send now. Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FILE = { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', taken_on: '2026-11-11', source: 'Round reading' };

async function open(page, guard, state) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.action === 'file_add' && state.down) { await route.abort('internetdisconnected'); return; }
    sent.push(b);
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  return sent;
}

test('a photo whose reading is not typed yet counts in the outbox line and says to type the reading; it stays after a reload @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  await page.evaluate((f) => pqAdd({ area: 'ar-none', slot: 'am', th: '', date: '2026-11-11', fromId: '', file: f }), FILE);
  const row = page.locator('#hub-outbox [data-outbox-photos]');
  await expect(row).toHaveAttribute('data-outbox-photos', '1');
  await expect(row).toHaveText('1 photo waiting: type its reading on the Round to send it. Kept on this phone.');
  await expect(page.locator('#hub-outbox [data-outbox-photos-send]')).toHaveCount(0);   // nothing it could send yet
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-photos="1"]')).toBeVisible();
});

test('a photo that could not be sent counts in the outbox line; Send now sends it and the line goes @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const state = { down: true };
  const sent = await open(page, guard, state);
  await page.evaluate((f) => pqAdd({ area: 'ar-x', slot: 'am', th: '', date: '2026-11-11', fromId: 'ar-1', file: f }), FILE);
  const row = page.locator('#hub-outbox [data-outbox-photos]');
  await expect(row).toHaveText('1 photo waiting to send. Kept on this phone.');
  state.down = false;
  await page.locator('#hub-outbox [data-outbox-photos-send]').click();
  await expect(row).toHaveCount(0);
  expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_id: 'fil-1' });
});

test('each waiting photo is named by room, morning or evening and day; Open goes to that room on the Round; Remove keeps it aside and Undo brings it back @regression @live', async ({ page, guard }) => {
  await open(page, guard, {});
  const room = await page.evaluate(() => (CD.allAreas || [])[0]);
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'pm', th: '', date: '2026-11-11', fromId: '', file: f }), [room, FILE]);
  const one = page.locator('#hub-outbox [data-outbox-photo]');
  await expect(one).toHaveCount(1);
  await expect(one.locator('span')).toHaveText(room.code + ' \u00b7 evening \u00b7 ' + await page.evaluate(() => dmyShort('2026-11-11')));
  await page.evaluate(() => go('areas'));
  await one.getByRole('button', { name: 'Open' }).click();
  await expect.poll(() => page.evaluate(() => [SHOWN, CD._roundDate])).toEqual(['round', '2026-11-11']);
  await one.getByRole('button', { name: 'Remove' }).click();
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-photos]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();
  await expect(bar.locator('[data-outbox-aside-what]')).toHaveText('1 photo');
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside="1"]')).toBeVisible();   // kept on this phone, not dropped
  await page.locator('#hub-outbox [data-outbox-undo]').click();
  await expect(page.locator('#hub-outbox [data-outbox-photos="1"]')).toBeVisible();
});

test('a photo queued on one day with its reading saved the next day is offered to keep with that reading; one select sends it there; a reading that already has a photo is not offered @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const room = await page.evaluate(() => (CD.allAreas || [])[0]);
  await page.evaluate((id) => { ROUND[roundKey('2026-11-12', id)] = { areaId: id, date: '2026-11-12', t_am: { min: '19.0', max: '22.0', at: '2026-11-12T08:00:00Z', id: 'ar-next' } }; }, room.id);
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'am', th: '', date: '2026-11-11', fromId: '', file: f }), [room, FILE]);
  const one = page.locator('#hub-outbox [data-outbox-photo]');
  const join = one.locator('[data-outbox-photo-join]');
  await expect(join).toHaveText('Keep with the ' + await page.evaluate(() => dmyShort('2026-11-12')) + ' reading');
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);   // never joined without the select
  await join.click();
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toHaveCount(0);
  expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-next', role: 'evidence', to_id: 'fil-1', from_date: '2026-11-12' });
  // a second photo for the same day: that reading now has its photo, so no join is offered, only Open and Remove
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'am', th: '', date: '2026-11-11', fromId: '', file: f }), [room, FILE]);
  await expect(one).toHaveCount(1);
  await expect(one.locator('[data-outbox-photo-join]')).toHaveCount(0);
  await expect(one.getByRole('button', { name: 'Remove' })).toBeVisible();
});

test('a room with two thermometers: each photo goes with its own thermometer\'s reading, both sent and linked; one saved without its thermometer is offered by name @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const room = await page.evaluate(() => (CD.allAreas || [])[0]);
  await page.evaluate((id) => {
    window.roundThermos = () => [{ id: 'th-a' }, { id: 'th-b' }];   // two thermometers needed in this room
    T['BLD-thermometer.csv'] = [{ id: 'th-a', name: 'Left', area_id: id }, { id: 'th-b', name: 'Right', area_id: id }];
    const a = { min: '19.0', max: '22.0', at: '2026-11-11T08:00:00Z', id: 'ar-a' }, b = { min: '18.0', max: '21.0', at: '2026-11-11T08:05:00Z', id: 'ar-b' };
    ROUND[roundKey('2026-11-11', id)] = { areaId: id, date: '2026-11-11', t_am: b, 't_am@th-a': a, 't_am@th-b': b };
  }, room.id);
  await page.evaluate(([r, f]) => Promise.all([pqAdd({ area: r.id, slot: 'am', th: 'th-a', date: '2026-11-11', fromId: '', file: f }), pqAdd({ area: r.id, slot: 'am', th: 'th-b', date: '2026-11-11', fromId: '', file: f })]), [room, FILE]);
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toHaveCount(0);
  const links = sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort();
  expect(links).toEqual(['ar-a', 'ar-b']);   // each with its own thermometer's reading, never both on one
  // the second thermometer's reading saved with no thermometer: its photo waits, named by thermometer, with a one-select join
  await page.evaluate((id) => { const c = { min: '18.5', max: '21.5', at: '2026-11-12T08:05:00Z', id: 'ar-c' };
    ROUND[roundKey('2026-11-12', id)] = { areaId: id, date: '2026-11-12', t_am: c }; }, room.id);
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'am', th: 'th-b', date: '2026-11-12', fromId: '', file: f }), [room, FILE]);
  const one = page.locator('#hub-outbox [data-outbox-photo]');
  await expect(one.locator('span')).toContainText(room.code + ' Right \u00b7 morning');
  await one.locator('[data-outbox-photo-join]').click();
  await expect(one).toHaveCount(0);
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toContain('ar-c');
});

test('the second thermometer\'s reading typed first, then its photo queued: it sends on its own with that reading, never the other thermometer\'s later one @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const room = await page.evaluate(() => (CD.allAreas || [])[0]);
  await page.evaluate((id) => {
    window.roundThermos = () => [];   // the thermometer list not ready on this device: the Round's copy keeps only the latest reading
    const ps = '2026-11-11T00:00:00+00:00';
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([
      { id: 'ar-right', area_id: id, thermometer_id: 'th-b', period_start: ps, taken_at: '2026-11-11T09:47:00Z', min_c: '11.2', max_c: '21.5' },
      { id: 'ar-left', area_id: id, thermometer_id: 'th-a', period_start: ps, taken_at: '2026-11-11T10:30:00Z', min_c: '12.0', max_c: '20.0' }]);
    ROUND = {}; foldAreaReadings(T['BLD-area_reading.csv']);
  }, room.id);
  // the records read back keep both thermometers' rows: each has its own key, nothing in force drops one
  expect(await page.evaluate((id) => { const x = ROUND[roundKey('2026-11-11', id)]; return [x['t_am@th-a'].id, x['t_am@th-b'].id]; }, room.id)).toEqual(['ar-left', 'ar-right']);
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'am', th: 'th-b', date: '2026-11-11', fromId: '', file: f }), [room, FILE]);
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toHaveCount(0);   // sent with no select
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['ar-right']);
});
