// Diet per dog (feeding PR 1, owner approved 3 Dec 2026). Set from the dog card's Amend: food (remembered list or new),
// grams a meal, meals a day (from the owner's feeding-by-age rule), notes. The card shows one line "Food: X · Ng × M".
// A change is a new row from its date; Remove is a new row with a reason; nothing is overwritten. The grams hint comes
// from the owner's feed.g_per_kg.* rule rows and shows only when the dog has a weight. Invented dogs and rows only;
// pretend save script; clock fixed.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const DIET_HEAD = 'id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at';
const WEIGHT = csv('id,subject_id,performed_on,weight_kg,unit,body_condition_score,bcs_scale,source', ['w1,sub-x1,2026-11-20,10,kg,,,Pretend source']);
const RULES = csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
  'r1,t,feed.g_per_kg.1-5,18-25,2026-01-01,Pretend rule,,,', 'r2,t,feed.g_per_kg.5-10,15-18,2026-01-01,Pretend rule,,,',
  'r3,t,feed.g_per_kg.10-25,12-15,2026-01-01,Pretend rule,,,', 'r4,t,feed.g_per_kg.25-45,10-12,2026-01-01,Pretend rule,,,',
  'r5,t,job.times_per_day.feeding.by_age,0-365:3|366-:2,2026-01-01,Pretend rule,,,']);

async function open(page, guard, diets, opts) {
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, diets || []));
  put(guard.world, 'BLD-breeding_rule.csv', RULES);
  if (!(opts && opts.noWeight)) put(guard.world, 'BLD-weight.csv', WEIGHT);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [], asked: 0 };
  // the save script's status (?status=1): TABLE_ON_diet on unless the test says off
  await page.route((u) => u.href.startsWith(SINK) && u.searchParams.get('status') === '1', async (route) => {
    st.asked++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'pretend', switches: [{ name: 'TABLE_ON_diet', on: !(opts && opts.dietOff) }] }) });
  });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'dit-new' + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  return { st, card };
}
async function amend(card) {
  await card.locator('[data-dog-edit]').click();
  const f = card.locator('form.diet-form');
  await expect(f).toBeVisible();
  return f;
}

const KIBBLE = ['d1,t,sub-x1,Pretend kibble,120,2,no chicken,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z'];

test('the card shows one diet line; Amend shows the diet with its history and the grams hint @live', async ({ page, guard }) => {
  const { card } = await open(page, guard, KIBBLE.concat(['d0,t,sub-x1,Old food,100,2,,2026-10-01,,,,Staff A,2026-10-01T08:00:00Z']));
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  const f = await amend(card);
  await expect(f.locator('input[name=food]')).toHaveValue('Pretend kibble');
  await expect(f.locator('input[name=grams]')).toHaveValue('120');
  await expect(f.locator('input[name=meals]')).toHaveValue('2');
  await expect(f.locator('input[name=note]')).toHaveValue('no chicken');
  await expect(f.locator('[data-k="diet-hint"]')).toContainText('Suggested 60–75g a meal (120–150g a day');   // 10 kg in the 10-25 band
  await expect(f.locator('datalist#diet-foods option')).toHaveCount(2);
  await f.locator('[data-k="diet-hist"] summary').click();
  await expect(f.locator('[data-k="diet-row"]')).toHaveCount(2);
});

test('Save diet sends one new row from its date and the card line changes; nothing is overwritten @live', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, KIBBLE);
  const f = await amend(card);
  await f.locator('input[name=grams]').fill('130');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  const b = st.bodies[0];
  expect(b.table).toBe('diet');
  expect(b.action).toBe('add');
  expect(b.fields).toEqual({ subject_id: 'sub-x1', food: 'Pretend kibble', grams: '130', meals: '2', note: 'no chicken', effective_from: '2026-12-03' });
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 130g × 2');
  await expect(card.locator('form.diet-form [data-diet-msg]')).toContainText('Diet saved');
  await expect(card.locator('form.diet-form [data-k="diet-hist"] summary')).toContainText('2');
});

