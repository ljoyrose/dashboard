// ONE CALL FOR A PROOF PHOTO (1.5.93 script; overseer, TEST drill 17 Dec 2026: file_add then link_add took 18.4 s end to end,
// two round trips). When the save script says 1.5.93 or later, the photo outbox keeps and links a Round photo with one
// file_add_link; an older or unknown script gets the two calls, as before. Nothing says Photo kept before the script answers.
// Invented rooms; pretend save script; pretend Google sign-in.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

// 19 Dec 2026 (live 1.5.100: every proof photo still went as two calls, because nothing ever set SW.ver; this spec used to set
// it by hand). The version now comes from the save script's ?status answer, asked by the photo outbox just before a photo
// goes while the version is unknown (kept 5 minutes); no answer or no version: the two calls, as before.
async function open(page, guard, ver, answer) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const asked = [];
  await page.route(SINK + '?status=1', (route) => { asked.push(1); return route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, version: ver, switches: [] }) }); });
  const sent = [];
  sent.asked = asked;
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
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round', false); }, [RULE]);   // drawn with the rule, as when it comes with the data
  return sent;
}
async function readingThenPhoto(page) {
  const min = page.locator('.tmin[data-slot="am"]').first();
  const area = await min.getAttribute('data-area');
  await min.fill('11.3'); await min.blur();
  await page.locator(`.tmax[data-area="${area}"][data-slot="am"]`).fill('13.2');
  await page.locator(`.tmax[data-area="${area}"][data-slot="am"]`).blur();
  await page.locator(`.tphoto[data-area="${area}"][data-slot="am"] .rphoto`).click();   // the tile's Add photo: no offer box after a save (owner 20 Dec 2026)
  const offer = page.locator(`[data-round-read^="${area}|am"]`);
  await expect(offer.locator('input[data-rread="choose"]')).toHaveCount(1);
  await offer.locator('input[data-rread="choose"]').setInputFiles({ name: 'thermometer.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  return { area, offer };
}

// Linked: the offer goes and the line, drawn again, says Photo saved (the Round's photo words since 17 Dec 2026)
async function saidSaved(page, area) {
  await expect(page.locator(`[data-round-read^="${area}|am"]`)).toHaveCount(0);
  await page.evaluate(() => go('round', false));
  await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('\u2713 Photo saved');
}

test.describe('CD Hub Round: a proof photo in one call', () => {
  test('a 1.5.93 script: the photo is kept and linked with one file_add_link @regression @live', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93');
    const { area } = await readingThenPhoto(page);
    await saidSaved(page, area);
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
      const { area } = await readingThenPhoto(page);
      await saidSaved(page, area);
      expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
    });
  }

  test('a refused one-call save keeps the photo on the device and never says Photo kept', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93', (route) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'NOT_FOUND', message: 'That record was not found, so nothing was saved.' }) }));
    const { area, offer } = await readingThenPhoto(page);
    await expect.poll(() => sent.filter((b) => b.action === 'file_add_link').length).toBe(1);
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).not.toContainText('Photo saved');   // refused: never said saved
    await page.evaluate(() => go('round', false));
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`)).toContainText('Photo waiting to send');
    expect(await page.evaluate(() => PQ.length)).toBe(1);
    expect(sent.some((b) => b.action === 'link_add' || b.action === 'file_add')).toBe(false);
  });

  test('@regression a one-call save answered DUPLICATE keeps the photo on the device and never says Photo saved', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93', (route) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.', duplicate_of: 'fil-9' }) }));
    const { area } = await readingThenPhoto(page);
    await expect.poll(() => sent.filter((b) => b.action === 'file_add_link').length).toBe(1);
    await page.evaluate(() => go('round', false));
    const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
    await expect(ctl).toContainText('Photo waiting to send');
    await expect(ctl).not.toContainText('Photo saved');
    expect(await page.evaluate(() => PQ.length)).toBe(1);
  });

  test('a one-call answer saying the link was already there counts as linked: Photo saved, nothing left waiting', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93', (route, b) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'fil-1', already: true, links: b.fields.link.from_ids.map((f) => ({ from_id: f, id: 'lnk-0', already: true })) } }) }));
    const { area } = await readingThenPhoto(page);
    await saidSaved(page, area);
    expect(sent.filter((b) => b.action === 'file_add_link').length).toBe(1);
    expect(sent.some((b) => b.action === 'file_add' || b.action === 'link_add')).toBe(false);
  });

  test('@regression the version comes from the save script status, asked once just before the photo goes, not set by hand', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.100');
    expect(sent.asked.length).toBe(0);   // opening the Round asks nothing
    const { area } = await readingThenPhoto(page);
    await saidSaved(page, area);
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add_link']);
    expect(sent.asked.length).toBe(1);
    expect(await page.evaluate(() => SW.ver)).toBe('1.5.100');
  });

  test('no answer to the status ask: the photo goes as file_add then link_add, as before', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    const sent = await open(page, guard, '1.5.100');
    await page.route(SINK + '?status=1', (route) => route.abort('failed'));
    const { area } = await readingThenPhoto(page);
    await saidSaved(page, area);
    expect(sent.map((b) => b.table || b.action)).toEqual(['area_reading', 'file_add', 'link_add']);
  });

  // Bugbot on #1519: a failed status ask for a photo set SW.err, so the diet card and Breed Better (which ask again only on
  // null) read 'error' and stayed off until a later ask. The photo's miss must leave the switches to be asked again.
  test('@regression a photo whose status ask fails leaves the switches to be asked again, never stuck on error', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    await open(page, guard, '1.5.100');
    await page.route(SINK + '?status=1', (route) => route.abort('failed'));
    const { area } = await readingThenPhoto(page);
    await saidSaved(page, area);
    expect(await page.evaluate(() => switchOn('TABLE_ON_diet'))).toBe(null);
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
    await expect(ctl).toContainText('\u2713 Photo saved');
  });

  // Merged with #1502 (a retake while a link is on its way is set aside, never dropped): a one call links as it keeps, so a
  // retake while it is on its way sets the first aside too; once it answers it is linked and done, and the retake goes on.
  test('@regression a retake while the one call is on its way never drops either picture', async ({ page, guard }) => {
    let release; const gate = new Promise((r) => { release = r; });
    const sent = await open(page, guard, '1.5.93', async (route, b) => {
      if (sent.filter((x) => x.action === 'file_add_link').length === 1) await gate;
      const id = 'fil-' + sent.filter((x) => x.action === 'file_add_link').length;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true,
        result: { status: 'saved', id, links: b.fields.link.from_ids.map((f) => ({ from_id: f, id: 'lnk-' + id })) } }) });
    });
    const { area } = await readingThenPhoto(page);
    await expect.poll(() => sent.filter((b) => b.action === 'file_add_link').length).toBe(1);   // the first is on its way
    expect(await page.evaluate((a) => PQ.filter((j) => j.area === a && j.linking).length, area)).toBe(1);
    await page.evaluate(([a]) => { roundProof(a, 'am', '', document.getElementById('rdate').value, 'AAAA', 1); }, [area]);
    expect(await page.evaluate((a) => PQ.filter((j) => j.area === a).length, area)).toBe(2);   // set aside, not dropped
    release();
    await expect.poll(() => page.evaluate((a) => PQ.filter((j) => j.area === a).length, area)).toBe(0);   // both linked, none left
    expect(sent.filter((b) => b.action === 'file_add_link').length).toBe(2);
    expect(sent.some((b) => b.action === 'file_add' || b.action === 'link_add')).toBe(false);
  });

  // Review fixes (Bugbot on #1476). A job for several rows, put in the photo outbox directly (as job evidence does).
  async function jobFor(page, ids) {
    await page.evaluate((ids) => pqAdd({ fromTable: 'check_log', ids, date: '2026-11-11',
      file: { kind: 'photo', mime: 'image/jpeg', data_base64: '/9j/' + 'A'.repeat(200), name: 'job.jpg', taken_on: '2026-11-11', source: 'Job' } }), ids);
  }

  test('@regression a one-call photo that cannot be sent stays in the photo outbox only, never also in the save outbox', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
    const sent = await open(page, guard, '1.5.93', (route) => route.abort('failed'));   // no signal
    await jobFor(page, ['clg-1']);
    await expect.poll(() => sent.filter((b) => b.action === 'file_add_link').length).toBeGreaterThan(0);
    expect(await page.evaluate(() => PQ.length)).toBe(1);   // the photo outbox keeps it
    const box = await page.evaluate(() => hubList(HUB_BOX).map((x) => x.id));
    expect(box.filter((id) => /-fl$/.test(id))).toEqual([]);   // and the save outbox does not
  });

  test('rows the answer does not name are linked one by one afterwards (a repeat answered for fewer rows)', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93', (route, b) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'fil-1', repeat: true, links: [{ from_id: 'clg-1', id: 'lnk-1' }] } }) }));
    await jobFor(page, ['clg-1', 'clg-2']);
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
    const links = sent.filter((b) => b.action === 'link_add');
    expect(links.map((b) => b.fields.from_id)).toEqual(['clg-2']);
    expect(links[0].fields.to_id).toBe('fil-1');
  });

  test('more than 20 rows: file_add then one link_add each, never a one-call the script refuses', async ({ page, guard }) => {
    const sent = await open(page, guard, '1.5.93');
    const ids = Array.from({ length: 21 }, (_, i) => 'clg-' + (i + 1));
    await jobFor(page, ids);
    await expect.poll(() => page.evaluate(() => PQ.length), { timeout: 20000 }).toBe(0);
    expect(sent.some((b) => b.action === 'file_add_link')).toBe(false);
    expect(sent.filter((b) => b.action === 'file_add').length).toBe(1);
    expect(sent.filter((b) => b.action === 'link_add').length).toBe(21);
  });
});

