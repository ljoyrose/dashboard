// Records saved with no reason, to fill in or remove (the owner, 17 Dec 2026: every reason is optional, so the blanks are
// listed where they can be filled in later). "No reason given (N)" on a dog's Medicines opens the list (blanks.js, fetched
// on the first tap). Fill, Remove and Undo are new rows correcting the one before; nothing is deleted. Saved shows only
// when the script says saved. Invented dog and rows only; pretend save script; clock fixed at 09:30 UK.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const DSP_HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason,source';
const BATCH_HEAD = 'id,tenant_id,product,batch,use_by,quantity,unit,received_on,supplier,note,corrects_id,change_reason,end_reason,set_by,set_at';
const COURSE = ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-29,7,,,,,,,Staff A,2026-11-29T07:00:00Z'];
const DOSES = [
  'g1,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-29T08:00,given,,App',
  'g2,t,sub-x1,2026-11-30,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-30T08:00,not_given,,App',
  'g3,t,sub-x1,2026-11-30,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-30T18:00,not_given,Dog was sick,App'];

async function open(page, guard, answer, batches) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
  put(guard.world, 'BLD-med_course.csv', csv(COURSE_HEAD, COURSE));
  put(guard.world, 'BLD-dispense.csv', csv(DSP_HEAD, DOSES));
  if (batches) put(guard.world, 'BLD-med_batch.csv', csv(BATCH_HEAD, batches));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); st.bodies.push(b);
    const body = (answer && answer(b, st.bodies.length)) || { ok: true, result: { status: 'saved', id: 'dsp-new' + st.bodies.length } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const lazy = [];
  page.on('request', (r) => { if (/\/blanks\.js/.test(r.url())) lazy.push(r.url()); });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, lazy, meds: card.locator('details.meds') };
}

test('No reason given (N) counts the dose not given with no reason; the list loads only when tapped; Fill saves the reason on a new row @regression @live', async ({ page, guard }) => {
  const { st, lazy, meds } = await open(page, guard);
  const line = meds.locator('[data-k="med-blanks"]');
  await expect(line).toHaveText('No reason given (1)');   // g3 has its reason: not counted
  expect(lazy).toEqual([]);                               // nothing fetched on first open
  await line.click();
  const row = meds.locator('[data-k="blk-row"][data-id="g2"]');
  await expect(row).toContainText('Not given');
  expect(lazy.length).toBe(1);
  await row.locator('[data-blk="fill"] input[name=why]').fill('Vet said skip it');
  await row.locator('[data-blk="fill"] button').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0]).toMatchObject({ table: 'dispense', action: 'add' });
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'g2', outcome: 'not_given', outcome_reason: 'Vet said skip it', course_id: 'mcr-1', planned_at: '2026-11-30T08:00' });
  expect(st.bodies[0].fields.id).toBeUndefined();
  await expect(meds.locator('[data-k="blk-done"][data-id="g2"]')).toContainText('Reason saved');
  await expect(meds.locator('[data-k="blk-row"]')).toHaveCount(0);
  await expect(line).toHaveText('No reason given (0)');
});

test('Remove with no reason picked ends the dose (a new row, nothing deleted), it leaves the list, and Undo sends a row restoring it @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  await meds.locator('[data-k="med-blanks"]').click();
  const row = meds.locator('[data-k="blk-row"][data-id="g2"]');
  await row.locator('[data-blk="remove"] button').click();   // no reason picked
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'g2', end_reason: 'No reason given', outcome: 'not_given' });
  const done = meds.locator('[data-k="blk-done"][data-id="g2"]');
  await expect(done).toContainText('Removed');
  await expect(meds.locator('[data-k="blk-row"]')).toHaveCount(0);   // removed here: not listed again
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ corrects_id: 'dsp-new1', outcome: 'not_given', course_id: 'mcr-1' });
  expect(st.bodies[1].fields.end_reason).toBeUndefined();
  await expect(meds.locator('[data-k="blk-row"]')).toHaveCount(1);   // the blank is back to fill in
});

