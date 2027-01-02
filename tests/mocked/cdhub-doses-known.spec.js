const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const COURSE = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const DOSE = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,source,course_id,planned_at,outcome,outcome_reason,corrects_id,end_reason';
const NOW = '2026-12-01T09:30:00Z';
const file = (world, name) => world.files.find((f) => f.name === name && !f.trashed);
const firstDog = (world) => file(world, 'BLD-subject.csv').content.split(/\r?\n/)[1].split(',')[0];
const given = (dog, at) => `dsp-${at.slice(0, 2)},t,${dog},2026-12-01,Pretend tablet,1 tablet,oral,,mcr-1,2026-12-01T${at},given,,,`;
const block = (page, k) => page.locator(`#main [data-k="${k || 'today-med'}"]`);

async function ready(page, guard, doses) {
  await page.clock.setFixedTime(new Date(NOW));
  const dog = firstDog(guard.world);
  put(guard.world, 'BLD-med_course.csv', csv(COURSE, [`mcr-1,t,${dog},Pretend tablet,1 tablet,Oral,08:00|18:00,2026-12-01,3,,,,,,,Staff A,2026-12-01T07:00:00Z`]));
  put(guard.world, 'BLD-dispense.csv', csv(DOSE, doses ? doses(dog) : []));
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    window.seenGiven = [];
    const look = () => document.querySelectorAll('#main .med-slot').forEach((s) => { const at = s.getAttribute('data-at').slice(11); if (!window.seenGiven.includes(at)) window.seenGiven.push(at); });
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  }, SINK);
  const st = { bodies: [], down: false };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (st.down) return route.abort();
    st.bodies.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dsp-new' + st.bodies.length } }) });
  });
  return { dog, st };
}
async function hold(page, world, name) {
  const f = file(world, name), waiting = [];
  let held = true;
  await page.route((u) => u.pathname.endsWith('/files/' + f.id), async (route) => { if (held) { waiting.push(route); return; } return route.fallback(); });
  return async () => { held = false; await Promise.all(waiting.splice(0).map((r) => r.fallback().catch(() => {}))); };
}
const change = (world, name, text) => { const f = file(world, name); f.content = text; f.modifiedTime = '2026-12-01T09:29:00.000Z'; };
const settled = async (page) => {
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !LOAD.copy && !READING);
  await expect.poll(() => page.evaluate(async () => !!(await copyGet()))).toBe(true);
};
const noDrive = async (page, allowedConsole) => {
  allowedConsole.push(/Failed to load resource|net::ERR/);
  await page.route(/^https:\/\/(www|sheets)\.googleapis\.com\//, (route) => route.abort());
};

test('doses arrive late: Today waits, and a dose already given never has a Given button @regression', async ({ page, guard }) => {
  const { dog } = await ready(page, guard, (d) => [given(d, '08:00')]);
  const release = await hold(page, guard.world, 'BLD-dispense.csv');
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today'));
  await expect(block(page)).toContainText('Medicines due today');
  await expect(block(page)).toContainText('Loading');
  await expect(block(page).locator('button')).toHaveCount(0);
  await page.waitForTimeout(3000);
  await expect(block(page).locator('.med-slot')).toHaveCount(0);
  await release();
  await expect(block(page).locator(`.med-slot[data-dog="${dog}"]`)).toHaveCount(1);
  await expect(block(page)).toContainText('Due 18:00');
  await expect(block(page)).not.toContainText('Loading');
  expect(await page.evaluate(() => window.seenGiven)).toEqual(['18:00']);
});

test('doses arrive late: The round waits in the dog room, and a room with no course says nothing @regression', async ({ page, guard }) => {
  const { dog } = await ready(page, guard, (d) => [given(d, '08:00')]);
  const release = await hold(page, guard.world, 'BLD-dispense.csv');
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('round'));
  await expect(block(page, 'round-med')).toHaveCount(1);
  await expect(block(page, 'round-med')).toContainText('Loading');
  await expect(block(page, 'round-med').locator('button')).toHaveCount(0);
  await release();
  await expect(block(page, 'round-med').locator(`.med-slot[data-dog="${dog}"]`)).toHaveCount(1);
  expect(await page.evaluate(() => window.seenGiven)).toEqual(['18:00']);
});

