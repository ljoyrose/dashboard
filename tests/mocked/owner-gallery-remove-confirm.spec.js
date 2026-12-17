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

async function setUp(page, guard, answer, photoCell, card) {   // card: fil-1 is also the card photo (cell and main link)
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const a = await answer(b); if (a === null) return route.abort('internetdisconnected');   // no signal: the save is kept
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(a) });
  });
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE[^?]*\?alt=media/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,' + (photoCell || (card ? 'DRIVEfakePhoto01' : ''))]));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  if (!photoCell) {
    put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
      'fil-1,t,photo,DRIVEfakePhoto01,,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z',
      'fil-2,t,photo,DRIVEfakePhoto02,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
      'fil-3,t,photo,DRIVEfakePhoto03,,image/jpeg,,,2026-06-03,,camera,owner,2026-06-03T10:00:00Z']));
    put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
      'l1,t,subjects,sub-g1,files,fil-1,gallery,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z,']
      .concat(card === 'only' ? [] : ['l2,t,subjects,sub-g1,files,fil-2,gallery,,,2026-06-02,,dog card,owner,2026-06-02T10:00:00Z,',
        'l3,t,subjects,sub-g1,files,fil-3,gallery,,,2026-06-03,,dog card,owner,2026-06-03T10:00:00Z,'])
      .concat(card ? ['m1,t,subjects,sub-g1,files,fil-1,main,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z,'] : [])));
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

const saved = (b) => ({ ok: true, result: { status: 'saved', id: b.fields && b.fields.id } });
const cardRefused = (b) => (b.action === 'link_end' && b.fields && b.fields.id === 'm1' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(b));
async function openGallery(page) {
  const gal = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]');
  await gal.locator('> summary').click();
  return gal;
}
async function bulk(page, gal, files) {
  await gal.locator('[data-gal-select]').click();
  for (const f of files) await gal.locator(`[data-gal-pick="${f}"]`).click();
  page.once('dialog', (d) => d.accept());
  await gal.locator('[data-gal-bulk]').click();
}

test('gallery Remove of the card photo: a refused card change is never reported as removed @regression', async ({ page, guard }) => {
  const sent = await setUp(page, guard, (x) => (x.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(x)), '', true);
  const gal = await openGallery(page);
  await gal.locator('.gi[data-file="fil-1"] [data-gal-end]').first().click();
  const msg = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] [data-gal-msg]');
  await expect(msg).toContainText('Not taken off the card: Pretend refusal');
  await expect(msg).not.toContainText('✓');
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(1);
  expect(await page.evaluate(() => CD._byId['sub-g1'].photo)).toBe('DRIVEfakePhoto01');
});

test('Remove selected with the card photo: a refused card change stops there and is named in the message @regression', async ({ page, guard }) => {
  const sent = await setUp(page, guard, cardRefused, '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1', 'fil-2']);
  const msg = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] [data-gal-msg]');
  await expect(msg).toContainText('✓ Removed 2');
  await expect(msg).toContainText('Not taken off the card: Pretend refusal');
  expect(sent.filter((b) => b.action === 'dog_photo')).toEqual([]);
});

test('Remove selected with no signal: the card photo change waits in line behind the removal @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const net = { down: true };
  const sent = await setUp(page, guard, (x) => (net.down ? null : saved(x)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] [data-gal-msg]')).toContainText('Waiting to send: 1');
  await expect.poll(() => sent.some((b) => b.action === 'link_end' && b.fields && b.fields.id === 'm1')).toBe(true);
  await page.waitForTimeout(300);
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(0);   // not before the card's own link end is saved
  net.down = false; await page.evaluate(() => hubFlush());
  await expect.poll(() => sent.some((b) => b.action === 'dog_photo'), { timeout: 15000 }).toBe(true);
  expect(sent.findIndex((b) => b.action === 'dog_photo')).toBeGreaterThan(sent.map((b) => b.fields && b.fields.id).lastIndexOf('m1'));
});

test('Remove selected with no signal: a card link end later refused never clears the card photo @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const net = { down: true };
  const sent = await setUp(page, guard, (x) => (net.down ? null
    : x.action === 'link_end' && x.fields && x.fields.id === 'm1' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(x)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect.poll(() => sent.some((b) => b.action === 'link_end' && b.fields && b.fields.id === 'm1')).toBe(true);
  net.down = false; await page.evaluate(() => hubFlush());
  await expect.poll(() => sent.filter((b) => b.action === 'link_end' && b.fields && b.fields.id === 'm1').length, { timeout: 15000 }).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(0);
  expect(await page.evaluate(() => CD._byId['sub-g1'].photo)).toBe('DRIVEfakePhoto01');
});

test('Remove selected of every photo: a redraw while it saves does not keep the emptied box once all is done @regression', async ({ page, guard }) => {
  let release; const gate = new Promise((r) => { release = r; });
  const sent = await setUp(page, guard, async (b) => { if (b.action === 'link_end') await gate; return saved(b); });
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1', 'fil-2', 'fil-3']);
  await expect.poll(() => sent.some((b) => b.action === 'link_end')).toBe(true);
  await page.evaluate(() => drawDogs());   // drawn again while the answer is pending: the box stays for it
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]')).toHaveCount(1);
  release();
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]')).toHaveCount(0);   // all done: it goes
});

