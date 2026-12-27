// Adding a NEW photo on a phone (1 Dec 2026): the camera or picture picker is open for a while, and in that time the hub
// can redraw the dog cards (the second read of the tables lands, or a save redraws). The input the picker belongs to is
// then no longer on the page, and a document-level change listener never hears from it: the photo was dropped with no
// message. Edited copies (no picker) saved. Invented rows only; pretend save script.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');
const { bigPhoto } = require('../support/dog-photo-world');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const URL_ = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';

async function setUp(page, guard, dog = 'sub-p1', pending = null) {
  if (pending) await page.addInitScript((p) => { try { sessionStorage.setItem('cdhub.photo.pending', JSON.stringify({ dog: p, at: Date.now() })); } catch (e) {} }, pending);
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-new' : 'lnk-new-' + sent.length;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id } }) });
  });
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-p1,t,Pretend Pup,Female,2026-10-01,Pup,entire,', 'sub-p2,t,Pretend Pup Two,Male,2026-10-01,Pup,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-p1,Active', 's2,t,sub-p2,Active']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEpupPhoto001,,image/jpeg,,,2026-11-01,,camera,owner,2026-11-01T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,subjects,sub-p2,files,fil-1,gallery,,,2026-11-01,,dog card,owner,2026-11-01T10:00:00Z,']));
  w.file('DRIVEpupPhoto001', 'DRIVEpupPhoto001.png', '', { mimeType: 'image/png' }); w.byId('DRIVEpupPhoto001').thumbnailLink = 'https://example.com/pretend-pup.png';
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.gallery,Photos,2026-01-01,Pretend,,,,', 'k2,t,link_kind.main,Main photo,2026-01-01,Pretend,,,,']));
  await page.setViewportSize({ width: 390, height: 760 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((d) => go('dogs/' + d), dog);
  return sent;
}

for (const where of ['Photos', 'card picture']) {
  test(`a new photo still saves when the cards are redrawn while the picker is open (${where}) @regression @live`, async ({ page, guard, allowedConsole }) => {
    // at 390 px Chrome may log that it suppressed the picker window (under 400x300); the test sets the file on the input itself
    allowedConsole.push(/File chooser dialog was suppressed because the top-level window size is smaller than the minimum required size/);
    const dog = where === 'Photos' ? 'sub-p2' : 'sub-p1';   // a pup with no photo has no Photos section yet
    const sent = await setUp(page, guard, dog);
    const card = page.locator(`.dc[data-dog="${dog}"]`);
    let input;
    if (where === 'Photos') {
      await card.locator('details[data-k="gallery"] > summary').click();
      const lb = card.locator('label[data-gal-choose]');
      // The tap opens the browser's file picker. At this 390 px width Chromium refuses a real picker (window under 400x300)
      // and logs a warning, sometimes after the test has ended (flaky on CI). Playwright takes the picker when the test is
      // waiting for it, so the tap opens it exactly as on a device and nothing is refused.
      const chooser = page.waitForEvent('filechooser');
      await lb.dispatchEvent('click');   // the tap that opens the picker (binds the input)
      await chooser;
      input = await card.locator('input[data-gal-add][data-photo-src="upload"]').elementHandle();
    } else {
      input = await card.locator('input[data-dog-photo][data-photo-src="upload"]').elementHandle();
    }
    // the picker is open; the second read of the tables lands and the page is drawn again
    await page.evaluate(() => go(SHOWN, false));
    expect(await input.evaluate((el) => el.isConnected)).toBe(false);
    const big = await bigPhoto(page, 4000, 3000);   // a 12-megapixel phone photo (invented)
    await input.setInputFiles(big.file);
    const dlg = page.locator('.pcrop[role="dialog"]');
    await expect(dlg.locator('h3')).toHaveText('Crop and edit the photo');
    await dlg.locator('[data-crop-use]').click();
    await expect.poll(() => sent.filter((b) => b.action === 'file_add').length).toBe(1);
    const add = sent.find((b) => b.action === 'file_add');
    expect(add.fields.data_base64.length).toBeLessThanOrEqual(350000);   // shrunk on the phone, as the edit path does
    await expect(card).toContainText('✓');
  });
}

test('the crop window scrolls on a short phone screen, so Save can always be reached', async ({ page, guard }) => {
  await setUp(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');   // the second batch of records redraws the page when it lands
  await page.setViewportSize({ width: 360, height: 520 });
  await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; photoCrop(c, '3 MB'); });
  const save = page.locator('.pcrop[role="dialog"] [data-crop-use]');
  // scrolled to and measured together until the window has finished laying out (under load it can still grow after one scroll)
  await expect(async () => {
    await save.scrollIntoViewIfNeeded();
    const b = await save.boundingBox();
    expect(b.y + b.height).toBeLessThanOrEqual(520);
    expect(b.y).toBeGreaterThanOrEqual(0);
  }).toPass({ timeout: 5000 });
});

test('a page Android closed while the camera was open says the photo did not arrive, instead of nothing @live', async ({ page, guard }) => {
  await setUp(page, guard, 'sub-p1', 'sub-p1');   // the page opens with the note a closed page left behind
  await expect(page.locator('.dc[data-dog="sub-p1"] [data-photo-msg]')).toContainText('Not saved: the page closed while the camera or photo picker was open');
  expect(await page.evaluate(() => sessionStorage.getItem('cdhub.photo.pending'))).toBeNull();
});

test('a big camera photo is decoded straight to the working size, not at full size', async ({ page, guard }) => {
  await setUp(page, guard);
  const big = await bigPhoto(page, 4000, 3000);
  const dims = await page.evaluate(async (f) => {
    const bin = atob(f.buffer); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    const file = new File([a], 'big.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'size', { value: 9000000 });
    const calls = []; const orig = window.createImageBitmap;
    window.createImageBitmap = (src, o) => { calls.push(o && o.resizeWidth || 0); return orig(src, o); };
    const c = await photoDecode(file); window.createImageBitmap = orig;
    return { w: c.width, h: c.height, calls };
  }, { buffer: require('fs').readFileSync(big.file).toString('base64') });
  expect(dims.calls[0]).toBe(2048);
  expect(dims.w).toBe(2048);
  expect(Math.abs(dims.h - 1536)).toBeLessThanOrEqual(1);   // the browser rounds the height
});
