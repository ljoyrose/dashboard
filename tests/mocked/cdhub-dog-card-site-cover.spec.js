// One site tap covers the jobs it includes (the owner, 3 Dec 2026). "Exercise and play: all dogs" done once for the site
// covers each present dog's Exercise and Enrichment; a dog marked not here stays not here. Done on a room job from the dog
// card uses the dog's own room (it said "Choose the room. Nothing was sent."), and the words show at the button.
// Invented dogs and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,site_scope,includes,group';

async function open(page, guard, logs) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-c1,t,Dog A,Female,2020-01-01,Pet,spayed', 'sub-c2,t,Dog B,Male,2020-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-c1,Active', 's2,t,sub-c2,Active']));
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort,use', ['area-1,A1,rooms,1,room']));
  put(w, 'BLD-occupancy.csv', csv('subject_id,area_id,moved_in,moved_out,classification,off_site_kind', ['sub-c1,area-1,2020-01-01,,,', 'sub-c2,area-1,2020-01-01,,,']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-all,t,exercise_all,Exercise and play: all dogs,none,2020-01-01,true,1,per_dog,exercise|enrichment,Exercise',
    'ct-ex,t,exercise,Exercise and play,area,2020-01-01,true,1,per_dog,,Exercise',
    'ct-en,t,enrichment,Enrichment,area,2020-01-01,true,7,per_dog,,Exercise'
  ]));
  put(w, 'BLD-check_log.csv', csv(LOG_H, logs || []));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
}
async function card(page, id) {
  await page.evaluate((d) => go('dogs/' + d), id);
  const c = page.locator('#rows article.dc[data-dog="' + id + '"]');
  await expect(c).toBeVisible();
  const rep = c.locator('details.dj-rep');   // repeating jobs start closed; opened here to reach their rows
  if (await rep.count() && !(await rep.evaluate((d) => d.open))) {
    await rep.locator(':scope > summary').click();
    await expect(rep).toHaveAttribute('open', '');
  }
  return c;
}

test('one site exercise tap: a present dog shows Exercise ✓ today and Enrichment up to date; a dog not here stays not here @regression @live', async ({ page, guard }) => {
  await open(page, guard, [`l1,t,ct-all,,,,,recorded,${TODAY}T15:24:00Z,,${TODAY}T15:24:00Z,Staff A,,,site_tap,,,,,,,sub-c1,sub-c2:not_here:`]);
  const a = await card(page, 'sub-c1');
  await expect(a.locator('[data-dj-daily="exercise"] .dj-stat')).toContainText('done today');
  await expect(a.locator('[data-djob="enrichment"] .dj-s')).toContainText('next');   // up to date (its group folds shut): no Done
  await expect(a.locator('[data-ddue="enrichment"]')).toHaveCount(0);
  const b = await card(page, 'sub-c2');
  await expect(b.locator('[data-dj-daily="exercise"] .dj-stat')).toContainText('not yet today');
  await expect(b.locator('[data-dj-daily="exercise"] [data-dday-away]')).toHaveText('1 not here');
});

test('Done on a room job from the dog card uses the dog\'s room and shows Saved at the button @regression @live', async ({ page, guard }) => {
  await open(page, guard, []);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new-' + bodies.length, at: new Date().toISOString() } }) });
  });
  const c = await card(page, 'sub-c1');
  // a late group opens by itself
  await c.locator('[data-ddue="enrichment"]').getByRole('button', { name: 'Done: Enrichment' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].fields).toMatchObject({ check_type_id: 'ct-en', subject_id: 'sub-c1', area_id: 'area-1' });
  await expect(c.locator('[data-djob="enrichment"] [data-ddue-rmsg]')).toContainText(/Saved \d{1,2}:\d\d [AP]M/);
  await expect(c.locator('[data-djob="enrichment"] .dj-s')).toContainText('next');
  await expect(c.locator('[data-ddue-msg]')).toHaveText('');
});

test('the dog card lists the per-dog Exercise line once, with via the all-dogs job, and no separate all-dogs line @regression @live', async ({ page, guard }) => {
  await open(page, guard, [`l1,t,ct-all,,,,,recorded,${TODAY}T15:24:00Z,,${TODAY}T15:24:00Z,Staff A,,,site_tap,,,,,,,sub-c1,`]);
  const a = await card(page, 'sub-c1');
  await expect(a.locator('[data-dj-daily="exercise"] .dj-stat')).toContainText('done today');
  await expect(a.locator('[data-dj-daily="exercise"] [data-dj-via]')).toHaveText('via exercise and play: all dogs');
  await expect(a.locator('[data-dj-daily="exerciseall"]')).toHaveCount(0);
});
