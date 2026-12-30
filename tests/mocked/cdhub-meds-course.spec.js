// Medicine courses on the dog card (owner 1 Dec 2026: "start today, give med A twice daily for 7 days"). A course is a plan;
// each planned dose shows under Due today with Given, Not given (with a reason) and Given late, and saves one dispense row
// with the course and the slot. Progress counts the slots and a slot past the owner's missed time shows orange. Amend
// course and Stop early are new course rows. Invented dogs and rows only; pretend save script; clock fixed at 09:30 UK.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const DSP_HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';

async function open(page, guard, courses, doses, head) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));   // December: UK time is UTC
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-med_course.csv', csv(head || COURSE_HEAD, courses || []));
  put(guard.world, 'BLD-dispense.csv', csv(DSP_HEAD, doses || []));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: (b.table === 'med_course' ? 'mcr-new' : 'dsp-new') + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, meds: card.locator('details.meds') };
}

const RUNNING = ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-29,7,,,,,,,Staff A,2026-11-29T07:00:00Z'];
const GIVEN = [
  'g1,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-29T08:00,given,',
  'g2,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-29T18:00,given,',
  'g3,t,sub-x1,2026-11-30,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-30T08:00,not_given,Dog refused'
];

test('Start a course: twice a day for 7 days saves one plan row, not doses @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const f = meds.locator('form.med-cform');
  await expect(f).toBeVisible();
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=dose]').fill('1 tablet');
  await f.locator('select[name=route]').selectOption('Oral');
  await expect(f.locator('[data-k="med-plan-words"]')).toContainText('14 doses');
  await expect(f.locator('[data-k="med-plan-words"]')).toContainText('already past');   // today's 08:00 has gone
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  const b = st.bodies[0];
  expect(b.table).toBe('med_course');
  expect(b.fields).toMatchObject({ subject_id: 'sub-x1', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'oral', times: '08:00|18:00', start_on: '2026-12-01', days: '7' });   // 3 Dec 2026: routes are saved lowercase, as imported rows
  expect(Object.keys(b.fields).filter((k) => /^repeat|^doses$/.test(k))).toEqual([]);   // every day sends no repeat fields, as before
  await expect(meds.locator('[data-k="med-saved"]')).toContainText('Course started');
  const c = meds.locator('[data-k="med-course"]');
  await expect(c.locator('[data-k="med-progress"]')).toContainText('0 of 14 given');
  await expect(meds.locator('[data-k="med-due"] .med-slot')).toHaveCount(2);   // 08:00 (90 minutes past, not missed yet) and 18:00
});

test('Due today: Given saves a dose on its slot; Not given saves its reason; progress and missed in orange @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  const c = meds.locator('[data-k="med-course"]');
  await expect(c.locator('[data-k="med-progress"]')).toContainText('2 of 14 given');
  await expect(c.locator('[data-k="med-progress"]')).toContainText('1 missed');   // nothing recorded on the 30th at 18:00; not given at 08:00 is not missed
  await expect(c.locator('.mq-missed')).toHaveCount(1);                           // today's 08:00 is 90 minutes past: not missed yet
  await expect(c.locator('.mq-not_given')).toHaveCount(1);
  const due = meds.locator('[data-k="med-due"] .med-slot');
  await expect(due).toHaveCount(2);
  await expect(due.nth(0)).toContainText('Due 08:00');
  await due.nth(0).getByRole('button', { name: 'Given', exact: true }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].table).toBe('dispense');
  expect(st.bodies[0].fields).toMatchObject({ course_id: 'mcr-1', planned_at: '2026-12-01T08:00', outcome: 'given', product: 'Pretend tablet', given_on: '2026-12-01' });
  await expect(meds.locator('[data-k="med-saved"]')).toContainText('Given');
  await expect(meds.locator('[data-k="med-course"] [data-k="med-progress"]')).toContainText('3 of 14 given');
  const left = meds.locator('[data-k="med-due"] .med-slot');
  await expect(left).toHaveCount(1);
  await left.getByRole('button', { name: 'Not given' }).click();
  const f = left.locator('form.med-sform');
  await f.locator('select[name=why]').selectOption('Dog was sick');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ planned_at: '2026-12-01T18:00', outcome: 'not_given', outcome_reason: 'Dog was sick' });
  await expect(meds.locator('[data-k="med-due"]')).toHaveCount(0);
});

