// A dose given on the dog card counts for the jobs kept in BLD-dispense (3 Dec 2026, records review: a wormer entered on the
// hub left the parasites job late). The parasites job counts a wormer, flea or tick dose; the medicine job every dose. A copy
// of a job record (its note names the clg- id) counts once; a removed dose or one not given does not count. No job record is
// written for a dose. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard, day, TODAY } = require('../support/dog-jobs-world');

// the parasites job done every 14 days (its last job record was 18 days ago: 4 days late), and the given doses
const setUp = (page, doses) => page.evaluate(([ds]) => {
  T['BLD-check_type.csv'].forEach((t) => { if (t.type_key === 'parasites') t.every_days = '14'; });
  T['BLD-dispense.csv'] = ds;
  go('dogs/sub-g1', false);
}, [doses]);
const parasites = (page) => page.evaluate((today) => {
  const s = BLDJobCal.dogIndex(ddayV()).dogs['sub-g1'] || {};
  const p = s.parasites || { lines: {} };
  const job = BLDDue.forTarget(jobsV().types, jobsV().logs, { subject_id: 'sub-g1', dogs: [] }, today, [], { records: jobsV().records }).filter((j) => j.type_key === 'parasites')[0];
  return { today: (p.lines[today] || []).length, last: p.last || '', status: job && job.status, jobLast: job && job.last_done };
}, TODAY);

test('a wormer given on the dog card ticks the parasites job for that dog and day: not late any more @regression @live', async ({ page, guard }) => {
  const c = await openCard(page, HUBS, guard);
  await setUp(page, []);
  const line = c.locator('[data-ddue="parasites"], [data-djob="parasites"]');
  await expect(line).toContainText('Late by 4 days');
  expect((await parasites(page)).status).toBe('late');
  await setUp(page, [{ id: 'dsp-w1', subject_id: 'sub-g1', given_on: TODAY, product: 'Drontal Plus', dose_volume: '1 tablet', route: 'oral', source: 'dashboard' }]);
  await expect(line).not.toContainText('Late');
  const p = await parasites(page);
  expect(p.status).not.toBe('late');
  expect(p.jobLast).toBe(TODAY);
  expect([p.today, p.last]).toEqual([1, TODAY]);
  // a medicine that is not parasite control does not tick it
  await setUp(page, [{ id: 'dsp-m1', subject_id: 'sub-g1', given_on: TODAY, product: 'Pretend antibiotic', dose_volume: '1 tablet' }]);
  expect((await parasites(page)).status).toBe('late');
});

test('a dose copied from a job record counts once', async ({ page, guard }) => {
  const clg = 'clg-20261203-090000-ab12';
  await openCard(page, HUBS, guard, 'sub-g1', { extra: [`${clg},t,ct-par,,sub-g1,Product A,,ok,${TODAY}T09:00:00Z,,${TODAY}T09:00:00Z,Staff A,,,tapped,,,,,,,,`] });
  await setUp(page, [{ id: 'dsp-c1', subject_id: 'sub-g1', given_on: TODAY, product: 'Product A wormer', note: 'from ' + clg }]);
  expect((await parasites(page)).today).toBe(1);   // the job record only, not its copy as well
});

test('a removed dose and one not given do not count for the parasites job', async ({ page, guard }) => {
  await openCard(page, HUBS, guard);
  await setUp(page, [
    { id: 'dsp-r1', subject_id: 'sub-g1', given_on: day(-1), product: 'Panacur', dose_volume: '4 ml' },
    { id: 'dsp-r2', subject_id: 'sub-g1', given_on: day(-1), product: 'Panacur', dose_volume: '4 ml', corrects_id: 'dsp-r1', end_reason: 'Entered twice' },
    { id: 'dsp-n1', subject_id: 'sub-g1', given_on: day(-2), product: 'Milbemax', outcome: 'not_given', outcome_reason: 'refused' }]);
  const p = await parasites(page);
  expect(p.status).toBe('late');
  expect(p.jobLast).toBe(day(-18));
});

test('a parasite treatment marked not needed on the jobs, or its Undo, is never on the dog card as a dose given @regression', async ({ page, guard }) => {
  await openCard(page, HUBS, guard, 'sub-g1', { extra: [
    `clg-nn1,t,ct-par,,sub-g1,Product N,,not_needed,${TODAY}T09:00:00Z,,${TODAY}T09:00:00Z,Staff A,,,tapped,,,,,,,,`,
    `clg-nn2,t,ct-par,,sub-g1,Product U,,not_needed,${day(-1)}T09:00:00Z,,${day(-1)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`,
    `clg-un2,t,ct-par,,sub-g1,Product U,,needed,${day(-1)}T09:00:00Z,,${day(-1)}T09:05:00Z,Staff A,,,tapped,,clg-nn2,,,,,,`] });
  const products = await page.evaluate(() => (CD.dispense['sub-g1'] || []).map((d) => d.product));
  expect(products).not.toContain('Product N');
  expect(products).not.toContain('Product U');
});
