// Dog card saves say the same three things as the rest of the hub (1 Dec 2026, no dead ends): Saved (tick), Not sent yet
// (clock: kept on the phone and sent later) and Not saved (with the reason). Before, BFFs, videos and Photos wrote
// "Not saved: …" in plain text even for a save that was kept and would still be sent. Invented rows; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-m1,t,Dog A,Female,2021-01-01,Adult,entire', 'sub-m2,t,Dog B,Male,2021-01-01,Adult,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-m1,Active', 's2,t,sub-m2,Active']);
// both on site (4 Dec 2026: Choose a dog offers only dogs on site today)
const STAYS = csv('subject_id,area_id,classification,off_site_kind,moved_in,moved_out', ['sub-m1,area-1,Resident,,2020-01-01,', 'sub-m2,area-1,Resident,,2020-01-01,']);
const RULES = csv('id,tenant_id,rule_key,value,effective_from,source', ['r1,t,link_kind.bff,BFFs,2020-01-01,Pretend', 'r2,t,link_kind.not_with,Fren.,2020-01-01,Pretend']);

async function open(page, guard, answer) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-breeding_rule.csv', RULES); put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  await page.route(SINK, answer);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('dogs/sub-m1'));
  const sec = page.locator('details[data-k="friends"][data-dog="sub-m1"]');
  if (!(await sec.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await sec.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await sec.locator('> summary').click();
  await sec.locator('[data-friend-type]').selectOption('bff');
  await sec.locator('[data-friend-pick]').selectOption('sub-m2');
  await sec.locator('[data-friend-add]').click();
  return sec.locator('[data-friend-msg]');
}

test('a BFF save with no answer says Not sent yet with a clock, not Not saved @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);   // the phone loses the answer on purpose
  const msg = await open(page, guard, (route) => route.abort());
  await expect(msg.locator('[data-saved="wait"]')).toContainText('Not sent yet');
  await expect(msg).not.toContainText('Not saved');
});

test('a refused BFF save says Not saved with the reason', async ({ page, guard }) => {
  const msg = await open(page, guard, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: 'Pick a kind of link on the list.' }) }));
  await expect(msg.locator('[data-saved="bad"]')).toHaveText('Not saved: Pick a kind of link on the list.');
});
