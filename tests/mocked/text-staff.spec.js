// FEWER, PLAINER WORDS on the staff page (4 Dec 2026, the owner: "many sentences are not needed, others nonsense"; side notes
// last). Each line says what to know or do; the rooms' as-of line sits after the rooms. Invented 27-animal set.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
test('the staff page says what to know or do in short lines, with the rooms as-of line after the rooms @regression', async ({ page, allowedConsole }) => {
  allowedConsole.push(/404/);   // optional helper files the page asks for
  await page.clock.setFixedTime(c27.NOW);
  await c27.staffScript(page);
  const open = async (r) => { await page.goto('about:blank'); await page.goto('cdhub/staff/#' + r); await expect(page.locator('#screen')).not.toBeEmpty({ timeout: 15000 }); await page.waitForTimeout(300); };
  const screen = page.locator('#screen');
  await open('device');
  await expect(screen).toContainText('Device lost? Tell the owner.');
  await expect(screen).not.toContainText('switches the code off everywhere');
  await open('m/temperature');
  const asof = screen.locator('[data-lists-asof]');
  await expect(asof).toContainText(/^Rooms and dogs as of \d{1,2}:\d\d [AP]M/);
  await expect(asof).toHaveAttribute('data-meta', '');
  // after the rooms: the last thing in its block, right after the rooms list
  expect(await page.evaluate(() => { const a = document.querySelector('[data-lists-asof]'); const p = a.previousElementSibling; return !a.nextElementSibling && !!p && /Room 1/.test(p.innerText); })).toBe(true);
  await open('m/where');
  await expect(screen).not.toContainText('Saving on. If one is wrong');
  await expect(screen).not.toContainText('Not known: no space rule for');
  // the module help lines in their new words (screens one or two taps in)
  const src = await page.evaluate(() => fetch('modules/temperature/module.js').then((r) => r.text()));
  for (const gone of ['A reading for a past morning or afternoon', 'Every reading for one room, the highs and lows', 'Kept as back-up beside the thermometer readings', 'Every row is checked first']) expect(src, gone).not.toContain(gone);
  expect(src).toContain("'Columns: date, room, thermometer, slot, min, max, room empty, note.'");
  expect(src).toContain("'Sensor file: one row per day, lowest and highest.'");
});
