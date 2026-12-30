const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const DOSE = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';
const OLD = ['g1,t,sub-x1,2026-11-02,Pretend tablet,1 tablet,oral,Staff A,,,,,,,,'];
const OTHER = 'g2,t,sub-x1,2026-12-01,Pretend wormer,2 tablets,oral,Staff B,,,,,,,,';
const TYPE = 'id,tenant_id,type_key,label,target,every_days,effective_from,active';

async function open(page, guard, at = '2026-12-01T09:30:00Z') {
  await page.clock.setFixedTime(new Date(at));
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
const settled = (page) => page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && !LOAD.copy && LOAD.later === 'ok' && !LOAD.laterCopy);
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

test('typing is never dropped by a time limit; a form open but unchanged lets go after it @regression', async ({ page, guard }) => {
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
  const wait = () => page.evaluate(() => { HOLD.at -= HOLD_MAX; HOLD.busy -= HOLD_QUIET; });
  await wait();
  await page.waitForTimeout(1200);
  expect(await due(page)).toBe(true);
  await expect(form(page).locator('[name=product]')).toHaveValue('Pretend wormer');
  await form(page).locator('[name=product]').fill('');
  await form(page).locator('[name=dose]').fill('');
  await page.waitForTimeout(1200);
  expect(await due(page)).toBe(true);
  await wait();
  await expect.poll(() => due(page)).toBe(false);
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

const COURSE = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const LINK = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date';
const opened = (page, act) => meds(page).locator(`[data-med-act="${act}"]`).first().click();
const LISTED = {
  'start a course': ['form.med-cform [name=product]', (page) => opened(page, 'course')],
  'amend a course': ['form.med-cform [name=dose]', (page) => opened(page, 'camend')],
  'stop a course': ['form.med-stop select', (page) => opened(page, 'cstop')],
  'a dose not given': ['form.med-sform select', (page) => meds(page).locator('[data-med-slot="not_given"]').first().click()],
  'a prescription': ['form.med-rxform [name=vet]', (page) => opened(page, 'rx')],
  'a batch received': ['form.med-batchform [name=product]', (page) => opened(page, 'batch')],
  'amend a dose': ['form.med-change [name=why]', (page) => opened(page, 'amend')],
  'remove a dose': ['form.med-change select', (page) => opened(page, 'remove')],
  'a new weight': ['[data-weigh-form] [name=kg]', async () => {}],
  'a new vaccination': ['[data-vax-form] [name=product]', async () => {}],
};
for (const [name, [field, start]] of Object.entries(LISTED)) {
  test(`each listed form keeps what was typed when the records land: ${name} @regression`, async ({ page, guard }) => {
    put(guard.world, 'BLD-med_course.csv', csv(COURSE, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-30,7,,,,,,,Staff A,2026-11-30T07:00:00Z']));
    await open(page, guard);
    const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
    await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
    await start(page);
    const box = page.locator(`#rows article.dc[data-dog="sub-x1"] ${field}`).first();
    let want;
    if (await box.evaluate((x) => x.tagName === 'SELECT')) { await box.selectOption({ index: 1 }); want = await box.inputValue(); } else { want = name === 'a new weight' ? '12.4' : 'Pretend'; await box.fill(want); }
    await box.blur();
    await land();
    await expect(box).toHaveValue(want);
    await expect(meds(page).locator('.med-dose[data-id="g2"]')).toHaveCount(1);
    expect(await due(page)).toBe(true);
    if (/course$/.test(name) && name !== 'stop a course') await expect(meds(page).locator('.med-bar [data-med-act="course"]')).toHaveAttribute('aria-expanded', 'true');
  });
}

async function sends(page) {
  const sent = [];
  await page.route(SINK + '?status=1', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: '1.0.0', switches: [], tables: [] }) }));
  await page.route(SINK, async (route) => { const b = JSON.parse(route.request().postData() || '{}'); sent.push(b); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'n' + sent.length } }) }); });
  return sent;
}

