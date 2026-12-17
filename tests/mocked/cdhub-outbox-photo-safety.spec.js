// Waiting photos in the outbox line (after #1484): a photo whose link is being sent cannot be removed (a link already sent
// cannot be called back, so the line must never say "kept aside, not sent" for it), and each photo is named by the kind of
// record it goes with. Invented records; pretend save script; a blank picture, never a real photo.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FILE = { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'b.png', taken_on: '2026-11-11', source: 'Dose' };

async function open(page, guard, holdLink) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = []; let release = () => {};
  const held = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (holdLink && b.action === 'link_add') await held;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-' + sent.length } }) });
  });
  return { sent, release: () => release() };
}

test("@regression Remove while a photo's link is being sent says so and changes nothing: it is sent, linked and gone, never shown as removed", async ({ page, guard }) => {
  const w = await open(page, guard, true);
  const id = await page.evaluate((f) => {
    const j = { id: pqId(), hold: false, fromTable: 'dispense', fromId: 'dsp-1', fileId: 'fil-1', area: '', slot: '', th: '', date: '2026-11-11', at: '2026-11-11T09:00:00Z', file: f, linked: [] };
    PQ.push(j); return pqPut(j).then(() => { pqRun(); hubBoxDraw(); return j.id; });
  }, FILE);
  await expect.poll(() => w.sent.map((b) => b.action)).toEqual(['link_add']);   // the link is on its way
  const row = page.locator('#hub-outbox [data-outbox-photo="' + id + '"]');
  let said = '';
  page.once('dialog', (d) => { said = d.message(); d.accept(); });
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => said).toBe('This photo is being sent now, so it cannot be removed.');
  expect(await page.evaluate((i) => PQ.filter((x) => x.id === i).map((x) => !!x.aside)[0], id)).toBe(false);
  w.release();
  await page.evaluate(() => PQ_BUSY);
  expect(await page.evaluate(() => PQ.length)).toBe(0);   // sent and linked, as it said
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);   // never "removed: not sent"
  expect(await page.evaluate((i) => pqTx('readonly', (st) => st.get(i)), id)).toBeUndefined();
});

test('@regression a waiting photo is named by its record: a dose photo says Dose photo, never Job photo', async ({ page, guard }) => {
  await open(page, guard, false);
  await page.evaluate((f) => {
    const mk = (t) => ({ id: pqId(), hold: false, fromTable: t, fromId: '', area: '', slot: '', th: '', date: '2026-11-11', at: '2026-11-11T09:00:00Z', file: f, linked: [] });
    const d = mk('dispense'), c = mk('check_log');
    PQ.push(d, c); hubBoxDraw();
  }, FILE);
  const rows = page.locator('#hub-outbox [data-outbox-photo] span');
  await expect(rows).toHaveCount(2);
  const day = await page.evaluate(() => dmyShort('2026-11-11'));
  await expect(rows.nth(0)).toHaveText('Dose photo \u00b7 ' + day + ': it has no saved dose to go with, so it cannot send');
  await expect(rows.nth(1)).toHaveText('Job photo \u00b7 ' + day + ': it has no saved job to go with, so it cannot send');
});