test('Remove selected of every photo: an emptied box with an answer not done stays until closed, then goes @regression', async ({ page, guard }) => {
  await setUp(page, guard, (b) => (b.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(b)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1', 'fil-2', 'fil-3']);
  await expect(gal.locator('[data-gal-msg]')).toContainText('Not taken off the card');
  await page.evaluate(() => gallerySync('sub-g1'));
  await expect(gal).toHaveCount(1);   // the answer stays in view
  await page.evaluate(() => { CD._byId['sub-g1'].photo = ''; });
  await gal.locator('> summary').click();   // closed: it is not kept any more, and the emptied box goes at once
  await expect(page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]')).toHaveCount(0);
});

const msgOf = (page) => page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"] [data-gal-msg]');

test('Remove selected: a card change only waiting to send is said, never just Removed @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  await setUp(page, guard, (b) => (b.action === 'link_end' && b.fields && b.fields.id === 'm1' ? null : saved(b)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect(msgOf(page)).toContainText('✓ Removed 1');
  await expect(msgOf(page)).toContainText('Waiting to send: taking 1 off the card');
});

test('gallery Remove of the last photo: the card answer still shows in Photos @regression', async ({ page, guard }) => {
  await setUp(page, guard, (x) => (x.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(x)), '', 'only');
  const gal = await openGallery(page);
  await gal.locator('.gi[data-file="fil-1"] [data-gal-end]').first().click();
  await expect(msgOf(page)).toContainText('Not taken off the card: Pretend refusal');
});

test('Remove selected: a waiting card step holds the card change, said as waiting and never sent early @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const sent = await setUp(page, guard, (b) => (b.action === 'link_end' && b.fields && b.fields.id === 'm1' ? null
    : b.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(b)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect(msgOf(page)).toContainText('Waiting to send: taking 1 off the card');
  await expect(msgOf(page)).not.toContainText('Not taken off the card');
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(0);   // a later refusal of that end can never leave the card cleared
});

test('Remove selected: a card link already ended counts as done and the card photo is cleared @regression', async ({ page, guard }) => {
  const sent = await setUp(page, guard, (b) => (b.action === 'link_end' && b.fields && b.fields.id === 'm1' ? { ok: false, code: 'NOT_ALLOWED', message: 'That link has already ended.' } : saved(b)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect(msgOf(page)).toContainText('✓ Removed 1');
  await expect.poll(() => sent.some((b) => b.action === 'dog_photo')).toBe(true);
  await expect.poll(() => page.evaluate(() => CD._byId['sub-g1'].photo)).toBe('');
  await expect(msgOf(page)).not.toContainText('Not taken off the card');
});

test('Remove selected of every photo: a dog card redraw before the answer keeps the Photos box for it @regression', async ({ page, guard }) => {
  let release; const gate = new Promise((r) => { release = r; });
  const sent = await setUp(page, guard, async (b) => { if (b.action === 'link_end') await gate; return b.action === 'dog_photo' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(b); }, '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1', 'fil-2', 'fil-3']);
  await expect.poll(() => sent.some((b) => b.action === 'link_end')).toBe(true);   // the removal is on its way (its code loads first)
  await page.evaluate(() => drawDogs());
  release();
  await expect(msgOf(page)).toContainText('Not taken off the card');
});

test('Remove selected with no signal: a card link end later answered as already there still clears the card, and this page\'s copy too @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const net = { down: true };
  const sent = await setUp(page, guard, (x) => (net.down ? null
    : x.action === 'link_end' && x.fields && x.fields.id === 'm1' ? { ok: false, code: 'DUPLICATE', message: 'Pretend: that link has already ended' } : saved(x)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect.poll(() => sent.some((b) => b.action === 'link_end' && b.fields && b.fields.id === 'm1')).toBe(true);
  net.down = false;
  // Send now until it goes: a retry begun with no signal may still be under way and answer this one press
  await expect.poll(async () => { await page.evaluate(() => hubFlush()); return sent.some((b) => b.action === 'dog_photo'); }, { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => CD._byId['sub-g1'].photo), { timeout: 15000 }).toBe('');   // the card step's code loads first
  expect(await page.evaluate(() => ((T['BLD-subject.csv'] || []).filter((s) => s.id === 'sub-g1')[0] || {}).photo)).toBe('');
  expect(await page.evaluate(() => !!String(((T['BLD-links.csv'] || []).filter((l) => l.id === 'm1')[0] || {}).to_date || '').trim())).toBe(true);   // the card link shows ended here too
});

test('Remove selected with the removal itself only kept: the card change waits for it as well, and never goes if it is later refused @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);
  const net = { down: true };
  const sent = await setUp(page, guard, (x) => (x.fields && x.fields.ends ? (net.down ? null : { ok: false, code: 'VALIDATION', message: 'Pretend refusal' })
    : x.action === 'link_end' && x.fields && x.fields.id === 'l1' ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : saved(x)), '', true);
  const gal = await openGallery(page);
  await bulk(page, gal, ['fil-1']);
  await expect.poll(() => sent.some((b) => b.action === 'link_end' && b.fields && b.fields.id === 'm1')).toBe(true);   // the card link end saved at once
  await page.waitForTimeout(300);
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(0);   // the gallery removal is not confirmed yet
  net.down = false;
  await expect.poll(async () => { await page.evaluate(() => hubFlush()); return sent.filter((b) => b.fields && b.fields.ends).length; }, { timeout: 15000 }).toBeGreaterThan(1);   // Send now until it goes
  await page.waitForTimeout(500);
  expect(sent.filter((b) => b.action === 'dog_photo')).toHaveLength(0);   // refused: the card photo stays
  expect(await page.evaluate(() => CD._byId['sub-g1'].photo)).toBe('DRIVEfakePhoto01');
});
