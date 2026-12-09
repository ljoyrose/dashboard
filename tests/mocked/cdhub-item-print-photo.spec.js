// Printed item reports show each item's main photo as a small thumbnail beside its row (chosen main, else the latest
// gallery photo), loaded with the CD Hub sign-in by the shared loader (staff/lib/photo-load.js). No photo: an empty cell.
// Covers the Items Report and the yearly print (daily item check grid, Items and PAT history list). Invented rows only.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#c84"/></svg>';
const pad = (n) => String(n).padStart(2, '0');

// Item A: no main link, two gallery photos (the latest is DRIVEitemNew0002). Item B: no photo.
async function setUp(page, guard, edited) {
  const now = new Date(), ym = now.getFullYear() + '-' + pad(now.getMonth() + 1), day = ym + '-01';
  const w = guard.world;
  put(w, 'BLD-item_kinds.csv', csv('id,tenant_id,kind_key,label,source,set_by,set_on', ['k1,t,pretend_plug,Pretend plug-in,x,o,2026-01-01']));
  put(w, 'BLD-items.csv', csv('id,tenant_id,item_no,name,kind_key,make,model,serial_no,size,made_on,expires_on,photo,note,corrects_id,created_at,created_by', [
    'itm-a,t,A-01,Item A,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o',
    'itm-b,t,B-01,Item B,pretend_plug,,,,,,,,,,2026-01-01T00:00:00Z,o']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-a,t,photo,DRIVEitemOld0001,,image/jpeg,,,2026-11-10,,camera,owner,2026-11-10T10:00:00Z',
    'fil-b,t,photo,DRIVEitemNew0002,,image/jpeg,,,2026-11-20,,camera,owner,2026-11-20T10:00:00Z',
    'fil-c,t,photo,DRIVEitemEdit003,,image/jpeg,edited-photo.jpg,,2026-11-20,,Edited copy of fil-b,owner,2026-11-21T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'g1,t,items,itm-a,files,fil-a,gallery,,,2026-11-10,,items,owner,2026-11-10T10:00:00Z,',
    'g2,t,items,itm-a,files,fil-b,gallery,,,2026-11-20,,items,owner,2026-11-20T10:00:00Z,'].concat(edited ? [
    // an edited copy of fil-b: its own gallery link and the main link, the original kept
    'g3,t,items,itm-a,files,fil-c,gallery,,,2026-11-21,,Edited copy,owner,2026-11-21T10:00:00Z,',
    'm3,t,items,itm-a,files,fil-c,main,,,2026-11-21,,Edited copy,owner,2026-11-21T10:00:00Z,'] : [])));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days,item_kind', [
    'c1,t,pretend_look,Pretend daily look,item,true,2020-01-01,1,pretend_plug']));
  put(w, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id', [
    `l1,t,c1,,,,,ok,${day}T09:00:00Z,,,o,,,typed,,,itm-a`, `l2,t,c1,,,,,ok,${day}T09:05:00Z,,,o,,,typed,,,itm-b`]));
  for (const id of ['DRIVEitemOld0001', 'DRIVEitemNew0002', 'DRIVEitemEdit003']) {
    w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-item-' + id + '=s220';
  }
  await page.context().route(/example\.com\/pretend-item-/, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }));
  await page.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await HUBS.cdhub.open(page, guard);
  return { ym, month: now.getMonth(), year: now.getFullYear() };
}

test('the Items report prints each item main photo as a small thumbnail; an item with no photo has an empty cell @live', async ({ page, guard }) => {
  await setUp(page, guard);
  await page.evaluate(() => { location.hash = '#/items'; });
  await expect(page.locator('#itmPage .itm-row')).toHaveCount(2);
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-itm-report="print"]').click()]);
  const a = pop.locator('tbody tr', { hasText: 'A-01' }), b = pop.locator('tbody tr', { hasText: 'B-01' });
  const img = a.locator('img.ph');
  await expect(img).toHaveAttribute('data-photo-drive', 'DRIVEitemNew0002');      // no main link: the latest gallery photo
  await expect(img).toHaveAttribute('src', /example\.com\/pretend-item-DRIVEitemNew0002=s800/);   // the signed-in Drive thumbnail link
  const box = await img.boundingBox();
  expect(box.width).toBeLessThan(60); expect(box.height).toBeLessThan(60);         // about 13 mm square: adds no pages
  expect(await img.evaluate((el) => getComputedStyle(el).objectFit)).toBe('contain');
  await expect(b.locator('td').nth(1)).toHaveText('');
  await expect(b.locator('img')).toHaveCount(0);
  await pop.close();
});