test('a dog with no diet: meals a day starts from the feeding-by-age rule; no food is refused before sending', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, []);
  await expect(card.locator('[data-k="diet"]')).toHaveCount(0);
  const f = await amend(card);
  await expect(f.locator('input[name=meals]')).toHaveValue('2');   // an adult: 366 days and up is 2 meals
  await expect(f.locator('[data-diet-remove]')).toHaveCount(0);
  await f.locator('input[name=grams]').fill('100');
  await f.locator('button[type=submit]').click();
  await expect(f.locator('[data-diet-msg]')).toContainText('say which food');
  expect(st.bodies.length).toBe(0);
  await f.locator('input[name=food]').fill('Pretend wet food');
  await f.locator('input[name=meals]').fill('3');
  await expect(f.locator('[data-k="diet-hint"]')).toContainText('Suggested 40–50g a meal');
  await f.locator('button[type=submit]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toMatchObject({ food: 'Pretend wet food', grams: '100', meals: '3' });
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend wet food · 100g × 3');
});

test('no weight: no grams hint', async ({ page, guard }) => {
  const { card } = await open(page, guard, KIBBLE, { noWeight: true });
  const f = await amend(card);
  await expect(f.locator('[data-k="diet-hint"]')).toHaveText('');
});

test('Remove diet sends a new row with a reason; the line goes and the history keeps both @live', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, KIBBLE);
  const f = await amend(card);
  page.once('dialog', (d) => d.accept());
  await f.locator('[data-diet-remove]').click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].fields).toEqual({ subject_id: 'sub-x1', effective_from: '2026-12-03', end_reason: 'Removed' });
  await expect(card.locator('[data-k="diet"]')).toHaveCount(0);
  const f2 = card.locator('form.diet-form');
  await expect(f2.locator('[data-diet-msg]')).toContainText('Diet removed');
  await f2.locator('[data-k="diet-hist"] summary').click();
  await expect(f2.locator('[data-k="diet-row"]').first()).toContainText('Removed');
  await expect(f2.locator('[data-k="diet-row"]')).toHaveCount(2);
});

// Speed (OV13, 4 Dec 2026: nothing may slow the app). The diet code (diet-card.js, staff/lib/diet.js) and BLD-diet.csv
// are not on the start path: the hub opens without them, and the first dog card fetches them once. Until they land the
// card says "Food: loading…", never a blank; a failed load says so with Try again, never a dead end.
function watch(page) {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  return urls;
}
const isCode = (u) => /\/cdhub\/(staff\/lib\/diet|diet-card)\.js$/.test(new URL(u).pathname);
const readsFile = (urls, id) => urls.filter((u) => u.indexOf('/files/' + encodeURIComponent(id)) >= 0 && !/\/permissions/.test(u));

test('the hub start loads neither the diet code nor BLD-diet.csv; opening a dog card loads both once @regression', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, KIBBLE));
  put(guard.world, 'BLD-breeding_rule.csv', RULES);
  const urls = watch(page);
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('networkidle');
  const id = await page.evaluate(() => window._driveIds['BLD-diet.csv']);
  expect(id, 'the diet file is in the folder').toBeTruthy();
  expect(urls.filter(isCode), 'no diet code on first open').toEqual([]);
  expect(readsFile(urls, id), 'BLD-diet.csv not read on first open').toEqual([]);
  expect(await page.evaluate(() => typeof window.BLDDiet + typeof window.CDDiet + String(DIET.rows))).toBe('undefinedundefinednull');
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  expect(urls.filter(isCode).map((u) => new URL(u).pathname.split('/').pop()).sort()).toEqual(['diet-card.js', 'diet.js']);
  expect(readsFile(urls, id).length, 'BLD-diet.csv read once').toBe(1);
  await page.evaluate(() => go('map'));
  await page.evaluate(() => go('dogs/sub-x1'));
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  expect(urls.filter(isCode)).toHaveLength(2);
  expect(readsFile(urls, id)).toHaveLength(1);
});

