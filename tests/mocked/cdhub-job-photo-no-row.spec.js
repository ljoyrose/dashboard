// The hub's photo outbox, job evidence (18 Dec 2026, SPEED found the staff twin): a photo whose save left the save outbox
// with no row id and no recorded refusal was deleted ("every save was refused"). Now it is kept aside, listed in the
// outbox with Undo, and never deleted; only a save the records actually refused lets its photo go, as before.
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

test('@regression a job photo whose rows were all looked up and none came back is kept aside, never deleted', async ({ page, guard }) => {
  await open(page, guard);
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-a', 'rid-b'], ids: [], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => (PQ.find((j) => j.id === x) || {}).why, id)).toBe('no row');
});

test('a job photo whose save the records refused still lets go, as before', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.outbox.refused', JSON.stringify([{ id: 'rid-refused', at: new Date().toISOString() }])));
  const id = await page.evaluate(() => pqAdd({ fromTable: 'check_log', rids: ['rid-refused'], ids: [], date: '2026-12-18', file: { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' } }).then((j) => j.id));
  await expect.poll(() => page.evaluate((x) => PQ.some((j) => j.id === x), id)).toBe(false);
});
