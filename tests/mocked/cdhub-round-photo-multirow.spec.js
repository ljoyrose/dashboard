// ONE PHOTO, ONE ROW (overseer, 19 Dec 2026): Round saves waiting in the same lane go to the save script together as one
// add_many, and the script may answer the items in any order. A proof photo then kept for ONE of those rooms must be linked
// to that room and slot's own row id only, never to another row of the same request.
// Invented rooms and ids; pretend save script (1.5.93, so one file_add_link); pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

test('@regression a photo for one room of a multi-room save links only that room and slot row', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK + '?status=1', (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, version: '1.5.93', switches: [] }) }));
  const sent = [], idOf = {};
  let n = 0, release; const gate = new Promise((r) => { release = r; });
  const rowId = (f) => { const k = f.area_id + '|' + (f.period_start.slice(11, 13) < '12' ? 'am' : 'pm'); return idOf[k] || (idOf[k] = 'ard-test-' + (++n)); };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const ok = (result) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
    if (b.table === 'area_reading') {
      const id = rowId(b.fields);
      if (n === 1) await gate;   // the first room's save holds the lane, so the next rooms wait and go together
      return ok({ status: 'saved', id, at: '2026-11-11T09:00:00Z' });
    }
    if (b.action === 'add_many') {   // answered in the REVERSE order of the request's items, as a real script may
      const items = b.items.map((it) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: rowId(it.fields), at: '2026-11-11T09:00:00Z' } })).reverse();
      return ok({ status: 'saved', items });
    }
    if (b.action === 'file_add_link') return ok({ status: 'saved', id: 'fil-1', links: b.fields.link.from_ids.map((f, i) => ({ from_id: f, id: 'lnk-' + (i + 1), already: false })) });
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'x-1';
    return ok({ status: 'saved', id, at: '2026-11-11T09:00:00Z' });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; }, [RULE]);
  await page.evaluate(() => go('round', false));

  const areas = await page.locator('.rempty[data-slot="am"]').evaluateAll((els) => els.map((e) => e.dataset.area));
  expect(areas.length).toBeGreaterThanOrEqual(2);
  const [a1, a2] = areas;
  await page.locator(`.rempty[data-area="${a1}"][data-slot="pm"]`).click();   // held: the lane is busy
  await expect.poll(() => sent.filter((b) => b.table === 'area_reading').length).toBe(1);
  await page.locator(`.rempty[data-area="${a1}"][data-slot="am"]`).click();
  await page.locator(`.rempty[data-area="${a2}"][data-slot="am"]`).click();
  release();
  await expect.poll(() => sent.filter((b) => b.action === 'add_many').length).toBe(1);
  const many = sent.find((b) => b.action === 'add_many');
  expect(many.items.map((it) => it.fields.area_id)).toEqual([a1, a2]);   // two rooms' morning rows, one request
  const own = idOf[a2 + '|am'], other = idOf[a1 + '|am'];
  expect(own).not.toBe(other);

  // a photo kept for the SECOND room of that one request (the last row asked, the first answered)
  const offer = page.locator(`[data-round-photo^="${a2}|am"] [data-ev-photo]`);
  await expect(offer).toContainText('Add photo');
  await offer.locator('input[type=file]').setInputFiles({ name: 'thermometer.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect.poll(() => sent.filter((b) => b.action === 'file_add_link' || b.action === 'link_add').length).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  const photo = sent.filter((b) => b.action === 'file_add_link' || b.action === 'link_add');
  const linked = photo.flatMap((b) => b.action === 'file_add_link' ? b.fields.link.from_ids : [b.fields.from_id]);
  expect(linked).toEqual([own]);
  expect(linked).not.toContain(other);
});
