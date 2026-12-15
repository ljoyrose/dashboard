// Gallery thumbnails never stay a broken picture (the owner, 8 Dec 2026: every photo on a dog card showed the broken-image icon).
// A Drive thumbnail link is short-lived: a link saved on this device counts for an hour; when a link fails, it is forgotten, one
// fresh link is asked for, then the picture itself is downloaded with the sign-in, at most 2 at a time and only once in view,
// then the paw. Pretend Google and Drive; invented file ids only.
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

async function world(guard, n) {
  const ids = Array.from({ length: n }, (_, i) => 'DRIVEfakePhoto' + String(i).padStart(2, '0'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-g1,t,Pretend Gallery,Female,2021-03-02,Breeding,entire,']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active']));
  put(guard.world, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on',
    ids.map((d, i) => `fil-${i},t,photo,${d},,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z`)));
  put(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason',
    ids.map((d, i) => `l${i},t,subjects,sub-g1,files,fil-${i},gallery,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z,`)));
  return ids;
}
// links: 'ok' serves the thumbnail; 'dead' answers 403 for every thumbnail address (the picture itself still downloads)
async function drive(page, links, mediaDelay) {
  const st = { meta: 0, media: 0, now: 0, most: 0, thumbs: [] };
  await page.route(/googleapis\.com\/drive\/v3\/files\/DRIVE/, async (route) => {
    const url = route.request().url(), id = decodeURIComponent(url.split('/files/')[1].split('?')[0]);
    if (/alt=media/.test(url)) {
      st.media++; st.now++; st.most = Math.max(st.most, st.now);
      await new Promise((r) => setTimeout(r, mediaDelay || 0));
      st.now--;
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }
    st.meta++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ thumbnailLink: 'https://example.com/thumb-' + id + '=s220' }) });
  });
  await page.route(/^https:\/\/example\.com\//, (route) => {
    st.thumbs.push(route.request().url());
    return links === 'ok' && /thumb-/.test(route.request().url()) ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : route.fulfill({ status: 403, body: 'expired' });
  });
  return st;
}
async function openGallery(page, guard) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const gal = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]');
  await gal.locator('> summary').click();
  return gal;
}
const shown = (gal) => gal.evaluate((g) => [...g.querySelectorAll('img.galph')].map((i) => (i.complete && i.naturalWidth > 0 ? 'shown' : (i.classList.contains('off') ? 'waiting' : 'broken'))));

test('gallery thumbnails: an old saved link is not used, and a dead link falls back to the picture, never a broken icon @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/403|Failed to load resource/);
  await world(guard, 2);
  await test.step('live: a link saved over an hour ago is not used; a fresh one is', async () => {
    await page.addInitScript(() => { try { localStorage.setItem('cdhub.photo.urls', JSON.stringify({ DRIVEfakePhoto00: { thumb: 'https://example.com/old-00=s200', at: 1 }, DRIVEfakePhoto01: { thumb: 'https://example.com/old-01=s200', at: 1 } })); } catch (e) {} });
    const st = await drive(page, 'ok');
    const gal = await openGallery(page, guard);
    await expect.poll(() => shown(gal)).toEqual(['shown', 'shown']);
    expect(st.thumbs.filter((u) => /old-/.test(u))).toEqual([]);
    expect(st.media).toBe(0);
  });
});

test('gallery thumbnails: when every thumbnail link fails, the pictures download and show @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/403|Failed to load resource/);
  await world(guard, 2);
  const st = await drive(page, 'dead');
  const gal = await openGallery(page, guard);
  await test.step('live: a 403 thumbnail link ends with the picture shown', async () => {
    await expect.poll(() => shown(gal)).toEqual(['shown', 'shown']);
    expect(st.media).toBe(2);
    expect(st.meta).toBe(2);   // the link was just asked for, so it is the fresh one: no second ask, straight to the picture
  });
});

test('gallery thumbnails: the picture fallback downloads at most 2 at a time @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/403|Failed to load resource/);
  await page.setViewportSize({ width: 1280, height: 2400 });   // every thumbnail in view
  await world(guard, 8);
  const st = await drive(page, 'dead', 300);
  const gal = await openGallery(page, guard);
  await expect.poll(() => shown(gal), { timeout: 15000 }).toEqual(Array(8).fill('shown'));
  expect(st.media).toBe(8);
  expect(st.most).toBeLessThanOrEqual(2);
  expect(st.most).toBe(2);
});
