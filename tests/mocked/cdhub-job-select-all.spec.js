// Select all under a job's dog list (owner 4 Dec 2026: on a 6-weekly job "Select all" ticked nothing, because no dog was
// due). It ticks every dog shown, due or not, and says how many were not due yet. Invented dogs and job only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, IDS, HUBS } = require('../fixtures/job34/load');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';
const put = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-selall-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const add = (world, name, line) => { const f = world.files.find((x) => x.name === name); put(world, name, f.content.replace(/\s*$/, '') + '\r\n' + line + '\r\n'); };

test('Select all on a 6-weekly dog job ticks every dog, due or not, and says how many were not due yet @regression', async ({ page, guard }) => {
  const w = guard.world;
  add(w, 'BLD-subject.csv', 'sub-test-dog-3,Test Dog Three,F,2020-05-01,medium,fleece,Adult,entire,invented,dog,Sample Breed,col-1,pat-1,pig-1,');
  add(w, 'BLD-occupancy.csv', 'sub-test-dog-3,area-1,Resident,');
  add(w, 'BLD-subject_status.csv', 'sub-test-dog-3,active');
  const recent = new Date(Date.now() - 3 * 86400000).toISOString();
  put(w, 'BLD-check_type.csv', csv(TYPE_H, ['t-mini,t,mini_groom,Pretend mini groom,dog,true,2020-01-01,,42,Grooming,,']));
  put(w, 'BLD-check_log.csv', csv(LOG_H, [
    'l2,t,t-mini,,sub-test-dog-2,,,ok,' + recent + ',,' + recent + ',Staff A,,,tapped',
    'l3,t,t-mini,,sub-test-dog-3,,,ok,' + recent + ',,' + recent + ',Staff A,,,tapped'
  ]));
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const job = page.locator('#compJobs [data-job="mini_groom"]');
  await job.getByRole('button', { name: 'Done: Pretend mini groom' }).click();
  const pick = job.locator('[data-job-pick="mini_groom"]');
  await expect(pick).toBeVisible();
  const ticks = pick.locator('[data-job-tick="mini_groom"]');
  await expect(ticks).toHaveCount(3);
  await expect(pick.locator('[data-job-tick][data-done="1"]')).toHaveCount(2);   // two done 3 days ago: not due for 6 weeks
  await pick.getByRole('button', { name: 'Select all' }).click();
  for (let i = 0; i < 3; i++) await expect(ticks.nth(i)).toBeChecked();
  await expect(pick.locator('[data-job-all-note]')).toHaveText('2 not due yet – ticked anyway.');
});
