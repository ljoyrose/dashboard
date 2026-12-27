// Dogs cards: a photo from the subject `photo` cell, the paw when there is none or it will not load,
// and Take photo / Upload photo. Invented dogs only. The save script is pretend; no folder id is in this file.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect, HUBS } = require('../fixtures/job34/load');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', [
  'sub-x1,t,Pretend One,Female,2021-01-01,Breeding Female,entire,https://drive.google.com/file/d/drv-photo-pretend/view',
  'sub-x2,t,Pretend Two,Male,2022-01-01,Stud,entire,',
  'sub-x3,t,Pretend Three,Female,2020-06-01,Breeding Female,entire,drv-photo-bad'
]);
const STATUS = csv('id,tenant_id,subject_id,state', [
  's1,t,sub-x1,Active',
  's2,t,sub-x2,Active',
  's3,t,sub-x3,Active'
]);

function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

function card(page, name) {
  return page.locator('#rows article.dc', { hasText: name });
}

async function openDogs(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  w.file('drv-photo-pretend', 'pretend.png', '', { mimeType: 'image/png' });
  w.byId('drv-photo-pretend').thumbnailLink = 'https://example.com/pretend-dog.png';
  w.file('drv-photo-bad', 'bad.png', 'not-a-picture', { mimeType: 'text/plain' });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc')).toHaveCount(3);
}

