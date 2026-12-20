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
