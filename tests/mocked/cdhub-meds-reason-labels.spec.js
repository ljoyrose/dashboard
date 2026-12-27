// Medicine reasons: the short label is shown, the saved value never changes. Rows saved with the long reason text
// show the short label; a reason picked now saves the same value as those rows, so anything that counts or filters
// by the saved text keeps one group. Invented dogs and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,note,end_reason,corrects_id,change_reason';
const DOSES = csv(HEAD, [
  'd1,t,sub-x1,2026-11-01,Pretend chew,1,Oral,,,Staff A,,,,',
  'd1-rm,t,sub-x1,2026-11-01,Pretend chew,1,Oral,,,Staff A,,Entered on the wrong dog,d1,',
  'd2,t,sub-x1,2026-11-02,Pretend paste,1,Oral,,,Staff A,,,,',
  'd2-rm,t,sub-x1,2026-11-02,Pretend paste,1,Oral,,,Staff A,,Entered twice,d2,',
  'd3,t,sub-x1,2026-11-20,Pretend drops,1,Oral,,,Staff A,,,,',
]);

async function open(page, guard) {
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-dispense.csv', DOSES);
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

test('medicine reasons: rows saved with the long text show the short label; a reason picked now saves the same value @regression', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  const one = await page.evaluate(() => dogWord(1));
  const removed = meds.locator('[data-k="med-removed"]');
  await removed.locator('summary').click();
  await expect(removed).toContainText('Removed: Wrong ' + one);
  await expect(removed).toContainText('Removed: Twice');
  await expect(removed).not.toContainText('Entered on the wrong');
  await expect(removed).not.toContainText('Entered twice');

  const dose = meds.locator('[data-k="med-month"]').nth(0).locator('.med-dose').first();
  await dose.getByRole('button', { name: 'Remove' }).click();
  const why = dose.locator('form.med-change select[name=why]');
  await expect(why.locator('option[value="Entered on the wrong dog"]')).toHaveText('Wrong ' + one);
  await expect(why.locator('option[value=""]')).toHaveText('No reason given');   // the marker stays as saved
  await why.selectOption({ label: 'Wrong ' + one });
  await dose.locator('form.med-change button[type=submit]').click();
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(1);
  const saved = st.bodies.filter((b) => b.table === 'dispense')[0].fields.end_reason;
  expect(saved).toBe('Entered on the wrong dog');   // same value as the old row: one group, not two
  await expect(dose.locator('[data-k="med-removed-now"]')).toContainText('Wrong ' + one);
  const groups = await page.evaluate(() => {
    const n = {};
    (T['BLD-dispense.csv'] || []).forEach((r) => { const k = String(r.end_reason || '').trim(); if (k) n[k] = (n[k] || 0) + 1; });
    return n;
  });
  expect(groups['Entered on the wrong dog']).toBe(2);
  expect(Object.keys(groups).filter((k) => /wrong/i.test(k))).toEqual(['Entered on the wrong dog']);
});
