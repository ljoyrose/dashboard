const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const DOSE = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';
const OLD = ['g1,t,sub-x1,2026-11-02,Pretend tablet,1 tablet,oral,Staff A,,,,,,,,'];
const OTHER = 'g2,t,sub-x1,2026-12-01,Pretend wormer,2 tablets,oral,Staff B,,,,,,,,';
const TYPE = 'id,tenant_id,type_key,label,target,every_days,effective_from,active';

async function open(page, guard) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Female,2021-01-01,Breeding Female,entire']));
  put(guard.world, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']));
  put(guard.world, 'BLD-check_type.csv', csv(TYPE, ['ct-1,t,grooming,Grooming,dog,1,2024-01-01,true']));
  put(guard.world, 'BLD-dispense.csv', csv(DOSE, OLD));
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); go('dogs/sub-x1'); }, SINK);
  await expect(meds(page)).toHaveCount(1);
}
const meds = (page) => page.locator('#rows article.dc[data-dog="sub-x1"] details.meds');
const form = (page) => meds(page).locator('form.med-form');
const settled = (page) => page.waitForFunction(() => LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && !LOAD.laterCopy);
const due = (page) => page.evaluate(() => typeof HOLD !== 'undefined' && HOLD.due);
async function readHeld(page, guard, start) {
  let release; const gate = new Promise((ok) => { release = ok; });
  await page.route(/googleapis\.com\/drive/, async (route) => { await gate; await route.fallback(); });
  put(guard.world, 'BLD-dispense.csv', csv(DOSE, OLD.concat(OTHER)));
  await start();
  return async () => { release(); await page.waitForFunction(() => (T['BLD-dispense.csv'] || []).some((r) => r.id === 'g2')); await settled(page); };
}
async function typeDose(page) {
  await meds(page).locator(':scope > summary').click();
  await form(page).locator('[name=product]').fill('Pretend wormer');
  await form(page).locator('[name=dose]').fill('2 tablets');
  await form(page).locator('[name=dose]').blur();
}
const quiet = (page) => page.evaluate(() => { if (typeof HOLD !== 'undefined') { HOLD.at -= HOLD_QUIET; HOLD.busy -= HOLD_QUIET; } });

const STARTS = {
  'the read at opening': async (page) => { await page.reload(); await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.copy); await page.evaluate(() => { if (SHOWN !== 'dogs/sub-x1') go('dogs/sub-x1'); }); },
  'the Refresh button': async (page) => { await page.locator('header.top').getByRole('button', { name: 'Refresh' }).click(); },
  'the return to the tab after a failed read': async (page) => { await page.evaluate(() => { LOAD.stale = 'no signal'; LOAD.failedAt = Date.now() - STALE_RETRY_MS; document.dispatchEvent(new Event('visibilitychange')); }); },
};
for (const [name, start] of Object.entries(STARTS)) {
  test(`a half-filled dose stays when the records land, and a dose given meanwhile shows beside it: ${name} @regression`, async ({ page, guard }) => {
    await open(page, guard);
    const land = await readHeld(page, guard, () => start(page));
    await typeDose(page);
    await expect(meds(page).locator('.med-dose')).toHaveCount(1);
    await land();
    await expect(form(page).locator('[name=product]')).toHaveValue('Pretend wormer');
    await expect(form(page).locator('[name=dose]')).toHaveValue('2 tablets');
    await expect(meds(page).locator('.med-dose[data-id="g2"]')).toBeVisible();
    await expect(meds(page).locator('form.med-form')).toHaveCount(1);
    expect(await due(page)).toBe(true);
    await form(page).locator('[name=product]').fill('');
    await form(page).locator('[name=dose]').fill('');
    await form(page).locator('[name=dose]').blur();
    await page.waitForTimeout(700);
    expect(await due(page)).toBe(true);
    await quiet(page);
    await expect.poll(() => due(page)).toBe(false);
    expect(await page.evaluate(() => SHOWN)).toBe('dogs/sub-x1');
  });
}

test('an open Move list stays when the records land @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-area.csv', csv('id,tenant_id,name,label,kind,capacity,active', ['ar-1,t,Room 1,Room 1,cabin,4,true', 'ar-2,t,Room 2,Room 2,cabin,4,true']));
  await open(page, guard);
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await page.locator('[data-cabin-move]').first().click();
  await expect(page.locator('[data-move-panel]').first()).toBeVisible();
  await land();
  await expect(page.locator('[data-move-panel]').first()).toBeVisible();
  await page.locator('[data-move-cancel]').first().click();
  await quiet(page);
  await expect.poll(() => due(page)).toBe(false);
});

test('leaving the page ends the wait: the held redraw never brings back the page that was left @regression', async ({ page, guard }) => {
  await open(page, guard);
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await typeDose(page);
  await land();
  expect(await due(page)).toBe(true);
  await page.locator('#nav button[data-go="compliance"]').first().click();
  await expect.poll(() => page.evaluate(() => SHOWN.split('/')[0])).toBe('compliance');
  expect(await due(page)).toBe(false);
  await quiet(page);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => SHOWN.split('/')[0])).toBe('compliance');
});

test('an untouched open form does not hold the page, and a form left alone for the limit lets go @regression', async ({ page, guard }) => {
  await open(page, guard);
  let land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await meds(page).locator(':scope > summary').click();
  await quiet(page);
  await land();
  await expect.poll(() => due(page)).toBe(false);
  await page.evaluate(() => go('dogs/sub-x1'));
  await typeDose(page);
  await page.evaluate(() => redrawAfterRead());
  expect(await due(page)).toBe(true);
  await page.evaluate(() => { HOLD.at -= HOLD_MAX; HOLD.busy -= HOLD_QUIET; });
  await expect.poll(() => due(page)).toBe(false);
  await expect(form(page).locator('[name=product]')).toHaveValue('');
});

test('the dose saved from a held form is sent once, stays on the list, and the page is drawn again after it @regression', async ({ page, guard }) => {
  await open(page, guard);
  const sent = [];
  await page.route(SINK, async (route) => { const b = JSON.parse(route.request().postData() || '{}'); if (b.table === 'dispense') sent.push(b); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-new' } }) }); });
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await typeDose(page);
  await land();
  await form(page).locator('[name=product]').fill('Pretend drops');
  await form(page).locator('button[type=submit]').click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(meds(page).locator('.med-dose[data-id="dsp-new"]')).toBeVisible();
  await expect(meds(page).locator('.med-dose[data-id="g2"]')).toBeVisible();
  await expect(form(page).locator('[data-med-msg]')).toContainText('Saved');
  expect(sent).toHaveLength(1);
});

test('a job done by someone else while a form is half filled shows as done on the card, and the form stays @regression', async ({ page, guard }) => {
  await open(page, guard);
  const daily = page.locator('#rows article.dc[data-dog="sub-x1"] [data-k="daily"]');
  await expect(daily).not.toContainText('done today · 1 of 1');
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  put(guard.world, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,area_id,subject_id,outcome,taken_at,note,happened_at,taken_by', ['clg-2,t,ct-1,,sub-x1,ok,2026-12-01T08:00:00Z,,2026-12-01T08:00:00Z,Staff B']));
  await typeDose(page);
  await land();
  await expect(form(page).locator('[name=product]')).toHaveValue('Pretend wormer');
  expect(await page.evaluate(() => T['BLD-check_log.csv'].length)).toBe(1);
  await expect(daily).toContainText('done today · 1 of 1');
});
