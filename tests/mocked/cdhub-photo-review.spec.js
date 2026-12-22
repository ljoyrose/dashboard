// CD Hub Compliance > Temperature photos (the owner, 30 Nov 2026): a kept photo reaches an inspector only after the
// reading is confirmed as matching it AND the owner approves it. Both are link rows; Withdraw ends the approval.
// Invented rows only; pretend save script and Drive.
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
const RULES = ['k1,t,link_kind.evidence,Evidence,2026-01-01,Pretend,,,,', 'k2,t,link_kind.evidence_checked,Reading matches photo,2026-01-01,Pretend,,,,', 'k3,t,link_kind.inspector_view,Shown to inspector,2026-01-01,Pretend,,,,'];

async function setUp(page, guard, o) {
  o = o || {};
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'correct' ? 'rdg-new' : 'lnk-new-' + sent.length;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-30T10:00:00Z' } }) });
  });
  const w = guard.world;
  put(w, 'BLD-area_reading.csv', csv('id,tenant_id,area_id,taken_at,period_start,min_c,max_c,spot_c,taken_by,corrects_id', [
    o.removed ? 'rdg-1b,t,area-1,2026-11-29T18:20:00Z,2026-11-29T00:00:00Z,16.8,19.3,,Sample Staff A,rdg-1' : 'rdg-1,t,area-1,2026-11-29T09:00:00Z,2026-11-29T00:00:00Z,17.5,23.9,,Sample Staff A,',
    'rdg-2,t,area-1,2026-11-29T16:00:00Z,2026-11-29T12:00:00Z,18.0,22.0,,Sample Staff A,']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,taken_on', ['fil-1,t,photo,DRIVEthermoPhoto1,,image/jpeg,2026-11-29', 'fil-2,t,photo,DRIVEthermoPhoto2,,image/jpeg,2026-11-29']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,area_reading,rdg-1,files,fil-1,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:01:00Z,',
    'l2,t,area_reading,rdg-2,files,fil-2,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T16:01:00Z,',
    'l3,t,area_reading,rdg-2,files,fil-2,evidence_checked,,,2026-11-29,,CD Hub,Owner,2026-11-29T17:00:00Z,',
    ...(o.shown ? ['l4,t,area_reading,rdg-2,files,fil-2,inspector_view,,,2026-11-29,,CD Hub,Owner,2026-11-29T17:05:00Z,'] : [])]));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', o.noRules ? [] : RULES));
  for (const id of ['DRIVEthermoPhoto1', 'DRIVEthermoPhoto2']) w.file(id, id + '.png', '', { mimeType: 'image/png' });
  await HUBS.cdhub.open(page, guard);
  // signed out only once the second batch of records (read after the page shows) is in: signing out while it reads
  // makes that read fail, and Compliance then says so instead of drawing (about 1 run in 15 under load)
  if (o.signedOut) { await page.waitForFunction(() => LOAD.later === 'ok'); await page.evaluate(() => { window.TOKEN = ''; }); }
  await page.evaluate(() => go('compliance'));
  const box = page.locator('#compPhotos');
  await expect(box).toBeVisible();
  return { sent, box };
}

