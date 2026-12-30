// Dog card medicines layout (owner 1 Dec 2026, "build it"): lists reach 100+ doses, so the add form is at the top under a
// bar that stays in view, a summary comes first, then the history by month (newest first, only the newest open) with a
// search and a medicine filter. Amend and Remove save NEW rows (corrects_id) through the save script; nothing is deleted.
// Invented dogs and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,note,end_reason,corrects_id,change_reason';

function doses() {
  const rows = [];
  // 40 doses over four months, oldest first as the live sheet is
  for (let m = 8; m <= 11; m++) {
    for (let d = 1; d <= 10; d++) {
      rows.push(`d${m}-${d},t,sub-x1,2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')},${d % 2 ? 'Pretend tablet' : 'Pretend drops'},1 unit,Oral,B-${m}${d},2027-01-31,Staff A,,,,`);
    }
  }
  rows.push('d-old,t,sub-x1,2026-07-01,Pretend wormer,1 tab,Oral,,,Staff A,,,,');
  rows.push('d-fix,t,sub-x1,2026-07-01,Pretend wormer,2 tab,Oral,,,Staff A,,,d-old,wrong dose typed');   // amended
  rows.push('d-gone,t,sub-x1,2026-07-02,Pretend chew,1,Oral,,,Staff A,,,,');
  rows.push('d-rm,t,sub-x1,2026-07-02,Pretend chew,1,Oral,,,Staff A,,Entered twice,d-gone,');           // removed
  rows.push('d-gone2,t,sub-x1,2026-07-03,Pretend paste,1,Oral,,,Staff A,,,,');
  rows.push('d-rm2,t,sub-x1,2026-07-03,Pretend paste,1,Oral,,,Staff A,,No reason given,d-gone2,');     // removed with no reason picked
  return csv(HEAD, rows);
}

async function open(page, guard) {
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-dispense.csv', doses());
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

test('medicines: add form first, months newest first with only the newest open, amended shown once, removed kept apart @regression @live', async ({ page, guard }) => {
  const { meds } = await open(page, guard);
  // the add form sits above the history, under the Add dose bar
  const order = await meds.evaluate((el) => {
    const pos = (s) => { const n = el.querySelector(s); return n ? [...el.querySelectorAll('*')].indexOf(n) : -1; };
    return { bar: pos('.med-bar'), form: pos('form.med-form'), months: pos('.med-months') };
  });
  expect(order.bar).toBeGreaterThanOrEqual(0);
  expect(order.bar).toBeLessThan(order.form);
  expect(order.form).toBeLessThan(order.months);
  const months = meds.locator('[data-k="med-month"]');
  await expect(months).toHaveCount(5);
  await expect(months.nth(0).locator('summary')).toContainText('November 2026');
  await expect(months.nth(0).locator('summary')).toContainText('10 doses');
  await expect(months.nth(0)).toHaveAttribute('open', '');
  await expect(months.nth(1)).not.toHaveAttribute('open', '');
  await expect(months.nth(4).locator('summary')).toContainText('July 2026');
  // the amended dose shows once, as the new row, marked Amended; the removed one is under Removed with its reason
  await months.nth(4).locator('summary').click();
  await expect(months.nth(4).locator('.med-dose')).toHaveCount(1);
  await expect(months.nth(4)).toContainText('2 tab');
  await expect(months.nth(4).locator('[data-k="amended"]')).toHaveText('Amended');
  const removed = meds.locator('[data-k="med-removed"]');
  await removed.locator('summary').click();
  await expect(removed).toContainText('Pretend chew');
  await expect(removed).toContainText('Removed: Entered twice');
});

test('medicines: search and the medicine filter cut the history down and open the months with a match @regression', async ({ page, guard }) => {
  const { meds } = await open(page, guard);
  await meds.locator('[data-med-q]').fill('b-85');
  await expect(meds.locator('.med-dose:visible')).toHaveCount(1);
  await expect(meds.locator('.med-dose:visible')).toContainText('Pretend tablet');
  await meds.locator('[data-med-q]').fill('');
  await meds.locator('[data-med-p]').selectOption('pretend drops');
  await expect(meds.locator('[data-k="med-month"]:visible')).toHaveCount(4);
  await expect(meds.locator('.med-dose:visible')).toHaveCount(20);
  await meds.locator('[data-med-q]').fill('nothing like this');
  await expect(meds.locator('[data-k="med-nomatch"]')).toBeVisible();
});

test('medicines: Amend saves a new row with corrects_id and why; Remove sends end_reason, No reason given when none is picked @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  const first = meds.locator('[data-k="med-month"]').nth(0).locator('.med-dose').first();
  await expect(first).toContainText('10 Nov 2026');
  await first.getByRole('button', { name: 'Amend' }).click();
  const fix = first.locator('form.med-change');
  await fix.locator('input[name=dose]').fill('2 units');
  await fix.locator('input[name=why]').fill('wrong dose typed');
  await fix.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(1);
  const a = st.bodies.find((b) => b.table === 'dispense');
  expect(a.action).toBe('add');
  expect(a.fields.corrects_id).toBe('d11-10');
  expect(a.fields.change_reason).toBe('wrong dose typed');
  expect(a.fields.dose_volume).toBe('2 units');
  expect(a.fields.batch).toBe('B-1110');
  const amended = meds.locator('.med-dose').filter({ hasText: '2 units' });
  await expect(amended.locator('[data-k="amended"]')).toHaveText('Amended');
  await expect(amended.locator('[data-k="med-amended-now"]')).toContainText('Amended');

  const second = meds.locator('[data-k="med-month"]').nth(0).locator('.med-dose').nth(1);
  await second.getByRole('button', { name: 'Remove' }).click();
  const rm = second.locator('form.med-change');
  await rm.locator('button[type=submit]').click();   // no reason picked: sent with the marker (reasons optional)
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(2);
  const r = st.bodies.filter((b) => b.table === 'dispense')[1];
  expect(r.fields.corrects_id).toBe('d11-9');
  expect(r.fields.end_reason).toBe('No reason given');
  await expect(second.locator('[data-k="med-removed-now"]')).toContainText('No reason given');

  const third = meds.locator('[data-k="med-month"]').nth(0).locator('.med-dose').nth(2);
  await third.getByRole('button', { name: 'Remove' }).click();
  await third.locator('form.med-change select[name=why]').selectOption('Entered twice');
  await third.locator('form.med-change button[type=submit]').click();
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(3);
  expect(st.bodies.filter((b) => b.table === 'dispense')[2].fields.end_reason).toBe('Entered twice');
});

