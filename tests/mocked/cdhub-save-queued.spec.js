// Waiting for approval is not saved (the owner, 17 Dec 2026: never show Saved, Amended or Removed until the save script has
// written the row). A save that goes to the approvals queue comes back with an id too, so the card must not take it as saved:
// it says "Sent, waiting for approval", leaves the card as it was, and keeps the button off so the same request is not sent
// again. Invented dogs and rows only; pretend save script that answers every save with "queued".
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const DOSES = csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,note,end_reason,corrects_id,change_reason', [
  'd1,t,sub-x1,2026-12-10,Pretend tablet,1 unit,Oral,B-1,2027-01-31,Staff A,,,,',
  'd2,t,sub-x1,2026-12-11,Pretend drops,1 drop,Oral,B-2,2027-01-31,Staff A,,,,']);
const DIET = csv('id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at',
  ['dt1,t,sub-x1,Pretend kibble,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z']);
const TYPES = csv('id,tenant_id,type_key,label,target,active,effective_from,every_days', ['cty-dn,t,dog_note,Dog note,dog,true,2026-01-01,']);
const WAITING = 'Sent, waiting for approval';
const COURSE = csv('id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at',
  ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-12-15,7,,,,,,,Staff A,2026-12-15T07:00:00Z']);

async function open(page, guard, withCourse) {
  await page.clock.setFixedTime(new Date('2026-12-17T09:30:00Z'));
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-dispense.csv', DOSES); put(w, 'BLD-diet.csv', DIET); put(w, 'BLD-check_type.csv', TYPES);
  if (withCourse) put(w, 'BLD-med_course.csv', COURSE);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route((u) => u.href.startsWith(SINK) && u.searchParams.get('status') === '1', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'pretend', switches: [{ name: 'TABLE_ON_diet', on: true }] }) }));
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    const n = st.bodies.length;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'queued', id: 'row-q' + n, pending_id: 'pnd-' + n } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  return { st, card: page.locator('#rows article.dc') };
}

test('a dose Amend or Remove waiting for approval is not shown as Amended or Removed, and is not sent twice @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard);
  const meds = card.locator('details.meds');
  await meds.locator('> summary').click();
  const first = meds.locator('.med-dose').filter({ hasText: 'Pretend drops' });
  await first.getByRole('button', { name: 'Amend' }).click();
  const fix = first.locator('form.med-change');
  await fix.locator('input[name=dose]').fill('2 drops');
  await fix.locator('input[name=why]').fill('wrong dose typed');
  await fix.locator('button[type=submit]').click();
  await expect(fix.locator('[data-med-msg]')).toContainText(WAITING);
  await expect(meds.locator('[data-k="med-amended-now"]')).toHaveCount(0);
  await expect(meds.locator('.med-dose').filter({ hasText: '2 drops' })).toHaveCount(0);   // the card keeps the dose as it is
  await expect(fix.locator('button[type=submit]')).toBeDisabled();
  expect(await page.evaluate(() => T['BLD-dispense.csv'].length)).toBe(2);   // not added to the hub's copy

  const second = meds.locator('.med-dose').filter({ hasText: 'Pretend tablet' });
  await second.getByRole('button', { name: 'Remove' }).click();
  const rm = second.locator('form.med-change');
  await rm.locator('select[name=why]').selectOption({ index: 1 });
  await rm.locator('button[type=submit]').click();
  await expect(rm.locator('[data-med-msg]')).toContainText(WAITING);
  await expect(meds.locator('[data-k="med-removed-now"]')).toHaveCount(0);
  await expect(second).not.toHaveClass(/med-gone/);
  await expect(rm.locator('button[type=submit]')).toBeDisabled();
  expect(st.bodies.filter((b) => b.table === 'dispense')).toHaveLength(2);
});

test('a dose added while it waits for approval is not shown as saved on the card @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard);
  const meds = card.locator('details.meds');
  await meds.locator('> summary').click();
  const f = meds.locator('form.med-form');
  await f.locator('input[name=on]').fill('2026-12-16');
  await f.locator('input[name=product]').fill('Pretend wormer');
  await f.locator('input[name=dose]').fill('1 ml');
  await f.locator('select[name=route]').selectOption('Oral');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  await expect(f.locator('[data-med-msg]')).toContainText(WAITING);
  await expect(f.locator('[data-med-msg]')).not.toContainText('Saved');
  await expect(meds.locator('[data-k="dose"][data-id="row-q1"]')).toHaveCount(0);
  await expect(meds.locator('form.med-form + [data-proof-for="dispense"]')).toHaveCount(0);   // no proof offer for a row not yet written
  await expect(f.locator('button[type=submit]')).toBeDisabled();
});

