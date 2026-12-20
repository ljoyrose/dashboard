// PHOTO VIEWER FROM HISTORY (20 Dec 2026): a kept photo on the Temperature history page (round tiles, the month report
// table and its photo pages) and on Compliance opens the hub's one photo viewer, with Remove and Move, instead of only the
// Drive copy. History links to cdhub/#/round?photo=<reading>&from=history; the viewer shows at once with "Loading the
// photo…", never over the sign-in (the ask is kept through it), and Close goes Back to History where it was. The links
// themselves stay the Drive copy, so print and the month report PDF are unchanged. Invented rooms, readings and files.
const { test, expect } = require('../support/test');

const LOADED = { timeout: 20000 };
const NOW = new Date('2026-01-12T20:00:00');
const PHOTO = 'drvPhotoKeptAbc123XYZ';
const ROOMS = 'id,code,group_sort\narea-r1,R1,1\narea-r2,R2,2\n';
const BANDS = 'id,band,age_from_days,age_to_days,min_temp,max_temp,from_date,to_date\ntb-a,Adult,0,,10,26,,\n';
const PHOTO2 = 'drvPhotoKeptDef456UVW';
// rdg-1b: R1's afternoon, a place to Move to. rdg-c1 corrects rdg-c0, whose photo stays linked to the original (a
// corrected-away reading: History's rid is then rdg-c0).
const READINGS = 'id,area_id,taken_at,period_start,min_c,max_c,spot_c,read_method,mitigation_note,room_empty,corrects_id\n'
  + 'rdg-1,area-r1,2026-01-05T09:00:00Z,2026-01-05T00:00:00+00:00,12.0,15.0,,camera,,,\n'
  + 'rdg-1b,area-r1,2026-01-05T16:00:00Z,2026-01-05T12:00:00+00:00,12.5,15.5,,typed,,,\n'
  + 'rdg-2,area-r2,2026-01-05T09:05:00Z,2026-01-05T00:00:00+00:00,,,,typed,,yes,\n'
  + 'rdg-c0,area-r2,2026-01-05T16:05:00Z,2026-01-05T12:00:00+00:00,9.0,9.5,,camera,,,\n'
  + 'rdg-c1,area-r2,2026-01-05T16:30:00Z,2026-01-05T12:00:00+00:00,13.0,15.0,,typed,,,rdg-c0\n';
const FILES = 'id,kind,mime,drive_file_id,taken_on\nfile-1,photo,image/jpeg,' + PHOTO + ',2026-01-05\nfile-2,photo,image/jpeg,' + PHOTO2 + ',2026-01-05\n';
const LINKS = 'id,from_table,from_id,role,to_table,to_id,from_date,to_date,set_by\n'
  + 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,,\n'
  + 'lnk-c,area_reading,rdg-c0,evidence,files,file-2,2026-01-05,,\n';
const viewer = (page) => page.getByRole('dialog', { name: 'Photo kept with the reading' });