test('a Fill waiting for approval says so, and never Saved @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, () => ({ ok: true, result: { status: 'queued', id: 'dsp-q1', pending_id: 'p1' } }));
  await meds.locator('[data-k="med-blanks"]').click();
  const row = meds.locator('[data-k="blk-row"][data-id="g2"]');
  await row.locator('[data-blk="fill"] input[name=why]').fill('Vet said skip it');
  await row.locator('[data-blk="fill"] button').click();
  const done = meds.locator('[data-k="blk-done"][data-id="g2"]');
  await expect(done).toContainText('waiting for approval');
  await expect(done).not.toContainText('Saved');
  expect(st.bodies.length).toBe(1);
});

test('a refused Fill says Not saved and why, stays in the list, and can be sent again @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, () => ({ ok: false, code: 'VALIDATION', message: 'That dose has already been amended or removed. Change the newer one.' }));
  await meds.locator('[data-k="med-blanks"]').click();
  const row = meds.locator('[data-k="blk-row"][data-id="g2"]');
  await row.locator('[data-blk="fill"] input[name=why]').fill('Vet said skip it');
  await row.locator('[data-blk="fill"] button').click();
  await expect(row.locator('[data-k="blk-msg"]')).toContainText('Not saved');
  await expect(row.locator('[data-k="blk-msg"]')).toContainText('already been amended');
  await expect(row.locator('[data-blk="fill"] button')).toBeEnabled();
  expect(st.bodies.length).toBe(1);
});

test('a batch closed with no reason is listed from Stock and batches (no dog), and Fill saves the reason on a new batch row @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, null, [
    'mbt-1,t,Pretend tablet,B1,2027-06-30,30,tablets,2026-11-01,,,,,,Owner,2026-11-01T09:00:00Z',
    'mbt-2,t,Pretend drops,B2,2027-01-31,10,ml,2026-10-01,,,,,,Owner,2026-10-01T09:00:00Z',
    'mbt-3,t,Pretend drops,B2,2027-01-31,10,ml,2026-10-01,,,mbt-2,,No reason given,Owner,2026-11-20T09:00:00Z',
    'mbt-4,t,Pretend paste,B3,2027-03-31,5,tubes,2026-10-01,,,,,,Owner,2026-10-01T09:00:00Z',
    'mbt-5,t,Pretend paste,B3,2027-03-31,5,tubes,2026-10-01,,,mbt-4,,Used up,Owner,2026-11-21T09:00:00Z']);
  const line = meds.locator('[data-k="med-stock"] [data-k="med-blanks"]');
  await expect(line).toHaveText('No reason given (1)');                      // mbt-3 only; mbt-5 has its reason
  await expect(meds.locator('[data-k="med-blanks"][data-id="sub-x1"]')).toHaveText('No reason given (1)');   // the dog's own blanks stay apart
  await line.click();
  const row = meds.locator('[data-k="blk-row"][data-id="mbt-3"]');
  await expect(row).toContainText('Batch closed: batch B2');
  await expect(row.locator('[data-blk="remove"]')).toHaveCount(0);           // already closed: Fill only
  await expect(meds.locator('[data-k="blk-row"]')).toHaveCount(1);           // no dog rows in the batch list
  await row.locator('[data-blk="fill"] input[name=why]').fill('Thrown away: past use-by');
  await row.locator('[data-blk="fill"] button').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0]).toMatchObject({ table: 'med_batch', action: 'add' });
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'mbt-3', end_reason: 'Thrown away: past use-by', product: 'Pretend drops', batch: 'B2', use_by: '2027-01-31', quantity: '10' });
  await expect(meds.locator('[data-k="blk-done"][data-id="mbt-3"]')).toContainText('Reason saved');
  await expect(line).toHaveText('No reason given (0)');
});
