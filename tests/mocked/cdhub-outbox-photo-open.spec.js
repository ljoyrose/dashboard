// A WAITING ROUND PHOTO'S ROW (19 Dec 2026, the owner on her device): the row read "3A.1/2 3A.1/2 · evening" because the
// room's only thermometer is named with the room's code, and Open went to the room's card top, with the evening row out
// of sight below the dogs, so it looked as if nothing happened. Now the name shows once, and Open brings that slot's row
// into view, marks it and puts the cursor in its min box. Invented room and thermometer; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const FILE = { kind: 'photo', mime: 'image/png', data_base64: PNG, name: 'reading.png', taken_on: '2026-11-11', source: 'Round reading' };

async function open(page, guard) {
  await page.setViewportSize({ width: 390, height: 760 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-1' } }) }));
  await page.evaluate(() => go('round'));
  return page.evaluate(() => (CD.allAreas || [])[0]);
}

test('a waiting photo whose thermometer is named like its room shows the room code once @regression', async ({ page, guard }) => {
  const room = await open(page, guard);
  await page.evaluate(([r, f]) => {
    T['BLD-thermometer.csv'] = (T['BLD-thermometer.csv'] || []).concat([{ id: 'th-same', name: r.code, area_id: r.id }]);
    return pqAdd({ area: r.id, slot: 'pm', th: 'th-same', date: '2026-11-11', fromId: '', file: f });
  }, [room, FILE]);
  await expect(page.locator('#hub-outbox [data-outbox-photo] span')).toHaveText(room.code + ' \u00b7 evening \u00b7 ' + await page.evaluate(() => dmyShort('2026-11-11')));
});

test('Open on a waiting evening photo brings the evening row into view, marks it and puts the cursor in its min box @regression @live', async ({ page, guard }) => {
  const room = await open(page, guard);
  await page.evaluate(([r, f]) => pqAdd({ area: r.id, slot: 'pm', th: '', date: '2026-11-11', fromId: '', file: f }), [room, FILE]);
  await page.evaluate(() => { go('areas'); window.scrollTo(0, 0); });
  await page.locator('#hub-outbox [data-outbox-photo]').getByRole('button', { name: 'Open' }).click();
  const min = page.locator(`#main .tmin[data-area="${room.id}"][data-slot="pm"]`).first();
  await expect(min).toBeFocused();
  await expect(min).toBeInViewport();
  await expect(min.locator('xpath=ancestor::*[contains(concat(" ",@class," ")," tmp ")][1]')).toHaveAttribute('data-round-here', '');
});

// THE OWNER'S 4.3 REPRO (19 Dec 2026, 23:55Z): Photo on am, then Photo on pm opened two Take/Choose boxes with no slot on
// them, the newest on top; Choose in the top box (she meant am) kept the photo under pm. Each box now says its slot and
// room, and the am box sits above the pm box whichever was opened first.
for (const order of [['am', 'pm'], ['pm', 'am']]) {
  test(`two photo boxes opened ${order.join(' then ')}: each names its slot, am is on top, and Choose there keeps the photo under am @regression`, async ({ page, guard }) => {
    const room = await open(page, guard);
    await page.evaluate(() => { T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }]; go('round', false); });
    for (const s of order) await page.locator(`#main .rphoto[data-area="${room.id}"][data-slot="${s}"]`).first().click();
    const boxes = page.locator(`#main [data-round-read^="${room.id}|"]`);
    await expect(boxes).toHaveCount(2);
    await expect(boxes.nth(0).locator('[data-rread-for]')).toHaveText('Photo \u00b7 am \u00b7 ' + room.code);
    await expect(boxes.nth(1).locator('[data-rread-for]')).toHaveText('Photo \u00b7 pm \u00b7 ' + room.code);
    await boxes.nth(0).locator('input[data-rread="choose"]').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect.poll(() => page.evaluate(() => PQ.map((j) => j.slot))).toEqual(['am']);
  });
}

// 3A.1/2, 20 Dec 2026: a photo kept with its thermometer named, in a room whose Round line shows no thermometer (one or
// none needed that day), showed "Add photo" on the card instead of the waiting photo, and a second photo could be added.
// A thermometer only tells two apart; with fewer than two the slot's photo is that photo.
test('a waiting photo kept with its thermometer named shows as waiting on a Round line drawn without one @regression', async ({ page, guard }) => {
  const room = await open(page, guard);
  await page.evaluate(([r, f]) => {
    T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }];
    T['BLD-thermometer.csv'] = [];   // the line is drawn with no thermometer
    CD._roundDate = '2026-11-11';
    return pqAdd({ area: r.id, slot: 'pm', th: 'thm-only', date: '2026-11-11', fromId: '', file: f });
  }, [room, FILE]);
  await page.evaluate(() => go('round', false));
  await expect(page.locator(`#main .tphoto[data-area="${room.id}"][data-slot="pm"]`).first()).toContainText('Photo waiting to send');
});

// 3A.1/2, 20 Dec 2026: the pm reading was corrected twice within minutes. A photo waiting for it must link to the reading
// in force when it sends, never to one a correction has replaced.
test('a waiting photo links to the corrected reading, not the one the correction replaced @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-9' : b.action === 'link_add' ? 'lnk-9' : 'x-9';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id } }) });
  });
  await page.evaluate(([f]) => {
    const r = (CD.allAreas || [])[0];
    T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).concat([
      { id: 'ar-first', area_id: r.id, period_start: '2026-11-11 12:00', taken_at: '2026-11-11T18:00:00Z', min_c: '12.0', max_c: '13.0' },
      { id: 'ar-fixed', area_id: r.id, period_start: '2026-11-11 12:00', taken_at: '2026-11-11T18:05:00Z', min_c: '12.3', max_c: '13.6', corrects_id: 'ar-first' }]);
    return pqAdd({ area: r.id, slot: 'pm', th: '', date: '2026-11-11', fromId: 'ar-first', file: f });   // matched before the correction
  }, [FILE]);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id)).toEqual(['ar-fixed']);
});

// Review 21 Dec 2026: a room that needed two thermometers and now needs one. A photo for the second thermometer still
// waiting is never replaced (and deleted) by a new photo for the room's one line.
test('a new photo never replaces a waiting photo taken for another thermometer @regression', async ({ page, guard }) => {
  const room = await open(page, guard);
  const left = await page.evaluate(async ([r, f, png]) => {
    await pqAdd({ area: r.id, slot: 'pm', th: 'th-B', date: '2026-11-11', fromId: '', file: f });
    await roundProof(r.id, 'pm', '', '2026-11-11', png);
    return PQ.filter((j) => j.area === r.id && j.slot === 'pm').map((j) => j.th || '');
  }, [room, FILE, PNG]);
  expect(left.sort()).toEqual(['', 'th-B']);
});
