// Invented rows only; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { londonToday } = require('../support/london-day');
const { SINK } = require('../support/dog-photo-world');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-jtpd-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given';
const RULE_H = 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date';

async function open(page, guard, logs, dupFirst) {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,']));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, logs || []));
  addTable(guard.world, 'BLD-breeding_rule.csv', csv(RULE_H, ['r1,t,job.times_per_day.food_bowls,2,2020-01-01,,,,,']));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const items = (b.items || []).map((it, i) => (dupFirst && i === 0
      ? { request_id: it.request_id, ok: false, code: 'DUPLICATE', duplicate_of: 'chk-old', message: 'already saved' }
      : { request_id: it.request_id, ok: true, result: { status: 'saved', id: 'chk-' + sent.length + '-' + i, at: new Date().toISOString(), who: 'Pretend Staff' } }));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { items } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');
  await expect(page.locator('#jobCals')).toBeVisible();
  return sent;
}
const press = async (page) => { await page.locator('[data-jcal-all]').click(); await page.locator('[data-jcal-all-yes]').click(); };

test('All done today on a job done twice a day sends one part a press: part done after the first, done after the second @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const today = londonToday();
  const day = page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`);
  const msg = page.locator('[data-jcal-all-msg]').first();
  await page.locator('[data-jcal-all]').click();
  await expect(msg).toContainText('Mark Pretend bowls washed 1 of 2?');
  await expect(page.locator('[data-jcal-all-yes]')).toHaveText('Yes, mark 1 of 2');
  await page.locator('[data-jcal-all-yes]').click();
  await expect(day).toHaveClass(/\bpart\b/);
  await expect(msg).toHaveText(/^Saved \d.*: Pretend bowls washed 1 of 2 done\.$/);
  await expect(page.locator('#jobCals')).not.toContainText('1 job done');
  expect(sent).toHaveLength(1);
  expect(sent[0].items.map((x) => x.fields.time_given)).toEqual(['part:1']);
  await page.locator('[data-jcal-all]').click();
  await expect(msg).toContainText('Mark 1 job done for today?');
  await page.locator('[data-jcal-all-yes]').click();
  await expect(day).toHaveClass(/\bdone\b/);
  await expect(page.locator('#jobCals')).toContainText('1 job done for today.');
  expect(sent).toHaveLength(2);
  expect(sent[1].items.map((x) => x.fields.time_given)).toEqual(['part:2']);
  expect(sent[0].items[0].request_id).not.toBe(sent[1].items[0].request_id);
  await expect(page.locator('[data-jcal-all]')).toHaveCount(0);
});

test('one of two done: the day is part done and All done sends the one part left; a repeat answer adds no second row @regression', async ({ page, guard }) => {
  const today = londonToday(), at = today + 'T07:00:00Z';
  const sent = await open(page, guard, [`chk-old,t,j1,,,,,ok,${at},,${at},Pretend Staff,,,site_tap,,,,part:1`], true);
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bpart\b/);
  await press(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].items.map((x) => x.fields.time_given)).toEqual(['part:2']);
  // the pretend script answered that one as a repeat of chk-old (already on the page): still one row today, still part done
  expect(await page.evaluate((d) => (T['BLD-check_log.csv'] || []).filter((r) => r.check_type_id === 'j1' && String(r.taken_at || r.happened_at).slice(0, 10) === d).length, today)).toBe(1);
  await expect(page.locator('[data-jcal="food_bowls"]').locator(`[data-day="${today}"]`)).toHaveClass(/\bpart\b/);
});
test('with an older job-calendar.js still held by the browser, All done today asks, saves and says so in the older words', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => { const now = BLDJobCal.allDoneToday; delete BLDJobCal.planWords; BLDJobCal.allDoneToday = (v, k) => { const p = now(v, k); delete p.later; delete p.parts; return p; }; });
  const msg = page.locator('[data-jcal-all-msg]').first();
  await page.locator('[data-jcal-all]').click();
  await expect(msg).toContainText('Mark 1 job done for today?');
  await expect(page.locator('[data-jcal-all-yes]')).toHaveText('Yes, mark 1 job done');
  await page.locator('[data-jcal-all-yes]').click();
  await expect(msg).toHaveText(/^Saved \d.*: 1 job done for today\.$/);
  expect(sent).toHaveLength(1);
  await page.evaluate(() => { const p = { jobs: [], items: [], skipped: [] }; BLDJobCal.allDoneToday = () => p; });
  await page.locator('[data-jcal-all]').click();
  await expect(msg).toHaveText('Every job is already done for today.');
});
