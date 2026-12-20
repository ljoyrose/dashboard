// Area walk, part 1 (20 Dec 2026): in Areas each dog row shows what a walker checks against the dog in front of them,
// the size word and the chip number in full in groups of three with the last 3 digits bold, "No chip on file" when there
// is none (the owner 20 Dec 2026). The name opens the card; Move… opens the list. The cabin strip has one count, "N here · max M"; "Takes …" is under Details
// in The round's words. Screen only; the printed page is unchanged. area-walk.js is kept at install and loads before Areas
// opens, so Areas works with no signal and never waits on a later open. Invented rows only.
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

test('Areas: a dog row shows its size and its chip number in full in groups of three, the last 3 bold, or No chip on file @regression @live', async ({ page, guard }) => {
  await openAreas(page, guard);
  expect(await page.evaluate(() => typeof BLDAreaWalk)).toBe('object');           // loaded with Areas, not on first open
  const dog = page.locator('#main [data-adog="sub-test-dog-1"]');
  await expect(dog.locator('[data-awsz]')).toHaveText(/^medium$/i);
  await expect(dog.locator('[data-awchip]')).toHaveText('Microchip 900 000 000 000 107');
  await expect(dog.locator('[data-awchip] b')).toHaveText('107');                    // the digits that tell dogs apart
  await expect(dog.locator('[data-awchip] .sr')).toHaveText('Microchip ');          // said to a screen reader, not shown
  await expect(dog.locator(':scope > .awmeta')).toHaveText(/female · \d+y/);          // the sex and age line is as before
  const two = page.locator('#main [data-adog="sub-test-dog-2"]');
  await expect(two).toBeVisible();
  await expect(two.locator('[data-awchip-none]')).toHaveText('No chip on file');
  await expect(two.locator('[data-awsz]')).toHaveText('');                            // no weight: no size word; its column is kept
  await expect(page.locator('#main [data-move-panel]')).toHaveCount(0);
  await dog.getByRole('button', { name: 'Move…' }).click();
  await expect(page.locator('#main [data-move-panel]')).toBeVisible();               // Move… opens the list; the name opens the card
});

test('Areas: the cabin strip has one count, n here and the max; what it takes by size is under Details @regression', async ({ page, guard }) => {
  await openAreas(page, guard);
  const want = await page.evaluate(() => {
    const d = CD._roundDate || todayISO(), who = inCabin('area-1', d), r = roomCheck('area-1', who, 'free', d), max = r.limit != null ? r.limit : capMax('area-1', 'free');
    return { count: who.length + ' here' + (max != null ? ' · max ' + max : ''), takes: r.alternatives ? 'Takes ' + r.alternatives : '' };
  });
  expect(want.count).toMatch(/^1 here · max \d+$/);
  await expect(page.locator('#main [data-strip="area-1"] [data-headcount="area-1"]')).toHaveText(want.count);
  await expect(page.locator('#main [data-strip="area-1"]')).not.toContainText('Takes');
  expect(want.takes).toMatch(/^Takes .+/);
  const card = page.locator('#main [data-room="area-1"]');
  await card.locator('details.amore > summary').click();
  await expect(card.locator('details.amore [data-takes="area-1"]')).toHaveText(want.takes);
});

test('Areas: the size and chip line and the new count are not printed (the old count is), and nothing scrolls sideways at 390 px @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAreas(page, guard);
  const dog = page.locator('#main [data-adog="sub-test-dog-1"]');
  await expect(dog.locator('[data-awchip]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.emulateMedia({ media: 'print' });
  await expect(dog.locator('[data-awid]')).toBeHidden();
  await expect(page.locator('#main [data-headcount="area-1"]')).toBeHidden();             // the printed card keeps its old count
  await expect(page.locator('#main [data-headcount-print="area-1"]')).toHaveText(/^1(\/\d+)? dogs?$/);
});

test('Areas at 390 px: a 15-digit chip number shows all its digits, never cut, the last 3 bold @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAreas(page, guard);
  const c = page.locator('#main [data-adog="sub-test-dog-1"] [data-awchip]');
  const box = await c.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  const cut = await c.evaluate((e) => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('b')].concat([e]).some((x) => { const b = x.getBoundingClientRect(); return b.right > r.right + 0.5 || x.scrollWidth > x.clientWidth + 1; }) || getComputedStyle(e).textOverflow === 'ellipsis'; });
  expect(cut).toBe(false);
  expect((await c.innerText()).replace(/\D/g, '')).toBe('900000000000107');
  expect(await c.locator('b').evaluate((b) => +getComputedStyle(b).fontWeight)).toBeGreaterThanOrEqual(600);
});