test.describe('CD Hub dog photos', () => {
  test('a Drive photo is shown, an empty cell keeps the paw, and a picture that will not load returns to the paw', async ({ page, guard }) => {
    await openDogs(page, guard);
    const shown = card(page, 'Pretend One');
    await expect(shown.locator('img.dogphoto')).toBeVisible();
    await expect(shown.locator('img.dogphoto')).toHaveAttribute('src', 'https://example.com/pretend-dog.png');
    await expect(shown.locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-pretend');
    await expect(shown.locator('[data-paw]')).toBeHidden();

    const empty = card(page, 'Pretend Two');
    await expect(empty.locator('img.dogphoto')).toHaveCount(0);
    await expect(empty.locator('[data-paw]')).toBeVisible();

    const broken = card(page, 'Pretend Three');
    await expect(broken.locator('[data-paw]')).toBeVisible();
    await expect(broken.locator('img.dogphoto')).toBeHidden();
  });

  test('the photo is a button; Take and Upload open from it and are not always on the card', async ({ page, guard }) => {
    await openDogs(page, guard);
    const shown = card(page, 'Pretend One');
    const empty = card(page, 'Pretend Two');
    for (const c of [shown, empty]) {
      await expect(c.locator('[data-photo-menu]')).toBeHidden();
      await expect(c.locator('label.dogphoto-btn, [data-photo-edit]')).toHaveCount(0);
      await expect(c.locator('[data-dog-edit]')).toHaveCount(1);
      const take = c.locator('input[data-dog-photo][data-photo-src="camera"]');
      const up = c.locator('input[data-dog-photo][data-photo-src="upload"]');
      await expect(take).toHaveAttribute('accept', 'image/*');
      await expect(up).toHaveAttribute('accept', 'image/*');
      // Take opens the camera on a phone; Upload has no capture, so it offers the library and files
      await expect(take).toHaveAttribute('capture', 'environment');
      expect(await up.getAttribute('capture')).toBeNull();
    }
    await expect(empty.locator('[data-photo-open]')).toHaveAccessibleName('Add a photo of Pretend Two');
    await expect(shown.locator('[data-photo-open]')).toHaveAccessibleName('Photo of Pretend One');
    await empty.locator('[data-photo-open]').click();
    await expect(empty.locator('[data-photo-menu] label')).toHaveText(['Take', 'Upload']);
    await expect(empty.locator('input[data-dog-photo][data-photo-src="camera"]')).toHaveAccessibleName('Take a photo');
    await expect(empty.locator('input[data-dog-photo][data-photo-src="upload"]')).toHaveAccessibleName('Upload a photo');
    const chooser = page.waitForEvent('filechooser');
    await empty.locator('label[data-photo-upload]').click();
    const opened = await chooser;
    expect(await opened.element().getAttribute('accept')).toBe('image/*');
    expect(await opened.element().getAttribute('data-dog-photo')).toBe('sub-x2');
  });

  test('keyboard: Enter on the photo opens Take and Upload, Escape closes it and returns there', async ({ page, guard }) => {
    await openDogs(page, guard);
    const empty = card(page, 'Pretend Two');
    const photo = empty.locator('[data-photo-open]');
    await photo.focus();
    await page.keyboard.press('Enter');
    await expect(empty.locator('[data-photo-menu]')).toBeVisible();
    await expect(empty.locator('input[data-dog-photo][data-photo-src="camera"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(empty.locator('[data-photo-menu]')).toBeHidden();
    await expect(photo).toBeFocused();
  });

  test('a successful upload sends the picture for that dog and the card keeps the new file id @live', async ({ page, guard }) => {
    await openDogs(page, guard);
    const w = guard.world;
    w.file('drv-photo-new', 'new.png', '', { mimeType: 'image/png' });
    w.byId('drv-photo-new').thumbnailLink = 'https://example.com/pretend-dog-new.png';
    const bodies = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
      const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-new', drive_file_id: 'drv-photo-new' } : { status: 'saved', id: 'lnk-new' };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
    });
    await page.evaluate((url) => {
      localStorage.setItem('cdhub.sink.url', url);
      localStorage.setItem('cdhub.sink.code', 'pretend-code');
    }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    await card(page, 'Pretend Two').locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new');
    expect(bodies.map((x) => x.action)).toEqual(['file_add', 'link_add']);
    expect(bodies[0].fields.mime).toBe('image/jpeg');
    expect(bodies[0].fields.data_base64.length).toBeGreaterThan(20);
    expect(bodies[1].fields).toMatchObject({ from_id: 'sub-x2', role: 'main', to_id: 'fil-new' });   // no photo on the card: the first becomes main
    expect(JSON.stringify(bodies)).not.toContain('FOLDER');
    await expect(card(page, 'Pretend One').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-pretend');
    await expect(card(page, 'Pretend Two').locator('.nm')).toHaveText('Pretend Two');
  });

  // 1 Dec 2026 (the owner: "add photo, refresh, and it's gone"). The save worked, but Drive moves a sheet's modifiedTime up to
  // half an hour after the script writes it, and this page reused its device copy of a sheet whose modifiedTime had not moved.
  test('dog photo after refresh @regression @live: a saved photo stays on the card after a reload even when Drive has not moved the sheets\' modifiedTime', async ({ page, guard }) => {
    const w = guard.world;
    const LH = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,created_at,updated_at,end_reason';
    const FH = 'id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on,created_at,updated_at';
    put(w, 'BLD-links.csv', csv(LH, []));
    put(w, 'BLD-files.csv', csv(FH, []));
    await openDogs(page, guard);
    w.file('drv-photo-new', 'new.png', '', { mimeType: 'image/png' });
    w.byId('drv-photo-new').thumbnailLink = 'https://example.com/pretend-dog-new.png';
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}');
      const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-new', drive_file_id: 'drv-photo-new' } : { status: 'saved', id: 'lnk-new' };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
    });
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo-fresh.png');
    fs.writeFileSync(png, PNG);
    await card(page, 'Pretend Two').locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new');
    // what the script wrote, with Drive still reporting the old modifiedTime (as it does for up to half an hour)
    const day = new Date().toISOString().slice(0, 10);
    for (const [name, row] of [['BLD-files.csv', `fil-new,t,photo,drv-photo-new,,image/jpeg,dog-photo.jpg,,${day},,CD Hub,owner,${day},,`],
      ['BLD-links.csv', `lnk-new,t,subject,sub-x2,main,files,fil-new,${day},,CD Hub,owner,${day},,,,,`]]) {
      const f = w.files.find((x) => x.name === name && !x.trashed);
      f.content = f.content + row + '\r\n'; f.size = String(f.content.length); f._listed = f.content;   // modifiedTime does not move
    }
    await page.reload();
    await page.waitForFunction(() => typeof READING !== 'undefined' && !READING && typeof LOAD !== 'undefined' && LOAD.state === 'ok' && !LOAD.copy);
    await page.evaluate(() => go('dogs'));
    await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new');
  });

  // 29 Nov 2026 (live check): after one good upload, Take and Upload on that card stayed disabled until a refresh, so a
  // second upload did nothing at all (no picker, no request, no message).
  test('a second upload on the same card works without a refresh @regression @live', async ({ page, guard }) => {
    await openDogs(page, guard);
    const w = guard.world;
    for (const id of ['drv-photo-new1', 'drv-photo-new2']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
    const bodies = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
      const nth = bodies.filter((x) => x.action === 'file_add').length;
      const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-new' + nth, drive_file_id: 'drv-photo-new' + nth } : { status: 'saved', id: 'lnk-new' + bodies.length };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
    });
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    for (const n of [1, 2]) {
      const up = card(page, 'Pretend Two').locator('input[data-dog-photo][data-photo-src="upload"]');
      await expect(up).toBeEnabled();
      await expect(card(page, 'Pretend Two').locator('input[data-dog-photo][data-photo-src="camera"]')).toBeEnabled();
      await up.setInputFiles(png);
      await page.locator('[data-crop-use]').click();
      // the first becomes main (the card had no photo); the second goes to the gallery and the main photo stays
      await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new1');
      await expect(card(page, 'Pretend Two').locator('[data-photo-msg]')).toContainText(n === 1 ? 'Saved as the main photo' : 'Added to the gallery');
    }
    expect(bodies.map((b) => b.action)).toEqual(['file_add', 'link_add', 'file_add', 'link_add']);
    expect(bodies.filter((b) => b.action === 'link_add').map((b) => b.fields.role)).toEqual(['main', 'gallery']);
  });

  // 29 Nov 2026: a photo added by Upload sits only in the photo cell (no files row, no link), so it had no way off the card.
  test('Remove on the photo menu empties the card photo; nothing is deleted @regression @live', async ({ page, guard }) => {
    await openDogs(page, guard);
    const bodies = [];
    await page.route(SINK, async (route) => {
      bodies.push(JSON.parse(route.request().postData() || '{}'));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', subject_id: 'sub-x1', file_id: '' } }) });
    });
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    await expect(card(page, 'Pretend Two').locator('[data-photo-remove]')).toHaveCount(0);   // no photo: nothing to remove
    const one = card(page, 'Pretend One');
    await one.locator('[data-photo-open]').click();
    await one.locator('[data-photo-remove]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ action: 'dog_photo', fields: { subject_id: 'sub-x1', remove: 'yes' } });
    await expect(card(page, 'Pretend One').locator('img.dogphoto')).toHaveCount(0);
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toHaveText('Photo removed.');
    expect(bodies.some((b) => b.action === 'file_delete' || /delete|trash/i.test(JSON.stringify(b)))).toBe(false);
  });

  test('a save that never answers frees Take and Upload after the time limit and says so @regression', async ({ page, guard }) => {
    await page.clock.install();
    await openDogs(page, guard);
    await page.route(SINK, () => {});   // never answers
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    const two = card(page, 'Pretend Two');
    await two.locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(two.locator('[data-photo-msg]')).toHaveText('Saving the photo…');
    await expect(two.locator('input[data-dog-photo][data-photo-src="upload"]')).toBeDisabled();
    await page.clock.fastForward('03:00');
    await expect(two.locator('[data-photo-msg]')).toContainText(/Not sent yet\. Will retry\.|no answer from the save script/i);
    await expect(two.locator('input[data-dog-photo][data-photo-src="upload"]')).toBeEnabled();
    await expect(two.locator('input[data-dog-photo][data-photo-src="camera"]')).toBeEnabled();
  });

  test('several pictures at once are added to the gallery with no crop step; the main photo is never changed', async ({ page, guard }) => {
    await openDogs(page, guard);
    guard.world.file('drv-photo-new', 'new.png', '', { mimeType: 'image/png' });
    guard.world.byId('drv-photo-new').thumbnailLink = 'https://example.com/pretend-dog-new.png';
    const bodies = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
      const result = b.action === 'file_add' ? { status: 'saved', id: 'fil-new-' + bodies.length, drive_file_id: 'drv-photo-new' } : { status: 'saved', id: 'lnk-new-' + bodies.length };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
    });
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    const files = [1, 2, 3].map((n) => ({ name: 'pretend-' + n + '.png', mimeType: 'image/png', buffer: fs.readFileSync(png) }));
    // Pretend One already shows a photo: all three go to the gallery, none becomes main
    await card(page, 'Pretend One').locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(files);
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toContainText('3 of 3 added to the gallery');
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toContainText('The main photo is unchanged');
    await expect(page.locator('.pcrop')).toHaveCount(0);
    expect(bodies.map((x) => x.action)).toEqual(['file_add', 'link_add', 'file_add', 'link_add', 'file_add', 'link_add']);
    expect(bodies.filter((x) => x.action === 'link_add').map((x) => x.fields.role)).toEqual(['gallery', 'gallery', 'gallery']);
    await expect(card(page, 'Pretend One').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-pretend');
    // Pretend Two has no photo: the first becomes main, the rest go to the gallery
    bodies.length = 0;
    await card(page, 'Pretend Two').locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(files);
    await expect(card(page, 'Pretend Two').locator('[data-photo-msg]')).toContainText('3 of 3 added to the gallery');
    expect(bodies.filter((x) => x.action === 'link_add').map((x) => x.fields.role)).toEqual(['main', 'gallery', 'gallery']);
  });

  test('a failed upload says so on the card and leaves the card as it was', async ({ page, guard }) => {
    await openDogs(page, guard);
    await page.route(SINK, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NOT_CONFIGURED', message: 'Dog photos are not set up yet.' }) });
    });
    await page.evaluate((url) => {
      localStorage.setItem('cdhub.sink.url', url);
      localStorage.setItem('cdhub.sink.code', 'pretend-code');
    }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    const two = card(page, 'Pretend Two');
    await two.locator('input[data-dog-photo][data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(two.locator('[data-photo-msg]')).toHaveText('Not sent yet. Will retry.');   // the save is kept on the phone and retried
    await expect(two.locator('img.dogphoto')).toHaveCount(0);
    await expect(two.locator('[data-paw]')).toBeVisible();
    await expect(two.locator('.nm')).toHaveText('Pretend Two');
    await two.locator('[data-photo-open]').click();
    await expect(two.locator('[data-photo-menu] label')).toHaveText(['Take', 'Upload']);
    await expect(two.locator('input[data-dog-photo]').first()).toBeEnabled();
  });
});