test('the yearly print shows item main photos beside item rows (grid and Items list); no photo leaves the cell empty @live', async ({ page, guard }) => {
  const at = await setUp(page, guard);
  await page.evaluate(() => go('yearly'));
  await expect(page.locator('#ypMonth')).toBeVisible({ timeout: 20000 });
  await page.locator('#ypYear').selectOption(String(at.year));
  await page.locator('#ypMonth').selectOption(String(at.month));
  await page.locator('input[name="ypType"][value="check:pretend_look"]').check();
  await page.locator('input[name="ypType"][value="items"]').check();
  await page.locator('#ypPrint').click();
  await expect.poll(() => page.evaluate(() => window.__printed || 0)).toBe(1);
  const grid = page.locator('#ypReport [data-yp-page][data-layout="items"]');
  const gA = grid.locator('tbody tr', { hasText: 'Item A' }).locator('.yp-ph img');
  await expect(gA).toHaveAttribute('data-photo-drive', 'DRIVEitemNew0002');
  await expect(gA).toHaveAttribute('src', /pretend-item-DRIVEitemNew0002/);        // loaded before the print opened
  await expect(grid.locator('tbody tr', { hasText: 'Item B' }).locator('.yp-ph img')).toHaveCount(0);
  const list = page.locator('#ypReport [data-yp-id="items"][data-layout="list"]');
  await expect(list.locator('thead tr').nth(1).locator('th').first()).toHaveText('Photo');
  const lA = list.locator('tbody tr', { hasText: 'Item A' }), lB = list.locator('tbody tr', { hasText: 'Item B' });
  await expect(lA.locator('td.yp-phc img')).toHaveAttribute('src', /pretend-item-DRIVEitemNew0002/);
  await expect(lB.locator('td.yp-phc')).toHaveText('');
  await expect(lB.locator('td.yp-phc img')).toHaveCount(0);
  // the CSV has no photo column
  const ycsv = await page.evaluate(() => BLDYearlyPrint.toCsv(BLDYearlyPrint.choiceFrom(document.getElementById('main')), ypCtx(null)));
  expect(ycsv).not.toMatch(/Photo|DRIVEitem/);
});

test('printed item reports use the edited copy when there is one, centred and whole @live', async ({ page, guard }) => {
  const at = await setUp(page, guard, true);
  await page.evaluate(() => { location.hash = '#/items'; });
  await expect(page.locator('#itmPage .itm-row')).toHaveCount(2);
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-itm-report="print"]').click()]);
  const img = pop.locator('tbody tr', { hasText: 'A-01' }).locator('img.ph');
  await expect(img).toHaveAttribute('data-photo-drive', 'DRIVEitemEdit003');
  expect(await img.evaluate((el) => [getComputedStyle(el).objectFit, getComputedStyle(el).objectPosition])).toEqual(['contain', '50% 50%']);
  await pop.close();
  await page.evaluate(() => go('yearly'));
  await expect(page.locator('#ypMonth')).toBeVisible({ timeout: 20000 });
  await page.locator('#ypYear').selectOption(String(at.year));
  await page.locator('#ypMonth').selectOption(String(at.month));
  await page.locator('input[name="ypType"][value="items"]').check();
  await page.locator('#ypPrint').click();
  await expect.poll(() => page.evaluate(() => window.__printed || 0)).toBe(1);
  const li = page.locator('#ypReport [data-yp-id="items"] tbody tr', { hasText: 'Item A' }).locator('td.yp-phc img');
  await expect(li).toHaveAttribute('data-photo-drive', 'DRIVEitemEdit003');
  expect(await li.evaluate((el) => [getComputedStyle(el).objectFit, getComputedStyle(el).objectPosition])).toEqual(['contain', '50% 50%']);
});
