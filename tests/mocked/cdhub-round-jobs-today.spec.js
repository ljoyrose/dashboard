// The Round's Jobs today card: today's chosen jobs not done yet, each with Done today, and one All done today that uses the
// same box, confirm line and save as Daily records. A job that needs a note links to Daily records. No calendars chosen:
// no card. Invented rows only; pretend save script.
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { londonToday } = require('../support/london-day');
const { SINK } = require('../support/dog-photo-world');
const { tabClick, compOpen } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-rj-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

async function openRound(page, guard, types) {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, types));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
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
  await page.evaluate(() => { location.hash = '#/round'; });
  return sent;
}
const card = (page) => page.locator('#roundJobs');
const THREE = [
  'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,',
  'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,per_dog,',
  'j3,t,water_bowls,Pretend water bowls,none,true,2020-01-01,,1,,,Cleaning,one_line,true'
];

test('Round Jobs today: at the top, All done today pressed twice saves once with the Daily records confirm line; a job needing a note links to Daily records; Compliance shows the days done @regression', async ({ page, guard }) => {
  const sent = await openRound(page, guard, THREE);
  const today = londonToday();
  await expect(card(page).locator('h3')).toHaveText('Jobs today \u00b7 3 to do');
  await expect(card(page).locator('h3 [data-jobs-n]')).toHaveText('3 to do');
  await unfold(card(page));
  expect(await page.evaluate(() => document.querySelector('#main .card').id)).toBe('roundJobs');      // the first card on the Round
  await expect(card(page).locator('[data-jcal-row]')).toHaveCount(3);
  await expect(card(page).locator('[data-jcal-row="water_bowls"] a')).toHaveText('Tick each one');
  await expect(card(page).locator('[data-jcal-row="water_bowls"] a')).toHaveAttribute('href', '#/compliance/jobCals');
  await expect(card(page).locator('[data-jcal-row="food_bowls"] [data-jcal-done]')).toHaveText('Done today');
  const all = card(page).locator('[data-jcal-all]');
  await expect(all).toHaveText('All done today (2)');
  await all.click();
  await expect(card(page).locator('[data-jcal-all-msg]')).toContainText('Mark 2 jobs done for today?');
  await card(page).locator('[data-jcal-all-yes]').dblclick();
  await expect(card(page).locator('[data-jcal-all-msg]')).toContainText('2 jobs done for today.');
  expect(sent).toHaveLength(1);                                                       // pressed twice, sent once
  expect(sent[0].action).toBe('add_many');
  const ids = sent[0].items.map((x) => x.request_id);
  const same = await page.evaluate(() => { const v = jobsV(); return BLDJobCal.allDoneToday(v).items; });
  expect(same).toHaveLength(0);                                                       // nothing left for All done
  await expect(card(page).locator('[data-jcal-row]')).toHaveCount(1);                 // only the note job is left
  await expect(card(page).locator('[data-jcal-all]')).toHaveCount(0);
  // the Daily records request ids, so the same press from Compliance is the same entry
  const rid = await page.evaluate((it) => jcalRid(jobsV().today, it), { action: 'add_site', fields: sent[0].items[0].fields });
  expect(ids).toContain(rid);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');
  await expect(page.locator('#jobCals [data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
  await expect(page.locator('#jobCals [data-jcal="bedding"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bdone\b/);
});

test('Round Jobs today: one Done today saves that job only; when every job is done the card says so in one line @regression', async ({ page, guard }) => {
  const sent = await openRound(page, guard, THREE.slice(0, 1).concat(['j4,t,toys,Pretend toys washed,none,true,2020-01-01,,1,,,Cleaning,one_line,']));
  await unfold(card(page).locator('[data-jcal-row="toys"]'));
  await card(page).locator('[data-jcal-row="toys"] [data-jcal-done]').click();
  await expect(card(page).locator('[data-jcal-row="toys"]')).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'j4' } });
  await card(page).locator('[data-jcal-row="food_bowls"] [data-jcal-done]').click();
  await expect(card(page).locator('[data-jobs-all-done]')).toHaveText('All jobs done today');
  await expect(card(page).locator('[data-jcal-row]')).toHaveCount(0);
});

test('Round Jobs today: no daily job in force and no calendars chosen, no card @regression', async ({ page, guard }) => {
  await openRound(page, guard, ['j9,t,pretend_other,Pretend other job,optional,true,2020-01-01,,,,,Cleaning,,']);
  await expect(page.locator('#main h2')).toHaveText('The round');
  await page.waitForFunction(() => typeof BLDJobCal !== 'undefined');
  await page.waitForTimeout(300);
  await expect(page.locator('[data-jobs-today]')).toHaveCount(0);
  await expect(page.locator('#roundJobs')).toBeHidden();
});

test('Round Jobs today: a daily job in force that is on no calendar is still listed with its Done today @regression', async ({ page, guard }) => {
  await openRound(page, guard, ['j9,t,pretend_other,Pretend other job,none,true,2020-01-01,,1,,,Cleaning,one_line,']);
  await expect(page.locator('#main h2')).toHaveText('The round');
  await unfold(page.locator('[data-jcal-row="pretend_other"]'));
  await expect(page.locator('[data-jcal-row="pretend_other"] [data-jcal-done="pretend_other"]')).toBeVisible();
});