test('a diet change waiting for approval leaves the card line as it was @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard);
  await card.locator('[data-dog-edit]').click();
  const f = card.locator('form.diet-form');
  await f.locator('input[name=grams]').fill('130');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  await expect(f.locator('[data-diet-msg]')).toContainText(WAITING);
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  await expect(f.locator('button[type=submit]')).toBeDisabled();
});

test('a dog note waiting for approval is listed as waiting, not as a saved note @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard);
  const notes = card.locator('details[data-note-for="dog:sub-x1"]');
  await notes.locator('summary').click();
  await notes.locator('[data-note-text]').fill('Pretend note for approval');
  await notes.getByRole('button', { name: 'Save note' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  const li = notes.locator('[data-note-list] li').filter({ hasText: 'Pretend note for approval' });
  await expect(li.locator('i')).toHaveText('waiting for approval');
  await expect(notes.locator('[data-note-msg]')).toContainText(WAITING);
  await expect(card.locator('[data-note-print]')).toHaveCount(0);   // print shows written notes only
});

test('a diet change waiting for approval holds Remove diet too, so the removal is not sent under the waiting request @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard);
  await card.locator('[data-dog-edit]').click();
  const f = card.locator('form.diet-form');
  await f.locator('input[name=grams]').fill('130');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  await expect(f.locator('[data-diet-msg]')).toContainText(WAITING);
  await expect(f.getByRole('button', { name: 'Remove diet' })).toBeDisabled();
});

test('a course start waiting for approval still lets Amend course send its own change with a new request @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, true);
  const meds = card.locator('details.meds');
  await meds.locator('> summary').click();
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const f = meds.locator('form.med-cform');
  await f.locator('input[name=product]').fill('Pretend drops');
  await f.locator('input[name=dose]').fill('1 drop');
  await f.locator('select[name=route]').selectOption('Oral');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  await expect(f.locator('button[type=submit]')).toBeDisabled();   // the waiting start is not sent twice
  await meds.getByRole('button', { name: 'Amend course' }).click();
  await f.locator('input[name=days]').fill('10');
  await f.locator('input[name=why]').fill('vet extended it');
  await expect(f.getByRole('button', { name: 'Save change' })).toBeEnabled();
  await f.getByRole('button', { name: 'Save change' }).click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ corrects_id: 'mcr-1', days: '10' });
  expect(st.bodies[1].request_id).not.toBe(st.bodies[0].request_id);
});

test('switching between Start and Amend course keeps each waiting job held with its own message, so neither is sent twice @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, true);
  const meds = card.locator('details.meds');
  await meds.locator('> summary').click();
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const f = meds.locator('form.med-cform');
  await f.locator('input[name=product]').fill('Pretend drops');
  await f.locator('input[name=dose]').fill('1 drop');
  await f.locator('select[name=route]').selectOption('Oral');
  await f.locator('button[type=submit]').click();
  await expect(f.locator('[data-med-msg]')).toContainText(WAITING);
  await meds.getByRole('button', { name: 'Amend course' }).click();
  await expect(f.locator('[data-med-msg]')).toHaveCount(0);   // the start's waiting line is not shown on the amend
  await f.locator('input[name=why]').fill('vet extended it');
  await f.getByRole('button', { name: 'Save change' }).click();
  await expect(f.locator('[data-med-msg]')).toContainText(WAITING);
  await expect(f.getByRole('button', { name: 'Save change' })).toBeDisabled();
  await meds.getByRole('button', { name: 'Start a course' }).click();   // back to the waiting start (this tap hides the open form)
  await meds.getByRole('button', { name: 'Start a course' }).click();   // and shows it again: still held
  await expect(f.getByRole('button', { name: 'Start course' })).toBeDisabled();
  await expect(f.locator('[data-med-msg]')).toContainText(WAITING);
  await meds.getByRole('button', { name: 'Amend course' }).click();     // back to the waiting amend: still held
  await expect(f.getByRole('button', { name: 'Save change' })).toBeDisabled();
  expect(st.bodies).toHaveLength(2);
});
