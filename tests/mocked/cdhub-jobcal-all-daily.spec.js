// All done today covers every daily job in force, not only the ones on a calendar card; a job that needs a note is left
// out and named. Invented rows only; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-jad-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given';

test('All done today sends every daily job in force, and a job that needs a note is named, not sent @regression', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
    'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,',
    'j2,t,site_walk,Pretend site walk,none,true,2020-01-01,,1,,,Cleaning,one_line,',
    'j3,t,day_note,Pretend day note,none,true,2020-01-01,,1,,,Cleaning,one_line,true',
    'j4,t,weekly_wash,Pretend weekly wash,none,true,2020-01-01,,7,,,Cleaning,one_line,'
  ]));
  addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const items = (b.items || []).map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'chk-' + sent.length + '-' + i, at: new Date().toISOString(), who: 'Pretend Staff' } }));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { items } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');
  await expect(page.locator('#jobCals [data-jcal-needs-input]')).toHaveText('Needs input: Pretend day note.');
  await page.locator('#jobCals [data-jcal-all]').click();
  await page.locator('[data-jcal-all-yes]').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].items.map((x) => x.fields.check_type_id).sort()).toEqual(['j1', 'j2']);
});
