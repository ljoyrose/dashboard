// BFFs and frienemies on the dog card (the owner: "who they like to run with"). The section is always on the card, even with
// none; choose BFF or frienemy, then the dog, then one Add button saves one subject_link row for the pair, read both ways;
// End ends it (subject_link_end).
// Invented dogs and rows only. The save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
  'sub-f1,t,Dog A,Female,2021-01-01,Breeding Female,entire',
  'sub-f2,t,Dog B,Male,2021-01-01,Stud,entire',
  'sub-f3,t,Dog C,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-f1,Active', 's2,t,sub-f2,Active', 's3,t,sub-f3,Active']);
const RULES = csv('id,tenant_id,rule_key,value,effective_from,source', ['r1,t,link_kind.bff,BFFs,2020-01-01,Pretend', 'r2,t,link_kind.not_with,Fren.,2020-01-01,Pretend']);
// all three on site (4 Dec 2026: the chooser offers only dogs on site today)
const STAYS = csv('subject_id,area_id,classification,off_site_kind,moved_in,moved_out', ['sub-f1,area-1,Resident,,2020-01-01,', 'sub-f2,area-1,Resident,,2020-01-01,', 'sub-f3,area-2,Resident,,2020-01-01,']);
const LINKS = csv('id,tenant_id,subject_id,other_subject_id,kind,from_date,to_date,source,note,set_at,set_by', ['slk-1,t,sub-f2,sub-f1,bff,2026-01-01,,Pretend,,,']);

test('the dog card shows BFFs and frienemies even when empty; Add saves one link for the pair and End ends it @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-breeding_rule.csv', RULES);
  put(w, 'BLD-subject_link.csv', LINKS);
  put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    bodies.push(b);
    const result = b.action === 'subject_link_end' ? { status: 'saved', id: b.fields.id, ended: '2026-11-29' } : { status: 'saved', id: 'slk-new' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  // a dog with none still shows the section, with the kind, the dog and one Add button
  await page.evaluate(() => go('dogs/sub-f3'));
  const empty = page.locator('details[data-k="friends"][data-dog="sub-f3"]');
  await expect(empty.locator('> summary')).toHaveText('BFFs / Frienemies');
  // closed, the section holds no other dog's name (it once listed every dog on every card)
  await expect(empty.locator('[data-friend-pick] option')).toHaveCount(1);
  if (!(await empty.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await empty.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await empty.locator('> summary').click();
  await expect(empty.locator('[data-friend-pick] option')).not.toHaveCount(1);
  await expect(empty.locator('[data-friend-kind="bff"]')).toContainText('none');
  await expect(empty.locator('[data-friend-type] option')).toHaveText(['Choose BFF or frienemy', 'BFF', 'frienemy']);
  await expect(empty.locator('[data-friend-add]')).toHaveText('Add');
  // a link saved the other way round shows on this dog's card too
  await page.evaluate(() => go('dogs/sub-f1'));
  const sec = page.locator('details[data-k="friends"][data-dog="sub-f1"]');
  await expect(sec.locator('> summary')).toHaveText('BFFs / Frienemies (1)');
  if (!(await sec.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await sec.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await sec.locator('> summary').click();
  await expect(sec.locator('[data-friend-kind="bff"]')).toContainText('BFFs: Dog B');
  // Add without a dog says so and sends nothing
  await sec.locator('[data-friend-type]').selectOption('not_with');
  await sec.locator('[data-friend-add]').click();
  await expect(sec.locator('[data-friend-msg]')).toHaveText('Choose one from the list first.');
  expect(bodies).toHaveLength(0);
  await sec.locator('[data-friend-pick]').selectOption('sub-f3');
  await sec.getByRole('button', { name: 'Add Dog C as frienemy' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].action).toBe('subject_link');
  expect(bodies[0].fields).toEqual({ subject_id: 'sub-f1', other_subject_id: 'sub-f3', kind: 'not_with' });
  const again = page.locator('details[data-k="friends"][data-dog="sub-f1"]');
  await expect(again.locator('[data-friend-kind="not_with"]')).toContainText('Fren.: Dog C');
  await expect(again.locator('[data-friend-msg]')).toHaveText('✓ Saved');
  // End the BFF link
  await again.locator('[data-friend-end="slk-1"]').click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toMatchObject({ action: 'subject_link_end', fields: { id: 'slk-1' } });
  await expect(page.locator('details[data-k="friends"][data-dog="sub-f1"] [data-friend-kind="bff"]')).toContainText('none');
  await expect(page.locator('details[data-k="friends"][data-dog="sub-f1"] > summary')).toHaveText('BFFs / Frienemies (1)');
});