for (const beside of [false, true]) {
  test(`play groups are never held${beside ? ', nor kept old beside a half-filled dose' : ''}: a member added by someone else is not ended by my ticks @regression`, async ({ page, guard }) => {
    put(guard.world, 'BLD-group.csv', csv('id,tenant_id,name,kind,sort', ['pg1,t,Group 1,play,1']));
    put(guard.world, 'BLD-links.csv', csv(LINK, []));
    await open(page, guard);
    const sent = await sends(page);
    await page.evaluate(() => { PG.open = 'pg1'; go('dogs'); });
    const set = page.locator('[data-pg-set="pg1"]');
    await expect(set).toBeVisible();
    const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
    put(guard.world, 'BLD-links.csv', csv(LINK, ['l2,t,subject,sub-x2,member_of,group,pg1,2026-12-01,']));
    if (beside) await typeDose(page);
    await set.locator('input[value="sub-x1"]').check();
    await set.locator('input[value="sub-x1"]').blur();
    await land();
    expect(await due(page)).toBe(beside);
    if (beside) await expect(form(page).locator('[name=product]')).toHaveValue('Pretend wormer');
    await expect(set.locator('input[value="sub-x2"]')).toBeChecked();
    await set.locator('input[value="sub-x1"]').check();
    await set.locator('[data-pg-save]').click();
    await expect.poll(() => sent.filter((b) => /link_/.test(b.action)).length).toBeGreaterThan(0);
    await page.waitForTimeout(400);
    expect(sent.filter((b) => b.action === 'link_end')).toHaveLength(0);
  });

  test(`a dog's details are never held${beside ? ', nor kept old beside a half-filled dose' : ''}: a name changed by someone else is not sent back @regression`, async ({ page, guard }) => {
    await open(page, guard);
    const sent = await sends(page);
    const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
    put(guard.world, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog New,Female,2021-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Female,2021-01-01,Breeding Female,entire']));
    const card = page.locator('#rows article.dc[data-dog="sub-x1"]'), edit = card.locator('[data-dedit-form]');
    if (beside) await typeDose(page);
    await card.locator('[data-dog-edit]').click();
    await edit.locator('[name=dob]').fill('2021-02-02');
    await edit.locator('[name=dob]').blur();
    await land();
    expect(await due(page)).toBe(beside);
    if (!beside) await card.locator('[data-dog-edit]').click();
    await expect(edit.locator('[name=name]')).toHaveValue('Dog New');
    await edit.locator('[name=dob]').fill('2021-02-02');
    await edit.locator('button[type=submit]').click();
    await expect.poll(() => sent.filter((b) => b.action === 'dog_details').length).toBe(1);
    expect(JSON.stringify(sent)).not.toContain('Dog A');
  });
}

test('while part of the page waits, the read mark shows the age of what is drawn, not a fresh tick @regression', async ({ page, guard }) => {
  await open(page, guard);
  const pill = page.locator('#livepill');
  await expect(pill).toContainText('\u2713');
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await typeDose(page);
  await page.clock.setFixedTime(new Date('2026-12-01T09:42:00Z'));
  await land();
  await expect(pill).toHaveText('updated 12 min ago');
  await expect(meds(page).locator('summary [data-k="meds"]').first()).toContainText('2 medications');
  await page.evaluate(() => go(SHOWN, false));
  await expect(pill).toContainText('\u2713');
});

test('a word standing in the medicine search still filters after the records land @regression', async ({ page, guard }) => {
  await open(page, guard);
  const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
  await typeDose(page);
  await meds(page).locator('[data-med-q]').fill('tablet');
  await meds(page).locator('[data-med-q]').blur();
  await land();
  await expect(meds(page).locator('[data-med-q]')).toHaveValue('tablet');
  await expect(meds(page).locator('.med-dose[data-id="g1"]')).toBeVisible();
  await expect(meds(page).locator('.med-dose[data-id="g2"]')).toBeHidden();
});

async function googleHeld(page) {
  let release; const gate = new Promise((ok) => { release = ok; });
  await page.route('https://accounts.google.com/gsi/client', async (route) => { await gate; await route.fallback(); });
  await page.reload({ waitUntil: 'commit' });
  return release;
}
async function doseAndMove(page) {
  await settled(page);
  await page.evaluate(() => { if (SHOWN !== 'dogs/sub-x1') go('dogs/sub-x1'); });
  await typeDose(page);
  await page.locator('[data-cabin-move]').first().click();
  await expect(page.locator('[data-move-panel]').first()).toBeVisible();
}
async function bothStay(page) {
  await expect(form(page).locator('[name=product]')).toHaveValue('Pretend wormer');
  await expect(page.locator('[data-move-panel]').first()).toBeVisible();
}
const ROOMS = csv('id,tenant_id,name,label,kind,capacity,active', ['ar-1,t,Room 1,Room 1,cabin,4,true', 'ar-2,t,Room 2,Room 2,cabin,4,true']);

test('Google\'s sign-in file arriving late does not draw the page again over a half-filled dose or an open Move list @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-area.csv', ROOMS);
  await open(page, guard);
  const release = await googleHeld(page);
  await doseAndMove(page);
  expect(await page.evaluate(() => auth.ready())).toBe(false);
  release();
  await expect.poll(() => page.evaluate(() => auth.ready())).toBe(true);
  await page.waitForTimeout(300);
  await bothStay(page);
});

