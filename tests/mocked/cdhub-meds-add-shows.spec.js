// A dose added on the dog card shows on that card at once, and Export includes it (owner found it live, 2 Dec 2026: the
// card said "Saved" but kept "Nothing given yet" and "No medicines yet", and Export left the dose out until the page was
// opened again). Invented dog and rows only; pretend save script; clock fixed at 09:30 UK on 2 Dec 2026.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2026-10-01,Puppy,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);

async function open(page, guard) {
  await page.clock.setFixedTime(new Date('2026-12-02T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by', []));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-new' + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, meds: card.locator('details.meds') };
}

test('a dose added on the dog card shows on the card at once and is in the export, with the proof offer kept under the form @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  await expect(meds.locator('[data-k="med-sum"]')).toHaveText('Nothing given yet');
  await expect(meds.locator('[data-k="med-empty"]')).toBeVisible();
  const f = meds.locator('form.med-form');
  await f.locator('input[name=on]').fill('2026-11-25');
  await f.locator('input[name=product]').fill('Pretend wormer');
  await f.locator('input[name=dose]').fill('1 ml per kg');
  await f.locator('select[name=route]').selectOption('Oral');
  await f.locator('input[name=note]').fill('first wormer');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0]).toMatchObject({ table: 'dispense', action: 'add', fields: { subject_id: 'sub-x1', given_on: '2026-11-25', product: 'Pretend wormer' } });

  await expect(f.locator('[data-med-msg]')).toContainText('Saved');
  await expect(meds.locator('[data-k="med-sum"]')).toContainText('Last given');
  await expect(meds.locator('[data-k="med-empty"]')).toHaveCount(0);
  const dose = meds.locator('[data-k="dose"][data-id="dsp-new1"]');
  await expect(dose).toBeVisible();
  await expect(dose).toContainText('Pretend wormer');
  await expect(dose.getByRole('button', { name: 'Amend' })).toBeVisible();
  await expect(meds.locator('form.med-form + [data-proof-for="dispense"]')).toHaveCount(1);   // the proof offer stays just under the form
  await expect(meds.locator('form.med-form')).toHaveCount(1);

  const out = await page.evaluate(async () => {
    await BLDLazy.load(['meds-export.js']);
    const sel = BLDMedsExport.select(T, { dogs: ['sub-x1'] });
    return (sel.doses || []).map((x) => x.id);
  });
  expect(out).toContain('dsp-new1');
});
