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
  await expect(row).toHaveText(/^1 photo waiting for \S+ am, .*11.*: type its reading on the Round to send it\. Kept on this phone\.$/);   // says which reading it waits for
  await expect(page.locator('#hub-outbox [data-outbox-photos-send]')).toHaveCount(0);   // nothing it could send yet
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-photos="1"]')).toBeVisible();
  await page.evaluate((f) => pqAdd({ area: 'ar-none', slot: 'am', th: 'thm-h6', date: '2026-11-11', fromId: '', file: f }), FILE);
  await expect(page.locator('#hub-outbox [data-outbox-photos="2"]')).toContainText(/ar-none am, .*; ar-none h6 am, /);   // two thermometers in one room: each named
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