async function world(page, guard, signedIn = true) {
  const a0 = guard.world.files.find((x) => x.name === 'BLD-area.csv');
  const upsert = (id, name, content, mimeType) => {
    const f = guard.world.files.find((x) => x.name === name);
    if (f) { f.content = content; f.size = String(content.length); }
    else guard.world.file(id, name, content, { parents: a0.parents.slice(), driveId: a0.driveId, mimeType: mimeType || 'text/csv' });
  };
  upsert('bld-area', 'BLD-area.csv', ROOMS);
  upsert('bld-readings', 'BLD-area_reading.csv', READINGS);
  upsert('bld-band', 'BLD-temperature_band.csv', BANDS);
  upsert('bld-links', 'BLD-links.csv', LINKS);
  upsert('bld-files', 'BLD-files.csv', FILES);
  upsert(PHOTO, 'kept-photo.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  upsert(PHOTO2, 'kept-photo-2.jpg', 'pretend-jpeg-bytes', 'image/jpeg');
  await page.clock.setFixedTime(NOW);
  if (signedIn) await page.addInitScript(() => localStorage.setItem('ljr-dash-auth', JSON.stringify({ access_token: 'FAKE-TEST-TOKEN', expires_at: Date.now() + 1800000, scope: 'https://www.googleapis.com/auth/drive.readonly' })));
  await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?/, (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,max_temp,min_temp,rain_value\n' }));
}
async function history(page, guard) {
  await world(page, guard);
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
}

test('a History photo opens the hub viewer with Remove and Move; Close goes Back to History where it was @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 412, height: 260 });   // short, so the page scrolls
  await history(page, guard);
  const thumb = page.locator('.rtile a.evph[data-rid="rdg-1"]');
  await expect(thumb).toHaveAttribute('href', 'https://drive.google.com/file/d/' + PHOTO + '/view');   // the link itself is unchanged
  await thumb.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await thumb.click();
  await expect(page).toHaveURL(/cdhub\/index\.html#\/round$/, LOADED);   // the ask is used once: a redraw never opens it again
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('R1 · am · ', LOADED);
  await expect(viewer(page).getByRole('button', { name: 'Remove photo' })).toBeVisible();
  await expect(viewer(page).getByRole('button', { name: 'Move to…' })).toBeVisible();
  await viewer(page).getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/cdhub\/history\.html$/, LOADED);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
});

test('the month report table and its photo pages open the same viewer; printed, the links are the Drive copy @regression', async ({ page, guard }) => {
  await history(page, guard);
  await page.getByRole('button', { name: 'Report' }).click();
  const cellLink = page.locator('#repOut a[data-rid="rdg-1"]').first();
  await expect(cellLink).toHaveAttribute('href', 'https://drive.google.com/file/d/' + PHOTO + '/view');
  await page.emulateMedia({ media: 'print' });
  expect(await page.evaluate(() => document.body.innerText.indexOf('index.html#'))).toBe(-1);   // no hub address in the print
  await page.emulateMedia({ media: 'screen' });
  await cellLink.click();
  await expect(viewer(page).getByRole('button', { name: 'Remove photo' })).toBeVisible(LOADED);
});

test('a photo link opened signed out keeps the ask through the sign-in, with nothing over the sign-in button @regression', async ({ page, guard }) => {
  await world(page, guard, false);
  await page.goto('cdhub/index.html#/round?photo=rdg-1&from=history');
  await expect(page.locator('#signinbtn')).toBeEnabled(LOADED);
  await expect(viewer(page)).toHaveCount(0);
  await page.locator('#signinbtn').click();
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('R1 · am · ', LOADED);
});

test('offline, a photo link shows the photo cannot load, never a blank page @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|ERR_FAILED/);   // the photo is cut off on purpose
  await world(page, guard);
  await page.route(/drive\/v3\/files\/drvPhotoKept[^?]*\?alt=media/, (route) => route.abort());
  await page.goto('cdhub/index.html#/round?photo=rdg-1');
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('R1', LOADED);
  await page.context().setOffline(true);
  await page.evaluate(() => { BLDPhotoEvidence.open('rdg-1'); });
  await expect(viewer(page).locator('[data-pe-pic]')).toContainText('Offline: the photo can\u2019t load.');
  await page.context().setOffline(false);
});

test('Remove on an Empty reading leaves it Empty, and a removed photo never shows Photo saved', async ({ page, guard }) => {
  await world(page, guard);
  await page.goto('cdhub/index.html#/round');
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible(LOADED);
  const sent = [];
  await page.evaluate(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/TESTSINK/exec'); });
  await page.route(/script\.google\.com\/macros\/s\/TESTSINK/, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-' + sent.length } }) });
  });
  await page.evaluate(() => { T['BLD-links.csv'].push({ id: 'lnk-e', from_table: 'area_reading', from_id: 'rdg-2', role: 'evidence', to_table: 'files', to_id: 'file-1', from_date: '2026-01-05' }); });
  await page.evaluate(() => BLDLazy.load(['photo-evidence.js']).then(() => BLDPhotoEvidence.open('rdg-2')));
  await viewer(page).getByRole('button', { name: 'Remove photo' }).click();
  await expect(viewer(page).locator('[data-pe-msg]')).toContainText('Photo removed from the reading.');
  expect(sent.filter((b) => b.action === 'link_end').map((b) => b.fields)).toEqual([expect.objectContaining({ id: 'lnk-e', to_date: '2026-01-04' })]);
  expect(sent.some((b) => b.action === 'area_reading_add' || /reading/.test(b.action || ''))).toBe(false);   // the reading itself is not touched
  const r = await page.evaluate(() => T['BLD-area_reading.csv'].filter((x) => x.id === 'rdg-2')[0]);
  expect(r.room_empty).toBe('yes');
  expect(await page.evaluate(() => !!BLDPhotoEvidence.linkFor('rdg-2', '2026-01-05'))).toBe(false);
  await expect(page.locator('[data-photo-kept]').filter({ hasText: 'Photo saved' })).toHaveCount(0);
});

