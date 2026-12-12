// The dog card's main photo never comes back as a broken picture after the card redraws (owner report 12 Dec 2026: a broken
// picture on the card in Amend). A Drive thumbnail link that is refused (expired, or not served) is forgotten; the picture
// itself, downloaded once with the sign-in, is what a redraw shows. Pretend Google and Drive; invented file ids only.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP8z8DAwMDAxMDAwMAAACYABTxrpVkAAAAASUVORK5CYII=', 'base64');
const state = (page) => page.locator('.dc[data-dog="sub-g1"] img.dogphoto').evaluate((i) => (i.complete && i.naturalWidth > 0 ? 'shown' : (i.classList.contains('off') ? 'paw' : 'broken')));

async function setUp(page, guard, linkOk) {
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,DRIVEfakeMain01']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  const st = { media: 0, links: 0, ok: linkOk };
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE/, (route) => {
    if (/alt=media/.test(route.request().url())) { st.media++; return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ thumbnailLink: 'https://example.com/thumb-main=s220' }) });
  });
  await page.route(/^https:\/\/example\.com\//, (route) => { st.links++; return st.ok ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : route.fulfill({ status: 403, body: 'refused' }); });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  await expect.poll(() => state(page)).toBe('shown');
  return st;
}

test('main photo: a refused thumbnail link never comes back as a broken picture after the card redraws @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/403|Failed to load resource/);
  const st = await setUp(page, guard, false);
  expect(st.media, 'the picture itself was downloaded once').toBe(1);
  await test.step('live: after a redraw (as after Save amendment) the dog card photo still shows, never a broken picture', async () => {
    await page.evaluate(() => drawDogs());
    await expect.poll(() => state(page)).toBe('shown');
    await page.evaluate(() => drawDogs());
    await expect.poll(() => state(page)).toBe('shown');
  });
  expect(st.media, 'redraws use the downloaded picture, no new download').toBe(1);
});

test('main photo: a remembered link that later fails falls back to the picture itself @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/403|Failed to load resource/);
  const st = await setUp(page, guard, true);
  expect(st.media).toBe(0);   // a good link needs no download
  st.ok = false;
  await page.evaluate(() => { PHOTO_MEM['DRIVEfakeMain01'] = { thumb: 'https://example.com/now-refused=s200' }; drawDogs(); });
  await expect.poll(() => state(page)).toBe('shown');
  expect(st.media).toBe(1);
  expect(await page.evaluate(() => (PHOTO_MEM['DRIVEfakeMain01'] || {}).thumb || '')).toBe('');
});

test('main photo: a picture kept on this device still shows after the card redraws (its address is not thrown away) @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,DRIVEfakeMain02']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  let drive = 0;
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE/, (route) => { drive++; return route.fulfill({ status: 404, body: '{}' }); });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(async (b64) => {   // the picture as this device's photo store keeps it
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const c = await caches.open('cdhub-photos-v1');
    await c.put('https://cdhub.photo/thumb/' + encodeURIComponent('DRIVEfakeMain02'), new Response(new Blob([bytes], { type: 'image/png' })));
  }, PNG.toString('base64'));
  await page.evaluate(() => go('dogs'));
  await expect.poll(() => state(page)).toBe('shown');
  await page.evaluate(() => drawDogs());
  await expect.poll(() => state(page)).toBe('shown');
  expect(drive, 'no Drive call for a picture kept on this device').toBe(0);
});

for (const how of ['Sign out', 'sign-in ran out']) {
  test(`signed out (${how}): the dog photos leave memory too, and their picture addresses stop working @regression`, async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_FILE_NOT_FOUND/);   // reading a thrown-away picture address, on purpose
    put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,DRIVEfakeMain03']));
    put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
    await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE/, (route) => (/alt=media/.test(route.request().url())
      ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
      : route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));   // no thumbnail link: the picture itself
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs'));
    await expect.poll(() => state(page)).toBe('shown');
    const blob = await page.evaluate(() => (PHOTO_MEM['DRIVEfakeMain03'] || {}).full || '');
    expect(blob).toMatch(/^blob:/);
    await page.evaluate((h) => (h === 'Sign out' ? signOut() : hubLockSignedOut()), how);
    expect(await page.evaluate(() => Object.keys(PHOTO_MEM).length)).toBe(0);
    expect(await page.evaluate((u) => fetch(u).then(() => 'still readable', () => 'gone'), blob)).toBe('gone');
  });
}
