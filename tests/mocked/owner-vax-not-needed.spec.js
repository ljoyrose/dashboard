// Vaccinations: Next dose not needed (the owner 17 Dec 2026: every missed or due item gets Complete and Not needed; Not
// needed never counts as missing; who and when are kept; nothing is deleted). A marker row (event_kind next_dose_not_needed,
// next_due_on_card = the due date it covers) closes that due date; Undo voids the marker. Invented rows only; pretend script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const VH = 'id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,given_on,next_due_on_card,next_due_source,voided_on,source';

async function open(page, guard, rows, answer, on = true) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-vaccination.csv', csv(VH, ['v1,t,sub-a,vaccination,Pretend Vax,PV,DHP,2025-02-03,2026-02-03,Pretend card,,'].concat(rows)));
  await page.addInitScript(([url, on]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.google.saves', '1');
    if (on) window.NN_ON = true;   // the save script takes Not needed (1.5.89)
  }, [SINK, on]);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-a'));
  const box = page.locator('#rows details.vacc');
  await box.locator('xpath=ancestor::details[@data-k="more"]').first().locator('summary').first().click();
  await box.locator('summary').click();
  return { sent, box, label: page.locator('#rows [data-k="vacc"]') };
}
const saved = (b) => ({ ok: true, result: { status: 'saved', id: 'vnn-1', who: 'Owner' } });

test('vaccinations: Next dose not needed closes the late due date, with who and when, and is not counted as a vaccination @regression @live', async ({ page, guard }) => {
  const { sent, box, label } = await open(page, guard, [], saved);
  await expect(label.locator('[data-due]')).toHaveAttribute('data-due', 'late');
  await test.step('live: Next dose not needed is saved and the due date reads Not needed, not late', async () => {
    await box.locator('[data-vax-nn]').click();
    await expect(page.locator('#rows [data-k="vacc"] [data-due]')).toHaveAttribute('data-due', 'not-needed');
  });
  expect(sent.find((b) => b.action === 'vaccination').fields).toMatchObject({ subject_id: 'sub-a', event_kind: 'next_dose_not_needed', next_due_on_card: '2026-02-03' });
  await expect(page.locator('#rows [data-k="vacc"]')).toContainText('1 vaccination');
  await expect(page.locator('#rows details.vacc [data-k="vax-nn"]')).toContainText('Not needed \u00b7 Owner');
});

test('vaccinations: a marker in the records shows Not needed; Undo voids it and the due date is late again @regression', async ({ page, guard }) => {
  const { sent, box, label } = await open(page, guard, ['m1,t,sub-a,next_dose_not_needed,,,,2026-03-01,2026-02-03,,,"App, Staff"'], saved);
  await expect(label.locator('[data-due]')).toHaveAttribute('data-due', 'not-needed');
  await expect(label).toContainText('1 vaccination');
  await box.locator('[data-vax-nn-undo]').click();
  await expect(page.locator('#rows [data-k="vacc"] [data-due]')).toHaveAttribute('data-due', 'late');
  expect(sent.find((b) => b.action === 'vaccination_void').fields).toEqual({ subject_id: 'sub-a', id: 'm1' });
});

test('vaccinations: a marker for an older due date never hides a newer due date @regression', async ({ page, guard }) => {
  const { label } = await open(page, guard, ['m1,t,sub-a,next_dose_not_needed,,,,2025-01-10,2025-02-01,,,"App, Staff"'], saved);
  await expect(label.locator('[data-due]')).toHaveAttribute('data-due', 'late');
  await expect(label).toHaveText(/^1 vaccination /);   // the marker is never counted as a vaccination
});

test('vaccinations: Not needed waiting for approval or refused leaves the card as it was and says so @regression', async ({ page, guard }) => {
  let n = 0;
  const { box } = await open(page, guard, [], () => (n++ ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : { ok: true, result: { status: 'queued', id: 'vnn-q' } }));
  await box.locator('[data-vax-nn]').click();
  await expect(page.locator('#rows details.vacc [data-vax-msg]')).toHaveText('Sent, waiting for approval');
  await expect(page.locator('#rows [data-k="vacc"] [data-due]')).toHaveAttribute('data-due', 'late');
  await box.locator('[data-vax-nn]').click();
  await expect(page.locator('#rows details.vacc [data-vax-msg]')).toHaveText('Not saved: Pretend refusal');
  await expect(page.locator('#rows [data-k="vacc"] [data-due]')).toHaveAttribute('data-due', 'late');
});

test('vaccinations: before the save script takes Not needed the button is not shown', async ({ page, guard }) => {
  const { box } = await open(page, guard, [], saved, false);
  await expect(box.locator('[data-vax-nn]')).toHaveCount(0);
});
