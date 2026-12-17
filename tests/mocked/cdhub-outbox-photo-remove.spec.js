// Remove a waiting Round photo (the owner 17 Dec 2026: a picture meant for one thermometer was waiting under another's
// afternoon). Removed means kept aside on this device: never sent, never deleted, and Undo puts it back to wait and send
// as before. Invented rooms; pretend save script; a blank picture, never a real photo.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('Remove keeps a waiting photo aside: the slot saves without it, nothing is deleted, and Undo sends it @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-' + sent.length : b.action === 'link_add' ? 'lnk-' + sent.length : 'ar-' + sent.length;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-11T09:00:00Z' } }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  const words = await page.evaluate(([a, png]) => pqAdd({ area: a, slot: 'am', th: '', date: '2026-11-11', fromId: '', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'blank.png', taken_on: '2026-11-11', source: 'Round reading' } })
    .then((j) => ({ id: j.id, room: hubRoomCode(a), day: dmyShort('2026-11-11') })), [area, PNG]);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-photos="1"]')).toContainText('1 photo waiting');
  await bar.locator('[data-outbox-photos="1"]').click();
  page.once('dialog', (d) => { expect(d.message()).toBe(`Remove this photo from ${words.room}, morning, ${words.day}? It will not be sent. It stays on this device; Undo puts it back.`); d.accept(); });
  await bar.getByRole('button', { name: 'Remove' }).click();
  await expect(bar.locator('[data-outbox-photos]')).toContainText('1 photo removed: kept on this device, not sent.');
  await expect(bar.locator('[data-pq-aside]')).toContainText(`${words.room}, morning, ${words.day}: removed, kept on this device, not sent`);
  // the slot's reading is saved: the removed photo is not sent with it
  const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
  await min.fill('11.3'); await min.blur(); await max.fill('13.2'); await max.blur();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading']);
  await page.evaluate(() => pqRun());
  expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading']);
  const stored = await page.evaluate((id) => pqTx('readonly', (st) => st.get(id)), words.id);
  expect(stored).toMatchObject({ id: words.id, aside: true, hold: true });   // still on this device, not deleted
  // Undo: back to waiting, and it goes with the saved reading
  await bar.getByRole('button', { name: 'Undo' }).last().click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
});

// The owner 17 Dec 2026: the "2 removed" line could not be cleared. Hide hides the line only: the entries stay kept aside
// (nothing is dropped), the line stays hidden after a reload, and a NEW kept-aside entry shows it again.
test('Hide on the removed line hides it, keeps every entry aside, stays hidden after a reload, and a new entry shows it again @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const put = (ids) => page.evaluate((list) => {
    const at = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify(list.map((id) => ({ id, at, asideAt: at, body: { table: 'area_reading', fields: { area_id: 'area-1', thermometer_id: '', period_start: '2026-11-11T00:00:00Z', min_c: '11.0', max_c: '13.0' } } }))));
    hubBoxDraw();
  }, ids);
  await put(['rq-aside-1', 'rq-aside-2']);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="2"]')).toContainText('2 removed: kept aside on this device, not sent.');
  await bar.getByRole('button', { name: 'Hide' }).click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.aside')).length)).toBe(2);   // nothing dropped
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);   // still hidden
  await put(['rq-aside-1', 'rq-aside-2', 'rq-aside-3']);   // a new entry is kept aside
  await expect(page.locator('#hub-outbox [data-outbox-aside="3"]')).toContainText('3 removed');
});
