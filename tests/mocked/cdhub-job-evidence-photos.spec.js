// Job evidence photos (4 Dec 2026, the owner: "cross industry... a group of items with frequency and evidence as normal,
// nothing specific"). A job whose check_type row says evidence = optional or required offers "+ Photo" at its Done: several
// photos, each removable. Required: Done waits for one. After the save each photo is kept (file_add) and joined to the saved
// row (link_add, role evidence). A save with no answer keeps its photos on the phone; they join the row once it is sent.
// Driven only by the evidence column: invented jobs and rows, pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { londonToday } = require('../support/london-day');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pic = (n) => ({ name: 'pretend-' + n + '.png', mimeType: 'image/png', buffer: PNG });
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-ev-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,evidence';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

async function open(page, guard, net) {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,optional',
    'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,one_line,required',
    'j3,t,toys,Pretend toys washed,none,true,2020-01-01,,1,,,Cleaning,one_line,'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (net.down) return route.abort('failed');
    const one = (x, i) => ({ request_id: x.request_id, ok: true, result: x.action === 'file_add' ? { id: 'file-' + sent.length + '-' + i } : x.action === 'link_add' ? { id: 'lnk-' + sent.length + '-' + i } : { status: net.queued ? 'queued' : 'saved', id: 'chk-' + sent.length + '-' + i, pending_id: net.queued ? 'pnd-' + sent.length : undefined, at: new Date().toISOString(), who: 'Pretend Staff' } });
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map(one) } } : one(b, 0);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compJobs', 'jobCals']) await compOpen(page, id);   // its sections sit on Compliance tabs
  await expect(page.locator('#jobCals')).toBeVisible();
  return sent;
}
const card = (page, key) => page.locator(`[data-jcal="${key}"]`);
const flat = (sent) => sent.flatMap((b) => (b.action === 'add_many' ? b.items : [b]));

test('Job evidence: an optional job takes several photos at Done, each kept and joined to the saved row; a job with no evidence setting shows none @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const c = card(page, 'food_bowls');
  await expect(c.locator('[data-ev-pick]')).toHaveAttribute('data-ev-mode', 'optional');
  await expect(card(page, 'toys').locator('[data-ev-pick]')).toHaveCount(0);           // no evidence setting: no photo step
  await c.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await expect(c.locator('.ev-th img')).toHaveCount(2);
  await c.locator('[data-ev-rm]').first().click();                                       // remove one
  await expect(c.locator('.ev-th img')).toHaveCount(1);
  await c.locator('[data-ev-file]').setInputFiles([pic(3), pic(4)]);
  await expect(c.locator('.ev-th img')).toHaveCount(3);
  await expect(c.locator('[data-ev-say]')).toHaveText('3 photos');
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator(`[data-day="${londonToday()}"]`)).toHaveClass(/\bdone\b/);
  await expect(c.locator('[data-ev-done]')).toContainText('3 photos on their way');
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(3);
  const save = flat(sent).find((x) => x.action === 'add_site');
  const savedId = 'chk-' + (sent.indexOf(sent.find((b) => b.action === 'add_site')) + 1) + '-0';
  const files = flat(sent).filter((x) => x.action === 'file_add');
  expect(files).toHaveLength(3);
  files.forEach((f) => expect(f.fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg' }));
  flat(sent).filter((x) => x.action === 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: savedId, role: 'evidence', to_table: 'files' }));
  expect(save.fields.check_type_id).toBe('j1');
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);                       // nothing left waiting
  await expect(page.locator('[data-done-photo]')).toHaveCount(0);                        // no second, older photo offer
});

