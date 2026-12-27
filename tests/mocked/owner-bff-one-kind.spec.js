// BFFs / Frienemies: one kind per pair, and a clearer flow.
// Choose the kind first, then the dog, then one button naming the action; the dog list leaves out dogs already linked; a pair
// already linked is refused, by the page and by the save script (LINK_CONFLICT), with End for the old link. Invented dogs and
// rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
  'sub-f1,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-f2,t,Dog B,Male,2021-01-01,Stud,entire', 'sub-f3,t,Dog C,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-f1,Active', 's2,t,sub-f2,Active', 's3,t,sub-f3,Active']);
const STAYS = csv('subject_id,area_id,classification,off_site_kind,moved_in,moved_out', ['sub-f1,area-1,Resident,,2020-01-01,', 'sub-f2,area-1,Resident,,2020-01-01,', 'sub-f3,area-2,Resident,,2020-01-01,']);
const LINKS = csv('id,tenant_id,subject_id,other_subject_id,kind,from_date,to_date,source,note,set_at,set_by', ['slk-1,t,sub-f2,sub-f1,bff,2026-01-01,,Pretend,,,']);

async function open(page, guard, answer) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-subject_link.csv', LINKS); put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('dogs/sub-f1'));
  const sec = page.locator('details[data-k="friends"][data-dog="sub-f1"]');
  if (!(await sec.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await sec.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await sec.locator('> summary').click();
  await expect(sec.locator('[data-friend-pick] option[value="sub-f3"]')).toHaveCount(1);
  return { sent, sec };
}
const saved = (b) => ({ ok: true, result: { status: 'saved', id: b.action === 'subject_link' ? 'slk-new' : b.fields.id, ended: '2026-12-17' } });

test('BFFs / Frienemies: the dog list leaves out a dog already linked either way @regression', async ({ page, guard }) => {
  const { sec } = await open(page, guard, saved);
  await expect(sec.locator('[data-friend-pick] option[value="sub-f2"]')).toHaveCount(0);   // already a BFF: shown on the card with End
  await expect(sec.locator('[data-friend-end="slk-1"]')).toHaveCount(1);
});

test('BFFs / Frienemies: choose the kind first, then the dog; one button names it; after the save the form starts again @regression @live', async ({ page, guard }) => {
  const { sent, sec } = await open(page, guard, saved);
  await sec.locator('[data-friend-type]').selectOption('not_with');
  await sec.locator('[data-friend-pick]').selectOption('sub-f3');
  await expect(sec.locator('[data-friend-add]')).toHaveText('Add Dog C as frienemy');
  await test.step('live: the named button saves that one kind and the form starts again', async () => {
    await sec.locator('[data-friend-add]').click();
    await expect(page.locator('details[data-k="friends"][data-dog="sub-f1"] [data-friend-msg]')).toContainText('Saved');
  });
  expect(sent[0].fields).toEqual({ subject_id: 'sub-f1', other_subject_id: 'sub-f3', kind: 'not_with' });
  const again = page.locator('details[data-k="friends"][data-dog="sub-f1"]');
  await expect(again.locator('[data-friend-type]')).toHaveValue('');
  await expect(again.locator('[data-friend-pick]')).toHaveValue('');
  await expect(again.locator('[data-friend-add]')).toHaveText('Add');
  await expect(again.locator('[data-friend-pick] option[value="sub-f3"]')).toHaveCount(0);   // now linked: not offered again
});

test('BFFs / Frienemies: a pair already linked the other way is refused on the page, with End for the old link @regression', async ({ page, guard }) => {
  const { sent, sec } = await open(page, guard, saved);
  await page.evaluate(() => T['BLD-subject_link.csv'].push({ id: 'slk-2', subject_id: 'sub-f3', other_subject_id: 'sub-f1', kind: 'bff', from_date: '2026-01-01', to_date: '' }));   // linked after the list was built
  await sec.locator('[data-friend-type]').selectOption('not_with');
  await sec.locator('[data-friend-pick]').selectOption('sub-f3');
  await sec.locator('[data-friend-add]').click();
  await expect(sec.locator('[data-friend-msg]')).toContainText('Dog C is already a BFF. End that first to make them a frienemy.');
  await expect(sec.locator('[data-friend-msg] [data-friend-end="slk-2"]')).toHaveCount(1);
  expect(sent).toHaveLength(0);
});

test('BFFs / Frienemies: the save script refusing a pair (LINK_CONFLICT) says so with End for the old link @regression', async ({ page, guard }) => {
  const { sent, sec } = await open(page, guard, (b) => (b.action === 'subject_link'
    ? { ok: false, code: 'LINK_CONFLICT', message: 'These two dogs are already linked the opposite way. End that link first.', conflicts_with: 'slk-9', kind: 'bff' }
    : saved(b)));
  await sec.locator('[data-friend-type]').selectOption('not_with');
  await sec.locator('[data-friend-pick]').selectOption('sub-f3');
  await sec.locator('[data-friend-add]').click();
  await expect(sec.locator('[data-friend-msg]')).toContainText('These two dogs are already linked the opposite way. End that link first.');
  await sec.locator('[data-friend-msg] [data-friend-end="slk-9"]').click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ action: 'subject_link_end', fields: { id: 'slk-9' } });
});