test('Google\'s sign-in file never arriving does not draw the page again after 10 seconds @regression', async ({ page, guard }) => {
  test.setTimeout(60_000);
  put(guard.world, 'BLD-area.csv', ROOMS);
  await open(page, guard);
  const release = await googleHeld(page);
  await doseAndMove(page);
  await page.waitForTimeout(12_500);
  await bothStay(page);
  expect(await page.evaluate(() => LOAD.err)).toBeFalsy();
  release();
});

test('a sign-in window closed while the records are on screen keeps a half-filled dose and an open Move list @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-area.csv', ROOMS);
  await open(page, guard);
  await doseAndMove(page);
  await page.evaluate(() => onCdError({ type: 'popup_closed' }));
  await page.waitForTimeout(300);
  await bothStay(page);
});

test('signed out, the Sign in button is ready as soon as Google\'s file arrives @regression', async ({ page, guard }) => {
  let release; const gate = new Promise((ok) => { release = ok; });
  await page.route('https://accounts.google.com/gsi/client', async (route) => { await gate; await route.fallback(); });
  await page.goto('cdhub/', { waitUntil: 'commit' });
  await expect(page.locator('#signinbtn')).toBeDisabled();
  release();
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await expect(page.locator('#signinbtn')).toHaveText('Sign in with Google');
});

test('a form not on the list is kept only while the cursor is in it: left before the next records land, it is drawn again @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('admin'));
  const box = page.locator('#navMenu input[type=checkbox]').first();
  await expect(box).toHaveCount(1);
  const was = await box.isChecked();
  const touch = () => box.evaluate((b) => { for (let d = b.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; b.focus(); b.click(); });
  await touch();
  await page.evaluate(() => redrawAfterRead());
  expect(await box.isChecked()).toBe(!was);
  await box.evaluate((b) => b.blur());
  await page.evaluate(() => redrawAfterRead());
  expect(await box.isChecked()).toBe(was);
  expect(await due(page)).toBe(false);
});

const REFUSED = {
  'amend a dose': { file: 'BLD-dispense.csv', theirs: [DOSE, OLD.concat('g3,t,sub-x1,2026-11-02,Pretend tablet,2 tablets,oral,Staff B,,,g1,by Staff B,,,,')], act: 'amend', form: 'form.med-change', box: '[name=why]', table: 'dispense', of: 'g1', says: 'That dose has already been amended or removed. Change the newer one.' },
  'remove a dose': { file: 'BLD-dispense.csv', theirs: [DOSE, OLD.concat('g3,t,sub-x1,2026-11-02,Pretend tablet,1 tablet,oral,Staff B,,Entered in error,g1,,,,,')], act: 'remove', form: 'form.med-change', box: 'select', table: 'dispense', of: 'g1', says: 'That dose has already been amended or removed. Change the newer one.' },
  'stop a course': { file: 'BLD-med_course.csv', theirs: [COURSE, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-30,7,,,,,,,Staff A,2026-11-30T07:00:00Z', 'mcr-2,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-30,7,2026-12-01,,,mcr-1,,Vet stopped it,Staff B,2026-12-01T08:00:00Z']], act: 'cstop', form: 'form.med-stop', box: 'select', table: 'med_course', of: 'mcr-1', says: 'That course has already been changed. Change the newer one.' },
};
for (const [name, w] of Object.entries(REFUSED)) {
  test(`a change saved from a held form after someone else changed the same row names the old row, is refused, and says so: ${name} @regression`, async ({ page, guard }) => {
    put(guard.world, 'BLD-med_course.csv', csv(COURSE, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-30,7,,,,,,,Staff A,2026-11-30T07:00:00Z']));
    await open(page, guard);
    const sent = [];
    await page.route(SINK, async (route) => { const b = JSON.parse(route.request().postData() || '{}'); if (b.table === w.table) sent.push(b.fields); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: w.says, fields: { corrects_id: w.says } }) }); });
    const land = await readHeld(page, guard, () => STARTS['the Refresh button'](page));
    if (w.file === 'BLD-dispense.csv') put(guard.world, w.file, csv(w.theirs[0], w.theirs[1].concat(OTHER))); else put(guard.world, w.file, csv(...w.theirs));
    await meds(page).locator(':scope > summary').click();
    await opened(page, w.act);
    const f = meds(page).locator(w.form), box = f.locator(w.box).first();
    if (await box.evaluate((x) => x.tagName === 'SELECT')) await box.selectOption({ index: 1 }); else await box.fill('Pretend reason');
    await box.blur();
    await land();
    const rows = await page.evaluate((n) => T[n].length, w.file);
    await f.locator('button[type=submit]').click();
    await expect(f).toContainText(w.says);
    expect(sent).toHaveLength(1);
    expect(sent[0].corrects_id).toBe(w.of);
    expect(await page.evaluate((n) => T[n].length, w.file)).toBe(rows);
  });
}

