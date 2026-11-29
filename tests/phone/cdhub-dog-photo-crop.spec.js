// Dog photo crop on a phone : the crop fits the screen, a finger drag moves the picture, the
// buttons are phone-sized, and Save photo sends a square JPEG within the limit. Invented dog, pretend save script.
const { test, expect } = require('../support/test');
const { openOneDog, recordSaves, bigPhoto, jpegSize } = require('../support/dog-photo-world');

async function touchDrag(page, x, y, dx) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// A saved photo is a file_add (the picture) plus a link_add; the picture is the file_add.
const photos = (all) => all.filter((b) => b.action === 'file_add');

test.describe('Phone: dog photo crop', () => {
  test('fits the screen, drags by touch, and Save photo sends 800 x 800 within 350,000 characters', async ({ page, guard }) => {
    await openOneDog(page, guard);
    const bodies = await recordSaves(page);
    const big = await bigPhoto(page, 2400, 1600);
    const input = page.locator('#rows article.dc input[data-dog-photo][data-photo-src="upload"]');

    // first: no drag
    await input.setInputFiles(big.file);
    const dlg = page.locator('.pcrop[role="dialog"]');
    await expect(dlg).toBeVisible();
    const view = await dlg.locator('[data-crop-view]').boundingBox();
    expect(view.x).toBeGreaterThanOrEqual(0);
    expect(view.x + view.width).toBeLessThanOrEqual(390);
    const use = await dlg.locator('[data-crop-use]').boundingBox();
    expect(use.height).toBeGreaterThanOrEqual(44);
    await dlg.locator('[data-crop-use]').tap();
    await expect.poll(() => photos(bodies).length).toBe(1);

    // second: the same picture dragged sideways by a finger gives a different crop
    await expect(input).toBeEnabled();
    await input.setInputFiles(big.file);
    await expect(dlg).toBeVisible();
    const v2 = await dlg.locator('[data-crop-view]').boundingBox();
    await touchDrag(page, v2.x + v2.width / 2, v2.y + v2.height / 2, -100);
    // click, not tap: the raw touch drag above uses its own DevTools session, which leaves Playwright's tap state behind
    await dlg.locator('[data-crop-use]').click();
    await expect.poll(() => photos(bodies).length).toBe(2);

    for (const b of photos(bodies)) {
      expect(b.fields.data_base64.length).toBeLessThanOrEqual(350000);
      expect(await jpegSize(page, b.fields.data_base64)).toEqual([800, 800]);
    }
    expect(photos(bodies)[1].fields.data_base64).not.toBe(photos(bodies)[0].fields.data_base64);
  });

  test('on a phone the photo is big, Take photo opens the camera app (capture), and the Dogs page does not scroll sideways', async ({ page, guard }) => {
    await openOneDog(page, guard);
    const ph = await page.locator('#rows article.dc .ph').boundingBox();
    expect(ph.width).toBeGreaterThanOrEqual(104);
    await page.locator('#rows article.dc [data-photo-open]').tap();
    for (const b of await page.locator('#rows article.dc [data-photo-menu] label').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#rows article.dc label[data-photo-take]').tap();
    const opened = await chooser;
    expect(await opened.element().getAttribute('capture')).toBe('environment');
    await expect(page.locator('.pcam')).toHaveCount(0);   // no page camera on a phone: the phone's own camera opens
  });
});
