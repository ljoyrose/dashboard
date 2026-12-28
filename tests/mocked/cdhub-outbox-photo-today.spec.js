// A waiting photo dated today goes with today's reading only, and is sent as soon as that reading saves; its row names a
// one-thermometer room once. Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FILE = { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', source: 'Round reading' };
const dayBefore = (d) => new Date(Date.parse(d + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);

async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-new';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: new Date().toISOString() } }) });
  });
  await page.evaluate(() => go('round'));
  const s = await page.evaluate(() => ({ room: (CD.allAreas || [])[0], today: todayISO() }));
  return Object.assign(s, { sent });
}

test('a photo dated today is never offered the reading of another day while its own slot has none @regression', async ({ page, guard }) => {
  const { room, today, sent } = await open(page, guard);
  const prev = dayBefore(today);
  await page.evaluate(([id, d]) => { T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([{ id: 'ar-prev', area_id: id, period_start: d + 'T00:00:00+00:00', taken_at: d + 'T08:00:00Z', min_c: '15.0', max_c: '17.0' }]); }, [room.id, prev]);
  await page.evaluate(([r, d, f]) => pqAdd({ area: r.id, slot: 'am', th: '', date: d, fromId: '', file: Object.assign({ taken_on: d }, f) }), [room, today, FILE]);
  const one = page.locator('#hub-outbox [data-outbox-photo]');
  await expect(one).toHaveCount(1);
  await expect(one.locator('[data-outbox-photo-join]')).toHaveCount(0);
  await expect(one.getByRole('button', { name: 'Open' })).toBeVisible();
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);
});

test('a waiting photo is sent and linked as soon as its reading is typed on the Round, with no select and no wait @regression', async ({ page, guard }) => {
  const { room, today, sent } = await open(page, guard);
  await page.evaluate(([r, d, f]) => pqAdd({ area: r.id, slot: 'am', th: '', date: d, fromId: '', file: Object.assign({ taken_on: d }, f) }), [room, today, FILE]);
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toContainText('type its reading on the Round');
  await page.evaluate(() => go('round', false));
  const mn = page.locator(`.tmin[data-area="${room.id}"][data-slot="am"]`).first(), mx = page.locator(`.tmax[data-area="${room.id}"][data-slot="am"]`).first();
  await page.waitForFunction(() => LOAD.later === 'ok');
  await unfold(mn);
  await mn.fill('16.1'); await mn.dispatchEvent('change');
  await mx.fill('17.1'); await mx.dispatchEvent('change');
  await expect.poll(() => sent.map((b) => b.table || b.action), { timeout: 5000 }).toEqual(['area_reading', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-new', role: 'evidence', to_id: 'fil-1' });
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toHaveCount(0);
});

test('a waiting photo in a room with one thermometer names the room once @regression', async ({ page, guard }) => {
  const { room, today } = await open(page, guard);
  await page.evaluate((r) => { T['BLD-thermometer.csv'] = [{ id: 'th-one', area_id: r.id, name: r.code, from_date: '2026-01-01' }]; }, room);
  await page.evaluate(([r, d, f]) => pqAdd({ area: r.id, slot: 'am', th: 'th-one', date: d, fromId: '', file: Object.assign({ taken_on: d }, f) }), [room, today, FILE]);
  const label = page.locator('#hub-outbox [data-outbox-photo] span').first();
  await expect(label).toHaveText(room.code + ' \u00b7 AM \u00b7 ' + await page.evaluate((d) => dmyShort(d), today));
});
