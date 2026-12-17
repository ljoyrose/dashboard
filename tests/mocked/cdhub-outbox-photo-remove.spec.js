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
  await expect(bar.locator('[data-outbox-photos]')).toHaveCount(0);   // no longer waiting
  await expect(bar.locator('[data-outbox-aside="1"]')).toContainText('1 removed: kept aside on this device, not sent.');
  await bar.locator('[data-outbox-aside="1"]').click();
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
  await bar.locator('[data-outbox-undo]').click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'area_reading', from_id: 'ar-1', role: 'evidence' });
});

// The owner 17 Dec 2026: the "2 removed" line could not be cleared. Close (main, #1461) hides the line only: the entries stay
// kept aside (nothing is dropped), the line stays hidden after a reload, and a NEW kept-aside entry shows it again.
test('Close on the removed line hides it, keeps every entry aside, stays hidden after a reload, and a new entry shows it again', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const put = (ids) => page.evaluate((list) => {
    const at = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify(list.map((id) => ({ id, at, asideAt: at, body: { table: 'area_reading', fields: { area_id: 'area-1', thermometer_id: '', period_start: '2026-11-11T00:00:00Z', min_c: '11.0', max_c: '13.0' } } }))));
    hubBoxDraw();
  }, ids);
  await put(['rq-aside-1', 'rq-aside-2']);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="2"]')).toContainText('2 removed: kept aside on this device, not sent.');
  await bar.locator('[data-outbox-aside-close]').click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.aside')).length)).toBe(2);   // nothing dropped
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);   // still hidden
  await page.waitForTimeout(5);
  await put(['rq-aside-1', 'rq-aside-2', 'rq-aside-3']);   // a new entry is kept aside (a later asideAt)
  await expect(page.locator('#hub-outbox [data-outbox-aside="3"]')).toContainText('3 removed');
});

/** A removed save (kept aside) and a removed Round photo, both on this device. */
async function twoRemoved(page, guard, sent) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, async (route) => { sent.push(JSON.parse(route.request().postData() || '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-' + sent.length, at: '2026-11-11T09:00:00Z' } }) }); });
  return page.evaluate((png) => {
    const at = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'rq-aside-1', at, asideAt: at, asideFrom: 'box', body: { table: 'area_reading', fields: { area_id: 'area-1', period_start: '2026-11-11T00:00:00Z', min_c: '11.0', max_c: '13.0' } } }]));
    return pqAdd({ area: 'area-1', slot: 'pm', th: '', date: '2026-11-11', fromId: '', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'blank.png', taken_on: '2026-11-11', source: 'Round reading' } })
      .then((j) => { j.hold = j.aside = true; return pqPut(j).then(() => { hubBoxDraw(); return j.id; }); });
  }, PNG);
}

// The owner 17 Dec 2026 12:00: "still no clear in 2 removed on bottom of screen and also 1 photo waiting". Clear takes what was
// removed off this device (all live data is test data, the owner confirmed); "Cleared N" offers Undo for 10 s, with no ask.
test('Clear takes removed saves and photos off this device; Undo within 10 s puts them all back @regression', async ({ page, guard }) => {
  const sent = [];
  const pid = await twoRemoved(page, guard, sent);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="2"]')).toContainText('2 removed: kept aside on this device, not sent.');
  await bar.getByRole('button', { name: 'Clear' }).click();   // no confirm step
  await expect(bar.locator('[data-outbox-cleared]')).toHaveText('Cleared 2.');
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  expect(await page.evaluate(() => hubAsideList().length)).toBe(0);   // off the list; the stored copy goes when the 10 s end
  expect(await page.evaluate(() => PQ.length)).toBe(0);
  await bar.locator('[data-outbox-cleared-undo]').click();
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
  await expect(bar.locator('[data-outbox-cleared]')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.aside')).map((x) => x.id))).toEqual(['rq-aside-1']);
  expect(await page.evaluate(() => PQ.map((j) => [j.id, j.aside]))).toEqual([[pid, true]]);
  await page.waitForTimeout(10500);   // the Undo's 10 s pass: nothing is taken, it was put back
  expect(await page.evaluate((id) => pqTx('readonly', (st) => st.get(id)).then((j) => !!j), pid)).toBe(true);
  expect(sent).toEqual([]);
});

test('after Clear and 10 s: the bar is gone completely, the photo is off the device and is never sent @regression', async ({ page, guard }) => {
  const sent = [];
  const pid = await twoRemoved(page, guard, sent);
  const bar = page.locator('#hub-outbox');
  await bar.getByRole('button', { name: 'Clear' }).click();
  await expect(bar.locator('[data-outbox-cleared]')).toHaveText('Cleared 2.');
  await expect(bar).toBeHidden({ timeout: 12000 });   // no empty bar left behind
  expect(await page.evaluate(() => document.querySelectorAll('#hub-outbox .hob-row').length)).toBe(0);
  expect(await page.evaluate((id) => pqTx('readonly', (st) => st.get(id)).then((j) => j || null), pid)).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.aside') || '[]').length)).toBe(0);   // the save is off the device too
  await page.evaluate(() => pqRun());
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);
  expect(sent.filter((b) => b.action === 'file_add')).toEqual([]);
});

