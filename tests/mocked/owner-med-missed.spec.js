// A medicine course's "N missed" shows the N doses it counts (date and time), and the dose squares open a key a screen
// reader can reach, on select, not only on hover (owner review 14 Dec 2026: every count must show its items).
// Invented dog and rows only; pretend save script; clock fixed at 09:30 UK.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const DSP_HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';

async function open(page, guard) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
  put(guard.world, 'BLD-med_course.csv', csv(COURSE_HEAD, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-28,7,,,,,,,Staff A,2026-11-28T07:00:00Z']));
  put(guard.world, 'BLD-dispense.csv', csv(DSP_HEAD, [
    'g1,t,sub-x1,2026-11-28,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-28T08:00,given,',
    'g2,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-29T08:00,given,',
    'g3,t,sub-x1,2026-11-30,Pretend tablet,1 tablet,Oral,Staff A,,,,,mcr-1,2026-11-30T08:00,not_given,Dog refused']));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return card.locator('[data-k="med-course"]');
}

test('medicine course: the missed count opens exactly those doses, with their date and time @regression @live', async ({ page, guard }) => {
  const c = await open(page, guard);
  // missed: 28 Nov 18:00, 29 Nov 18:00, 30 Nov 18:00 (nothing recorded); 30 Nov 08:00 was not given, a decision, so it is not
  // missed (the owner, 17 Dec 2026); today's 08:00 is not missed yet
  const missed = c.locator('[data-k="med-missed"]');
  await expect(missed.locator('summary')).toHaveText('3 missed');
  await test.step('live: selecting "N missed" lists exactly N doses, each with its date and time', async () => {
    await missed.locator('summary').click();
    const items = missed.locator('li');
    await expect(items).toHaveCount(3);
    const n = parseInt(await missed.locator('summary').textContent(), 10);
    expect(await items.count()).toBe(n);
    for (const t of await items.allTextContents()) expect(t).toMatch(/\d{1,2} \w{3}( \d{4})? \d{2}:\d{2}/);
  });
  await expect(missed.locator('li')).toHaveText([/28 Nov.* 18:00$/, /29 Nov.* 18:00$/, /30 Nov.* 18:00$/]);
  await expect(missed.locator('summary')).not.toContainText('✓');
});

test('medicine course: the dose squares open a key that says what each colour is, reachable by a screen reader @regression', async ({ page, guard }) => {
  const c = await open(page, guard);
  const key = c.locator('[data-k="med-key"]');
  await expect(key.locator('summary')).toHaveAttribute('aria-label', 'Key to the dose squares');
  await key.locator('summary').click();
  await expect(key).toHaveAttribute('open', '');
  const words = (await key.locator('p span').allTextContents()).map((t) => t.trim());
  expect(words).toEqual(expect.arrayContaining(['given', 'missed', 'not given', 'due', 'to come']));
  const a11y = await key.ariaSnapshot();   // what a screen reader reaches
  expect(a11y).toContain('not given');
});
