// Jobs due on the dog card (1 Dec 2026). A job done every 2 days or more (grooming, nails, weight, microchip) was shown on the
// daily lines as "missed" most days, and a job never done was not shown at all, with no Done. Now the daily lines keep only
// daily jobs, and "Jobs due" lists the others when late, due or never recorded, each with a one-tap Done. A job kept to
// breeding dogs (only_groups) shows only on a dog in that group. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,asks_amount,amount_unit,only_groups';
const LINK_H = 'id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at';

async function open(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-j1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-j2,t,Dog B,Male,2020-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-j1,Active', 's2,t,sub-j2,Active']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-p,t,round.presence,Present,dog,2020-01-01,true,1,,,',
    'ct-groom,t,grooming,Full groom,dog,2020-01-01,true,56,,,',
    'ct-chip,t,microchip_check,Microchip checked,dog,2020-01-01,true,365,,,grp-breeding',
    'ct-wt,t,weight_condition,Weight and condition,dog,2020-01-01,true,28,true,kg,'
  ]));
  put(w, 'BLD-links.csv', csv(LINK_H, ['lnk-b1,t,subject,sub-j1,member_of,group,grp-breeding,2020-01-01,,Pretend,,,,,,,']));
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push(`p${i},t,ct-p,,,present,,recorded,${day(-i)}T08:00:00Z,,${day(-i)}T08:00:00Z,Staff A,,,tapped,,,,,,,sub-j1|sub-j2,`);
  rows.push(`c1,t,ct-chip,,sub-j1,,,ok,${day(-400)}T09:00:00Z,,${day(-400)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`w1,t,ct-wt,,sub-j1,,12.0,ok,${day(-3)}T09:00:00Z,,${day(-3)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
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

test('a dog with no grooming record shows Full groom as due with Done; the daily line no longer lists the microchip check @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const c = await card(page, 'sub-j1');
  const due = c.locator('[data-k="due"]');
  const groom = due.locator('[data-ddue="grooming"]');
  await expect(groom).toContainText('Full groom');
  await expect(groom.locator('[data-ddue-state]')).toHaveText('Never recorded, due since 26 Feb 2020');   // never done: counted from the job start (#1045); over 60 days late shows the day it became due (2 Dec 2026)
  await expect(groom.getByRole('button', { name: 'Done: Full groom' })).toBeVisible();
  await expect(due.locator('[data-ddue="microchip_check"] [data-ddue-state]')).toHaveText('Late by 35 days');   // a breeding dog: checked 400 days ago, every 365
  await expect(due.locator('[data-ddue="weight_condition"]')).toHaveCount(0);   // weighed 3 days ago, every 28 days: not due
  // the approved grouped card (2 Dec 2026): the Every day group lists daily jobs only
  const daily = c.locator('details.dj-grp[data-dj-grp="Daily checks"]');
  await expect(daily.locator('.dj-daily')).toHaveCount(1);
  await expect(daily.locator('.dj-daily')).toContainText('Present');
  await expect(daily).not.toContainText('Microchip');
  await expect(daily).not.toContainText('Weight');
  const b = await groom.getByRole('button', { name: 'Done: Full groom' }).boundingBox();
  expect(b.height).toBeGreaterThanOrEqual(44);
});

test('Done on the dog card sends one check_log add with the exact fields, and the job leaves the list @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new-' + bodies.length, at: new Date().toISOString(), who: 'Pretend Owner' } }) });
  });
  const c = await card(page, 'sub-j1');
  await c.locator('[data-ddue="grooming"]').getByRole('button', { name: 'Done: Full groom' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].table).toBe('check_log');
  expect(bodies[0].action).toBe('add');
  const f = bodies[0].fields;
  expect(Object.keys(f).sort()).toEqual(['check_type_id', 'happened_at', 'how_recorded', 'outcome', 'subject_id']);
  expect(f).toMatchObject({ check_type_id: 'ct-groom', subject_id: 'sub-j1', outcome: 'ok', how_recorded: 'tapped' });
  expect(f.happened_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  const due = page.locator('#rows article.dc[data-dog="sub-j1"] [data-k="due"]');
  await expect(due.locator('[data-ddue="grooming"]')).toHaveCount(0);
  await expect(due.locator('[data-djob="grooming"] [data-ddue-rmsg]')).toContainText(/Saved \d{1,2}:\d\d [AP]M/);   // at the job's row (3 Dec 2026)
});

test('a weight job needs its amount before Done; the amount is sent @regression', async ({ page, guard }) => {
  await open(page, guard);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new-' + bodies.length, at: new Date().toISOString() } }) });
  });
  const c = await card(page, 'sub-j2');
  const wt = c.locator('[data-ddue="weight_condition"]');
  await expect(wt.locator('[data-ddue-state]')).toHaveText('Never recorded, due since 29 Jan 2020');   // never weighed: counted from the job start (#1045), over 60 days late
  await wt.getByRole('button', { name: 'Add kg: Weight and condition' }).click();   // the approved card: "Add kg" (2 Dec 2026)
  await expect(wt.locator('[data-ddue-rmsg]')).toContainText('Type the amount first. Nothing was sent.');   // next to the button (3 Dec 2026)
  expect(bodies).toHaveLength(0);
  await wt.getByRole('textbox', { name: 'Amount (kg): Weight and condition' }).fill('13,4');
  await wt.getByRole('button', { name: 'Add kg: Weight and condition' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].fields).toMatchObject({ check_type_id: 'ct-wt', subject_id: 'sub-j2', outcome: 'ok', how_recorded: 'tapped', amount: '13.4' });
});

test('a dog not in the breeding group shows no microchip check under Jobs due @regression @live', async ({ page, guard }) => {
  await open(page, guard);
  const c = await card(page, 'sub-j2');
  const due = c.locator('[data-k="due"]');
  await expect(due.locator('[data-ddue="grooming"]')).toBeVisible();
  await expect(due.locator('[data-ddue="microchip_check"]')).toHaveCount(0);
  await expect(c).not.toContainText('Microchip checked');
});

test('printing the dog card hides the Done controls', async ({ page, guard }) => {
  await open(page, guard);
  const c = await card(page, 'sub-j1');
  await page.emulateMedia({ media: 'print' });
  await expect(c.locator('[data-ddue="grooming"]')).toContainText('Full groom');
  await expect(c.locator('[data-ddue-done="grooming"]')).toBeHidden();
});
