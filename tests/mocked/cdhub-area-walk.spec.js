// Area walk, part 1 (20 Dec 2026): in Areas each dog row shows what a walker checks against the dog in front of them,
// the size word and the chip number in full in groups of three, under the same name-and-colour button (a tap still opens
// Move). A dog with no chip on file shows no chip part. The cabin's strip says "Takes … · N here" in The round's words.
// The added parts are screen only; the printed page is unchanged. area-walk.js loads lazily with Areas. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { IDS } = require('../support/world');

const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

function walkWorld(world) {
  setFile(world, 'BLD-microchip.csv', 'subject_id,chip_number\nsub-test-dog-1,900000000000107\n');
  setFile(world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\n');
  setFile(world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\n'
    + 'cap-1,area-1,free,small,4,2026-01-01,,invented\ncap-2,area-1,free,medium,3,2026-01-01,,invented\n');
  setFile(world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n'
    + 'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,\nr4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,\n');
}

async function openAreas(page, guard) {
  walkWorld(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => go('areas'));
  await expect(page.locator('#main [data-room="area-1"]')).toBeVisible();
}

test('Areas: a dog row shows its size and its chip number in full in groups of three; a tap on the name still opens Move @regression @live', async ({ page, guard }) => {
  await openAreas(page, guard);
  expect(await page.evaluate(() => typeof BLDAreaWalk)).toBe('object');           // loaded with Areas, not on first open
  const dog = page.locator('#main [data-adog="sub-test-dog-1"]');
  await expect(dog.locator('[data-awsz]')).toHaveText(/^medium$/i);
  await expect(dog.locator('[data-awchip]')).toHaveText('Microchip 900 000 000 000 107');
  await expect(dog.locator('[data-awchip] .sr')).toHaveText('Microchip ');          // said to a screen reader, not shown
  await expect(dog.locator(':scope > .mut')).toHaveText(/female · \d+y/);          // the sex and age line is as before
  const two = page.locator('#main [data-adog="sub-test-dog-2"]');
  await expect(two).toBeVisible();
  await expect(two.locator('[data-awid]')).toHaveCount(0);                           // no weight and no chip on file: no line, no new words
  await dog.locator('button.dchip[data-move-dog="sub-test-dog-1"]').click();
  await expect(page.locator('#main [data-move-panel]')).toBeVisible();               // the tap is unchanged: Move opens
});

test('Areas: the cabin strip says what the cabin takes and how many are here, in The round\'s words @regression', async ({ page, guard }) => {
  await openAreas(page, guard);
  const want = await page.evaluate(() => {
    const d = CD._roundDate || todayISO(), who = inCabin('area-1', d), r = roomCheck('area-1', who, 'free', d);
    return r.status === 'over' ? r.message : (r.alternatives ? 'Takes ' + r.alternatives + ' · ' : '') + who.length + ' here';
  });
  expect(want).toMatch(/^Takes .+ · 1 here$/);
  await expect(page.locator('#main [data-strip="area-1"] [data-awtakes="area-1"]')).toHaveText(want);
  await expect(page.locator('#main [data-strip="area-2"] [data-awtakes]')).toHaveCount(0);   // no flap chosen: nothing said
});

test('Areas: the size and chip line and the capacity words are not printed, and nothing scrolls sideways at 390 px @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAreas(page, guard);
  const dog = page.locator('#main [data-adog="sub-test-dog-1"]');
  await expect(dog.locator('[data-awchip]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.emulateMedia({ media: 'print' });
  await expect(dog.locator('[data-awid]')).toBeHidden();
  await expect(page.locator('#main [data-awtakes="area-1"]')).toBeHidden();
});
