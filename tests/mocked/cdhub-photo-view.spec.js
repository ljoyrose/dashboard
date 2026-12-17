// The shared photo viewer (the owner 17 Dec 2026: a proof photo must open large enough to read and check). Selecting a
// kept photo opens the full picture (not the thumb) on the page, with what it proves underneath; it zooms, closes by
// Close, Esc or Back, and says so loudly when the picture cannot be loaded. Invented rooms and files; pretend save script;
// a drawn picture made in the page, never a real photo.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

/** The Round on 11 Nov 2026, a morning reading typed and saved (ar-1), then a fresh read where its photo fil-9 is kept. */
async function keptRound(page, guard, picture) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'ar-1', at: '2026-11-11T09:00:00Z' } }) }));
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round', false); }, [RULE]);
  const min = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
  await min.fill('11.3'); await min.blur(); await max.fill('13.2'); await max.blur();
  await expect(page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`)).toContainText('aved');
  await page.evaluate((how) => {
    T['BLD-files.csv'] = [{ id: 'fil-9', kind: 'photo', drive_file_id: 'pretend-drive-9', mime: 'image/jpeg', name: 'reading.jpg' }];
    T['BLD-links.csv'] = [{ id: 'lnk-9', from_table: 'area_reading', from_id: 'ar-1', role: 'evidence', to_table: 'files', to_id: 'fil-9' }];
    window.loadGalleryThumb = function () {};   // the small thumb is not what is checked here
    window.PV_ASKED = [];
    window.photoFull = function (id) {   // the full picture: 1200 x 900, drawn in the page
      window.PV_ASKED.push(id);
      if (how === 'fail') return Promise.resolve('');
      const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
      const g = c.getContext('2d'); g.fillStyle = '#ddd'; g.fillRect(0, 0, 1200, 900); g.fillStyle = '#000'; g.font = '200px sans-serif'; g.fillText('13.2', 300, 500);
      return Promise.resolve(c.toDataURL('image/png'));
    };
    go('round', false);
  }, picture || 'ok');
  const kept = page.locator(`.tphoto[data-area="${area}"][data-slot="am"] [data-photo-kept]`);
  await kept.locator('summary').click();
  return { area, thumb: kept.locator('[data-pv]') };
}

test.describe('CD Hub: the shared photo viewer', () => {
  test('selecting a kept Round photo opens the full picture with what it proves; zoom, Close, Esc and Back @regression', async ({ page, guard }) => {
    const { area, thumb } = await keptRound(page, guard);
    await expect(thumb).toHaveAttribute('data-pv', 'pretend-drive-9');
    const areaName = await page.evaluate((a) => { const x = (CD.areas || []).filter((r) => r.id === a)[0]; return (x && (x.name || x.code)) || a; }, area);
    await thumb.click();
    const pv = page.locator('.pv');
    await expect(pv).toHaveCount(1);
    const img = pv.locator('[data-pv-img]');
    await expect(img).toBeVisible();
    expect(await img.evaluate((i) => [i.naturalWidth, i.naturalHeight])).toEqual([1200, 900]);   // the full picture, not the thumb
    expect(await page.evaluate(() => window.PV_ASKED)).toEqual(['pretend-drive-9']);
    // what it proves, checked against the record: the area, the half day, the date and the numbers saved
    const say = pv.locator('[data-pv-say]');
    await expect(say).toContainText(areaName);
    await expect(say).toContainText('AM \u00b7 11 Nov 2026');
    await expect(say).toContainText('Min 11.3 \u00b7 Max 13.2 \u00b0C');
    const saved = await page.evaluate((a) => roundSlotSaved(a, 'am', '', '2026-11-11'), area);
    expect([saved.min, saved.max]).toEqual(['11.3', '13.2']);
    // zoom: the + button, then the wheel; the picture grows
    const w0 = await img.evaluate((i) => i.getBoundingClientRect().width);
    await pv.getByRole('button', { name: 'Zoom in' }).click();
    await expect(pv).toHaveAttribute('data-pv-zoom', '1.5');
    const box = await pv.locator('[data-pv-view]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -100);
    await expect(pv).toHaveAttribute('data-pv-zoom', '1.8');
    expect(await img.evaluate((i) => i.getBoundingClientRect().width)).toBeGreaterThan(w0 * 1.7);
    await pv.getByRole('button', { name: 'Zoom out' }).click();
    await pv.getByRole('button', { name: 'Zoom out' }).click();
    await pv.getByRole('button', { name: 'Zoom out' }).click();
    await expect(pv).toHaveAttribute('data-pv-zoom', '1');   // never smaller than the whole picture
    // Close
    await pv.getByRole('button', { name: 'Close' }).click();
    await expect(pv).toHaveCount(0);
    await expect(thumb).toBeFocused();
    await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('11.3');   // the Round is as it was
    // Esc
    await thumb.click();
    await expect(pv).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(pv).toHaveCount(0);
    // the device's Back closes it and stays on the Round
    await thumb.click();
    await expect(pv.locator('[data-pv-img]')).toBeVisible();
    await page.goBack();
    await expect(pv).toHaveCount(0);
    await expect(page.locator('#rdate')).toHaveValue('2026-11-11');
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="am"] [data-photo-kept]`)).toHaveCount(1);
  });

  test('a picture that cannot be loaded says so in the viewer, never a blank @regression', async ({ page, guard }) => {
    const { thumb } = await keptRound(page, guard, 'fail');
    await thumb.click();
    const pv = page.locator('.pv');
    await expect(pv.locator('[data-pv-msg]')).toHaveText(/could not be loaded/);
    await expect(pv.locator('[data-pv-img]')).toBeHidden();
    await expect(pv.locator('[data-pv-say]')).toContainText('Min 11.3');   // the record still shows
  });
});
