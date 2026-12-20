// Nothing moves on a Round temperature row (owner 19 Dec 2026, rule 9: "saved jumping things around when there is space to
// the side - allocate a space for the messages etc which doesnt distort the ui"). Every word a slot shows ("type max too",
// Saving, Not sent yet, Saved, Empty saved, a photo waiting) goes in a space reserved before it arrives, so the min and max
// boxes, the Empty/Amend button and the photo tile keep exactly the same place and size, and so does the next slot.
// Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_noshift/exec';
const DAY = '2026-11-11';   // a past day: am and pm can both be saved
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// The slot's boxes, its Empty/Amend cell and button, and its photo tile, in whole pixels from its card's corner.
const measure = (page, area, slot) => page.evaluate(([a, s]) => {
  const g = document.querySelector(`.tmin[data-area="${a}"][data-slot="${s}"]`).closest('.tslot');
  const c = g.closest('.card').getBoundingClientRect();   // inside its card: the Readings table above may grow after a save
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left - c.left), Math.round(b.top - c.top), Math.round(b.width), Math.round(b.height)]; };
  const act = g.querySelector('.tact'), btn = act.querySelector('button');
  return { min: r(g.querySelector('.tmin')), max: r(g.querySelector('.tmax')), act: r(act), btn: btn ? r(btn) : r(act), photo: r(g.querySelector('.tphoto>:not(.tpw)')) };
}, [area, slot]);

for (const width of [390, 600, 780, 840]) {
  test(`a temperature slot keeps every box, button and photo in place while it is typed, saving, waiting, saved and marked Empty, and so does the next slot (${width}px) @regression`, async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);   // the save script is out of reach on purpose for Not sent yet
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, SCRIPT);
    let hold = null, mode = 'save';
    await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
      if (mode === 'hold') await new Promise((res) => { hold = res; });
      if (mode === 'down') return route.abort();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + Date.now(), at: '2026-11-11T13:00:00Z' } }) });
    });
    await HUBS.cdhub.open(page, guard);
    await tabClick(page, '#nav button[data-go="round"]');
    await page.evaluate(() => { T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }]; });
    await page.locator('#rdate').fill(DAY);
    await page.locator('#rdate').dispatchEvent('change');
    const areas = await page.evaluate(() => [...new Set([...document.querySelectorAll('.tmin[data-slot="am"]')].map((i) => i.dataset.area))]);
    expect(areas.length).toBeGreaterThanOrEqual(2);
    const [A, B] = areas;
    const at = (a, s, c) => page.locator(`${c}[data-area="${a}"][data-slot="${s}"]`);
    const start = { am: await measure(page, A, 'am'), pm: await measure(page, A, 'pm'), b: await measure(page, B, 'am') };
    expect(start.am.photo, 'a photo tile is there before any photo').not.toBeNull();
    expect(start.am.photo[2], 'the photo tile is square').toBe(start.am.photo[3]);
    expect(start.am.photo[2], 'the photo tile is bigger than the boxes').toBeGreaterThan(start.am.min[3]);
    expect(start.am.btn, 'the button fills its fixed cell').toEqual(start.am.act);
    const same = async (why) => {
      expect(await measure(page, A, 'am'), `am slot: ${why}`).toEqual(start.am);
      expect(await measure(page, A, 'pm'), `the next slot: ${why}`).toEqual(start.pm);
    };

    await at(A, 'am', '.tmin').fill('16.8'); await at(A, 'am', '.tmin').blur();
    await expect(at(A, 'am', '.tmsg')).toContainText('type max too');
    await same('after "type max too"');

    mode = 'hold';
    await at(A, 'am', '.tmax').fill('19.3'); await at(A, 'am', '.tmax').blur();
    await expect(at(A, 'am', '.tmsg')).toContainText('Saving');
    await same('while saving (Empty set aside: its cell stays)');

    mode = 'save'; await expect.poll(() => !!hold).toBe(true); hold();
    await expect(at(A, 'am', '.tmsg')).toContainText('Saved');
    await same('after Saved');

    mode = 'down';
    await at(A, 'pm', '.tmin').fill('17.0'); await at(A, 'pm', '.tmin').blur();
    await at(A, 'pm', '.tmax').fill('18.5'); await at(A, 'pm', '.tmax').blur();
    await expect(at(A, 'pm', '.tmsg')).toContainText('Not sent yet');
    await same('after Not sent yet');

    mode = 'save';
    await at(B, 'am', '.rempty').click();
    await expect(at(B, 'am', '.tmsg')).toContainText('empty, saved');
    expect(await measure(page, B, 'am'), 'after Empty').toEqual(start.b);

    // with a photo: kept on this device and waiting, then saved with its picture; the tile keeps its place and size
    const noPhoto = await measure(page, A, 'am');
    mode = 'down';
    await page.evaluate(([a, png]) => pqAdd({ area: a, slot: 'am', th: '', date: CD._roundDate, fromId: '', file: { kind: 'photo', mime: 'image/png', data_base64: png, name: 'r.png', taken_on: CD._roundDate, source: 'Round reading' } }), [A, PNG]);
    await expect(at(A, 'am', '.tphoto')).toContainText('Photo waiting to send');
    expect((await measure(page, A, 'am')).photo, 'photo waiting: the tile is where the button was').toEqual(noPhoto.photo);
    expect(await measure(page, A, 'pm'), 'photo waiting: the next slot stays').toEqual(start.pm);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
  });
}