test('photo approval @regression @live: Matches photo, then Show to inspector, then Withdraw, each saved as a link row', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard);
  const one = box.locator('[data-pr-item="rdg-1|fil-1"]'), two = box.locator('[data-pr-item="rdg-2|fil-2"]');
  await expect(one).toHaveAttribute('data-pr-state', 'unchecked');
  await expect(one.getByRole('button', { name: 'Show to inspector' })).toHaveCount(0);   // never before the check
  await expect(two).toHaveAttribute('data-pr-state', 'checked');
  await one.getByRole('button', { name: 'Matches photo' }).click();
  await expect(box.locator('[data-pr-item="rdg-1|fil-1"]')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent[0]).toMatchObject({ action: 'link_add', fields: { from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence_checked', to_table: 'files', to_id: 'fil-1' } });
  await box.locator('[data-pr-item="rdg-1|fil-1"]').getByRole('button', { name: 'Show to inspector' }).click();
  await expect(box.locator('[data-pr-item="rdg-1|fil-1"]')).toHaveAttribute('data-pr-state', 'shown');
  expect(sent[1]).toMatchObject({ action: 'link_add', fields: { from_id: 'rdg-1', role: 'inspector_view', to_id: 'fil-1' } });
  await box.locator('[data-pr-item="rdg-1|fil-1"]').getByRole('button', { name: 'Withdraw' }).click();
  await expect(box.locator('[data-pr-item="rdg-1|fil-1"]')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent[2]).toMatchObject({ action: 'link_end', fields: { id: 'lnk-new-2' } });
});

test('Amend reading from the photo: a correction row, then the photo joins the new reading as matching it @live', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard);
  const one = box.locator('[data-pr-item="rdg-1|fil-1"]');
  await one.getByRole('button', { name: 'Amend reading' }).click();
  await one.getByLabel('Highest on the photo').fill('23.8');
  await one.getByLabel('Why it is wrong').fill('Typed 23.9, the photo shows 23.8');
  await one.getByRole('button', { name: 'Save amendment' }).click();
  await expect(box.locator('[data-pr-item="rdg-new|fil-1"]')).toHaveAttribute('data-pr-state', 'checked');
  await expect(box.locator('[data-pr-item="rdg-1|fil-1"]')).toHaveAttribute('data-pr-state', 'amended');
  expect(sent.map((b) => b.action + ':' + ((b.fields && b.fields.role) || ''))).toEqual(['correct:', 'link_add:evidence', 'link_add:evidence_checked']);
  expect(sent[0]).toMatchObject({ table: 'area_reading', corrects_id: 'rdg-1', fields: { min_c: '17.5', max_c: '23.8' } });
});

test('not set up: no gate rule rows, so no buttons and a set-up note; nothing is sent', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { noRules: true });
  await expect(box.locator('#prSetup')).toContainText('Photo checks are off');   // 4 Dec 2026: plain words, a link to Settings
  await expect(box.locator('#prSetup')).not.toContainText('link_kind');   // plain words only, never an internal key
  await expect(box.locator('[data-pr-item] button')).toHaveCount(0);
  expect(sent).toHaveLength(0);
});

test('without an owner sign-in the photos are listed with their state but no button can check or show one @regression', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { shown: true, signedOut: true });
  await expect(box.locator('[data-pr-item="rdg-2|fil-2"]')).toHaveAttribute('data-pr-state', 'shown');
  await expect(box.locator('[data-pr-item] button')).toHaveCount(0);
  expect(sent).toHaveLength(0);
});

// 17 Dec 2026 (P1): a correction removed the reading its photo was kept with (rdg-1 is gone; rdg-1b corrects it). The photo
// shows under the reading in force, and Matches photo first gives that reading its own evidence link, so the inspector's
// gates (all three links on one reading) can open later.
test('@regression a photo kept with a reading a correction removed shows under the reading in force; Matches photo links it there first', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { removed: true });
  const one = box.locator('[data-pr-item="rdg-1b|fil-1"]');
  await expect(one).toHaveAttribute('data-pr-state', 'unchecked');
  await expect(one).toContainText('16.8–19.3');
  await one.getByRole('button', { name: 'Matches photo' }).click();
  await expect(box.locator('[data-pr-item="rdg-1b|fil-1"]')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent.map((b) => [b.action, b.fields.from_id, b.fields.role, b.fields.to_id])).toEqual([['link_add', 'rdg-1b', 'evidence', 'fil-1'], ['link_add', 'rdg-1b', 'evidence_checked', 'fil-1']]);
  await expect(box.locator('[data-pr-item$="|fil-1"]')).toHaveCount(1);   // listed once, under the reading in force
});

// 17 Dec 2026 (OV13): photo-review.js loads with Compliance, not on the hub's first open (the first load may not grow).
test('@regression photo-review.js is not fetched until Compliance opens, and Temperature photos still shows', async ({ page, guard }) => {
  const got = [];
  page.on('request', (r) => { if (/\/photo-review\.js(\?|$)/.test(r.url())) got.push(r.url()); });
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('load');
  expect(got, 'not on first open').toEqual([]);
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#compPhotos')).toBeVisible();
  expect(got.length).toBe(1);
});