test('doses shown as soon as their own list lands, though another list is still coming @regression', async ({ page, guard }) => {
  await ready(page, guard, (d) => [given(d, '08:00')]);
  const release = await hold(page, guard.world, 'BLD-sale.csv');
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today'));
  await expect(block(page).locator('.med-slot')).toHaveCount(1);
  expect(await page.evaluate(() => LOAD.later)).toBe('wait');
  await release();
});

test('doses refused and no copy: the block says so with Try again, and has no dose buttons @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 403/);
  await ready(page, guard, (d) => [given(d, '08:00')]);
  guard.world.failFor = file(guard.world, 'BLD-dispense.csv').id;
  guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal' };
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today'));
  await expect(block(page)).toContainText('Not loaded');
  await expect(block(page).getByRole('button')).toHaveText(['Try again']);
  await page.evaluate(() => load());
  await page.waitForFunction(() => !READING);
  await expect(block(page)).toContainText('Not loaded');
  expect(await page.evaluate(() => window.seenGiven)).toEqual([]);
  guard.world.failFor = null; guard.world.failWith = null;
  await block(page).getByRole('button', { name: 'Try again' }).click();
  await expect(block(page).locator('.med-slot')).toHaveCount(1);
});

test('another list refused: the doses that were read still show @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/status of 403/);
  await ready(page, guard, (d) => [given(d, '08:00')]);
  guard.world.failFor = file(guard.world, 'BLD-sale.csv').id;
  guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal' };
  await HUBS.cdhub.open(page, guard);
  await expect.poll(() => page.evaluate(() => LOAD.later)).toBe('err');
  await page.evaluate(() => go('today'));
  await expect(block(page).locator('.med-slot')).toHaveCount(1);
});

test('the copy is older than a dose already given: nothing is offered until the fresh list lands @regression', async ({ page, guard }) => {
  const { dog } = await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await page.evaluate(() => { location.hash = '#/today'; });
  await expect(block(page).locator('.med-slot')).toHaveCount(2);
  change(guard.world, 'BLD-dispense.csv', csv(DOSE, [given(dog, '08:00')]));
  const release = await hold(page, guard.world, 'BLD-dispense.csv');
  await page.reload();
  await expect(block(page)).toContainText('Loading');
  await page.waitForFunction(() => LOAD.laterCopy === true);
  await expect(block(page)).toContainText('Loading');
  await expect(block(page).locator('button')).toHaveCount(0);
  await release();
  await expect(block(page).locator('.med-slot')).toHaveCount(1);
  expect(await page.evaluate(() => window.seenGiven)).toEqual(['18:00']);
});

test('the copy and the courses still coming: the same wait on the dog card, with no counts @regression', async ({ page, guard }) => {
  const { dog } = await ready(page, guard, (d) => [given(d, '08:00')]);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  change(guard.world, 'BLD-med_course.csv', file(guard.world, 'BLD-med_course.csv').content + '\n');
  const release = await hold(page, guard.world, 'BLD-med_course.csv');
  await page.goto('cdhub/#/dogs/' + dog);
  await page.reload();
  const card = page.locator(`details.meds[data-dog="${dog}"]`);
  await expect(card.locator('[data-k="med-due"]')).toContainText('Loading');
  await expect(card.locator('[data-k="med-course"]')).toHaveCount(1);
  await expect(card.locator('[data-k="med-progress"],[data-k="med-key"]')).toHaveCount(0);
  await release();
  await expect(card.locator('[data-k="med-progress"]')).toContainText('1 of 6 given');
});