test('Due today: Given late asks the time it was given, then saves the dose as late on its slot with that time @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  const due = meds.locator('[data-k="med-due"] .med-slot');
  await expect(due).toHaveCount(2);
  await due.nth(0).getByRole('button', { name: 'Given late' }).click();
  const f = due.nth(0).locator('form.med-sform');
  await expect(f.getByRole('button', { name: 'Save given late' })).toBeVisible();
  expect(st.bodies).toHaveLength(0);                                   // nothing goes until Save
  await f.locator('input[name=at]').fill('09:05');
  await f.getByRole('button', { name: 'Save given late' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].table).toBe('dispense');
  expect(st.bodies[0].fields).toMatchObject({ course_id: 'mcr-1', planned_at: '2026-12-01T08:00', outcome: 'late', note: 'Given at 09:05', product: 'Pretend tablet', given_on: '2026-12-01' });
  await expect(meds.locator('[data-k="med-saved"]')).toContainText('Given late');
  await expect(meds.locator('[data-k="med-course"] [data-k="med-progress"]')).toContainText('3 of 14 given');
  await expect(meds.locator('[data-k="med-due"] .med-slot')).toHaveCount(1);   // the 08:00 dose is off Due today
});

test('Amend course with no reason typed saves, with a blank change_reason (the save script takes it from 1.5.87) @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  await meds.getByRole('button', { name: 'Amend course' }).click();
  const f = meds.locator('form.med-cform');
  await f.locator('input[name=days]').fill('10');
  await expect(f.locator('input[name=why]')).toHaveValue('');
  await f.getByRole('button', { name: 'Save change' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'mcr-1', change_reason: '', days: '10' });
});

test('Amend course sends a new row with corrects_id and why; Stop early sends end_reason and takes the doses off Due today @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  await meds.getByRole('button', { name: 'Amend course' }).click();
  const f = meds.locator('form.med-cform');
  await expect(f.locator('input[name=product]')).toHaveValue('Pretend tablet');
  await f.locator('input[name=days]').fill('10');
  await f.locator('input[name=why]').fill('vet extended it');
  await f.getByRole('button', { name: 'Save change' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'mcr-1', change_reason: 'vet extended it', days: '10', times: '08:00|18:00' });
  await expect(meds.locator('[data-k="med-course"] [data-k="med-progress"]')).toContainText('of 20 given');
  await meds.getByRole('button', { name: 'Stop early' }).click();
  const s = meds.locator('form.med-stop');
  await s.locator('select[name=why]').selectOption('Vet stopped it');
  await s.getByRole('button', { name: 'Stop course' }).click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ corrects_id: 'mcr-new1', end_reason: 'Vet stopped it', end_on: '2026-12-01', days: '10' });   // the stop keeps the course length
  await expect(meds.locator('[data-k="med-due"]')).toHaveCount(0);
  await expect(meds.locator('[data-k="med-course"] [data-k="med-progress"]')).toContainText('2 of 4 given');   // the doses given before the stop still count
  await expect(meds.locator('[data-k="med-course"]')).toContainText('stopped: Vet stopped it');
  // the doses given under the course are on the history once each, the not-given one is not a dose
  await meds.locator('[data-k="med-month"]').filter({ hasText: 'November 2026' }).locator('summary').click();
  await expect(meds.locator('.med-dose').filter({ hasText: '29 Nov 2026' })).toHaveCount(2);
  await expect(meds.locator('.med-dose').filter({ hasText: '30 Nov 2026' })).toHaveCount(0);
});

// Repeating courses (1.5.54): every N days or the Nth weekday of each month, and a number of doses. The form loads on the
// first tap (med-course-form.js), not on first open.
test('Start a course every 3 days: saves the repeat with the plan; the list says so and shows the right due days @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  expect(await page.evaluate(() => typeof medCourseOpen)).toBe('undefined');   // the form code is not loaded on first open
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const f = meds.locator('form.med-cform');
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=dose]').fill('1 tablet');
  await f.locator('select[name=repeat]').selectOption({ label: 'Every few days' });
  await f.locator('input[name=rn]').fill('3');
  await f.locator('input[name=days]').fill('10');
  await expect(f.locator('[data-k="med-plan-words"]')).toContainText('8 doses');   // 1, 4, 7 and 10 Dec, twice a day
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ repeat: 'every_n_days', repeat_n: '3', days: '10', start_on: '2026-12-01', times: '08:00|18:00' });
  const c = meds.locator('[data-k="med-course"]');
  await expect(c).toContainText('every 3 days');
  await expect(c.locator('[data-k="med-progress"]')).toContainText('0 of 8 given');
  await expect(c.locator('[data-k="med-progress"]')).toContainText('next 08:00');
  await expect(c.locator('.mq')).toHaveCount(8);
  await expect(c.locator('.mq').nth(2)).toHaveAttribute('title', /^4 Dec.* 08:00: later$/);
});

