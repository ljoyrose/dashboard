// The hub's photo outbox, job evidence (18 Dec 2026, SPEED found the staff twin): a photo whose save left the save outbox
// with no row id and no recorded refusal was deleted ("every save was refused"). Now it is kept aside, listed in the
// outbox with Undo, and never deleted; a save the records refused keeps its photo aside too (the owner 17 Dec: nothing lost silently).
// Invented ids; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => { sent.push(JSON.parse(route.request().postData() || '{}')); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-1' } }) }); });
  return sent;
}
const add = (page, rid) => page.evaluate((r) => pqAdd({ fromTable: 'check_log', rids: [r], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id), rid);

test('@regression a job photo whose save is gone with no row and no recorded refusal is kept aside, never deleted', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const id = await add(page, 'rid-gone');   // not in the save outbox, no rows recorded for it, not refused
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  expect(await page.evaluate((x) => PQ.some((j) => j.id === x && j.aside && !isNaN(Date.parse(j.aside))), id)).toBe(true);
  expect(await page.evaluate(() => hubAsideShown(1).length)).toBe(1);   // listed in the outbox, with Undo
  expect(sent.filter((b) => b.action === 'file_add' || b.action === 'link_add')).toHaveLength(0);
});

test('@regression a job photo whose save was delivered with no row id is kept aside, never deleted', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.pq.rids', JSON.stringify({ 'rid-x': { ids: [], at: Date.now() } })));   // delivered, the answer carried no row id
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-x'], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  expect(await page.evaluate((x) => PQ.some((j) => j.id === x && j.aside), id)).toBe(true);
  expect(sent.filter((b) => b.action === 'file_add' || b.action === 'link_add')).toHaveLength(0);
});

test('@regression Undo on a job photo with no row sets it aside again on the next send, never deletes it', async ({ page, guard }) => {
  await open(page, guard);
  const id = await add(page, 'rid-gone');
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  await page.evaluate(() => { hubUndoAside(); return PQ_BUSY; });
  await page.evaluate(() => pqRun());
  expect(await page.evaluate((x) => PQ.some((j) => j.id === x && j.aside && j.why === 'no row'), id)).toBe(true);
  expect(await page.evaluate((x) => new Promise((ok) => { const r = indexedDB.open('cdhub-photo-outbox'); r.onsuccess = () => { const db = r.result; const s = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).get(x); s.onsuccess = () => ok(!!s.result); s.onerror = () => ok(false); }; r.onerror = () => ok(false); }), id)).toBe(true);
});

test('@regression a job photo with one row found and one save lost joins the row found, then stays aside, never deleted', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.pq.rids', JSON.stringify({ 'rid-ok': { ids: ['row-1'], at: Date.now() } })));
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-ok', 'rid-lost'], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['row-1']);
  expect(await page.evaluate((x) => PQ.some((j) => j.id === x && j.aside), id)).toBe(true);
});

test('@regression a photo kept aside with no row never reads as removed in the outbox', async ({ page, guard }) => {
  await open(page, guard);
  const id = await add(page, 'rid-gone');
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  await page.evaluate(() => hubBoxDraw());
  const line = page.locator('#hub-outbox [data-outbox-aside]');
  await expect(line).toHaveText('1 not joined to a record: kept aside on this device.');   // no "removed", no "not sent"
});

test('@regression a photo kept aside with no row joins its row once it is noted, after Undo, and leaves the outbox', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const id = await add(page, 'rid-late');
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  await page.evaluate(() => localStorage.setItem('cdhub.pq.rids', JSON.stringify({ 'rid-late': { ids: ['row-9'], at: Date.now() } })));   // its delivery is noted later
  await page.evaluate(() => hubUndoAside());
  await expect.poll(() => page.evaluate((x) => PQ.some((j) => j.id === x), id)).toBe(false);
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['row-9']);
  expect(await page.evaluate(() => hubAsideShown(1).length)).toBe(0);
});

test('@regression a job photo whose one save came back queued with no id, beside a row found, joins that row and stays aside', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.pq.rids', JSON.stringify({ 'rid-ok': { ids: ['row-1'], at: Date.now() }, 'rid-q': { ids: [], at: Date.now() } })));   // rid-q: queued for approval, the answer carried no id
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-ok', 'rid-q'], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['row-1']);
  expect(await page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).lost, id)).toEqual(['rid-q']);
});

test('@regression a job photo whose save the records refused is kept aside as not sent, never deleted', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.outbox.refused', JSON.stringify([{ id: 'rid-refused', at: new Date().toISOString() }])));
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-refused'], ids: [], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('not sent');   // the owner 17 Dec: nothing lost silently
  expect(await page.evaluate((x) => PQ.some((j) => j.id === x && j.aside && !isNaN(Date.parse(j.aside))), id)).toBe(true);
  expect(sent.filter((b) => b.action === 'file_add' || b.action === 'link_add')).toHaveLength(0);
  await page.evaluate(() => hubBoxDraw());
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');   // named on its Not saved entry (18 Dec)
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);   // and not again on the aside line
  await page.locator('#hub-outbox [data-outbox-ok]').click();
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toContainText('1 waiting for a record that was not saved: kept aside on this device.');
});

test('@regression a job photo with one row found and one save refused joins the row found, then stays aside as not sent', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => {
    localStorage.setItem('cdhub.outbox.refused', JSON.stringify([{ id: 'rid-ref', at: new Date().toISOString() }]));
    localStorage.setItem('cdhub.pq.rids', JSON.stringify({ 'rid-ok': { ids: ['row-1'], at: Date.now() } }));
  });
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-ok', 'rid-ref'], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('not sent');
  expect(sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['row-1']);
  expect(await page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).lost, id)).toEqual(['rid-ref']);
});
