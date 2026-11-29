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
    await expect(empty.locator('input[data-photo-src="upload"]')).toHaveAccessibleName('Upload photos');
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
    await card(page, 'Pretend Two').locator('input[data-photo-src="upload"]').setInputFiles(png);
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
    await card(page, 'Pretend One').locator('input[data-photo-src="upload"]').setInputFiles(files);
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toContainText('3 of 3 added to the gallery');
    await expect(card(page, 'Pretend One').locator('[data-photo-msg]')).toContainText('The main photo is unchanged');
    await expect(page.locator('.pcrop')).toHaveCount(0);
    expect(bodies.map((x) => x.action)).toEqual(['file_add', 'link_add', 'file_add', 'link_add', 'file_add', 'link_add']);
    expect(bodies.filter((x) => x.action === 'link_add').map((x) => x.fields.role)).toEqual(['gallery', 'gallery', 'gallery']);
    await expect(card(page, 'Pretend One').locator('img.dogphoto')).toHaveAttribute('data-photo-id', 'drv-photo-pretend');
    // Pretend Two has no photo: the first becomes main, the rest go to the gallery
    bodies.length = 0;
    await card(page, 'Pretend Two').locator('input[data-photo-src="upload"]').setInputFiles(files);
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
    await two.locator('input[data-photo-src="upload"]').setInputFiles(png);
    await page.locator('[data-crop-use]').click();
    await expect(two.locator('[data-photo-msg]')).toHaveText('Not sent yet, will retry');   // the save is kept on the phone and retried
    await expect(two.locator('img.dogphoto')).toHaveCount(0);
    await expect(two.locator('[data-paw]')).toBeVisible();
    await expect(two.locator('.nm')).toHaveText('Pretend Two');
    await two.locator('[data-photo-open]').click();
    await expect(two.locator('[data-photo-menu] label')).toHaveText(['Take', 'Upload']);
    await expect(two.locator('input[data-dog-photo]').first()).toBeEnabled();
  });
});
