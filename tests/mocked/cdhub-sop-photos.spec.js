// SOP job photos (owner 4 Dec 2026: a photo gallery on each SOP job, show what is there and add several). Each job on an
// SOP card shows its photos (files linked to its records, newest first) and "+ Photo" for several before Done; they go with
// the save to the photo outbox. Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-sopph-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8Dwn4EIwDiqkL4KAQB0bQf7c3Gz0QAAAABJRU5ErkJggg==', 'base64');

test('SOP job photos: the gallery shows the job\'s photos, newest first; + Photo takes several and they go with Done @regression @live', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit']));
  addTable(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded',
    ['clg-old,t,t-chip,,sub-test-dog-1,,,ok,2026-10-01T09:00:00Z,,2026-10-01T09:00:00Z,Staff A,,,tapped', 'clg-new,t,t-chip,,sub-test-dog-1,,,ok,2026-11-01T09:00:00Z,,2026-11-01T09:00:00Z,Staff A,,,tapped']));
  addTable(guard.world, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,name,mime,taken_on,source',
    ['fil-a,t,photo,AAAAAAAAAAAAAAAAAAAAAAAAAa,,first.jpg,image/jpeg,2026-10-01,x', 'fil-b,t,photo,BBBBBBBBBBBBBBBBBBBBBBBBBb,,second.jpg,image/jpeg,2026-11-01,x']));
  addTable(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,created_at,updated_at',
    ['lnk-a,t,check_log,clg-old,evidence,files,fil-a,2026-10-01,,x,o,2026-10-01,,,,', 'lnk-b,t,check_log,clg-new,evidence,files,fil-b,2026-11-01,,x,o,2026-11-01,,,,']));
  // the two pictures themselves, in the pretend Drive (the gallery reads them with the sign-in)
  guard.world.file('AAAAAAAAAAAAAAAAAAAAAAAAAa', 'first.jpg', PNG.toString('binary'), { parents: [IDS.bld], driveId: 'drv-alpha1', mimeType: 'image/png' });
  guard.world.file('BBBBBBBBBBBBBBBBBBBBBBBBBb', 'second.jpg', PNG.toString('binary'), { parents: [IDS.bld], driveId: 'drv-alpha1', mimeType: 'image/png' });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-saved-' + sent.length, at: new Date().toISOString(), who: 'Test Owner' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="sops"]');
  await page.locator('[data-sop-open="Microchip Audit"]').click();
  const box = page.locator('[data-sop-record="microchip_check"]');
  const pics = box.locator('[data-sop-pics="microchip_check"] [data-sop-pic]');
  await expect(pics).toHaveCount(2);
  await expect(pics.nth(0)).toContainText('1 Nov 2026');   // newest first
  await expect(pics.nth(1)).toContainText('1 Oct 2026');
  await expect(box.locator('[data-sop-pics]')).toContainText('2 photos');
  // + Photo: several, one at a time or together
  const add = box.locator('input[data-ev-file="microchip_check"]');
  await add.setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(box.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(2);
  await box.locator('input[data-ev-file="microchip_check"]').setInputFiles([{ name: 'c.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(box.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(3);
  await box.locator('[data-ev-pick="microchip_check"] [data-ev-rm]').first().click();
  await expect(box.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(2);
  // Done: the photos go with the save, and the picker empties
  await box.locator('[data-sop-save="microchip_check"]').click();
  const again = page.locator('[data-sop-record="microchip_check"]');
  await expect(again.locator('[data-sop-msg] [data-ev-done]')).toContainText('2 photos');
  await expect(again.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(0);
  await expect(again.locator('[data-done-photo]')).toHaveCount(0);   // no second photo offer
  expect(sent.filter((b) => b.table === 'check_log').length).toBeGreaterThan(0);
});

// 17 Dec 2026 (save audit L20): an SOP card Record that waits for the owner's approval left its photos picked on the card
// while the line said it was sent and waiting. The waiting record's id now goes to the photos, as Compliance Jobs already
// did: they are kept and join the record once it is approved, and the picker empties.
test('SOP job photos: a Record that waits for approval keeps its photos for the approved record and empties the picker @regression', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit']));
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const one = (x, i) => ({ request_id: x.request_id, ok: true, result: { status: 'queued', id: 'clg-wait-' + sent.length + '-' + i, pending_id: 'pnd-' + sent.length, at: new Date().toISOString(), who: 'Test Staff' } });
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map(one) } } : one(b, 0);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="sops"]');
  await page.locator('[data-sop-open="Microchip Audit"]').click();
  const box = page.locator('[data-sop-record="microchip_check"]');
  await box.locator('input[data-ev-file="microchip_check"]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(box.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(2);
  await box.locator('[data-sop-save="microchip_check"]').click();
  const again = page.locator('[data-sop-record="microchip_check"]');
  await expect(again.locator('[data-sop-msg] [data-ev-done]')).toContainText('2 photos kept on this phone');
  await expect(again.locator('[data-sop-msg] [data-ev-done]')).toContainText('once the owner approves it');
  await expect(again.locator('[data-ev-pick="microchip_check"] [data-ev-rm]')).toHaveCount(0);   // no longer left picked
  const rows = sent.flatMap((b) => (b.action === 'add_many' ? b.items : [b])).filter((x) => x.table === 'check_log').length;
  const waits = await page.evaluate(() => PQ.map((j) => (j.awaits || []).length));
  expect(waits).toEqual([rows, rows]);                                                       // both photos wait for the waiting records
  expect(rows).toBeGreaterThan(0);
  expect(sent.filter((b) => b.action === 'file_add' || (b.items || []).some((x) => x.action === 'file_add'))).toHaveLength(0);
});