test('Start a course once a month by number of doses: 1st Tuesday, 3 doses, no number of days sent @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  await meds.getByRole('button', { name: 'Start a course' }).click();
  const f = meds.locator('form.med-cform');
  await f.locator('input[name=product]').fill('Pretend drops');
  await f.locator('input[name=dose]').fill('1 pipette');
  await f.locator('select[name=tpd]').selectOption('1');
  await f.locator('select[name=repeat]').selectOption({ label: 'Once a month' });
  await expect(f.locator('input[name=rn]')).toBeHidden();
  await f.locator('select[name=rwk]').selectOption({ label: '1st' });
  await f.locator('select[name=rwd]').selectOption({ label: 'Tuesday' });
  await f.locator('input[name=doses]').fill('3');
  await expect(f.locator('[data-k="med-plan-words"]')).toContainText('3 doses');
  await expect(f.locator('[data-k="med-plan-words"]')).toContainText('2 Feb');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'tue', doses: '3', times: '08:00' });
  expect(st.bodies[0].fields.days).toBeUndefined();
  await expect(meds.locator('[data-k="med-course"]')).toContainText('1st Tuesday of the month');
  await expect(meds.locator('[data-k="med-course"] [data-k="med-progress"]')).toContainText('0 of 3 given');
});

test('an imported course: a dose from before it was added is not missed and not counted', async ({ page, guard }) => {
  const head = COURSE_HEAD + ',repeat,repeat_n,repeat_weekday,doses,how_recorded';
  const row = 'mcr-i,t,sub-x1,Pretend drops,1 pipette,Oral,09:00,2026-10-01,,,,,,,,Owner,2026-11-20T10:00:00Z,monthly_nth_weekday,1,sat,4,import';
  const { meds } = await open(page, guard, [row], ['g1,t,sub-x1,2026-10-03,Pretend drops,1 pipette,Oral,Staff A,,,,,mcr-i,2026-10-03T09:00,given,'], head);
  const c = meds.locator('[data-k="med-course"]');
  await expect(c.locator('.mq').nth(1)).toHaveAttribute('title', /: Before this course was added$/);   // 7 Nov, before it was entered on 20 Nov
  await expect(c.locator('[data-k="med-progress"]')).toContainText('1 of 3 given');
  await expect(c).toContainText('1st Saturday of the month');
});

test('Stop early with no reason picked saves No reason given, and the course still stops @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  await meds.getByRole('button', { name: 'Stop early' }).click();
  await meds.locator('form.med-stop').getByRole('button', { name: 'Stop course' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'mcr-1', end_reason: 'No reason given' });
  await expect(meds.locator('[data-k="med-due"]')).toHaveCount(0);
  await expect(meds.locator('[data-k="med-course"]')).toContainText('stopped: No reason given');
});

test('Not given with no reason picked saves with a blank reason, and the slot leaves Due today @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, RUNNING, GIVEN);
  const slot = meds.locator('[data-k="med-due"] .med-slot').nth(0);
  await slot.getByRole('button', { name: 'Not given' }).click();
  await slot.locator('form.med-sform button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ planned_at: '2026-12-01T08:00', outcome: 'not_given', outcome_reason: '' });
  await expect(meds.locator('[data-k="med-saved"]')).toContainText('Not given');
  await expect(meds.locator('[data-k="med-due"] .med-slot')).toHaveCount(1);
});

for (const [width, height, text] of [[412, 900, 100], [412, 900, 150], [860, 900, 100], [860, 900, 150], [860, 400, 100], [1440, 900, 100]]) {
  test(`Amend course opens its form below the buttons that stay in sight: ${width} by ${height}, text ${text}% @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height });
    const { meds } = await open(page, guard, RUNNING, GIVEN);
    await page.evaluate((k) => { document.documentElement.style.fontSize = k + '%'; }, text);
    await meds.getByRole('button', { name: 'Amend course' }).click();
    const form = meds.locator('form.med-cform');
    await expect(form).toBeVisible();
    await expect.poll(() => meds.evaluate((box) => {
      const f = box.querySelector('form.med-cform'), bar = box.querySelector('.med-bar').getBoundingClientRect(), p = f.product.getBoundingClientRect();
      const at = document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2);
      return at === f.product && f.getBoundingClientRect().top >= bar.bottom;
    })).toBe(true);
  });
}
