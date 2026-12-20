// Staff app scan (owner OK 20 Dec 2026, via MASTER): a scan opens the dog's card and moves nothing. A room sign has a
// "Filling this room" switch: on, each dog scan moves the dog into the room, with Undo. Off, a dog listed in another room
// says "<dog> is not listed in <this room>." and "Listed in <room>." with Move to <this room>, Open card and Dismiss. Invented rooms and dogs only (tests/fixtures/cdhub-27).
const { test, expect } = require('../support/test');
const c27 = require('../support/cdhub27');

test.use({ viewport: { width: 390, height: 800 } });
test.beforeEach(async ({ allowedConsole }) => { allowedConsole.push(/404/, /500/, /ERR_FAILED/); });

// the camera re-opens a code scanned twice; a test address must change first, or the page is not redrawn
const scan = async (page, tag) => { await page.evaluate(() => { location.hash = '#x'; }); await page.goto('cdhub/staff/#mv/' + tag); };
async function staff(page) {
  await page.clock.setFixedTime(c27.NOW);
  // Room 2 has a space: Dog A12 is taken out of the invented rows before the page reads them
  const script = await c27.staffScript(page);
  script.tables.occupancy = script.tables.occupancy.filter((r) => r.subject_id !== 'sub-a12');
  await page.goto('cdhub/staff/#m/temperature');
  await expect(page.getByRole('heading', { name: 'Room temperatures' })).toBeVisible();
  return script;
}
const moves = (script) => script.sent.filter((b) => b.table === 'occupancy');
const fill = (page) => page.getByRole('switch', { name: 'Filling this room' });

test('Staff app scan: a dog scan after a room sign opens its card and moves nothing while Filling this room is off @regression', async ({ page }) => {
  const script = await staff(page);
  await scan(page, 'ROOMAAAB');
  await expect(page.getByRole('heading', { name: 'Room 2', exact: true })).toBeVisible();
  await expect(fill(page)).toHaveAttribute('aria-checked', 'false');                       // off unless turned on
  await scan(page, 'DOGAAAAF');                                                             // Dog A06: already in Room 2
  await expect(page.getByRole('heading', { name: 'Dog A06' })).toBeVisible();
  expect(moves(script)).toHaveLength(0);
});

test('Staff app scan: a dog listed in another room says it is not listed here, with Move to this room, Open card and Dismiss; nothing moves until Move to @regression', async ({ page }) => {
  const script = await staff(page);
  await scan(page, 'ROOMAAAB');
  await scan(page, 'DOGAAAAD');                                                             // Dog A04, listed in Room 1
  const ask = page.locator('[data-listed-in]');
  await expect(ask).toContainText('Dog A04');
  await expect(ask).toContainText('Dog A04 is not listed in Room 2.');
  await expect(ask).toContainText('Listed in Room 1.');
  expect(moves(script)).toHaveLength(0);
  await ask.getByRole('button', { name: 'Dismiss' }).click();                              // back to the room, nothing changed
  await expect(page.getByRole('heading', { name: 'Room 2', exact: true })).toBeVisible();
  await scan(page, 'DOGAAAAD');
  await page.locator('[data-listed-in]').getByRole('button', { name: 'Open card' }).click();     // the card, no move
  await expect(page.getByRole('heading', { name: 'Dog A04' })).toBeVisible();
  await expect(page.locator('[data-last-room]')).toHaveText('Last recorded in Room 1');
  expect(moves(script)).toHaveLength(0);
  await scan(page, 'DOGAAAAD');
  await page.locator('[data-listed-in]').getByRole('button', { name: 'Move to Room 2' }).click();
  await expect(page.locator('#screen .msg.good').first()).toContainText('Dog A04: moved to Room 2.');
  expect(moves(script)).toHaveLength(1);
  expect(moves(script)[0]).toMatchObject({ fields: { subject_id: 'sub-a04', area_id: 'ar-2' } });
});

test('Staff app scan: Filling this room on: each dog scan moves the dog here with Undo, and Undo moves it back @regression', async ({ page }) => {
  const script = await staff(page);
  await scan(page, 'ROOMAAAB');
  await fill(page).click();
  await expect(fill(page)).toHaveAttribute('aria-checked', 'true');
  await scan(page, 'DOGAAAAD');                                                             // Dog A04, from Room 1
  await expect(page.locator('#screen .msg.good').first()).toContainText('Dog A04: moved to ');
  expect(moves(script)[0]).toMatchObject({ fields: { subject_id: 'sub-a04', area_id: 'ar-2' } });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#screen .msg.good', { hasText: 'back in Room 1' })).toHaveText('Dog A04: back in Room 1.');
  expect(moves(script)).toHaveLength(2);
  expect(moves(script)[1]).toMatchObject({ fields: { subject_id: 'sub-a04', area_id: 'ar-1' } });
  await expect(page.locator('[data-last-room]')).toHaveText('Last recorded in Room 1');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);                  // an Undo has no Undo
});

test('Staff app scan: Filling this room stays on for the next scan of the same room, and the Undo goes after 10 s @regression', async ({ page }) => {
  await staff(page);
  await scan(page, 'ROOMAAAB');
  await fill(page).click();
  await scan(page, 'ROOMAAAB');
  await expect(fill(page)).toHaveAttribute('aria-checked', 'true');
  await scan(page, 'DOGAAAAD');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.waitForTimeout(10500);                                                         // the clock is fixed; the Undo timer runs
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await scan(page, 'ROOMAAAA');                                                             // another room: off again
  await expect(fill(page)).toHaveAttribute('aria-checked', 'false');
});