test('while the diet code loads the card says Food: loading, and a failed load says so and Try again brings the line @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource: net::ERR_FAILED/);   // the refused diet-card.js: that is the point of this test
  let hold, fail = true;
  const held = new Promise((r) => { hold = r; });
  await page.route(/\/cdhub\/diet-card\.js(\?|$)/, async (route) => {
    if (fail) { fail = false; await held; return route.abort(); }
    return route.continue();
  });
  const { card } = await open(page, guard, KIBBLE);
  await expect(card.locator('[data-diet-wait]')).toHaveText('Food: loading…');
  hold();
  const wait = card.locator('[data-diet-wait]');
  await expect(wait).toContainText('Food could not load.');
  const again = wait.getByRole('button', { name: 'Try again' });
  expect((await again.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await again.click();
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  await expect(card.locator('[data-diet-wait]')).toHaveCount(0);
  const f = await amend(card);
  await expect(f.locator('input[name=food]')).toHaveValue('Pretend kibble');
});

// No dead-end button (OV13, 4 Dec 2026): while the save script's status says TABLE_ON_diet is off, the card keeps its
// Food line and Amend shows it read-only, with no Save diet or Remove diet; nothing is sent.
test('diet saving switched off: the Food line stays, Amend shows it read-only with no Save diet or Remove diet @regression', async ({ page, guard }) => {
  const { st, card } = await open(page, guard, KIBBLE, { dietOff: true });
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  await card.locator('[data-dog-edit]').click();
  await expect(card.locator('[data-k="diet-ro"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  await expect(card.locator('form.diet-form')).toHaveCount(0);
  await expect(card.getByRole('button', { name: /Save diet|Remove diet/ })).toHaveCount(0);
  await expect(card.locator('[data-diet-ask]')).toHaveCount(0);
  expect(st.asked).toBe(1);
  expect(st.bodies.filter((b) => b.table === 'diet')).toEqual([]);
});

const CHANGED = KIBBLE.concat(['d2,t,sub-x1,New food,90,3,,2026-12-02,,,,Staff A,2026-12-02T08:00:00Z']);
const readAgain = (page) => page.evaluate(async () => { READ_MOD = {}; await load(); });

test('a diet changed elsewhere shows on an open card once the records are read again', async ({ page, guard }) => {
  const { card } = await open(page, guard, KIBBLE);
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: Pretend kibble · 120g × 2');
  put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, CHANGED));
  await page.evaluate(() => { const was = dietRead; dietRead = () => new Promise((r) => setTimeout(r, 1500)).then(was); });
  await readAgain(page);
  await page.waitForFunction(() => !READING && DIET.rows.length === 2);
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: New food · 90g × 3');
});

test('a failed new read of the diets never leaves the old diet on the card; Try again and the next good read bring the new one', async ({ page, guard }) => {
  const { card } = await open(page, guard, KIBBLE);
  await expect(card.locator('[data-k="diet"]')).toBeVisible();
  put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, CHANGED));
  await page.evaluate(() => { window.__read = dietRead; dietRead = () => Promise.reject(new Error('pretend')); });
  await readAgain(page);
  await expect(card.locator('[data-diet-wait]').first()).toContainText('Food could not load.');
  await expect(card).not.toContainText('Pretend kibble');
  await page.evaluate(() => go('dogs/sub-x1'));
  await expect(card.locator('[data-diet-wait]').first()).toContainText('Food could not load.');
  await page.evaluate(() => { dietRead = window.__read; });
  await card.locator('[data-diet-retry]').first().click();
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: New food · 90g × 3');
  await page.evaluate(() => { dietRead = () => Promise.reject(new Error('pretend')); });
  await readAgain(page);
  await expect(card.locator('[data-diet-wait]').first()).toContainText('Food could not load.');
  await page.evaluate(() => { dietRead = window.__read; });
  await readAgain(page);
  await expect(card.locator('[data-k="diet"]')).toHaveText('Food: New food · 90g × 3');
});

test('what is typed in the diet form is kept when the records are read again', async ({ page, guard }) => {
  const { card } = await open(page, guard, KIBBLE);
  const f = await amend(card);
  await f.locator('input[name=grams]').fill('135');
  await readAgain(page);
  await page.waitForFunction(() => !READING && LOAD.state === 'ok');
  await expect(f.locator('input[name=grams]')).toHaveValue('135');
});
