// The due groups on the Round's Jobs today card and on Compliance Jobs: Today, This week ("due by <Day d Mon>"), Needed now
// (an as-needed job whose rule-row trigger happened after its last record) and a closed When needed fold. Every row has its
// own Done. Invented dogs and rows only; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { londonToday } = require('../support/london-day');
const { unfold } = require('../support/fold-open');

const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,site_scope,includes,group';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const short = (iso, today) => (+iso.slice(8, 10)) + ' ' + MON[+iso.slice(5, 7) - 1] + (iso.slice(0, 4) !== today.slice(0, 4) ? ' ' + iso.slice(0, 4) : '');
const weekDay = (iso, today) => WD[new Date(iso + 'T12:00:00Z').getUTCDay()] + ' ' + short(iso, today);
const at = (iso) => iso + 'T10:00:00Z';

async function world(page, guard) {
  const w = guard.world, today = londonToday();
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-g1,t,Dog 1,Female,2020-01-01,Pet,spayed', 'sub-g2,t,Dog 2,Male,2020-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['st1,t,sub-g1,Active', 'st2,t,sub-g2,Active']));
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort,use', ['area-1,A1,rooms,1,room', 'area-2,A2,rooms,2,room']));
  put(w, 'BLD-occupancy.csv', csv('subject_id,area_id,moved_in,moved_out,classification,off_site_kind', [
    'sub-g1,area-1,2020-01-01,,,', `sub-g2,area-2,2020-01-01,${add(today, -2)},,`, `sub-g2,area-1,${add(today, -2)},,,`]));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-db,t,bowls_daily,Pretend bowls,none,2020-01-01,true,1,one_line,,Cleaning',
    'ct-wk,t,toys_weekly,Pretend toys,none,2020-01-01,true,7,one_line,,Cleaning',
    'ct-re,t,room_reset,Pretend room reset,none,2020-01-01,true,,one_line,,Cleaning',
    'ct-sp,t,spare_job,Pretend spare job,none,2020-01-01,true,,one_line,,Cleaning',
    'ct-mo,t,monthly_job,Pretend monthly job,none,2020-01-01,true,30,one_line,,Cleaning'
  ]));
  put(w, 'BLD-check_log.csv', csv(LOG_H, [
    `l1,t,ct-wk,,,,,ok,${at(add(today, -3))},,${at(add(today, -3))},Pretend Staff,,,site_tap,,,,,,,,`,
    `l2,t,ct-re,,,,,ok,${at(add(today, -10))},,${at(add(today, -10))},Pretend Staff,,,site_tap,,,,,,,,`,
    `l3,t,ct-mo,,,,,ok,${at(add(today, -1))},,${at(add(today, -1))},Pretend Staff,,,site_tap,,,,,,,,`
  ]));
  put(w, 'BLD-breeding_rule.csv', csv(RULE_H, [
    'r1,t,compliance.calendar.bowls_daily,1,2020-01-01,,,,', 'r2,t,compliance.calendar.toys_weekly,2,2020-01-01,,,,',
    'r3,t,compliance.calendar.room_reset,3,2020-01-01,,,,', 'r4,t,compliance.calendar.spare_job,4,2020-01-01,,,,',
    'r5,t,job.needed_when.room_reset,room_left,2020-01-01,,,,'
  ]));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const one = (it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'chk-' + sent.length + '-' + i, at: new Date().toISOString(), who: 'Pretend Staff' } });
    const body = b.action === 'add_many' ? { ok: true, result: { items: (b.items || []).map(one) } } : one(b, 0);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  return { sent, today };
}

test('Round Jobs today shows Today, This week, Needed now and a closed When needed fold, each row with its own Done today @regression', async ({ page, guard }) => {
  const { sent, today } = await world(page, guard);
  await page.evaluate(() => { location.hash = '#/round'; });
  const card = page.locator('#roundJobs');
  await expect(card.locator('h4')).toHaveText(['Today', 'This week', 'Needed now']);
  await unfold(card);
  await expect(card.locator('ul.jt-list').first().locator('[data-jcal-row]')).toHaveText([/Pretend bowls/]);
  await expect(card.locator('[data-jcal-week] [data-jcal-due="toys_weekly"]')).toHaveText('due by ' + weekDay(add(today, 4), today));
  await expect(card.locator('[data-jcal-needed] [data-jcal-due="room_reset"]')).toHaveText('room left ' + short(add(today, -2), today));
  const fold = card.locator('details[data-jcal-when]');
  await expect(fold).not.toHaveAttribute('open', /.*/);
  await expect(fold.locator('summary')).toHaveText('When needed (1)');
  await expect(fold.locator('[data-jcal-due="spare_job"]')).toHaveText('none recorded');
  for (const k of ['bowls_daily', 'toys_weekly', 'room_reset', 'spare_job']) await expect(card.locator(`[data-jcal-done="${k}"]`)).toHaveText('Done today');
  await card.locator('[data-jcal-done="room_reset"]').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields.check_type_id).toBe('ct-re');
  // recorded after the dog left: no longer needed now, back in the fold with today's date
  await expect(card.locator('[data-jcal-needed]')).toHaveCount(0);
  await expect(fold.locator('summary')).toHaveText('When needed (2)');
  await expect(fold.locator('[data-jcal-due="room_reset"]')).toHaveText('last ' + short(today, today));
});

test('Compliance Jobs puts each job card under its due group, each with its own Done @regression', async ({ page, guard }) => {
  const { today } = await world(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'compJobs');
  const jobs = page.locator('#compJobs');
  await expect(jobs.locator('[data-due-head]')).toHaveText(['Today', 'This week', 'Needed now', 'Up to date']);
  await expect(jobs.locator('[data-due-group="today"] .jcard')).toHaveCount(1);
  await expect(jobs.locator('[data-due-group="ok"] .jcard[data-job="monthly_job"]')).toHaveCount(1);
  await expect(jobs.locator('[data-due-group="today"] .jcard[data-job="bowls_daily"]')).toHaveCount(1);
  await expect(jobs.locator('[data-due-group="week"] [data-due-when="toys_weekly"]')).toHaveText('due by ' + weekDay(add(today, 4), today));
  await expect(jobs.locator('[data-due-group="needed"] [data-due-when="room_reset"]')).toHaveText('room left ' + short(add(today, -2), today));
  const fold = jobs.locator('details[data-due-fold]');
  await expect(fold).not.toHaveAttribute('open', /.*/);
  await expect(fold.locator('summary')).toHaveText('When needed (1)');
  await expect(fold.locator('.jcard[data-job="spare_job"]')).toHaveCount(1);
  for (const k of ['bowls_daily', 'toys_weekly', 'room_reset', 'spare_job', 'monthly_job']) await expect(jobs.locator(`[data-job-done="${k}"]`)).toHaveCount(1);
});
