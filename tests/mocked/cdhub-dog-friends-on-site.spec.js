// BFFs / Frienemies "Choose a dog" (4 Dec 2026, the owner: it listed every dog, collected pups and dogs long gone too). It
// now offers only dogs on site today, by the round's rule (status and dated stays), and never the dog itself. A friend
// already recorded who has since left stays shown on the card. Invented dogs and rows only (one with a long name).
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const LONG = 'Pretend Exceptionally Longnamed Dog Of Featherstonehaugh Manor';
const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,birth_litter_id', [
  'sub-h1,t,Dog Here,Female,2021-01-01,Breeding Female,entire,',
  `sub-h2,t,${LONG},Male,2021-01-01,Stud,entire,`,
  'sub-gone,t,Dog Gone,Female,2020-01-01,Breeding Female,entire,',
  'sub-sold,t,Dog Sold,Male,2020-01-01,Stud,entire,',
  'sub-pup,t,Pup Collected,Female,2026-09-01,Puppy,entire,lit-x']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-h1,Active', 's2,t,sub-h2,Active', 's3,t,sub-gone,Active', 's4,t,sub-sold,Sold', 's5,t,sub-pup,Active']);
const STAYS = csv('subject_id,area_id,classification,off_site_kind,moved_in,moved_out', [
  'sub-h1,area-1,Resident,,2020-01-01,', 'sub-h2,area-1,Resident,,2020-01-01,',
  'sub-gone,area-2,Resident,,2020-01-01,2026-01-31',                 // the stay ended
  'sub-sold,area-2,Resident,,2020-01-01,',                            // sold: the status says gone
  'sub-pup,area-2,Litter,,2026-09-01,', 'sub-pup,,Collected,sold,2026-11-20,']);   // a pup since collected
const LINKS = csv('id,tenant_id,subject_id,other_subject_id,kind,from_date,to_date,source,note,set_at,set_by', ['slk-1,t,sub-h1,sub-gone,bff,2025-01-01,,Pretend,,,']);

test('BFFs / Frienemies: Choose a dog offers only dogs on site today, never the dog itself; a recorded friend who has left still shows @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-occupancy.csv', STAYS);
  put(w, 'BLD-subject_link.csv', LINKS);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-h1'));
  const sec = page.locator('details[data-k="friends"][data-dog="sub-h1"]');
  if (!(await sec.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await sec.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await sec.locator('> summary').click();
  await expect.poll(() => sec.locator('[data-friend-pick] option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean)))   // the list fills once friends.js is in
    .toEqual(['sub-h2']);                                                   // on site; not itself, not gone, sold or collected
  await expect(sec.locator('[data-friend-pick] option[value="sub-h2"]')).toHaveText(LONG);
  await expect(sec.locator('[data-friend-kind="bff"]')).toContainText('Dog Gone');   // recorded before: still shown
});