test('Job evidence: a required job will not save Done without a photo, then saves with one @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const c = card(page, 'bedding');
  await expect(page.locator('[data-jcal-all]')).toHaveText('All done today (2)');       // the two other jobs: a photo job has its own Done
  await expect(c.locator('[data-ev-say]')).toHaveText('A photo is needed for Done');
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator('[data-ev-say]')).toHaveText('Add a photo first: this job needs one.');
  expect(sent).toHaveLength(0);                                                          // nothing sent
  await c.locator('[data-ev-file]').setInputFiles([pic(1)]);
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator(`[data-day="${londonToday()}"]`)).toHaveClass(/\bdone\b/);
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(1);
});

test('Job evidence: with no signal the Done and its photos stay on the phone, and the photos join the row once it is sent @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);   // the pretend save script is unreachable on purpose, then back
  const net = { down: true };
  const sent = await open(page, guard, net);
  const c = card(page, 'food_bowls');
  await c.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator('[data-jcal-msg]')).toContainText('2 photos kept on this device');
  const kept = await page.evaluate(() => ({ box: JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id), pq: PQ.map((j) => ({ rids: j.rids, ids: j.ids })) }));
  expect(kept.box).toHaveLength(1);                                                      // the Done is kept
  expect(kept.pq).toHaveLength(2);                                                       // and both photos, waiting for it
  kept.pq.forEach((j) => expect(j.rids).toEqual(kept.box));
  // the signal comes back: the Done goes, then the photos join the row it made
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
  await expect.poll(() => page.evaluate(() => PQ.length), { timeout: 15000 }).toBe(0);
  const okSave = sent.find((b) => !b.items && b.action === 'add_site' && sent.indexOf(b) > 0) || sent.find((b) => b.action === 'add_many');
  expect(okSave).toBeTruthy();
  const links = flat(sent).filter((x) => x.action === 'link_add');
  expect(links.length).toBeGreaterThanOrEqual(2);
  links.forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', role: 'evidence' }));
  expect(new Set(links.map((l) => l.fields.from_id)).size).toBe(1);                      // both on the one saved row
});

test('Job evidence: the Jobs table Done takes the same photos and joins them to the rows it saves @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  const box = page.locator('[data-job-box="food_bowls"]').locator('xpath=..');
  const pick = box.locator('[data-ev-pick="food_bowls"]');
  await pick.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await expect(pick.locator('.ev-th img')).toHaveCount(2);
  await expect(card(page, 'food_bowls').locator('.ev-th img')).toHaveCount(2);           // one list for the job, wherever its Done is
  const done = page.locator('[data-job-done="food_bowls"]');
  await done.click();
  if (await page.locator('[data-job-pick="food_bowls"]:not([hidden])').count()) await done.click();   // a chooser first, when the job has one
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(2);
  const saved = flat(sent).filter((x) => x.table === 'check_log');
  expect(saved.length).toBeGreaterThan(0);
  flat(sent).filter((x) => x.action === 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', role: 'evidence' }));
  await expect(page.locator('[data-job-msg="food_bowls"] [data-ev-done]')).toContainText('2 photos on their way');
});