test('medicines: the Add dose bar stays in view while scrolling a long history, and moves to the add form @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const { meds } = await open(page, guard);
  for (let i = 1; i < 4; i++) await meds.locator('[data-k="med-month"]').nth(i).locator('summary').click();
  await meds.locator('[data-k="med-month"]').nth(3).scrollIntoViewIfNeeded();
  const bar = meds.locator('.med-bar');
  await expect(bar).toBeInViewport();
  await bar.getByRole('button', { name: '+ Add dose' }).click();
  await expect(meds.locator('form.med-form input[name=product]')).toBeFocused();
  await expect(meds.locator('form.med-form')).toBeInViewport();
});

test('a Remove saved with no reason picked takes the dose off the card and lists it under Removed @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  const dose = meds.locator('[data-k="med-month"]').nth(0).locator('.med-dose').first();
  await expect(dose).toContainText('10 Nov 2026');
  await dose.getByRole('button', { name: 'Remove' }).click();
  await dose.locator('form.med-change button[type=submit]').click();   // nothing picked
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(1);
  await expect(meds.locator('[data-k="med-removed-now"]')).toBeVisible();
  // drawn again from the hub's copy: the marker keeps the Remove row a Remove
  await page.evaluate(() => { build(); go('dogs/sub-x1', false); });
  const card = page.locator('#rows article.dc details.meds');
  if (!(await card.getAttribute('open'))) await card.locator('> summary').click();
  await expect(card.locator('[data-k="med-month"]').nth(0).locator('.med-dose').first()).not.toContainText('10 Nov 2026');
  const removed = card.locator('[data-k="med-removed"]');
  await removed.locator('summary').click();
  await expect(removed).toContainText('Removed: No reason given');
  // a row saved by an older page with the marker reads the same
  await expect(removed).toContainText('Pretend paste');
});