// MASTER 20 Dec 2026: after a Remove or Move in the viewer, History never shows the old photo as current, even for a moment.
// It shows what happened in the photo's own space until its read of the records agrees; after 1 minute, "Updating…".
test('back on History after a Remove, the photo shows Photo removed until the records agree, then Updating… after a minute @regression', async ({ page, guard }) => {
  await page.addInitScript(() => localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/TESTSINK/exec'));
  await page.route(/script\.google\.com\/macros\/s\/TESTSINK/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-1' } }) }));
  await history(page, guard);
  const tile = page.locator('.rtile').filter({ hasText: 'R1' });
  await tile.locator('a.evph[data-rid="rdg-1"]').click();
  await viewer(page).getByRole('button', { name: 'Remove photo' }).click({ timeout: 20000 });
  await expect(viewer(page).locator('[data-pe-msg]')).toContainText('Photo removed from the reading.');
  await viewer(page).getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/cdhub\/history\.html$/, LOADED);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  // the records read here still have the link (the pretend Drive is not changed by the pretend save script)
  await expect(tile.locator('[data-ev-chg="rdg-1"]')).toHaveText('Photo removed');
  await expect(tile.locator('a.evph[data-rid="rdg-1"]')).toHaveCount(0);   // never the old photo as current
  const box1 = await tile.locator('[data-ev-chg="rdg-1"]').boundingBox();
  expect([box1.width, box1.height]).toEqual([40, 40]);    // in the thumbnail's own 40×40 space (the pretend bytes are no real image)
  await page.getByRole('button', { name: 'Report' }).click();
  await expect(page.locator('#repOut [data-ev-chg="rdg-1"]').first()).toHaveText('Photo removed');
  // a forced print of the screen (Ctrl/⌘-P) carries the server-confirmed state, never the old photo
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#repOut [data-ev-chg="rdg-1"]').first()).toBeVisible();
  await expect(page.locator('a.evph[data-rid="rdg-1"]')).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
  // a minute on, still not in the records: Updating…, never the photo
  await page.evaluate(() => { const m = JSON.parse(sessionStorage.getItem('pe.changed')); m['rdg-1'].at -= 61000; sessionStorage.setItem('pe.changed', JSON.stringify(m)); });
  await page.reload();
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  await expect(tile.locator('[data-ev-chg="rdg-1"]')).toHaveText('Updating\u2026');
  // the records agree (the link is ended): the mark is cleared and no photo shows
  const links = guard.world.files.find((x) => x.name === 'BLD-links.csv');
  links.content = links.content.replace('lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,,', 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,2026-01-04,');
  links.size = String(links.content.length);
  await page.reload();
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
  await expect(tile.locator('[data-ev-chg]')).toHaveCount(0);
  await expect(tile.locator('a.evph')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('pe.changed'))).toBe('{}');
});

// The owner's case (REGISTERS review): a photo kept with a reading that a correction replaced. History's thumbnail names
// the original; the viewer opens through the correction and offers Move.
test('a photo kept with a corrected-away reading opens from History through the correction, with Move offered @regression', async ({ page, guard }) => {
  await history(page, guard);
  const thumb = page.locator('.rtile').filter({ hasText: 'R2' }).locator('a.evph[data-rid="rdg-c0"]');
  await expect(thumb).toHaveCount(1);
  await thumb.click();
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('R2 · pm · ', LOADED);
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('13.0–15.0 °C');   // the correction, not the original
  await viewer(page).getByRole('button', { name: 'Move to…' }).click();
  const ids = await viewer(page).locator('[data-pe-target] option').evaluateAll((os) => os.map((o) => o.value));
  expect(ids).toEqual(['rdg-2', '']);   // R2's other reading that day; never the original or its correction
});

// MASTER 20 Dec 2026: a Move run through History. The old cell says Photo moved and never shows the photo; once the
// records agree the photo shows on its new reading; a Move undone leaves each cell as it was.
async function sinkOk(page) {
  await page.addInitScript(() => localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/TESTSINK/exec'));
  let n = 0;
  await page.route(/script\.google\.com\/macros\/s\/TESTSINK/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'lnk-new-' + (++n) } }) }));
}
async function backOnHistory(page) {
  await viewer(page).getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/cdhub\/history\.html$/, LOADED);
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
}
async function reread(page) {
  await page.reload();
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('#rdate').fill('2026-01-05');
  await page.locator('#rdate').dispatchEvent('change');
}
test('a Move through History: the old cell says Photo moved, the new one shows the photo once the records agree, and Undo leaves both as they were @regression', async ({ page, guard }) => {
  await sinkOk(page);
  await history(page, guard);
  const r1 = page.locator('.rtile').filter({ hasText: 'R1' });
  const am = r1.locator('.rs').nth(0), pm = r1.locator('.rs').nth(1);
  await am.locator('a.evph[data-rid="rdg-1"]').click();
  await viewer(page).getByRole('button', { name: 'Move to…' }).click({ timeout: 20000 });
  await viewer(page).locator('[data-pe-target]').selectOption('rdg-1b');
  await viewer(page).getByRole('button', { name: 'Move here' }).click();
  await expect(viewer(page).locator('[data-pe-msg]')).toContainText('Moved to R1 · pm · ');
  await backOnHistory(page);
  await expect(am.locator('[data-ev-chg="rdg-1"]')).toHaveText('Photo moved');   // the records read here still have it on the morning
  await expect(am.locator('a.evph')).toHaveCount(0);
  await expect(pm.locator('a.evph')).toHaveCount(0);                             // not in the records yet: nothing, never a guess
  // the records agree: the morning link ended, the afternoon one added
  const links = guard.world.files.find((x) => x.name === 'BLD-links.csv');
  links.content = links.content.replace('lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,,', 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,2026-01-04,')
    + 'lnk-new-1,area_reading,rdg-1b,evidence,files,file-1,2026-01-05,,\n';
  links.size = String(links.content.length);
  await reread(page);
  await expect(am.locator('[data-ev-chg], a.evph')).toHaveCount(0);
  await expect(pm.locator('a.evph[data-rid="rdg-1b"]')).toHaveCount(1);
  // Move it back to the morning and Undo straight away: each cell stays as it is (the afternoon keeps the photo)
  await pm.locator('a.evph[data-rid="rdg-1b"]').click();
  await viewer(page).getByRole('button', { name: 'Move to…' }).click({ timeout: 20000 });
  await viewer(page).locator('[data-pe-target]').selectOption('rdg-1');
  await viewer(page).getByRole('button', { name: 'Move here' }).click();
  await viewer(page).getByRole('button', { name: 'Undo' }).click();
  await expect(viewer(page).locator('[data-pe-msg]')).toContainText('\u2713 Back on R1 · pm · ');
  await backOnHistory(page);
  await expect(pm.locator('a.evph[data-rid="rdg-1b"]')).toHaveCount(1);
  await expect(pm.locator('[data-ev-chg]')).toHaveCount(0);
  await expect(am.locator('[data-ev-chg], a.evph')).toHaveCount(0);
});

// REGISTERS review: "Photo removed", "Photo moved" and "Updating…" are this device's, not the records'. The printed register
// never carries them, nor the old photo: Print waits until the records read here agree.
test('while a photo change is not in the records yet, Print / Save as PDF waits and prints nothing @regression', async ({ page, guard }) => {
  await world(page, guard);
  await page.addInitScript((f) => { sessionStorage.setItem('pe.changed', JSON.stringify({ 'rdg-1': { w: 'removed', f, at: Date.now() } })); window.print = () => { window.PRINTED = (window.PRINTED || 0) + 1; }; }, PHOTO);
  await page.goto('cdhub/history.html');
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('[data-rp-open]').click();
  await page.locator('#rpPhotos').check();
  await page.locator('#rpGo').click();
  await expect(page.locator('#rpMsg')).toHaveText('Photo change updating. Print in a minute.');
  expect(await page.evaluate(() => window.PRINTED || 0)).toBe(0);
  // the records agree: the mark clears on the next read and the register prints from the records
  const links = guard.world.files.find((x) => x.name === 'BLD-links.csv');
  links.content = links.content.replace('lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,,', 'lnk-1,area_reading,rdg-1,evidence,files,file-1,2026-01-05,2026-01-04,');
  links.size = String(links.content.length);
  await page.reload();
  await expect(page.locator('#livepill')).toHaveText('Up to date', LOADED);
  await page.locator('[data-rp-open]').click();
  await page.locator('#rpGo').click();
  await expect.poll(() => page.evaluate(() => window.PRINTED || 0)).toBe(1);
  expect(await page.evaluate(() => /Photo removed|Photo moved|Updating/.test(document.body.innerText))).toBe(false);
});

// The hub draws first from this device's copy of the records, which can be older. A photo link waits for this read (or
// opens from the copy only if the read fails), so the viewer never offers Remove or Move from out-of-date links.
test('a photo link waits while the hub shows its device copy, opens once this read is in, and opens from the copy if the read fails @regression', async ({ page, guard }) => {
  await world(page, guard);
  await page.goto('cdhub/index.html#/round');
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible(LOADED);
  await page.evaluate(() => BLDLazy.load(['photo-evidence.js']));
  const ask = (load) => page.evaluate((l) => { Object.assign(LOAD, l); PE_ASK = { id: 'rdg-1', back: false }; roundPhotoGo(); }, load);
  await ask({ copy: true, stale: '' });                                    // the device copy on screen, this read not in yet
  await expect(viewer(page).locator('[data-pe-wait]')).toHaveText('Loading the photo\u2026');
  await expect(viewer(page).locator('[data-pe-what]')).toHaveCount(0);
  await page.evaluate(() => { Object.assign(LOAD, { copy: false, laterCopy: false, later: 'ok' }); roundPhotoGo(); });   // this read is in
  await expect(viewer(page).getByRole('button', { name: 'Move to…' })).toBeVisible();
  await page.evaluate(() => BLDPhotoEvidence.close());
  await ask({ copy: true, stale: 'No answer from Drive.' });               // the read failed: the copy is the best there is
  await expect(viewer(page).locator('[data-pe-what]')).toContainText('R1 · am · ');
});
