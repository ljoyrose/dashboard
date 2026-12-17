// Medicine entry on the dog card (3 Dec 2026, a records review of a dose entered on the hub). The route is saved in lowercase,
// as imported rows are ("oral"), so a filter on the text finds both; the card still shows it capitalised, old rows too. A
// wormer, flea or tick product fills the reason "routine parasite control"; the weight used is offered from the dog's
// latest weighing. Invented dog and rows only; pretend save script; clock fixed at 09:30 UK on 3 Dec 2026.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

async function open(page, guard, { weights = [], doses = [] } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-10-01,Breeding Female,entire']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
  put(guard.world, 'BLD-weight.csv', csv('id,tenant_id,subject_id,performed_on,weight_kg,unit', weights));
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,source', doses));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-new' + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, meds: card.locator('details.meds') };
}

test('a dose added on the dog card saves its route in lowercase, as imported rows do, and the card shows it capitalised @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, { doses: ['dsp-old,t,sub-x1,2026-11-01,Pretend drops,2 ml,Oral,Staff 1,dashboard', 'dsp-imp,t,sub-x1,2026-11-02,Pretend cream,thin,topical,Staff 1,import: pretend.csv'] });
  // old rows hold Oral or topical: both shown capitalised
  await expect(meds.locator('[data-k="dose"][data-id="dsp-old"] .pill', { hasText: /^Oral$/ })).toHaveCount(1);
  await expect(meds.locator('[data-k="dose"][data-id="dsp-imp"] .pill', { hasText: /^Topical$/ })).toHaveCount(1);
  const f = meds.locator('form.med-form');
  await expect(f.locator('select[name=route] option', { hasText: 'Oral' })).toHaveAttribute('value', 'oral');   // the label stays Oral
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=dose]').fill('1 tablet');
  await f.locator('select[name=route]').selectOption({ label: 'Oral' });
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields.route).toBe('oral');
  await expect(meds.locator('[data-k="dose"][data-id="dsp-new1"] .pill', { hasText: /^Oral$/ })).toHaveCount(1);
  // Amend keeps it lowercase too, whatever was typed
  const month = meds.locator('[data-k="med-month"]', { has: page.locator('[data-id="dsp-old"]') });
  if (!(await month.evaluate((d) => d.open))) await month.locator('summary').click();
  const old = meds.locator('[data-k="dose"][data-id="dsp-old"]');
  await old.getByRole('button', { name: 'Amend' }).click();
  const af = old.locator('form.med-change');
  await af.locator('input[name=route]').fill('Oral');
  await af.locator('input[name=why]').fill('dose corrected');
  await af.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ corrects_id: 'dsp-old', route: 'oral' });
});

test('Amend a dose with no reason typed saves, with a blank change_reason (the save script takes it from 1.5.87) @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, { doses: ['dsp-old,t,sub-x1,2026-11-01,Pretend drops,2 ml,oral,Staff 1,dashboard'] });
  const month = meds.locator('[data-k="med-month"]', { has: page.locator('[data-id="dsp-old"]') });
  if (!(await month.evaluate((d) => d.open))) await month.locator('summary').click();
  const old = meds.locator('[data-k="dose"][data-id="dsp-old"]');
  await old.getByRole('button', { name: 'Amend' }).click();
  const af = old.locator('form.med-change');
  await expect(af.locator('input[name=why]')).toHaveValue('');
  await af.locator('input[name=route]').fill('Oral');
  await af.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ corrects_id: 'dsp-old', route: 'oral', change_reason: '' });
});

test('a wormer fills the reason "routine parasite control", and the weight used comes from the latest weighing; both editable @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard, { weights: ['w1,t,sub-x1,2026-10-01,13.9,kg', 'w2,t,sub-x1,2026-11-20,14.6,kg'] });
  const f = meds.locator('form.med-form');
  await expect(f.locator('input[name=kg]')).toHaveValue('14.6');
  await expect(f.locator('input[name=reason]')).toHaveValue('');
  await f.locator('input[name=product]').fill('Drontal Plus');
  await expect(f.locator('input[name=reason]')).toHaveValue('routine parasite control');
  await f.locator('input[name=product]').fill('Pretend antibiotic');   // not parasite control: the fill goes
  await expect(f.locator('input[name=reason]')).toHaveValue('');
  await f.locator('input[name=reason]').fill('ear infection');
  await f.locator('input[name=product]').fill('Milbemax');   // what was typed stays
  await expect(f.locator('input[name=reason]')).toHaveValue('ear infection');
  await f.locator('input[name=reason]').fill('');
  await f.locator('input[name=product]').fill('Panacur');
  await expect(f.locator('input[name=reason]')).toHaveValue('routine parasite control');
  await f.locator('input[name=kg]').fill('14,8');
  await f.locator('input[name=dose]').fill('4.5 ml');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ product: 'Panacur', reason: 'routine parasite control', weight_kg_used: '14.8' });
});

test('no weighing: the weight box is blank, and a blank reason and weight are not sent', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  const f = meds.locator('form.med-form');
  await expect(f.locator('input[name=kg]')).toHaveValue('');
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=dose]').fill('1 tablet');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).not.toHaveProperty('reason');
  expect(st.bodies[0].fields).not.toHaveProperty('weight_kg_used');
  expect(st.bodies[0].fields.route).toBe('');
});
