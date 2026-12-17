// Decide: register gaps (the owner, 17 Dec 2026 via the overseer: "YES, gaps show on Decide"). Records with no date, and
// register entries missing a required detail, as one list, each named, with Fill (the record's own editor) and Not needed.
// A record marked not needed never counts as missing; Undo is a new "needed" row naming the mark, never an archive.
// Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
function seed(w) {
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,size_band', ['sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
  put(w, 'BLD-dispense.csv', csv('id,subject_id,given_on,product,dose_volume,route,note', [
    'm1,sub-x1,2026-10-01,Pretend Wormer,,Oral,',
    'm2,sub-x1,2026-11-03,Pretend Spot-on,1 pipette,Topical,'
  ]));
  put(w, 'BLD-microchip.csv', csv('id,subject_id,chip_number', ['mc-1,sub-x1,900000000000001']));
  put(w, 'BLD-requirement.csv', csv('id,tenant_id,need_type,target_table,target_id,from_date,to_date,source,set_by,set_on,note_for_id', []));
}
async function open(page, guard, fail) {
  seed(guard.world);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    if (fail && fail.n > 0) { fail.n--; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'CHANGED_DURING_WRITE', message: 'Try again.' }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'req-new-' + sent.length } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('decide'));
  return sent;
}
const gaps = (page) => page.locator('#decideGaps');
const item = (page, key) => page.locator('#decideGaps > ul.gaps [data-gap="' + key + '"]');

test('Decide register gaps: each named with Fill and Not needed; Not needed saves a mark and the gap leaves every list; Undo brings it back @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('2');
  await expect(item(page, 'dispense:m1')).toContainText('Medicines register');
  await expect(item(page, 'dispense:m1')).toContainText('Pretend Wormer');
  await expect(item(page, 'dispense:m1')).toContainText('Missing: Dose');
  await expect(item(page, 'microchip:mc-1')).toContainText('Missing: Date');
  await expect(page.locator('#decideGaps [data-gap="dispense:m2"]')).toHaveCount(0);   // a complete record is not a gap

  // Not needed: a requirement add (never an archive), then the gap folds away
  await item(page, 'microchip:mc-1').getByRole('button', { name: 'Not needed' }).click();
  await expect(gaps(page).locator('[data-gap-said]')).toContainText('marked not needed');
  const mark = sent.filter((b) => b.table === 'requirement');
  expect(mark.length).toBe(1);
  expect(mark[0].action).toBe('add');
  expect(mark[0].fields).toMatchObject({ need_type: 'work.not_needed', target_table: 'microchip', target_id: 'mc-1' });
  expect(sent.some((b) => /archive/.test(String(b.action)))).toBe(false);
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('1');
  await expect(item(page, 'microchip:mc-1')).toHaveCount(0);
  await expect(gaps(page).locator('[data-gap-removed] summary')).toContainText('Marked not needed 1');

  // ...and the yearly print's own list of undated records no longer lists it (the other undated record stays)
  expect(await page.evaluate(() => ypOpen([{ table: 'microchip', id: 'mc-1', label: 'Microchip register', fields: [] }, { table: 'microchip', id: 'mc-9', label: 'Microchip register', fields: [] }]).map((g) => g.id))).toEqual(['mc-9']);

  // Undo: a NEW row, work.needed, naming the mark it cancels; the gap is back
  await page.evaluate(() => go('decide'));
  await gaps(page).locator('[data-gap-removed] summary').click();
  await gaps(page).locator('[data-gap-removed] [data-gap="microchip:mc-1"]').getByRole('button', { name: 'Undo' }).click();
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('2');
  const undo = sent.filter((b) => b.table === 'requirement')[1];
  expect(undo.fields).toMatchObject({ need_type: 'work.needed', target_table: 'microchip', target_id: 'mc-1', note_for_id: 'req-new-1' });
  await expect(item(page, 'microchip:mc-1')).toBeVisible();
  expect(await page.evaluate(() => ypOpen([{ table: 'microchip', id: 'mc-1', label: 'Microchip register', fields: [] }]).length)).toBe(1);
});

test('Decide register gaps: Fill on a medicine opens that dose\'s own Amend on its dog card @regression', async ({ page, guard }) => {
  await open(page, guard);
  await item(page, 'dispense:m1').getByRole('button', { name: 'Fill' }).click();
  const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
  await expect(card).toBeVisible();
  const form = card.locator('.med-dose[data-id="m1"] form.med-change[data-kind="amend"]');
  await expect(form).toBeVisible();
  await expect(form.locator('input[name="dose"]')).toHaveValue('');
});

test('Decide register gaps: a refused save says Not saved, keeps the gap and its buttons, and never says Saved @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, { n: 1 });
  await item(page, 'dispense:m1').getByRole('button', { name: 'Not needed' }).click();
  await expect(item(page, 'dispense:m1').locator('[data-gap-msg]')).toContainText('Not saved');
  await expect(item(page, 'dispense:m1').locator('[data-gap-msg]')).not.toContainText('Saved.');
  await expect(item(page, 'dispense:m1').getByRole('button', { name: 'Not needed' })).toBeEnabled();
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('2');
  expect(sent.length).toBeGreaterThanOrEqual(1);
});

test('Decide register gaps: the list file loads only when Decide opens @regression', async ({ page, guard }) => {
  const asked = [];
  page.on('request', (r) => { if (/decide-gaps\.js/.test(r.url())) asked.push(r.url()); });
  seed(guard.world);
  await HUBS.cdhub.open(page, guard);
  expect(asked).toEqual([]);
  await page.evaluate(() => go('decide'));
  await expect(gaps(page)).toBeVisible();
  expect(asked.length).toBe(1);
});

test('Decide register gaps: open Decide, leave, come back: the list draws again (file already loaded) @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('2');
  await page.evaluate(() => go('today'));
  await page.evaluate(() => go('decide'));
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('2');
  await item(page, 'microchip:mc-1').getByRole('button', { name: 'Not needed' }).click();
  await expect(gaps(page).locator('h3 .cnt')).toHaveText('1');
});
