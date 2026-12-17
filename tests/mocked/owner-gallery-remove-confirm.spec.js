// Removed only when the save script said so (the owner 17 Dec 2026: "an app will have a bug reported if it says saved without
// actually saving"). Gallery Remove selected counts the confirmed removals; a refused one comes back on screen, named. The
// photo editor's Remove says "Photo removed" only when the removal was saved. Invented rows only; pretend save script.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const URL_ = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP8z8DAwMDAxMDAwMAAACYABTxrpVkAAAAASUVORK5CYII=', 'base64');

async function setUp(page, guard, answer, photoCell) {
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE[^?]*\?alt=media/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,' + (photoCell || '')]));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  if (!photoCell) {
    put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
      'fil-1,t,photo,DRIVEfakePhoto01,,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z',
      'fil-2,t,photo,DRIVEfakePhoto02,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
      'fil-3,t,photo,DRIVEfakePhoto03,,image/jpeg,,,2026-06-03,,camera,owner,2026-06-03T10:00:00Z']));
    put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
      'l1,t,subjects,sub-g1,files,fil-1,gallery,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z,',
      'l2,t,subjects,sub-g1,files,fil-2,gallery,,,2026-06-02,,dog card,owner,2026-06-02T10:00:00Z,',
      'l3,t,subjects,sub-g1,files,fil-3,gallery,,,2026-06-03,,dog card,owner,2026-06-03T10:00:00Z,']));
  }
  for (const id of ['DRIVEfakePhoto01', 'DRIVEfakePhoto02', 'DRIVEfakePhoto03', 'DRIVEfakeCell01']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
  await page.route(/^https:\/\/example\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  return sent;
}
const refusedFor = (id) => (b) => {
  if (b.fields && b.fields.ends) return { ok: false, code: 'VALIDATION', message: 'Pretend: one at a time' };   // the batch: refused, so one each
  if (b.fields && b.fields.id === id) return { ok: false, code: 'VALIDATION', message: 'Pretend refusal' };
  return { ok: true, result: { status: 'saved', id: b.fields && b.fields.id } };
};

test('Remove selected: only confirmed removals are counted; a refused photo comes back, named, after a redraw @regression @live', async ({ page, guard }) => {
  const sent = await setUp(page, guard, refusedFor('l3'));
  const gal = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]');
  await gal.locator('> summary').click();
  await gal.locator('[data-gal-select]').click();
  for (const f of ['fil-1', 'fil-2', 'fil-3']) await gal.locator(`[data-gal-pick="${f}"]`).click();
  page.once('dialog', (d) => d.accept());
  await gal.locator('[data-gal-bulk]').click();
  await test.step('live: the message counts only saved removals and names the refused photo, which is back in Photos', async () => {
    const msg = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] [data-gal-msg]');
    await expect(msg).toContainText('✓ Removed 2');
    await expect(msg).toContainText('Not removed: 3 Jun');
    await expect(msg).not.toContainText('Removed 3');
    await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] .gi[data-file="fil-3"]')).toHaveCount(1);
  });
  expect(sent.filter((b) => b.action === 'link_end').length).toBe(4);   // the batch, then one each
  await page.evaluate(() => drawDogs());
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] .gi[data-file="fil-3"]')).toHaveCount(1);
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] .gi[data-file="fil-1"]')).toHaveCount(0);
});

test('photo editor Remove: a refused removal never says Photo removed, and the photo stays @regression', async ({ page, guard }) => {
  const sent = await setUp(page, guard, (b) => (b.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : { ok: true, result: { status: 'saved', id: 'x' } }), 'DRIVEfakeCell01');
  await page.evaluate(() => { const m = document.createElement('p'); m.id = 'zzmsg'; document.body.appendChild(m); photoEdit('sub-g1', '', m); });
  const dlg = page.locator('.pcrop[role="dialog"]');
  await expect(dlg).toBeVisible();
  await dlg.locator('[data-crop-remove]').click();
  await dlg.locator('[data-crop-remove]').click();
  await expect.poll(() => sent.some((b) => b.action === 'dog_photo')).toBe(true);
  await expect(page.locator('#zzmsg')).toContainText('Not removed');
  await expect(page.locator('#zzmsg')).not.toContainText('Photo removed');
  await expect(page.locator('.dc[data-dog="sub-g1"] [data-photo-msg]')).not.toContainText('Photo removed');
  expect(await page.evaluate(() => CD._byId['sub-g1'].photo)).toBe('DRIVEfakeCell01');
});
