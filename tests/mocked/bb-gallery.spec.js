// Breed Better animal view: the dog's Photos below the scores (the dog card's own gallery: the same rows, Take, Choose,
// Make main and Remove), shown even with no photos so one can be added; Make main changes the header photo in place;
// with no save route there is one plain line instead. 390px wide. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP8z8DAwMDAxMDAwMAAACYABTxrpVkAAAAASUVORK5CYII=';
const DRIVES = ['DRIVEbbMain001', 'DRIVEbbNext002'];
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  DRIVES.forEach((id) => { d.file(id, id + '.png', '', { mimeType: 'image/png' }); d.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });
test.use({ viewport: { width: 390, height: 844 } });

async function openDog(page, sent) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'lnk-new-' + sent.length } }) });
  });
  await page.route(/^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/DRIVE[A-Za-z0-9]+\?alt=media/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG, 'base64') }));
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc[data-dog="sub-test-dog-2"]').locator('section.bb-sec .bb-sechd').click();
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
}
function addPhotos(page) {
  return page.evaluate((drives) => {
    const day = '2026-06-02';
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat(drives.map((d, i) => ({ id: 'fil-' + i, kind: 'photo', drive_file_id: d, mime: 'image/jpeg', taken_on: day, set_on: day })));
    T['BLD-links.csv'] = (T['BLD-links.csv'] || []).concat([
      { id: 'lg0', from_table: 'subjects', from_id: 'sub-test-dog-2', to_table: 'files', to_id: 'fil-0', role: 'gallery', from_date: day, to_date: '' },
      { id: 'lg1', from_table: 'subjects', from_id: 'sub-test-dog-2', to_table: 'files', to_id: 'fil-1', role: 'gallery', from_date: day, to_date: '' },
      { id: 'lm0', from_table: 'subjects', from_id: 'sub-test-dog-2', to_table: 'files', to_id: 'fil-0', role: 'main', from_date: day, to_date: '' }]);
    go(SHOWN, false);
  }, DRIVES);
}

test('the Breed Better animal view shows the dog card Photos below the scores, and Make main changes the header photo in place @regression', async ({ page }) => {
  const sent = [];
  await openDog(page, sent);
  await addPhotos(page);
  const part = page.locator('#bbRoot [data-bb-gallery]');
  await expect(part).toHaveCount(1);
  /* below every score section */
  const after = await page.evaluate(() => { const g = document.querySelector('#bbRoot [data-bb-gallery]'), bands = document.querySelectorAll('#bbRoot details.bb-band'); const last = bands[bands.length - 1]; return !last || !!(last.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING); });
  expect(after).toBe(true);
  const g = part.locator('details.gal');
  await expect(g.locator('> summary')).toHaveText('Photos (2)');
  await expect(page.locator('#bbRoot .bb-dhead .bb-ph-big .bb-pic img')).toHaveAttribute('data-photo-id', DRIVES[0]);
  await g.locator('> summary').click();
  await expect(g.locator('.gi[data-file="fil-1"] img.galph')).toHaveAttribute('data-loaded', /.*/);
  await g.locator('.gi[data-file="fil-1"] [data-gal-main]').click();
  await expect(g.locator('[data-gal-msg]')).toContainText('Saved');
  expect(sent.filter((b) => b.action === 'link_add' && b.fields && b.fields.role === 'main' && b.fields.to_id === 'fil-1')).toHaveLength(1);
  await expect(page.locator('#bbRoot .bb-dhead .bb-ph-big .bb-pic img')).toHaveAttribute('data-photo-id', DRIVES[1]);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(wide).toBe(true);
});

test('with no photos the Breed Better animal view still offers Take photo and Choose photo, and with no save route it says photos are not set up yet @regression', async ({ page }) => {
  await openDog(page, []);
  const g = page.locator('#bbRoot [data-bb-gallery] details.gal');
  await expect(g.locator('> summary')).toHaveText('Photos (0)');
  await g.locator('> summary').click();
  await expect(g.locator('[data-gal-take]')).toBeVisible();
  await expect(g.locator('[data-gal-choose]')).toBeVisible();
  await expect(g.locator('[data-gal-select]')).toHaveCount(0);
  const plain = await page.evaluate(() => { const v = bbV(); delete v.gallery; return BBHubView.page(v); });
  expect(plain).toContain('Photos are not set up yet.');
  expect(plain).not.toContain('details class="dcs gal"');
});

test('on a page with no hub the shared Photos list sends Make main, remove and a new photo to the page adapter, once per tap @regression', async ({ page }) => {
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>');
  await page.addScriptTag({ path: path.resolve(__dirname, '..', '..', 'cdhub', 'staff', 'lib', 'gallery.js') });
  await page.evaluate(() => {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const ph = { main: { id: 'fil-1', kind: 'photo', drive_file_id: 'DRIVEa1', link_id: 'lm1' }, gallery: [{ id: 'fil-2', kind: 'photo', drive_file_id: 'DRIVEb2', link_id: 'lg2' }], ended: [] };
    window.calls = []; window.said = [];
    let free; window.release = () => free();
    const a = { esc, photoId: (d) => d, dateText: (x) => x,
      setMain: (rec, id) => { calls.push(['main', rec.id, id]); return new Promise((r) => { free = () => r({ ok: true }); }); },
      remove: (rec, id) => { calls.push(['remove', rec.id, id]); return Promise.resolve({ ok: false, message: 'Not saved: no connection. Try again.' }); },
      addPhoto: (rec, f, src) => { calls.push(['add', rec.id, f.name, src]); return Promise.resolve({ ok: true }); },
      redraw: (rec, text) => said.push(text) };
    document.getElementById('root').innerHTML = BLDGallery.html({ id: 'sub-a', table: 'subject' }, ph, a, { dog: true, keep: true, basic: true, open: true });
    BLDGallery.bind(document, a);
  });
  const mk = page.locator('[data-gal-main="fil-2"]');
  await mk.click();
  await expect(mk).toBeDisabled();
  await mk.click({ force: true });
  await page.evaluate(() => release());
  await expect.poll(() => page.evaluate(() => said)).toEqual(['✓ Saved']);
  await page.locator('[data-gal-end="lg2"]').click();
  await expect.poll(() => page.evaluate(() => said[1])).toBe('Not saved: no connection. Try again.');
  await page.locator('[data-gal-choose] input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(PNG, 'base64') });
  await expect.poll(() => page.evaluate(() => calls)).toEqual([['main', 'sub-a', 'fil-2'], ['remove', 'sub-a', 'lg2'], ['add', 'sub-a', 'a.jpg', 'upload']]);
  await expect(page.locator('[data-gal-select], [data-gal-edit], [data-photo-sort]')).toHaveCount(0);
});
