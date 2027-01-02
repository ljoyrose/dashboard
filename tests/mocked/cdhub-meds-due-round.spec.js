// Course doses where staff work (owner 1 Dec 2026, OVERSEER 13: "a course without due doses showing where staff work is only
// half the feature"). A dose due today shows on Today (every dog on site) and on the Round (in the dog's room), with Given,
// Not given and Given late; Given saves one dispense row on its slot and the page redraws in place.
// Invented dogs and rows only (the job34 world); pretend save script; clock fixed at 09:30 UK on 1 Dec 2026.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';

async function open(page, guard) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  const dog = guard.world.files.find((f) => f.name === 'BLD-subject.csv' && !f.trashed).content.split(/\r?\n/)[1].split(',')[0];
  put(guard.world, 'BLD-med_course.csv', csv(COURSE_HEAD, [`mcr-1,t,${dog},Pretend tablet,1 tablet,Oral,08:00|18:00,2026-12-01,3,,,,,,,Staff A,2026-12-01T07:00:00Z`]));
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,course_id,planned_at,outcome,corrects_id,end_reason', []));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-new' + st.bodies.length } }) });
  });
  return { st, dog };
}

test('Today lists the course doses due for dogs on site; Given saves on its slot and the page redraws in place @regression @live', async ({ page, guard }) => {
  const { st, dog } = await open(page, guard);
  await page.evaluate(() => go('today'));
  const block = page.locator('[data-k="today-med"]');
  await expect(block.locator('b').first()).toHaveText('Medicines due today');
  const slots = block.locator(`.med-slot[data-dog="${dog}"]`);
  await expect(slots).toHaveCount(2);
  await expect(slots.nth(0)).toContainText('Due 08:00');
  await expect(slots.nth(0)).toContainText('Pretend tablet');
  await slots.nth(0).getByRole('button', { name: /^Given:/ }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].table).toBe('dispense');
  expect(st.bodies[0].fields).toMatchObject({ subject_id: dog, course_id: 'mcr-1', planned_at: '2026-12-01T08:00', outcome: 'given' });
  await expect(page.locator('[data-k="today-med"] [data-k="med-saved"]')).toContainText('Given');
  await expect(page.locator(`[data-k="today-med"] .med-slot[data-dog="${dog}"]`)).toHaveCount(1);   // 18:00 left
  await expect(page.locator('h2').first()).toContainText('Today');
});

test('the Round shows due doses in the dog room; Not given saves its reason @regression', async ({ page, guard }) => {
  const { st, dog } = await open(page, guard);
  await page.evaluate(() => go('round'));
  const slot = page.locator(`[data-k="round-med"] .med-slot[data-dog="${dog}"]`);
  await expect(slot).toHaveCount(2);
  const card = page.locator('.card[data-area]').filter({ has: page.locator(`[data-here="${dog}"]`) });
  await expect(card.locator('[data-k="round-med"]')).toHaveCount(1);
  await page.waitForFunction(() => LOAD.later === 'ok');
  await unfold(slot);
  await slot.nth(1).getByRole('button', { name: 'Not given' }).click();
  const f = slot.nth(1).locator('form.med-sform');
  await f.locator('select[name=why]').selectOption('Dog was sick');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ planned_at: '2026-12-01T18:00', outcome: 'not_given', outcome_reason: 'Dog was sick' });
  await expect(page.locator(`[data-k="round-med"] .med-slot[data-dog="${dog}"]`)).toHaveCount(1);
});
