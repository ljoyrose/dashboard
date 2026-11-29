// Play groups (the owner 29 Nov 2026, from her whiteboard): who plays together. A group is a BLD-group row; a dog is in it
// through an open BLD-links member_of row (subject -> group). A dog can be in several groups. The dog card says
// "Play groups: 2, 6"; the Dogs page lists each group; Set members saves only the differences. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
  'sub-g1,t,Dog A,Female,2021-01-01,Breeding Female,entire',
  'sub-g2,t,Dog B,Male,2021-01-01,Stud,entire',
  'sub-g3,t,Dog C,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active', 's2,t,sub-g2,Active', 's3,t,sub-g3,Active']);
const GROUP = csv('id,tenant_id,name,kind,sort,from_date,to_date,source',
  [1, 2, 3, 4, 5, 6, 7].map((n) => `grp-play-${n},t,Play group ${n},play,${n},2026-01-01,,Pretend`));
const LINKS = csv('id,tenant_id,from_table,from_id,role,to_table,to_id,from_date,to_date,source,set_by,set_on,sort,note,end_reason,created_at,updated_at', [
  'lnk-a,t,subject,sub-g1,member_of,group,grp-play-2,2026-01-01,,Pretend,,,,,,,',
  'lnk-b,t,subject,sub-g1,member_of,group,grp-play-6,2026-01-01,,Pretend,,,,,,,',
  'lnk-c,t,subject,sub-g2,member_of,group,grp-play-2,2026-01-01,,Pretend,,,,,,,',
  'lnk-old,t,subject,sub-g3,member_of,group,grp-play-2,2025-01-01,2025-06-01,Pretend,,,,,,,']);

test('play groups: the dog card names its groups, the Dogs page lists each one, and Set members saves only the changes @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-group.csv', GROUP);
  put(w, 'BLD-links.csv', LINKS);
  await HUBS.cdhub.open(page, guard);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: b.action === 'link_add' ? 'lnk-new' : b.fields.id } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('dogs/sub-g1'));
  await expect(page.locator('#rows article.dc [data-k="play-groups"]')).toHaveText('Play groups: 2, 6');
  await page.evaluate(() => go('dogs/sub-g3'));
  await expect(page.locator('#rows article.dc [data-k="play-groups"]')).toHaveText('Play groups: none');   // an ended link does not count
  await page.evaluate(() => go('dogs'));
  const list = page.locator('details[data-k="play-groups-list"]');
  await expect(list.locator('> summary')).toHaveText('Play groups (7)');
  await list.locator('> summary').click();
  const g2 = list.locator('[data-pg="grp-play-2"]');
  await expect(g2).toContainText('Play group 2 (2): Dog A, Dog B');
  await expect(list.locator('[data-pg="grp-play-1"]')).toContainText('no dogs yet');
  // Set members: add Dog C, remove Dog B, keep Dog A
  await g2.getByRole('button', { name: 'Set members' }).click();
  const set = page.locator('[data-pg-set="grp-play-2"]');
  await set.locator('input[value="sub-g3"]').check();
  await set.locator('input[value="sub-g2"]').uncheck();
  await set.getByRole('button', { name: 'Save members' }).click();
  await expect(page.locator('[data-pg-msg]')).toHaveText('✓ Saved 2 changes.');
  expect(bodies.map((b) => b.action)).toEqual(['link_add', 'link_end']);
  expect(bodies[0].fields).toMatchObject({ from_table: 'subject', from_id: 'sub-g3', role: 'member_of', to_table: 'group', to_id: 'grp-play-2' });
  expect(bodies[1].fields).toMatchObject({ id: 'lnk-c' });
  await expect(page.locator('[data-pg="grp-play-2"]')).toContainText('Play group 2 (2): Dog A, Dog C');
  // saving again with no change sends nothing
  await page.locator('[data-pg="grp-play-2"]').getByRole('button', { name: 'Set members' }).click();
  await page.locator('[data-pg-set="grp-play-2"]').getByRole('button', { name: 'Save members' }).click();
  await expect(page.locator('[data-pg-msg]')).toHaveText('Nothing changed.');
  expect(bodies).toHaveLength(2);
});
