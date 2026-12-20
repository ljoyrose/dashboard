// Hub Scan (owner OK 20 Dec 2026, via MASTER): Areas has a Scan button. A dog code opens its card, a room code opens that room;
// a code not on the list says "Code not recognised. Nothing was changed." With one room open, a dog listed in another room says
// "<dog> is not listed in <this room>. Listed in <room>." with Move to <this room>, Open card and Dismiss, and nothing moves until
// Move to <this room>. Invented rows only; nothing live.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

async function openHub(page, guard) {
  setFile(guard.world, 'BLD-qr_tag.csv', 'id,tag,kind,ref_id,active\nqr-1,HUBDOGAA,subject,sub-test-dog-1,true\nqr-2,HUBROOMB,area,area-2,true\n'
    + 'qr-3,HUBOLDCC,subject,sub-test-dog-2,false\nqr-4,HUBTHERM,thermometer,thm-x,true\nqr-5,HUBSITEA,site,site,true\n'
    + 'qr-6,HUBLITTA,litter,lit-test-1,true\nqr-7,HUBOTHER,visitor_card,v-1,true\n');
  setFile(guard.world, 'BLD-thermometer.csv', 'id,tenant_id,name,area_id,made_at,made_by\nthm-x,t,Pretend door,area-2,,\n');
  setFile(guard.world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\nax-2,area-2,free\n');
  setFile(guard.world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\n'
    + 'cap-1,area-1,free,medium,3,2026-01-01,,invented\ncap-2,area-2,free,medium,3,2026-01-01,,invented\n');
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    sent.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'occ-' + sent.length } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  return sent;
}
async function scanCode(page, code) {
  await page.locator('#main [data-hub-scan]').click();
  const box = page.locator('#main [data-hub-scan-box]');
  await box.getByLabel('Type the code').fill(code);
  await box.getByRole('button', { name: 'Open' }).click();
  return box;
}

test('Hub Areas Scan: a dog code opens its card, a room code opens the room, an unknown or retired code changes nothing @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent = await openHub(page, guard);
  await page.evaluate(() => go('areas'));
  await expect(page.locator('#main [data-hub-scan]')).toHaveText('Scan');
  const codes = await page.evaluate(() => { const c = T['BLD-qr_tag.csv']; delete T['BLD-qr_tag.csv']; LOAD.later = 'wait'; return c; });
  let box = await scanCode(page, 'ZZZZZZZZ');                                               // the code list is not read yet: never "not recognised"
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Checking code\u2026');
  await page.evaluate(() => { LOAD.later = 'err'; });                                       // the read failed
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Codes didn\u2019t load. Scan again.');
  await page.evaluate(() => { LOAD.later = 'wait'; });
  await box.getByLabel('Type the code').fill('ZZZZZZZZ');
  await box.getByRole('button', { name: 'Open' }).click();
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Checking code\u2026');
  await page.evaluate((c) => { T['BLD-qr_tag.csv'] = c; LOAD.later = 'ok'; }, codes);      // the list lands: the code is checked with no second scan
  await box.getByRole('button', { name: 'Open' }).click();
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Code not recognised. Nothing was changed.');
  await box.getByLabel('Type the code').fill('HUBOLDCC');                                  // retired: the same answer
  await box.getByRole('button', { name: 'Open' }).click();
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Code not recognised. Nothing was changed.');
  await box.getByLabel('Type the code').fill('not a code');
  await box.getByRole('button', { name: 'Open' }).click();
  await expect(box).toContainText('Code not recognised. Nothing was changed.');
  await box.getByLabel('Type the code').fill('HUBDOGAA');
  await box.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  await page.evaluate(() => go('areas'));
  box = await scanCode(page, 'HUBROOMB');
  await expect(page).toHaveURL(/#\/areas\/area-2$/);
  await expect(page.locator('#main [data-room="area-2"]')).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('Hub Areas Scan with one room open: a dog listed in another room says it is not listed here, with Move to this room, Open card and Dismiss @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent = await openHub(page, guard);
  await page.evaluate(() => go('areas/area-2'));
  await scanCode(page, 'HUBDOGAA');                                                         // Test Dog One, listed in Test Cabin A
  const ask = page.locator('#main [data-listed-in]');
  await expect(ask).toContainText('Test Dog One');
  await expect(ask).toContainText('Test Dog One is not listed in Test Cabin B. Listed in Test Cabin A.');
  await ask.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('#main [data-hub-scan-box]')).toHaveCount(0);
  expect(sent).toHaveLength(0);
  await scanCode(page, 'HUBDOGAA');
  await page.locator('#main [data-listed-in]').getByRole('button', { name: 'Open card' }).click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  expect(sent).toHaveLength(0);
  await page.evaluate(() => go('areas/area-2'));
  await scanCode(page, 'HUBDOGAA');
  await page.locator('#main [data-listed-in]').getByRole('button', { name: 'Move to Test Cabin B' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-2' } });
  await expect(page.locator('#main [data-room="area-2"] [data-adog="sub-test-dog-1"]')).toBeVisible();
  const note = page.locator('#main [data-room="area-2"] [data-move-note]');                 // on the dog's own row, with the hub's Undo
  await expect(note).toContainText(/^Moved to Test Cabin B \d\d:\d\d/);
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-1' } });
});

test('Hub Areas Scan, other known codes: a thermometer opens its room on The round, the site opens Today, a litter its card; never not recognised @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent = await openHub(page, guard);
  await page.evaluate(() => go('areas'));
  await scanCode(page, 'HUBTHERM');
  await expect(page).toHaveURL(/#\/round$/);
  await expect(page.locator('#main [data-area="area-2"].card')).toBeInViewport();
  await page.evaluate(() => go('areas'));
  await scanCode(page, 'HUBSITEA');
  await expect(page).toHaveURL(/#\/today$/);
  await page.evaluate(() => go('areas'));
  await scanCode(page, 'HUBLITTA');
  await expect(page).toHaveURL(/#\/litters\/lit-test-1$/);
  await page.evaluate(() => go('areas'));
  const box = await scanCode(page, 'HUBOTHER');                                             // a kind the hub does not open
  await expect(box.locator('[data-hub-scan-msg]')).toHaveText('Open in the staff app.');
  expect(sent).toHaveLength(0);
});