test('Areas works with no signal: area-walk.js is kept at install, loads before Areas opens, and a later open never waits @regression', async ({ page, guard }) => {
  walkWorld(guard.world);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => typeof BLDAreaWalk === 'object', null, { timeout: 10000 });   // fetched after the first screen
  const sw = await page.evaluate(() => fetch('../sw.js', { cache: 'no-store' }).then((r) => r.text()));
  expect(sw).toContain("'cdhub/area-walk.js'");
  await page.evaluate(() => { window.__waits = 0; new MutationObserver(() => { if (document.getElementById('cdWait')) window.__waits++; }).observe(document.getElementById('main'), { childList: true, subtree: true }); });
  await page.evaluate(() => go('areas'));
  await expect(page.locator('#main [data-room="area-1"]')).toBeVisible();
  await page.evaluate(() => go('round'));
  await page.evaluate(() => go('areas'));
  await expect(page.locator('#main [data-room="area-1"]')).toBeVisible();
  expect(await page.evaluate(() => window.__waits)).toBe(0);                          // no "Getting these records ready…"
});

// Rule 9 (LAYOUT 20 Dec 2026): a status never moves a control. Each row keeps a status line, Move… a fixed column and the
// size a fixed column, so the name, Move… and the chip number stay put when a move is waiting, and line up row to row.
test('Areas rows: the name, Move and chip number keep their place when a move status appears, and line up with or without a chip @regression', async ({ page, guard }) => {
  walkWorld(guard.world);
  setFile(guard.world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\nax-2,area-2,free\n');
  setFile(guard.world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\n'
    + 'cap-1,area-1,free,medium,3,2026-01-01,,invented\ncap-2,area-2,free,medium,3,2026-01-01,,invented\n');
  const wt = guard.world.files.find((x) => x.name === 'BLD-weight.csv' && !x.trashed);
  setFile(guard.world, 'BLD-weight.csv', wt.content.replace(/\s*$/, '\n') + 'sub-test-dog-2,2026-03-01,15.0,kg,,,invented\n');   // a known size, so Test Cabin B has a place
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'queued', id: 'occ-1' } }) }));
  await page.addInitScript(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1'); });
  for (const w of [390, 780]) {
    await page.setViewportSize({ width: w, height: 900 });
    if (w === 390) await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('areas'));
    const room = page.locator('#main [data-room="area-1"]');
    await expect(room.locator('[data-adog]').first()).toBeVisible();
    const boxes = () => page.locator('#main').evaluate((c) => [...c.querySelectorAll('[data-adog]')].map((r) => ['[data-dog-open]', '[data-move-dog]', '[data-awchip],[data-awchip-none]', '[data-awsz]']
      .map((s) => { const b = r.querySelector(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width)]; })));   // page, not screen, position
    const before = await boxes();
    expect(before.length).toBeGreaterThan(1);
    for (const r of before) {                                                          // Move… and the size/chip columns line up row to row
      expect(r[1][0]).toBe(before[0][1][0]); expect(r[1][2]).toBe(before[0][1][2]);
      expect(r[2][0]).toBe(before[0][2][0]); expect(r[3][0]).toBe(before[0][3][0]);
    }
    if (w === 780) break;
    await room.locator('[data-adog="sub-test-dog-1"] [data-move-dog]').click();
    await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
    const st = room.locator('[data-awst="sub-test-dog-1"]');
    await expect(st).toHaveText('Sent, waiting for approval');                         // in the row's own line
    expect(await boxes()).toEqual(before);                                             // nothing moved
  }
});