test('a photo removed after Close shows the removed line again, with Undo, Clear and Close @regression', async ({ page, guard }) => {
  const sent = [];
  await twoRemoved(page, guard, sent);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
  await bar.locator('[data-outbox-aside-close]').click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  expect(await page.evaluate(() => PQ.filter((j) => j.aside).length)).toBe(1);   // Close drops nothing
  await page.waitForTimeout(5);
  await page.evaluate((png) => {   // a photo removed now (as Remove does it: hold, aside, asideAt), never sent
    const j = { id: pqId(), area: 'area-1', slot: 'am', th: '', date: '2026-11-11', fromId: '', hold: true, aside: true, asideAt: new Date().toISOString(),
      file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', taken_on: '2026-11-11', source: 'Round reading' } };
    PQ.push(j); return pqPut(j).then(() => hubBoxDraw());
  }, PNG);
  const row = bar.locator('[data-outbox-aside="3"]');
  await expect(row).toBeVisible();
  await expect(bar.locator('[data-outbox-undo]')).toBeVisible();
  await expect(bar.locator('[data-outbox-aside-clear]')).toBeVisible();
  await expect(bar.locator('[data-outbox-aside-close]')).toBeVisible();
  await expect(bar.locator('[data-outbox-aside-hide]')).toHaveCount(0);   // one button per job: Close, not Hide
});

// Bugbot on #1463: a reload during the 10 s Undo lost the cleared saves while the photos came back. Now both stay stored
// until the 10 s end, so after a reload they are back as removed, together.
test('@regression a reload during the 10 s after Clear brings back the removed saves and photos, as removed', async ({ page, guard }) => {
  const sent = [];
  await twoRemoved(page, guard, sent);
  const bar = page.locator('#hub-outbox');
  await bar.getByRole('button', { name: 'Clear' }).click();
  await expect(bar.locator('[data-outbox-cleared]')).toHaveText('Cleared 2.');
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside="2"]')).toContainText('2 removed: kept aside on this device, not sent.');
  expect(sent).toEqual([]);
});

// Bugbot on #1463: Remove during a send, a second Clear while the code loads, and a removed job photo after a reload.
test('@regression Remove during a send stops it, keeps the photo, and leaves the other waiting photo in place', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = []; let release;
  const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'file_add' && sent.filter((x) => x.action === 'file_add').length === 1) await held;   // the first upload is slow
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-' + sent.length } }) });
  });
  const ids = await page.evaluate((png) => {
    const f = () => ({ kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', taken_on: '2026-11-11', source: 'Dose' });
    const a = { id: pqId(), hold: true, fromTable: 'dispense', fromId: 'dsp-1', area: '', slot: '', th: '', date: '2026-11-11', file: f(), linked: [] };
    const b = { id: pqId(), hold: true, fromTable: 'dispense', fromId: '', area: '', slot: '', th: '', date: '2026-11-11', file: f(), linked: [] };   // waits: no row yet
    PQ.push(a, b); return Promise.all([pqPut(a), pqPut(b)]).then(() => { a.hold = b.hold = false; pqRun(); return [a.id, b.id]; });
  }, PNG);
  await expect.poll(() => sent.length).toBe(1);   // the upload is under way
  await page.evaluate((id) => { const j = PQ.filter((x) => x.id === id)[0]; j.hold = j.aside = true; j.asideAt = new Date().toISOString(); return pqPut(j); }, ids[0]);
  release();
  await page.evaluate(() => PQ_BUSY);
  expect(sent.map((b) => b.action)).toEqual(['file_add']);   // no link: it is not attached
  expect(await page.evaluate((id) => pqTx('readonly', (st) => st.get(id)).then((j) => !!(j && j.aside)), ids[0])).toBe(true);
  expect(await page.evaluate(() => PQ.map((j) => j.id))).toEqual(ids);   // both still here
});

test('@regression a second Clear while the outbox code loads is ignored: the 10 s Undo still stands', async ({ page, guard }) => {
  const sent = [];
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route('**/outbox-again.js*', async (route) => { await held; await route.continue(); });
  const pid = await twoRemoved(page, guard, sent);
  const bar = page.locator('#hub-outbox');
  const clear = bar.getByRole('button', { name: 'Clear' });
  await clear.click(); await clear.click();
  release();
  await expect(bar.locator('[data-outbox-cleared]')).toHaveText('Cleared 2.');
  expect(await page.evaluate((id) => pqTx('readonly', (st) => st.get(id)).then((j) => !!j), pid)).toBe(true);   // not ended at once
  await bar.locator('[data-outbox-cleared-undo]').click();
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
});

