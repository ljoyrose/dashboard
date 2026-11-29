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
      const take = c.locator('input[data-photo-src="camera"]');
      const up = c.locator('input[data-photo-src="upload"]');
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
    await expect(empty.locator('input[data-photo-src="camera"]')).toHaveAccessibleName('Take a photo');
    await expect(empty.locator('input[data-photo-src="upload"]')).toHaveAccessibleName('Upload a photo');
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
    await expect(empty.locator('input[data-photo-src="camera"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(empty.locator('[data-photo-menu]')).toBeHidden();
    await expect(photo).toBeFocused();
  });

  test('a successful upload sends the picture for that dog and the card keeps the new file id @live', async ({ page, guard }) => {
    await openDogs(page, guard);
    const w = guard.world;
    w.file('drv-photo-new', 'new.png', '', { mimeType: 'image/png' });
    w.byId('drv-photo-new').thumbnailLink = 'https://example.com/pretend-dog-new.png';
    let body = null;
    await page.route(SINK, async (route) => {
      body = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', subject_id: 'sub-x2', file_id: 'drv-photo-new' } }) });
    });
    await page.evaluate((url) => {
      localStorage.setItem('cdhub.sink.url', url);
      localStorage.setItem('cdhub.sink.code', 'pretend-code');
    }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    await card(page, 'Pretend Two').locator('input[data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new');
    expect(body.action).toBe('dog_photo');
    expect(body.fields.subject_id).toBe('sub-x2');
    expect(body.fields.mime).toBe('image/jpeg');
    expect(body.fields.image_base64.length).toBeGreaterThan(20);
    expect(JSON.stringify(body)).not.toContain('FOLDER');
    await expect(card(page, 'Pretend One').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-pretend');
    await expect(card(page, 'Pretend Two').locator('.nm')).toHaveText('Pretend Two');
  });

  // 29 Nov 2026 (live check): after one good upload, Take and Upload on that card stayed disabled until a refresh, so a
  // second upload did nothing at all (no picker, no request, no message).
  test('a second upload on the same card works without a refresh @regression @live', async ({ page, guard }) => {
    await openDogs(page, guard);
    const w = guard.world;
    for (const id of ['drv-photo-new1', 'drv-photo-new2']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
    const bodies = [];
    await page.route(SINK, async (route) => {
      bodies.push(JSON.parse(route.request().postData() || '{}'));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', subject_id: 'sub-x2', file_id: 'drv-photo-new' + bodies.length } }) });
    });
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    const png = path.join(os.tmpdir(), 'pretend-dog-photo.png');
    fs.writeFileSync(png, PNG);
    for (const n of [1, 2]) {
      const up = card(page, 'Pretend Two').locator('input[data-photo-src="upload"]');
      await expect(up).toBeEnabled();
      await expect(card(page, 'Pretend Two').locator('input[data-photo-src="camera"]')).toBeEnabled();
      await up.setInputFiles(png);
      await page.locator('[data-crop-use]').click();
      await expect(card(page, 'Pretend Two').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-new' + n);
    }
    expect(bodies.map((b) => b.action)).toEqual(['dog_photo', 'dog_photo']);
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
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toHaveText('Photo removed');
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
    await two.locator('input[data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(two.locator('[data-photo-msg]')).toHaveText('Saving the photo…');
    await expect(two.locator('input[data-photo-src="upload"]')).toBeDisabled();
    await page.clock.fastForward('03:00');
    await expect(two.locator('[data-photo-msg]')).toContainText('No answer from the save script');
    await expect(two.locator('input[data-photo-src="upload"]')).toBeEnabled();
    await expect(two.locator('input[data-photo-src="camera"]')).toBeEnabled();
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
    await two.locator('input[data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(two.locator('[data-photo-msg]')).toHaveText('Dog photos are not set up yet.');
    await expect(two.locator('img.dogphoto')).toHaveCount(0);
    await expect(two.locator('[data-paw]')).toBeVisible();
    await expect(two.locator('.nm')).toHaveText('Pretend Two');
    await two.locator('[data-photo-open]').click();
    await expect(two.locator('[data-photo-menu] label')).toHaveText(['Take', 'Upload']);
    await expect(two.locator('input[data-dog-photo]').first()).toBeEnabled();
  });
});
