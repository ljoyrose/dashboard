// The hub's photo outbox (18 Dec 2026): a save's row noted while a send pass is already running (another photo still
// uploading) used to be skipped by that pass and wait for the 60-second retry. Now the noting queues one more pass
// straight after the running one, so the photo kept aside joins its row at once. Invented ids; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

test('@regression a row noted while another photo is still sending joins its kept-aside photo straight after, not 60 seconds later', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK + '?status=1', (route) => route.fulfill({ status: 200, contentType: 'application/json',   // the version ask before a photo:
    body: JSON.stringify({ ok: true, switches: [] }) }));                                                         // no version, so the two calls
  const sent = [];
  let release; const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'file_add' && b.request_id === 'job-a-f') await held;   // photo A is still uploading
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'f-' + sent.length } }) });
  });
  const file = { kind: 'photo', mime: 'image/png', data_base64: 'AAAA', name: 'p.png' };
  await page.evaluate((f) => pqAdd({ id: 'job-b', fromTable: 'check_log', rids: ['rid-late'], date: '2026-12-18', file: f }), file);
  await expect.poll(() => page.evaluate(() => (PQ.find((j) => j.id === 'job-b') || {}).why)).toBe('no row');   // kept aside
  await expect.poll(() => page.evaluate(() => !PQ_BUSY)).toBe(true);
  await page.evaluate((f) => { pqAdd({ id: 'job-a', fromTable: 'check_log', ids: ['row-1'], date: '2026-12-18', file: f }); }, file);   // not awaited: its upload is held
  await expect.poll(() => sent.some((b) => b.request_id === 'job-a-f')).toBe(true);
  expect(await page.evaluate(() => !!PQ_BUSY)).toBe(true);                       // a pass is running
  await page.evaluate(() => pqRidSaved('rid-late', ['row-9']));                   // photo B's row is noted mid-pass
  release();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort(), { timeout: 5000 }).toEqual(['row-1', 'row-9']);
  expect(await page.evaluate(() => PQ.length)).toBe(0);
});
