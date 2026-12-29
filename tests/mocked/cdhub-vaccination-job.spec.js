const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

test('vaccination job on the hub: a later dose of another vaccine does not hide an overdue one, and two codes for one disease count as one @regression', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,moved_in,moved_out', ['o1,t,sub-a,area-z,2024-01-01,', 'o2,t,sub-b,area-z,2024-01-01,']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days', ['cty-v,t,vaccination,Vaccination,dog,true,2024-01-01,365']));
  put(w, 'BLD-vaccination.csv', csv('id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,given_on,next_due_on_card,voided_on', [
    'v1,t,sub-a,vaccination,Pretend P,Pretend P,rabies,2025-06-01,2026-06-01,',
    'v2,t,sub-a,vaccination,Pretend Q,Pretend Q,parvovirus,2026-10-01,2027-10-01,',
    'v3,t,sub-b,vaccination,Pretend K,Pretend K,bordetella_kennel_cough,2025-06-01,2026-06-01,',
    'v4,t,sub-b,vaccination,Pretend L,Pretend L,bordetella,2026-10-01,2027-10-01,']));
  await HUBS.cdhub.open(page, guard);
  const jobs = await page.evaluate(() => ['sub-a', 'sub-b'].map((id) => { const j = ddueAll(CD.dogs.find((d) => d.id === id)).find((x) => x.type_key === 'vaccination'); return [j.status, j.next_due, j.last_done]; }));
  expect(jobs).toEqual([['late', '2026-06-01', '2026-10-01'], ['ok', '2027-10-01', '2026-10-01']]);
  const row = await page.evaluate(() => BLDJobsView.summary(jobsV()).find((r) => r.key === 'vaccination'));
  expect([row.late, row.ok, row.last_done]).toEqual([1, 1, '2026-10-01']);
});
