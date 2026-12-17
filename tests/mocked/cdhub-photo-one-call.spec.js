// ONE CALL FOR A PROOF PHOTO (1.5.93 script; overseer, TEST drill 17 Dec 2026: file_add then link_add took 18.4 s end to end,
// two round trips). When the save script says 1.5.93 or later, the photo outbox keeps and links a Round photo with one
// file_add_link; an older or unknown script gets the two calls, as before. Nothing says Photo kept before the script answers.
// Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

async function open(page, guard, ver, answer) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (b.action === 'file_add_link' && answer) return answer(route, b);
    const id = b.action === 'file_add' || b.action === 'file_add_link' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'ar-1';
    const result = { status: 'saved', id, at: '2026-11-11T09:00:00Z' };
    if (b.action === 'file_add_link') result.links = b.fields.link.from_ids.map((f) => ({ from_id: f, id: 'lnk-1', already: false }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate(({ r, v }) => { T['BLD-breeding_rule.csv'] = r; SW.ver = v; }, { r: [RULE], v: ver });
  return sent;
}
async function readingThenPhoto(page) {
  const min = page.locator('.tmin[data-slot="am"]').first();
  const area = await min.getAttribute('data-area');
  await min.fill('11.3'); await min.blur();
  await page.locator(`.tmax[data-area="${area}"][data-slot="am"]`).fill('13.2');
  await page.locator(`.tmax[data-area="${area}"][data-slot="am"]`).blur();
  const offer = page.locator(`[data-round-photo^="${area}|am"] [data-ev-photo]`);
  await expect(offer).toContainText('Add photo');
  await offer.locator('input[type=file]').setInputFiles({ name: 'thermometer.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  return { area, offer };
}

test.describe('CD Hub Round: a proof photo in one call', () => {
  test('a 1.5.93 script: the photo is kept and linked with one file_add_link @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93');
    const { offer } = await readingThenPhoto(page);
    await expect(offer).toContainText('Photo kept');
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add_link']);
    const one = sent[1];
    expect(one.fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', taken_on: '2026-11-11',
      link: { from_table: 'area_reading', from_ids: ['ar-1'], role: 'evidence', from_date: '2026-11-11' } });
    expect(one.fields.data_base64.length).toBeGreaterThan(100);
    expect(await page.evaluate(() => PQ.length)).toBe(0);
  });

  for (const [v, what] of [['1.5.92', 'an older script'], ['', 'an unknown script version']]) {
    test(what + ': file_add then link_add, as before', async ({ page, guard }) => {
      const sent = await open(page, guard, v);
      const { offer } = await readingThenPhoto(page);
      await expect(offer).toContainText('Photo kept');
      expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    });
  }

  test('a refused one-call save keeps the photo on the device and never says Photo kept', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93', (route) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'NOT_FOUND', message: 'That record was not found, so nothing was saved.' }) }));
    const { offer } = await readingThenPhoto(page);
    await expect.poll(() => sent.filter((b) => b.action === 'file_add_link').length).toBe(1);
    await expect(offer).not.toContainText('Photo kept');
    expect(await page.evaluate(() => PQ.length)).toBe(1);
    expect(sent.some((b) => b.action === 'link_add' || b.action === 'file_add')).toBe(false);
  });

  test('no signal: the photo waits, then goes in one call with the same request id when the signal returns', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    let reachable = true;
    const sent = await open(page, guard, '1.5.93');
    await page.route(SINK, (route) => { const b = JSON.parse(route.request().postData() || '{}'); return reachable || b.action !== 'file_add_link' ? route.fallback() : route.abort('failed'); });
    reachable = false;
    const { area } = await readingThenPhoto(page);
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(1);
    reachable = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
    const ones = sent.filter((b) => b.action === 'file_add_link');
    expect(ones.length).toBe(1);
    expect(ones[0].request_id).toMatch(/-fl$/);
    await page.evaluate(() => go('round', false));
    await expect(ctl).toContainText('Photo kept');
  });
});
