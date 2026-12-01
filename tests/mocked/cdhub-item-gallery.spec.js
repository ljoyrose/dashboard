// Items page photos: the dog card gallery reused for an item (table 'items'). Each item row shows its main photo as a
// small thumbnail (the chosen main, else the latest gallery photo), or "Add photo" with none. The thumbnail opens the
// gallery: newest first, each dated, Take / Choose photo, Make main and Remove (ends the link only). Invented rows only;
// pretend save script.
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
const LINK_H = 'id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason';
const ITEM_H = 'id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by';

// Item A: two gallery photos (older fil-a, newer fil-b). Item B: none. links decides which is main.
async function setUp(page, guard, links) {
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-new', drive_file_id: 'DRIVEitemNew0001' } : { status: 'saved', id: 'lnk-new-' + sent.length };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
  const w = guard.world;
  put(w, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k1,t,pretend_plug,Pretend plug-in,x,o,2026-01-01']));
  put(w, 'BLD-items.csv', csv(ITEM_H, [
    'itm-a,t,A-01,Item A,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o',
    'itm-b,t,B-01,Item B,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-a,t,photo,DRIVEitemOld0001,,image/jpeg,,,2026-11-10,,camera,owner,2026-11-10T10:00:00Z',
    'fil-b,t,photo,DRIVEitemNew0002,,image/jpeg,,,2026-11-20,,camera,owner,2026-11-20T10:00:00Z']));
  put(w, 'BLD-links.csv', csv(LINK_H, links));
  for (const id of ['DRIVEitemOld0001', 'DRIVEitemNew0002', 'DRIVEitemNew0001']) {
    w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png';
  }
  // the picture itself (read for Edit): a 4:3 photo, as a phone takes it
  await page.route(/^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/DRIVEitem[A-Za-z0-9]+\?alt=media/, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#c84"/></svg>' }));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'r1,t,link_kind.gallery,Photos,2026-01-01,Pretend,,,,', 'r2,t,link_kind.main,Main photo,2026-01-01,Pretend,,,,', 'r3,t,link_kind.main.max_per_from,1,2026-01-01,Pretend,,,,']));
  await page.setViewportSize({ width: 390, height: 844 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { location.hash = '#/items'; });
  await expect(page.locator('#itmPage .itm-row')).toHaveCount(2);
  return sent;
}
const GAL_A = ['g1,t,items,itm-a,files,fil-a,gallery,,,2026-11-10,,items,owner,2026-11-10T10:00:00Z,', 'g2,t,items,itm-a,files,fil-b,gallery,,,2026-11-20,,items,owner,2026-11-20T10:00:00Z,'];
const MAIN_A = 'm1,t,items,itm-a,files,fil-a,main,,,2026-11-10,,items,owner,2026-11-10T10:00:00Z,';
const thumb = (page, id) => page.locator(`#itmPage [data-gal-open="${id}"][data-gal-table="items"]`);
const gal = (page, id) => page.locator(`#itmPage details.gal[data-gal-table="items"][data-dog="${id}"]`);

test('an item row shows its main photo as a thumbnail; with no main link the latest gallery photo @live', async ({ page, guard }) => {
  await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemOld0001');   // the chosen main, not the newest
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-photo-id', 'DRIVEitemOld0001');   // loaded
  await page.evaluate(() => { T['BLD-links.csv'] = T['BLD-links.csv'].filter((l) => l.role !== 'main'); go('items', false); });
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemNew0002');   // no main: the latest
});

test('an item with no photo shows an Add photo button that opens its gallery with Take photo and Choose photo @live', async ({ page, guard }) => {
  await setUp(page, guard, GAL_A);
  const add = thumb(page, 'itm-b');
  await expect(add).toHaveText('Add photo');
  await expect(add.locator('img')).toHaveCount(0);
  await add.click();
  const g = gal(page, 'itm-b');
  await expect(g).toHaveAttribute('open', '');
  await expect(g.locator('.gi')).toHaveCount(0);
  await expect(g.locator('label[data-gal-take]')).toHaveText('Take photo');
  await expect(g.locator('label[data-gal-choose]')).toHaveText('Choose photo');
});

test('tapping the thumbnail opens the item gallery: newest first, each dated, the main marked @live', async ({ page, guard }) => {
  await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await thumb(page, 'itm-a').click();
  const g = gal(page, 'itm-a');
  await expect(g).toHaveAttribute('open', '');
  const tiles = g.locator('.glist > .gi');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toHaveAttribute('data-file', 'fil-b');
  await expect(tiles.nth(1)).toHaveAttribute('data-file', 'fil-a');
  await expect(tiles.nth(0).locator('[data-k="photo-date"]')).toHaveText('20 Nov 2026');
  await expect(tiles.nth(1).locator('[data-k="photo-date"]')).toHaveText('10 Nov 2026');
  await expect(tiles.nth(1).locator('[data-k="main"]')).toHaveText('Main');
  await expect(tiles.nth(0).locator('[data-gal-main="fil-b"]')).toHaveText('Make main');
  await expect(g.locator('[data-gal-select],[data-photo-sort]')).toHaveCount(0);   // no Select or Sort off the dog card
  await expect(tiles.nth(0).locator('[data-gal-edit="fil-b"]')).toHaveCount(1);     // Edit (crop and adjust) on each photo
});

test('Make main on an item photo sends link_add main and changes the thumbnail @live', async ({ page, guard }) => {
  const sent = await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await thumb(page, 'itm-a').click();
  await gal(page, 'itm-a').locator('[data-gal-main="fil-b"]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'items', from_id: 'itm-a', role: 'main', to_table: 'files', to_id: 'fil-b' });
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemNew0002');
  await expect(gal(page, 'itm-a').locator('.gi[data-file="fil-b"] [data-k="main"]')).toHaveText('Main');
  await expect(gal(page, 'itm-a').locator('[data-gal-msg]')).toHaveText('✓ Saved');
});

test('Remove on an item photo ends its link only; it leaves the gallery and the thumbnail falls back to the latest remaining @live', async ({ page, guard }) => {
  const mainB = 'm2,t,items,itm-a,files,fil-b,main,,,2026-11-20,,items,owner,2026-11-20T10:00:00Z,';
  const sent = await setUp(page, guard, GAL_A.concat([mainB]));
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemNew0002');
  await thumb(page, 'itm-a').click();
  await gal(page, 'itm-a').locator('.gi[data-file="fil-b"] [data-gal-end="g2"]').click();
  await expect(gal(page, 'itm-a').locator('.gi[data-file="fil-b"]')).toHaveCount(0);
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemOld0001');
  await expect.poll(() => sent.filter((b) => b.action === 'link_end').length).toBeGreaterThan(0);
  expect(sent.find((b) => b.action === 'link_end').fields).toMatchObject({ id: 'g2', reason: 'Removed from gallery' });
  expect(sent.some((b) => /delete|trash/i.test(b.action || ''))).toBe(false);   // the Drive file is never deleted
  await expect(gal(page, 'itm-a').locator('.gi')).toHaveCount(1);
});

// Live, 1 Dec 2026: an item photo was saved as a files row (kind photo, source camera) with no links row, so it showed
// nowhere. Every item photo add now writes the gallery link, and the main link when the item has none, in the same flow.
test('adding an item photo sends file_add, then link_add gallery and link_add main when the item has none @regression @live', async ({ page, guard }) => {
  const sent = await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await thumb(page, 'itm-b').click();
  const g = gal(page, 'itm-b');
  await g.locator('label[data-gal-choose]').dispatchEvent('click');
  const big = await bigPhoto(page, 1200, 900);
  await g.locator('input[data-gal-add][data-photo-src="upload"]').setInputFiles(big.file);
  const dlg = page.locator('.pcrop[role="dialog"]');
  await dlg.locator('[data-crop-use]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(2);
  expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add', 'link_add']);
  expect(sent[0].fields.kind).toBe('photo');
  expect(sent[1].fields).toMatchObject({ from_table: 'items', from_id: 'itm-b', role: 'gallery', to_table: 'files', to_id: 'fil-new' });
  expect(sent[2].fields).toMatchObject({ from_table: 'items', from_id: 'itm-b', role: 'main', to_table: 'files', to_id: 'fil-new' });
  await expect(thumb(page, 'itm-b').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemNew0001');
  await expect(gal(page, 'itm-b').locator('.gi[data-file="fil-new"]')).toHaveCount(1);
  await expect(gal(page, 'itm-b').locator('[data-gal-msg]')).toContainText('Photo added');

  // the item card's Photo button: an item that already has a main gets the gallery link only
  sent.length = 0;
  await page.locator('#itmPage .itm-row', { hasText: 'Item A' }).click();
  await page.locator('#itmCard [data-itm-form="photo"]').click();
  const f = page.locator('form[data-itm-save="photo"]');
  await f.locator('input[type="file"][data-src="camera"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await f.locator('button[type="submit"]').click();
  await page.locator('.pcrop[role="dialog"] [data-crop-use]').click();   // the crop step opens for an item photo
  await expect(page.locator('#itmCard')).toContainText('Saved.');
  expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ from_table: 'items', from_id: 'itm-a', role: 'gallery', to_id: 'fil-new' });
});

// Live, 1 Dec 2026: a 4:3 item photo showed as its top-left corner in a square, the row thumbnail was a thin sliver (the
// house button rule padded it) and there was no Edit.
test('item photos are centred: a fixed square cover thumbnail on every row and card, the whole photo letterboxed in the gallery @live', async ({ page, guard }) => {
  await setUp(page, guard, GAL_A.concat([MAIN_A]));
  const style = (loc) => loc.evaluate((el) => { const c = getComputedStyle(el), r = el.getBoundingClientRect(); return { fit: c.objectFit, pos: c.objectPosition, w: Math.round(r.width), h: Math.round(r.height) }; });
  const t = await style(thumb(page, 'itm-a').locator('img.galph'));
  expect(t).toEqual({ fit: 'cover', pos: '50% 50%', w: 48, h: 48 });
  const box = await thumb(page, 'itm-a').boundingBox(), add = await thumb(page, 'itm-b').boundingBox();
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([48, 48]);
  expect([Math.round(add.width), Math.round(add.height)]).toEqual([48, 48]);   // Add photo takes the same slot
  await thumb(page, 'itm-a').click();
  const tile = await style(gal(page, 'itm-a').locator('.gi[data-file="fil-b"] img.galph'));
  expect([tile.fit, tile.pos]).toEqual(['contain', '50% 50%']);
  await page.locator('#itmPage .itm-row', { hasText: 'Item A' }).click();
  const c = await style(page.locator('#itmCard [data-gal-open="itm-a"] img.galph'));
  expect(c).toEqual({ fit: 'cover', pos: '50% 50%', w: 48, h: 48 });
});

test('Edit on an item photo opens the dog crop dialog; Save sends an edited copy that becomes the shown photo; the original leaves the gallery as on dogs, its file kept @live', async ({ page, guard }) => {
  const sent = await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await thumb(page, 'itm-a').click();
  await gal(page, 'itm-a').locator('.gi[data-file="fil-b"] [data-gal-edit="fil-b"]').click();
  const dlg = page.locator('.pcrop[role="dialog"]');
  await expect(dlg.locator('h3')).toHaveText('Crop and edit the photo');
  for (const k of ['[data-crop-rotate]', '[data-crop-zoom]', '[data-crop-bright]', '[data-crop-contrast]', '[data-crop-use]']) await expect(dlg.locator(k)).toHaveCount(1);
  await dlg.locator('[data-crop-rotate]').click();
  await dlg.locator('[data-crop-use]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(2);
  expect(sent.map((b) => b.action)).toEqual(['file_add', 'link_add', 'link_end', 'link_add']);   // copy in the gallery first, then the original ends
  expect(sent[0].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', name: 'edited-photo.jpg', source: 'Edited copy of fil-b', taken_on: '2026-11-20' });
  expect(sent[1].fields).toMatchObject({ from_table: 'items', from_id: 'itm-a', role: 'gallery', to_id: 'fil-new' });
  expect(sent[2].fields).toMatchObject({ id: 'g2', reason: 'Replaced by edited copy' });   // only the link ends
  expect(sent[3].fields).toMatchObject({ from_table: 'items', from_id: 'itm-a', role: 'main', to_id: 'fil-new' });
  expect(sent.some((b) => /delete|file_end|file_remove/.test(b.action)), 'the original file is never deleted').toBe(false);
  await expect(thumb(page, 'itm-a').locator('img.galph')).toHaveAttribute('data-gal-id', 'DRIVEitemNew0001');
  const g = gal(page, 'itm-a');
  await expect(g.locator('.gi[data-file="fil-new"] [data-k="main"]')).toHaveText('Main');
  await expect(g.locator('.gi[data-file="fil-b"]')).toHaveCount(0);              // the original leaves the gallery, as on dogs
  await expect(g.locator('.gi[data-file="fil-a"]')).toHaveCount(1);              // the other photo is untouched
  await expect(g.locator('[data-gal-msg]')).toHaveText('✓ Edited copy saved');
  // the item card offers Edit photo on the shown photo (the edited copy now)
  await page.locator('#itmPage .itm-row', { hasText: 'Item A' }).click();
  await expect(page.locator('#itmCard [data-rec-edit="itm-a"]')).toHaveAttribute('data-file', 'fil-new');
});

test('adding an item photo opens the crop dialog at once; Skip saves the whole photo uncropped @live', async ({ page, guard }) => {
  const sent = await setUp(page, guard, GAL_A.concat([MAIN_A]));
  await thumb(page, 'itm-b').click();
  const g = gal(page, 'itm-b');
  await g.locator('label[data-gal-choose]').dispatchEvent('click');
  const big = await bigPhoto(page, 1200, 900);
  await g.locator('input[data-gal-add][data-photo-src="upload"]').setInputFiles(big.file);
  const dlg = page.locator('.pcrop[role="dialog"]');
  await expect(dlg.locator('h3')).toHaveText('Crop and edit the photo');
  await dlg.locator('[data-crop-skip]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(2);
  const dims = await page.evaluate((b64) => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.width, i.height]); i.src = 'data:image/jpeg;base64,' + b64; }), sent[0].fields.data_base64);
  expect(dims[0] / dims[1]).toBeCloseTo(4 / 3, 1);                                  // not cropped to a square
  // the item card Photo button opens the same dialog for a photo; Cancel sends nothing
  sent.length = 0;
  await page.locator('#itmPage .itm-row', { hasText: 'Item A' }).click();
  await page.locator('#itmCard [data-itm-form="photo"]').click();
  await page.locator('form[data-itm-save="photo"] input[type="file"][data-src="upload"]').setInputFiles(big.file);
  await page.locator('form[data-itm-save="photo"] button[type="submit"]').click();
  await expect(dlg.locator('[data-crop-skip]')).toBeVisible();
  await dlg.locator('[data-crop-cancel]').click();
  await expect(page.locator('#itmCard [role="status"]')).toContainText('Nothing was saved.');
  expect(sent.some((b) => b.action === 'file_add')).toBe(false);
});
