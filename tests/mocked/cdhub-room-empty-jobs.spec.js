// A room marked empty: with a Google sign-in, Empty (From) on the room's Details saves one open room.empty need row, and In use
// saves a one-day row on the last empty day. While the row is in force the room's jobs are not listed on Compliance Jobs.
// Invented rooms, subjects and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { londonToday } = require('../support/london-day');

const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,site_scope,includes,group,only_in_areas';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const REQ_H = 'id,tenant_id,need_type,target_table,target_id,from_date,to_date,source,set_by,set_on';
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function world(page, guard, req) {
  const w = guard.world, today = londonToday();
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-e1,t,Dog 1,Female,2020-01-01,Pet,spayed']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['st1,t,sub-e1,Active']));
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort,use', ['area-e1,E1,rooms,1,room', 'area-e2,E2,rooms,2,room']));
  put(w, 'BLD-occupancy.csv', csv('subject_id,area_id,moved_in,moved_out,classification,off_site_kind', ['sub-e1,area-e1,2020-01-01,,,']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, ['ct-wk,t,room_weekly,Pretend room job,area,2020-01-01,true,7,,,Cleaning,area-e2']));
  put(w, 'BLD-check_log.csv', csv(LOG_H, [`l1,t,ct-wk,area-e2,,,,ok,${add(today, -30)}T10:00:00Z,,${add(today, -30)}T10:00:00Z,Pretend Staff,,,,,,,,,,,`]));
  put(w, 'BLD-requirement.csv', csv(REQ_H, req || []));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', ['br-re,t,room.empty.reading,newest_row,2020-01-01,,,,,']));   // the newest row decides
  const sent = [];
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    localStorage.setItem('cdhub.google.saves', '1');
  }, SINK);
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'req-' + sent.length } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  return { sent, today };
}
const room = (page, id) => page.locator('[data-empty-box="' + id + '"]');

test('Empty saves one open room.empty row from the From day, and the room then shows In use @regression', async ({ page, guard }) => {
  const { sent, today } = await world(page, guard);
  await page.evaluate(() => { location.hash = '#/areas'; });
  await page.locator('details[data-more="area-e2"] > summary').click();
  const box = room(page, 'area-e2');
  await expect(box.locator('[data-empty-set]')).toHaveText('Empty');
  await box.locator('[data-empty-from]').fill('2025-01-01');
  await box.locator('[data-empty-set]').click();
  await expect.poll(() => sent.filter((b) => b.table === 'requirement').length).toBe(1);
  const s = sent.find((b) => b.table === 'requirement');
  expect(s.action).toBe('add');
  expect(s.fields).toEqual({ need_type: 'room.empty', target_table: 'area', target_id: 'area-e2', from_date: '2025-01-01' });
  await expect(room(page, 'area-e2').locator('[data-empty-end]')).toHaveText('In use');
});

test('In use saves a one-day row on the last empty day; the room jobs of an empty room are not listed on Compliance Jobs @regression', async ({ page, guard }) => {
  const today = londonToday();
  const { sent } = await world(page, guard, ['req-1,t,room.empty,area,area-e2,2025-01-01,,,,']);
  await page.evaluate(() => { location.hash = '#/compliance/compJobs'; });
  const jobs = page.locator('#compJobs');
  await expect(jobs).toBeVisible();
  await expect(jobs.locator('[data-due-group="today"]')).toHaveCount(0);   // the job belongs to the empty room only
  await page.evaluate(() => { location.hash = '#/areas'; });
  await page.locator('details[data-more="area-e2"] > summary').click();
  const box = room(page, 'area-e2');
  await expect(box.locator('[data-empty-end]')).toHaveText('In use');
  await box.locator('[data-empty-from]').fill(today);
  await box.locator('[data-empty-end]').click();
  await expect.poll(() => sent.filter((b) => b.table === 'requirement').length).toBe(1);
  const last = add(today, -1);
  expect(sent.find((b) => b.table === 'requirement').fields).toEqual({ need_type: 'room.empty', target_table: 'area', target_id: 'area-e2', from_date: last, to_date: last });
  await expect(room(page, 'area-e2').locator('[data-empty-set]')).toHaveText('Empty');
  // a room with a subject in it is never empty: its own box offers Empty
  await page.locator('details[data-more="area-e1"] > summary').click();
  await expect(room(page, 'area-e1').locator('[data-empty-set]')).toHaveText('Empty');
});