test('@regression a removed job photo is not put back in the photo picker after a reload', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const picked = await page.evaluate((png) => {
    const t = '|' + todayLondon();
    const j = { id: pqId(), hold: true, aside: true, asideAt: new Date().toISOString(), key: 'job_a' + t, thumb: '', fromTable: 'check_log', area: '', slot: '', th: '', date: todayLondon(),
      file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', taken_on: todayLondon(), source: 'Job done: job_a' }, linked: [] };
    PQ.push(j); evBack(); return (EV_PICK.job_a || []).length;
  }, PNG);
  expect(picked).toBe(0);
});

// Bugbot on #1463 (second round): a link already sent cannot be called back, so Remove waits while one is being sent;
// and a photo Cleared while its upload was still under way is never stored again when that upload finishes.
test('@regression Remove while a photo is being linked says it is being sent and changes nothing', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = []; let release;
  const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'link_add') await held;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-' + sent.length } }) });
  });
  const id = await page.evaluate((png) => {
    const j = { id: pqId(), hold: false, fromTable: 'dispense', fromId: 'dsp-1', fileId: 'fil-1', area: '', slot: '', th: '', date: '2026-11-11', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', source: 'Dose' }, linked: [] };
    PQ.push(j); return pqPut(j).then(() => { pqRun(); hubBoxDraw(); return j.id; });
  }, PNG);
  await expect.poll(() => sent.map((b) => b.action)).toEqual(['link_add']);
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-photos]').click();
  let said = '';
  page.once('dialog', (d) => { said = d.message(); d.accept(); });
  await bar.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => said).toContain('being sent now');
  expect(await page.evaluate((i) => PQ.filter((x) => x.id === i).map((x) => !!x.aside)[0], id)).toBe(false);
  release();
  await page.evaluate(() => PQ_BUSY);
  expect(await page.evaluate(() => PQ.length)).toBe(0);   // sent and linked, as it said
});

test('@regression a photo Cleared while its upload was under way is not stored again when the upload finishes', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.action === 'file_add') await held;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'fil-9' } }) });
  });
  const id = await page.evaluate((png) => {
    const j = { id: pqId(), hold: false, fromTable: 'dispense', fromId: 'dsp-1', area: '', slot: '', th: '', date: '2026-11-11', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', source: 'Dose' }, linked: [] };
    PQ.push(j); return pqPut(j).then(() => { pqRun(); return j.id; });
  }, PNG);
  await page.waitForTimeout(300);   // the upload is under way
  await page.evaluate((i) => { const j = PQ.filter((x) => x.id === i)[0]; j.hold = j.aside = true; j.asideAt = new Date().toISOString(); return pqPut(j).then(() => hubBoxDraw()); }, id);
  const bar = page.locator('#hub-outbox');
  await bar.getByRole('button', { name: 'Clear' }).click();
  await expect(bar.locator('[data-outbox-cleared]')).toHaveText('Cleared 1.');
  await expect(bar.locator('[data-outbox-cleared]')).toHaveCount(0, { timeout: 12000 });   // the 10 s end: deleted
  release();
  await page.evaluate(() => PQ_BUSY);
  expect(await page.evaluate((i) => pqTx('readonly', (st) => st.get(i)).then((j) => j || null), id)).toBeNull();
});

// Bugbot on #1463: the sending flag was stored with the photo, so after a reload Remove was refused though nothing was sending.
test('@regression a photo stored mid-send can be removed after a reload: sending never survives a reload', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, () => new Promise(() => {}));   // another photo's upload never finishes: the sender stays busy
  await page.evaluate((png) => {
    const busy = { id: 'pq-a-busy', key: '', hold: false, fromTable: 'dispense', fromId: 'dsp-9', area: '', slot: '', th: '', date: '2026-11-11', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'a.png', source: 'Dose' }, linked: [] };
    pqTx('readwrite', (st) => { st.put(busy); });
    const j = { id: 'pq-stale-1', key: '', hold: true, sending: 1, fromTable: 'dispense', fromId: '', area: '', slot: '', th: '', date: '2026-11-11', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'b.png', source: 'Dose' }, linked: [] };
    return pqTx('readwrite', (st) => { st.put(j); });
  }, PNG);
  await page.reload();
  await expect.poll(() => page.evaluate(() => PQ.some((x) => x.id === 'pq-stale-1'))).toBe(true);   // read back from storage
  await page.evaluate(() => { const j = PQ.filter((x) => x.id === 'pq-stale-1')[0]; j.hold = false; hubBoxDraw(); });   // waiting (no row yet), so it is listed
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-photos]').click();
  page.once('dialog', (d) => { expect(d.type()).toBe('confirm'); d.accept(); });
  await bar.locator('[data-pq-rm="pq-stale-1"]').click();
  await expect.poll(() => page.evaluate(() => PQ.filter((x) => x.id === 'pq-stale-1').map((x) => !!x.aside)[0])).toBe(true);
});