// The saves load on first use, so the first press waits for friends.js.
test('BFFs / Frienemies: End pressed twice while its code loads sends one end @regression', async ({ page, guard }) => {
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(/\/cdhub\/friends\.js(\?|$)/, async (route) => { await gate; await route.continue(); });
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-subject_link.csv', LINKS); put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, async (route) => { const b = JSON.parse(route.request().postData() || '{}'); sent.push(b); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(saved(b)) }); });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => { FRIEND_OPEN['sub-f1'] = 1; go('dogs/sub-f1'); });
  const end = page.locator('details[data-k="friends"][data-dog="sub-f1"] [data-friend-end="slk-1"]');
  await end.click(); await end.click({ force: true });
  release();
  await expect.poll(() => sent.filter((b) => b.action === 'subject_link_end').length).toBe(1);
  await page.waitForTimeout(400);
  expect(sent.filter((b) => b.action === 'subject_link_end')).toHaveLength(1);
});

test('BFFs / Frienemies: a card drawn again while the code loads still shows the answer of End @regression', async ({ page, guard }) => {
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(/\/cdhub\/friends\.js(\?|$)/, async (route) => { await gate; await route.continue(); });
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-subject_link.csv', LINKS); put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'VALIDATION', message: 'Pretend refusal' }) }));
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => { FRIEND_OPEN['sub-f1'] = 1; go('dogs/sub-f1'); });
  await page.locator('details[data-k="friends"][data-dog="sub-f1"] [data-friend-end="slk-1"]').click();
  await page.evaluate(() => drawDogs());   // a read lands: the card is drawn again
  release();
  await expect(page.locator('details[data-k="friends"][data-dog="sub-f1"] [data-friend-msg]')).toContainText('Pretend refusal');
});

test('BFFs / Frienemies: a failed load is said on the dog whose section was opened @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource|ERR_FAILED|friends\.js/);
  await page.route(/\/cdhub\/friends\.js(\?|$)/, (route) => route.abort('failed'));
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS); put(w, 'BLD-subject_link.csv', LINKS); put(w, 'BLD-occupancy.csv', STAYS);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { FRIEND_OPEN['sub-f1'] = 1; go('dogs'); });
  const a = page.locator('details[data-k="friends"][data-dog="sub-f1"]'), c = page.locator('details[data-k="friends"][data-dog="sub-f3"]');
  await expect(a).toHaveAttribute('open', '');
  await expect(a.locator('[data-friend-msg]')).toHaveText('Could not load: try again');   // its own load has failed first
  await page.evaluate(() => { document.querySelector('details[data-k="friends"][data-dog="sub-f1"] [data-friend-msg]').textContent = ''; });
  if (!(await c.evaluate((el) => el.closest('details[data-k="linksec"]').open))) await c.locator('xpath=ancestor::details[@data-k="linksec"][1]/summary').click();   // BFFs and videos sit in Links
  await c.locator('> summary').click();
  await expect(c.locator('[data-friend-msg]')).toHaveText('Could not load: try again');
  await expect(a.locator('[data-friend-msg]')).toHaveText('');
});