test('the hub opens when Google\'s sign-in file is there before the page\'s own script, signed out and signed in @regression', async ({ page, guard }) => {
  await page.addInitScript(require('../support/gis-stub'));
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  expect(await page.evaluate(() => typeof HOLD_FORMS + typeof HOLD_OPENS)).toBe('stringobject');
  await open(page, guard);
  await page.reload();
  await settled(page);
  await expect(meds(page)).toHaveCount(1);
});

const YESTERDAY = 'g9,t,sub-x1,2026-12-01,Pretend tablet,1 tablet,oral,Staff A,,,,,,,,';
async function pastMidnight(page) {
  await page.clock.setFixedTime(new Date('2026-12-02T00:05:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}
const dayBox = (page, form) => page.locator(`#rows article.dc[data-dog="sub-x1"] ${form} input[type=date]`).first();

test('after midnight an open form nobody has typed in shows today, and a typed one keeps its date but lets today be picked @regression', async ({ page, guard }) => {
  await open(page, guard, '2026-12-01T23:50:00Z');
  await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
  await opened(page, 'batch');
  await meds(page).locator('form.med-batchform [name=product]').fill('Pretend drops');
  await pastMidnight(page);
  for (const f of ['form.med-form', '[data-weigh-form]', '[data-vax-form]']) await expect(dayBox(page, f)).toHaveValue('2026-12-02');
  const batch = meds(page).locator('form.med-batchform [name=received]');
  await expect(batch).toHaveValue('2026-12-01');
  await expect(batch).toHaveAttribute('max', '2026-12-02');
  expect(await page.evaluate(() => holdParts().length)).toBe(1);
});

test('after midnight a dose someone is typing keeps the day it was started @regression', async ({ page, guard }) => {
  await open(page, guard, '2026-12-01T23:50:00Z');
  await typeDose(page);
  await pastMidnight(page);
  await expect(form(page).locator('[name=on]')).toHaveValue('2026-12-01');
  await expect(form(page).locator('[name=on]')).toHaveAttribute('max', '2026-12-02');
});

test('after midnight the amend form of a dose or a weight dated yesterday still says yesterday @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-weight.csv', csv('id,tenant_id,subject_id,performed_on,weight_kg,unit,body_condition_score', ['w1,t,sub-x1,2026-12-01,12.4,kg,']));
  await open(page, guard, '2026-12-01T23:50:00Z');
  await page.evaluate((r) => { const k = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by'.split(','), v = r.split(','), o = {}; k.forEach((x, i) => { o[x] = v[i]; }); T['BLD-dispense.csv'].push(o); showTables(); go(SHOWN, false); }, YESTERDAY);
  await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
  await meds(page).locator('.med-dose[data-id="g9"] [data-med-act="amend"]').click();
  await page.locator('#rows article.dc[data-dog="sub-x1"] [data-weigh-edit]').first().evaluate((b) => b.click());
  await pastMidnight(page);
  await expect(meds(page).locator('form.med-change [name=on]')).toHaveValue('2026-12-01');
  await expect(dayBox(page, '[data-weigh-form]')).toHaveValue('2026-12-01');
  await expect(form(page).locator('[name=on]')).toHaveValue('2026-12-02');
});

test('after midnight an untouched Start a course moves its plan with its start, and an untouched prescription moves Valid until @regression', async ({ page, guard }) => {
  await open(page, guard, '2026-12-01T23:50:00Z');
  await meds(page).locator(':scope > summary').click();
  await opened(page, 'course');
  const plan = meds(page).locator('form.med-cform [data-k="med-plan-words"]');
  await expect(meds(page).locator('form.med-cform')).toBeVisible();
  const before = await plan.textContent();
  await opened(page, 'rx');
  const rx = meds(page).locator('form.med-rxform');
  await expect(rx.locator('[name=until]')).toHaveValue('2027-06-01');
  await pastMidnight(page);
  await expect(meds(page).locator('form.med-cform [name=start]')).toHaveValue('2026-12-02');
  await expect(rx.locator('[name=issued]')).toHaveValue('2026-12-02');
  await expect(rx.locator('[name=until]')).toHaveValue('2027-06-02');
  const after = await plan.textContent();
  expect(after).not.toBe(before);
  await meds(page).locator('form.med-cform [name=start]').evaluate((x) => x.dispatchEvent(new Event('change', { bubbles: true })));
  await expect(plan).toHaveText(after);
});

test('after midnight Amend course for a course that started yesterday still says yesterday @regression', async ({ page, guard }) => {
  put(guard.world, 'BLD-med_course.csv', csv(COURSE, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-12-01,7,,,,,,,Staff A,2026-12-01T07:00:00Z']));
  await open(page, guard, '2026-12-01T23:50:00Z');
  await meds(page).locator(':scope > summary').click();
  await opened(page, 'camend');
  await expect(meds(page).locator('form.med-cform [name=start]')).toHaveValue('2026-12-01');
  await pastMidnight(page);
  await expect(meds(page).locator('form.med-cform [name=start]')).toHaveValue('2026-12-01');
  await expect(form(page).locator('[name=on]')).toHaveValue('2026-12-02');
});

test('after midnight a date changed and set back by hand stays, in every form with a date @regression', async ({ page, guard }) => {
  await open(page, guard, '2026-12-01T23:50:00Z');
  await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
  for (const k of ['course', 'rx', 'batch']) await opened(page, k);
  const boxes = { 'form.med-form': 'on', 'form.med-cform': 'start', 'form.med-rxform': 'issued', 'form.med-batchform': 'received' };
  const all = Object.entries(boxes).map(([f, n]) => meds(page).locator(`${f} [name=${n}]`)).concat([dayBox(page, '[data-weigh-form]'), dayBox(page, '[data-vax-form]')]);
  for (const b of all) { await b.fill('2026-11-30'); await b.fill('2026-12-01'); }
  await pastMidnight(page);
  for (const b of all) { await expect(b).toHaveValue('2026-12-01'); expect(['', '2026-12-02']).toContain(await b.evaluate((x) => x.max)); }
});

test('after midnight a form with a half-typed number the browser cannot read keeps its date @regression', async ({ page, guard }) => {
  await open(page, guard, '2026-12-01T23:50:00Z');
  await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
  const kg = page.locator('#rows article.dc[data-dog="sub-x1"] [data-weigh-form] input[type=number]').first();
  await kg.click();
  await page.keyboard.type('12e');
  expect(await kg.evaluate((x) => [x.value, x.validity.badInput])).toEqual(['', true]);
  await kg.blur();
  await pastMidnight(page);
  await expect(dayBox(page, '[data-weigh-form]')).toHaveValue('2026-12-01');
  await expect(form(page).locator('[name=on]')).toHaveValue('2026-12-02');
});

test('a half-typed number the browser cannot read stays when the records land @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => document.querySelectorAll('#rows article.dc details').forEach((d) => { d.open = true; }));
  const kg = page.locator('#rows article.dc[data-dog="sub-x1"] [data-weigh-form] input[type=number]').first();
  await kg.click();
  await page.keyboard.type('12e');
  await kg.blur();
  expect(await page.evaluate(() => holdTyped().length)).toBe(1);
  await page.evaluate(() => load());
  await settled(page);
  expect(await kg.evaluate((x) => x.validity.badInput)).toBe(true);
});
