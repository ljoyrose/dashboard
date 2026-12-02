// Vet prescriptions on the dog card (owner 1 Dec 2026: "upload prescription"). A prescription is one row (vet, date,
// medicine, dose, course length, repeats, valid until) with its photo or PDF as proof; a course names it and shows
// "Prescription on file", "No prescription", "Prescription expired" or "Repeats used up". Taking one off file is a new
// row with a reason. Invented dogs and rows only; pretend save script; clock fixed at 09:30 UK on 1 Dec 2026.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const RX_HEAD = 'id,tenant_id,subject_id,vet,issued_on,product,dose,course_days,repeats,valid_until,note,corrects_id,change_reason,end_reason,set_by,set_at';

async function open(page, guard, rxs, courses, links) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-prescription.csv', csv(RX_HEAD, rxs || []));
  put(guard.world, 'BLD-med_course.csv', csv(COURSE_HEAD, courses || []));
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume', []));
  if (links) put(guard.world, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source', links));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: (b.table === 'prescription' ? 'rx-new' : b.table === 'med_course' ? 'mcr-new' : 'x-new') + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, meds: card.locator('details.meds') };
}

const RXS = [
  'rx-1,t,sub-x1,Vet practice 1,2026-11-27,Pretend tablet,1 tablet twice daily,7,0,2027-05-27,,,,,Staff A,2026-11-27T10:00:00Z',
  'rx-2,t,sub-x1,Vet practice 2,2026-05-01,Pretend drops,1 drop daily,14,2,2026-11-01,,,,,Staff A,2026-05-01T10:00:00Z',
  'rx-3,t,sub-x1,Vet practice 1,2026-10-01,Pretend chew,1 chew,10,0,2027-04-01,,,,,Staff A,2026-10-01T10:00:00Z'
];
const COURSES = [
  'mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-29,7,,rx-1,,,,,Staff A,2026-11-29T07:00:00Z',
  'mcr-2,t,sub-x1,Pretend drops,1 drop,Topical,08:00,2026-11-29,7,,rx-2,,,,,Staff A,2026-11-29T07:00:00Z',
  'mcr-3,t,sub-x1,Pretend chew,1 chew,Oral,08:00,2026-10-01,5,,rx-3,,,,,Staff A,2026-10-01T07:00:00Z',
  'mcr-4,t,sub-x1,Pretend chew,1 chew,Oral,08:00,2026-11-28,7,,rx-3,,,,,Staff A,2026-11-28T07:00:00Z',
  'mcr-5,t,sub-x1,Pretend paste,1 ml,Oral,18:00,2026-11-30,5,,,,,,,Staff A,2026-11-30T07:00:00Z'
];

test('each course says whether its prescription is on file, expired, used up, or missing @regression @live', async ({ page, guard }) => {
  const { meds } = await open(page, guard, RXS, COURSES, ['l1,t,prescription,rx-1,evidence,files,f-1,2026-11-27,,']);
  const course = (p) => meds.locator('[data-k="med-course"]').filter({ hasText: p });
  await expect(course('Pretend tablet').locator('[data-k="med-rx-chip"]')).toHaveText('Prescription on file ✓');
  await expect(course('Pretend drops').locator('[data-k="med-rx-chip"]')).toHaveText('Prescription expired');
  await expect(course('Pretend chew').locator('[data-k="med-rx-chip"]')).toHaveText('Repeats used up');   // two courses, no repeats
  await expect(course('Pretend paste').locator('[data-k="med-rx-chip"]')).toHaveText('No prescription');
  const rx1 = meds.locator('[data-k="med-rx"][data-rx="rx-1"]');
  await expect(rx1).toContainText('Vet practice 1');
  await expect(rx1.locator('[data-k="med-rx-file"]')).toHaveText('Photo or PDF on file ✓');
  await expect(meds.locator('[data-k="med-rx"][data-rx="rx-3"] [data-k="med-rx-used"]')).toContainText('2 of 1 allowed');
  await expect(meds.locator('[data-k="med-rx"][data-rx="rx-2"] [data-k="med-rx-file"]')).toHaveText('No photo or PDF yet');
});

test('Add prescription saves one row with every field and then offers Take photo and Choose photo or PDF @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  await meds.getByRole('button', { name: '+ Prescription' }).click();
  const f = meds.locator('form.med-rxform');
  await f.locator('input[name=vet]').fill('Vet practice 1');
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=dose]').fill('1 tablet twice daily');
  await f.locator('input[name=days]').fill('7');
  await f.locator('input[name=repeats]').fill('2');
  await expect(f.locator('input[name=until]')).toHaveValue('2027-06-01');   // six months on by default
  await f.getByRole('button', { name: 'Save prescription' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].table).toBe('prescription');
  expect(st.bodies[0].fields).toMatchObject({ subject_id: 'sub-x1', vet: 'Vet practice 1', issued_on: '2026-12-01', product: 'Pretend tablet', dose: '1 tablet twice daily', course_days: '7', repeats: '2', valid_until: '2027-06-01' });
  const rx = meds.locator('[data-k="med-rx"]');
  await expect(rx).toContainText('Pretend tablet');
  await expect(rx.locator('[data-proof-for="prescription"]').getByRole('button', { name: 'Take photo' })).toBeVisible();
  await expect(rx.locator('[data-proof-for="prescription"]').getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
  // a new course can name it
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const cf = meds.locator('form.med-cform');
  await cf.locator('input[name=product]').fill('Pretend tablet');
  await cf.locator('input[name=dose]').fill('1 tablet');
  await cf.locator('select[name=rx]').selectOption('rx-new1');
  await cf.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields.prescription_id).toBe('rx-new1');
  await expect(meds.locator('[data-k="med-course"] [data-k="med-rx-chip"]')).toHaveText('Prescription on file ✓');
});

test('Take off file needs a reason and saves a new row; the prescription leaves the list @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RXS.slice(0, 1));
  const rx = meds.locator('[data-k="med-rx"][data-rx="rx-1"]');
  await rx.getByRole('button', { name: 'Take off file' }).click();
  const f = rx.locator('form.med-rxoff');
  await f.locator('button[type=submit]').click();
  expect(st.bodies.length).toBe(0);
  await f.locator('select[name=why]').selectOption('Vet withdrew it');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'rx-1', end_reason: 'Vet withdrew it', vet: 'Vet practice 1' });
  await expect(meds.locator('[data-k="med-rx"]')).toHaveCount(0);
});
