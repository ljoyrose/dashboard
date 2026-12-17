// Sort photos: Remove and Make main are done only when the save script said so (the owner 17 Dec 2026: "an app will have a
// bug reported if it says saved without actually saving"). A refused Remove puts the photo back in the sort list; a refused
// Make main puts the old main back; the sort note names the photo. Invented rows only; pretend save script.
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

async function setUp(page, guard, answer) {
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEfakePhoto01,,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z',
    'fil-2,t,photo,DRIVEfakePhoto02,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,subjects,sub-g1,files,fil-1,gallery,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z,',
    'l2,t,subjects,sub-g1,files,fil-2,gallery,,,2026-06-02,,dog card,owner,2026-06-02T10:00:00Z,',
    'm1,t,subjects,sub-g1,files,fil-1,main,,,2026-06-01,,dog card,owner,2026-06-01T11:00:00Z,']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', ['k1,t,link_kind.gallery,Photos,2026-01-01,Pretend,,,,']));
  for (const id of ['DRIVEfakePhoto01', 'DRIVEfakePhoto02']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
  await page.route(/^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/DRIVE[A-Za-z0-9]+\?alt=media/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(/^https:\/\/example\.com\//, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const gal = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]');
  await gal.locator('> summary').click();
  await gal.locator('[data-photo-sort]').click();
  const sort = page.locator('[data-k="photo-sort"]');
  await expect(sort).toBeVisible();
  return { sent, sort };
}
const refuse = (b) => ({ ok: false, code: 'VALIDATION', message: 'Pretend refusal' });

test('sort mode: a refused Remove puts the photo back and the note names it @regression @live', async ({ page, guard }) => {
  const { sent, sort } = await setUp(page, guard, refuse);
  await expect(sort.locator('[data-k="sort-count"]')).toHaveText('1 of 2');
  const first = await sort.getAttribute('data-file');
  await sort.locator('[data-sort="remove"]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_end').length).toBe(1);
  await test.step('live: a refused Remove in Sort photos comes back with "Not removed" naming the photo', async () => {
    await expect(sort.locator('[data-k="sort-count"]')).toHaveText(/of 2/);
    await expect(sort.locator('[data-k="sort-note"]')).toContainText('Not removed:');
    await expect(sort.locator('[data-k="sort-note"]')).toContainText('Jun');
  });
  expect(await page.evaluate((f) => { const ph = recPhotos('subject', 'sub-g1'); return ph.gallery.some((x) => x.id === f); }, first)).toBe(true);
  await expect(sort.locator('[data-sort="undo"]')).toBeDisabled();   // nothing to undo: it was not done
});

test('sort mode: a refused Make main puts the old main back @regression', async ({ page, guard }) => {
  const { sent, sort } = await setUp(page, guard, refuse);
  if ((await sort.getAttribute('data-file')) === 'fil-1') await page.keyboard.press('ArrowRight');
  await expect(sort).toHaveAttribute('data-file', 'fil-2');
  await sort.locator('[data-sort="main"]').click();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  await expect(sort.locator('[data-k="sort-note"]')).toContainText('Not made main:');
  expect(await page.evaluate(() => recPhotos('subject', 'sub-g1').main.id)).toBe('fil-1');
  await expect(sort.locator('[data-sort="main"]')).toBeEnabled();   // fil-2 is not main, so Make main is offered again
});
