// Each waiting photo row says why it is not sending now, and the outbox line offers Send now only when a send can be
// tried. Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FILE = { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', taken_on: '2026-11-11', source: 'Round reading' };

async function open(page, guard, state) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (state.hold) await state.hold;
    if (state.refuse && b.action.indexOf('file_add') === 0) { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NOT_SAVED', message: 'Pretend refusal' }) }); return; }
    const id = b.action === 'link_add' ? 'lnk-1' : 'fil-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  return sent;
}
const why = (page) => page.locator('#hub-outbox [data-outbox-photo] [data-outbox-photo-why]');
const sendNow = (page) => page.locator('#hub-outbox [data-outbox-photos-send]');

test('a photo with no saved reading says Type the reading to send it, with no Send now @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  await page.evaluate((f) => pqAdd({ area: 'ar-none', slot: 'pm', th: '', date: '2026-11-11', fromId: '', file: f }), FILE);
  await expect(why(page)).toHaveText('Type the reading to send it.');
  await expect(sendNow(page)).toHaveCount(0);
  await expect(page.locator('#hub-outbox [data-outbox-photo-open]')).toHaveCount(1);
  expect(sent.filter((b) => b.action.indexOf('file_add') === 0)).toHaveLength(0);
});

test('a photo waiting for a record to be approved says Waiting for approval, with no Send now @regression', async ({ page, guard }) => {
  await open(page, guard, {});
  await page.evaluate((f) => pqAdd({ fromTable: 'check_log', awaits: ['clg-wait'], area: '', slot: '', th: '', date: '2026-11-11', file: f }), FILE);
  await expect(why(page)).toHaveText('Waiting for approval');
  await expect(sendNow(page)).toHaveCount(0);
});

test('a photo being sent says Sending… on its row @regression', async ({ page, guard }) => {
  let go; const state = { hold: new Promise((r) => { go = r; }) };
  await open(page, guard, state);
  await page.evaluate((f) => { pqAdd({ area: 'ar-x', slot: 'am', th: '', date: '2026-11-11', fromId: 'ar-1', file: f }); }, FILE);
  await expect(why(page)).toHaveText('Sending\u2026');
  go();
  await expect(page.locator('#hub-outbox [data-outbox-photo]')).toHaveCount(0);
});

test('a refused photo says Not sent with the reason, and offers no Send now @regression', async ({ page, guard }) => {
  await open(page, guard, { refuse: true });
  await page.evaluate((f) => pqAdd({ area: 'ar-x', slot: 'am', th: '', date: '2026-11-11', fromId: 'ar-1', file: f }), FILE);
  await expect(why(page)).toHaveText('Not sent: Pretend refusal');
  await expect(sendNow(page)).toHaveCount(0);
});

test('a photo whose send got no answer shows no reason and offers Send now @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.abort('internetdisconnected'));
  await page.evaluate(() => go('round'));
  await page.evaluate((f) => pqAdd({ area: 'ar-x', slot: 'am', th: '', date: '2026-11-11', fromId: 'ar-1', file: f }), FILE);
  await expect(sendNow(page)).toHaveCount(1);
  await expect(why(page)).toHaveCount(0);
});

test('a photo whose reading is typed but its save still waits on the device says Waiting for the reading to send @regression', async ({ page, guard }) => {
  await open(page, guard, {});
  await page.evaluate((f) => { hubPut(HUB_BOX, [{ id: 'rq-wait', body: { table: 'area_reading', action: 'add', fields: {}, request_id: 'rq-wait' }, at: new Date().toISOString() }]); return pqAdd({ area: 'ar-x', slot: 'am', th: '', date: '2026-11-11', rids: ['rq-wait'], file: f }); }, FILE);
  await expect(why(page)).toHaveText('Waiting for the reading to send.');
});