test('Job evidence: photos for a Done that waits for approval stay on the phone and join the record once it is approved @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, { queued: true });
  const c = card(page, 'food_bowls');
  await c.locator('[data-ev-file]').setInputFiles([pic(1), pic(2)]);
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator('[data-ev-done]')).toContainText('2 photos kept on this device: they join the record once the owner approves it.');
  const rowId = flat(sent).length ? 'chk-1-0' : '';
  expect(await page.evaluate(() => PQ.map((j) => j.awaits))).toEqual([[rowId], [rowId]]);
  await page.evaluate(() => pqRun());
  expect(flat(sent).filter((x) => x.action === 'file_add')).toHaveLength(0);       // only the row shown here for the queued save: wait
  // a fresh read of the records after the owner approves: the row is there
  await page.evaluate((id) => { T['BLD-check_log.csv'] = [{ id, check_type_id: 'j1', outcome: 'ok', how_recorded: 'site_tap' }]; return pqRun(); }, rowId);
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(2);
  flat(sent).filter((x) => x.action === 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: rowId, role: 'evidence' }));
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('Job evidence: photos picked before Done are kept on the phone: after a reload they are back on the job and go with the Done; a removed one stays removed @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, {});
  let c = card(page, 'food_bowls');
  await c.locator('[data-ev-file]').setInputFiles([pic(1), pic(2), pic(3)]);
  await expect(c.locator('.ev-th img')).toHaveCount(3);
  await c.locator('[data-ev-rm]').first().click();
  await expect(c.locator('.ev-th img')).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => PQ.map((j) => j.hold))).toEqual([true, true]);   // held, not sent
  expect(flat(sent).filter((x) => x.action === 'file_add')).toHaveLength(0);
  await expect(page.locator('[data-outbox-photos]')).toHaveCount(0);                    // not "waiting to send" before Done
  await page.reload();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'compJobs');
  c = card(page, 'food_bowls');
  await expect(c.locator('.ev-th img')).toHaveCount(2);                                 // back on its job
  await expect(c.locator('[data-ev-say]')).toHaveText('2 photos');
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator(`[data-day="${londonToday()}"]`)).toHaveClass(/\bdone\b/);
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(2);
  const savedId = 'chk-' + (sent.indexOf(sent.find((b) => b.action === 'add_site')) + 1) + '-0';
  expect(flat(sent).filter((x) => x.action === 'file_add')).toHaveLength(2);
  flat(sent).filter((x) => x.action === 'link_add').forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', from_id: savedId, role: 'evidence' }));
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('Job evidence: a Done kept with no signal that comes back waiting for approval holds its photos for the approved record @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|net::ERR_FAILED/);   // the pretend save script is unreachable on purpose, then back
  const net = { down: true };
  const sent = await open(page, guard, net);
  const c = card(page, 'food_bowls');
  await c.locator('[data-ev-file]').setInputFiles([pic(1)]);
  await c.locator('[data-jcal-done]').click();
  await expect(c.locator('[data-jcal-msg]')).toContainText('kept on this device');
  net.down = false; net.queued = true;   // the signal comes back, and the save waits for approval
  await page.evaluate(() => hubFlush());
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
  await page.evaluate(() => pqRun());
  await page.waitForTimeout(500);
  expect(flat(sent).filter((x) => x.action === 'link_add' || x.action === 'file_add')).toHaveLength(0);   // no link to a row not yet in the records
  const rowId = await page.evaluate(() => (PQ[0].awaits || [])[0]);
  expect(rowId).toBeTruthy();
  await page.evaluate((id) => { T['BLD-check_log.csv'] = [{ id, check_type_id: 'j1', outcome: 'ok', how_recorded: 'site_tap' }]; return pqRun(); }, rowId);   // approved
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(1);
  expect(flat(sent).find((x) => x.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: rowId, role: 'evidence' });
});

test('@regression on a Compliance job card, a photo that could not be read is said beside + Photo, not hidden with "Photo optional"', async ({ page, guard }) => {
  await open(page, guard, {});
  const pick = page.locator('#compJobs .jc-act [data-ev-pick="food_bowls"]');
  await expect(pick).toHaveAttribute('data-ev-mode', 'optional');
  await expect(pick.locator('[data-ev-say]')).toBeHidden();                              // "Photo optional" stays quiet on the card
  await page.setViewportSize({ width: 390, height: 844 });
  const day = pick.locator('xpath=..').locator('input[type=date]');
  const w0 = await day.evaluate((e) => e.getBoundingClientRect().width);
  await pick.locator('[data-ev-file]').setInputFiles([{ name: 'pretend-broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') }]);
  await expect(pick.locator('[data-ev-say]')).toBeVisible();
  await expect(pick.locator('[data-ev-say]')).toHaveText('1 could not be read here. Take the photo again.');
  expect(await day.evaluate((e) => e.getBoundingClientRect().width), 'the date box stays whole on a phone').toBeGreaterThanOrEqual(w0 - 1);
});