test('no signal with a copy: no dose is offered from the copy, and the block says Not loaded @regression', async ({ page, guard, allowedConsole }) => {
  const { dog } = await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await noDrive(page, allowedConsole);
  await page.goto('cdhub/#/today');
  await page.reload();
  await expect(block(page)).toContainText('Not loaded');
  await expect(block(page).getByRole('button')).toHaveText(['Try again']);
  await page.evaluate(() => go('round'));
  await expect(block(page, 'round-med').first()).toContainText('Not loaded');
  await page.evaluate((d) => go('dogs/' + d), dog);
  const card = page.locator(`details.meds[data-dog="${dog}"]`);
  await expect(card.locator('[data-k="med-due"]')).toContainText('Not loaded');
  await expect(card.locator('[data-k="med-progress"]')).toHaveCount(0);
  await expect(card.locator('form.med-form')).toHaveCount(1);
  expect(await page.evaluate(() => window.seenGiven)).toEqual([]);
});

test('a dose waiting to send on this device counts as given once the list is read, and still counts after it is sent @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/net::ERR_FAILED/);
  const { dog, st } = await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await page.evaluate(() => { location.hash = '#/today'; });
  const slots = block(page).locator(`.med-slot[data-dog="${dog}"]`);
  await expect(slots).toHaveCount(2);
  st.down = true;
  await slots.nth(0).getByRole('button', { name: /^Given:/ }).click();
  await expect(slots.nth(0)).toContainText('Not sent yet');
  await page.reload();
  await expect(block(page)).toContainText('Due 18:00');
  await expect(slots).toHaveCount(1);
  expect(await page.evaluate(() => window.seenGiven)).toEqual(['18:00']);
  st.down = false;
  await page.evaluate(() => hubFlush({ ask: true }));
  await expect.poll(() => st.bodies.filter((b) => b.table === 'dispense').length).toBe(1);
  await expect.poll(() => page.evaluate(() => hubList(HUB_BOX).length)).toBe(0);
  await page.evaluate(() => go('today'));
  await expect(slots).toHaveCount(1);
});

test('a refresh that fails: the doses on screen give way to Not loaded @regression', async ({ page, guard, allowedConsole }) => {
  await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await page.evaluate(() => go('today'));
  await expect(block(page).locator('.med-slot')).toHaveCount(2);
  await noDrive(page, allowedConsole);
  await page.evaluate(() => { HOLD.at = -1e9; return load(); });
  await expect(block(page)).toContainText('Not loaded');
  await expect(block(page).locator('.med-slot')).toHaveCount(0);
});

test('a dose saved while an older list is still coming stays given when that list lands @regression', async ({ page, guard }) => {
  const { dog } = await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  await page.evaluate(() => go('today'));
  const slots = block(page).locator(`.med-slot[data-dog="${dog}"]`);
  const release = await hold(page, guard.world, 'BLD-dispense.csv');
  change(guard.world, 'BLD-dispense.csv', csv(DOSE, []));
  await page.evaluate(() => { load(); });
  await page.waitForFunction(() => LOAD.laterCopy === true);
  await slots.nth(0).getByRole('button', { name: /^Given:/ }).click();
  await expect(slots).toHaveCount(1);
  await release();
  await page.waitForFunction(() => !READING);
  await expect(slots).toHaveCount(1);
});

test('doses read and none given: every dose due today is offered @regression', async ({ page, guard }) => {
  await ready(page, guard);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today'));
  await expect(block(page).locator('.med-slot')).toHaveCount(2);
  await expect(block(page).getByRole('button', { name: /^Given:/ })).toHaveCount(2);
});

test('the list of given doses is not in the folder: no dose is called due @regression', async ({ page, guard }) => {
  await ready(page, guard);
  guard.world.files.splice(guard.world.files.indexOf(file(guard.world, 'BLD-dispense.csv')), 1);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => !READING);
  await page.evaluate(() => go('today'));
  await expect(block(page)).toContainText('Not loaded');
  await expect(block(page).locator('.med-slot')).toHaveCount(0);
});
