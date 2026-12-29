// The round's presence line (3 Dec 2026, the owner: "Present: 30 dogs" under a room holding 1 dog read as wrong). Under a
// dog marked here the line now gives both numbers: this room's dogs marked present, then the whole round's count that is
// saved together as one row. Invented dogs and rooms only: 1 dog in one room, 4 in another; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

const MORE = ['sub-test-dog-3', 'sub-test-dog-4', 'sub-test-dog-5'];
function addDogs(world) {
  const add = (name, lines) => { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = f.content.replace(/\n?$/, '\n') + lines.join('\n') + '\n'; f.size = String(f.content.length); };
  add('BLD-subject.csv', MORE.map((id, i) => `${id},Test Dog ${i + 3},F,2022-01-0${i + 1},medium,fleece,Adult,entire,invented,dog,Sample Breed,,,,,,,,`));
  add('BLD-subject_status.csv', MORE.map((id) => `${id},active`));
  add('BLD-occupancy.csv', MORE.map((id) => `${id},area-2,Resident,`));   // area-1 keeps its 1 dog, area-2 now has 4
}
async function round(page, guard) {
  addDogs(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-day' } }) }));
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
}
const here = (page, area, sid) => page.locator(`button[data-here="${sid}"][data-area="${area}"]`);
const line = (page, area, sid) => page.locator(`[data-hsave="${area}|${sid}"]`);

test('The round: the presence line gives the room count and the round count, not the round count alone @regression @live', async ({ page, guard }) => {
  await round(page, guard);
  await unfold(here(page, 'area-1', 'sub-test-dog-1'));
  await here(page, 'area-1', 'sub-test-dog-1').click();
  await expect(line(page, 'area-1', 'sub-test-dog-1')).toHaveText('This room: 1 present · Round: 1 dog, saved together');   // one dog: "dog", not "dogs"
  await unfold(here(page, 'area-2', 'sub-test-dog-2'));
  for (const sid of ['sub-test-dog-2', ...MORE]) await here(page, 'area-2', sid).click();
  // the room of 1 says 1, while the round counts all 5
  await expect(line(page, 'area-1', 'sub-test-dog-1')).toHaveText('This room: 1 present · Round: 5 dogs, saved together');
  await expect(line(page, 'area-2', 'sub-test-dog-5')).toHaveText('This room: 4 present · Round: 5 dogs, saved together');
});
