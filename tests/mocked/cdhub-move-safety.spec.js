// Move safety (the owner 20 Dec 2026). In a room, tapping a dog's name opens its card and never moves it; the room list
// opens only from its own Move… button. A move is "Moved to X HH:MM" only on the save script's saved, with Undo for 10 s
// (Undo, not confirm), which moves the dog back the same way. A queued answer (waiting for approval) never says Moved:
// the dog stays where it is, the list closes so a second tap cannot send it again. Invented rows only; nothing live.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

async function openHub(page, guard, answer) {
  setFile(guard.world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\nax-2,area-2,free\n');
  setFile(guard.world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\n'
    + 'cap-1,area-1,free,medium,3,2026-01-01,,invented\ncap-2,area-2,free,medium,3,2026-01-01,,invented\n');
  setFile(guard.world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n'
    + 'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,\nr4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,\n');
  const w = guard.world.files.find((x) => x.name === 'BLD-weight.csv' && !x.trashed);
  setFile(guard.world, 'BLD-weight.csv', w.content.replace(/\s*$/, '\n') + 'sub-test-dog-2,2026-03-01,15.0,kg,,,invented\n');   // both dogs medium: a known size
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    sent.push(JSON.parse(route.request().postData() || '{}'));
    const say = Array.isArray(answer) ? answer[Math.min(sent.length, answer.length) - 1] : answer;   // one answer per save, in order
    const body = say === 'refused' ? { ok: false, code: 'REFUSED_TEST', message: 'Refused (test)' } : { ok: true, result: { status: say, id: 'occ-' + sent.length } };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await page.evaluate(() => go('areas'));
  await expect(page.locator('#main [data-room="area-2"]')).toBeVisible();
  return sent;
}
const row = (page, room, dog) => page.locator(`#main [data-room="${room}"] [data-adog="${dog}"]`);

test('a tap on the dog name in a room opens its card and moves nothing; the room list opens only from Move… @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent = await openHub(page, guard, 'saved');
  await expect(page.locator('#main [data-move-panel]')).toHaveCount(0);                  // closed by default
  await row(page, 'area-1', 'sub-test-dog-1').locator('[data-dog-open]').click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-1$/);
  await expect(page.locator('[data-move-panel]')).toHaveCount(0);
  expect(sent).toHaveLength(0);
  await page.goBack();
  const move = row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' });
  expect((await move.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await move.click();
  await expect(page.locator('#main [data-move-panel] [data-move-to="area-2"]')).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('a queued move never says Moved: the dog stays, the list closes, the line says it is waiting for approval @regression @live', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'queued');
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await expect(note).toHaveText('Sent, waiting for approval');
  await expect(page.locator('#main')).not.toContainText('Moved');
  await expect(page.locator('#main [data-move-panel]')).toHaveCount(0);                  // no second tap
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toBeVisible();                     // still listed where it was
  await expect(row(page, 'area-2', 'sub-test-dog-1')).toHaveCount(0);
  await expect(note.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test('a saved move says Moved to the room with Undo; Undo moves the dog back once the save script saves it; Undo lasts 10 s @regression @live', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'saved');
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  await expect(row(page, 'area-2', 'sub-test-dog-1')).toBeVisible();
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await expect(note).toHaveText(/^Moved to Test Cabin B \d{1,2}:\d\d [AP]M ?Undo$/);
  expect(sent[0]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-2' } });
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toBeVisible();
  await expect(row(page, 'area-2', 'sub-test-dog-1')).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-1' } });
  await expect(note).toHaveText(/^Moved to Test Cabin A \d{1,2}:\d\d [AP]M$/);                     // an Undo has no Undo
  // a second move: its Undo goes after 10 s
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  await expect(note.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.evaluate(() => { MOVE_NOTE.at -= 11000; moveNote(); });
  await expect(note.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await expect(note).toHaveText(/^Moved to Test Cabin B \d{1,2}:\d\d [AP]M$/);
});

test('Off-site from a room: the dog leaves the room at once with Undo, and Undo puts it back @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'saved');
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-off]').click();
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toHaveCount(0);
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await expect(note).toHaveText(/^Moved \d{1,2}:\d\d [AP]M ?Undo$/);
  expect(sent[0]).toMatchObject({ table: 'occupancy_out', fields: { subject_id: 'sub-test-dog-1' } });
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toBeVisible();
  expect(sent[1]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-1' } });
});

// Review of the move list (20 Dec 2026): a waiting Off-site closes the list like a waiting room move, and a waiting line
// stays on every redraw of the page until the page is left.
test('a queued Off-site closes the list, and the waiting line stays when Areas redraws @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'queued');
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-off]').click();
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await expect(note).toHaveText('Sent, waiting for approval');
  await expect(page.locator('#main [data-move-panel]')).toHaveCount(0);                  // no second tap
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toHaveCount(0);                   // the owner's change shows at once
  await page.evaluate(() => go('areas', false));                                          // a redraw keeps it
  await expect(note).toHaveText('Sent, waiting for approval');
  await page.evaluate(() => go('areas', false));
  await expect(note).toHaveText('Sent, waiting for approval');
  await page.evaluate(() => { location.hash = '#/dogs'; });
  await expect(page).toHaveURL(/#\/dogs$/);
  await page.evaluate(() => { location.hash = '#/areas'; });
  await expect(page.locator('#main [data-room="area-1"]')).toBeVisible();
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toHaveCount(0);                   // still off site while it waits
  await expect(note).toHaveCount(0);                                                      // leaving the page ends it
  expect(sent).toHaveLength(1);
});

test('a queued move answered while another page is open keeps its waiting line on return to Areas @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'queued');
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => { await gate; return route.fallback(); });   // the answer waits
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  await page.evaluate(() => { location.hash = '#/dogs'; });                               // another page opened during the save
  await expect(page).toHaveURL(/#\/dogs$/);
  release();
  await expect.poll(() => page.evaluate(() => !!(MOVE_NOTE && MOVE_NOTE.text === 'Sent, waiting for approval'))).toBe(true);
  await page.evaluate(() => go('dogs', false));                                            // a redraw of the page open is not leaving it
  await page.evaluate(() => { location.hash = '#/areas'; });
  await expect(page.locator('#main [data-room="area-1"] [data-move-note]')).toHaveText('Sent, waiting for approval');
  expect(sent).toHaveLength(1);
});

test('a waiting line keeps on a redraw when the address has a query @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'queued');
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await expect(note).toHaveText('Sent, waiting for approval');
  expect(await page.evaluate(() => { history.replaceState(history.state, '', '#/areas?from=test'); return movePage(); })).toBe('areas');
  await page.evaluate(() => go('areas', false));
  await expect(note).toHaveText('Sent, waiting for approval');
  expect(sent).toHaveLength(1);
});

test('an Undo the save script refuses keeps the dog where it is and brings Undo back @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, ['saved', 'refused', 'saved']);
  await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  const note = page.locator('#main [data-room="area-1"] [data-move-note]');
  await note.getByRole('button', { name: 'Undo' }).click();
  await expect(note).toContainText('Refused (test)');
  await expect(note).not.toContainText('Moved to Test Cabin A');
  await expect(row(page, 'area-2', 'sub-test-dog-1')).toBeVisible();                     // not moved back
  await note.getByRole('button', { name: 'Undo' }).click();                               // Undo again, now saved
  await expect(row(page, 'area-1', 'sub-test-dog-1')).toBeVisible();
  await expect(note).toHaveText(/^Moved to Test Cabin A \d{1,2}:\d\d [AP]M$/);
  expect(sent).toHaveLength(3);
});

test('Undo on the dog card moves it back once and offers no second Undo @regression', async ({ page, guard }) => {
  const sent = await openHub(page, guard, 'saved');
  await page.evaluate(() => { location.hash = '#/dogs/sub-test-dog-1'; });
  const card = page.locator('#main .dc[data-dog="sub-test-dog-1"]');
  await card.locator('[data-cabin-move]').first().click();
  await page.locator('#main [data-move-panel] [data-move-to="area-2"]').click();
  const line = page.locator('#main .dc[data-dog="sub-test-dog-1"] [data-k="moved"]');
  await expect(line).toHaveText(/^Moved to Test Cabin B \d{1,2}:\d\d [AP]M ?Undo$/);
  await line.getByRole('button', { name: 'Undo' }).click();
  await expect(line).toHaveText(/^Moved to Test Cabin A \d{1,2}:\d\d [AP]M$/);
  await expect(page.locator('#main [data-move-undo]')).toHaveCount(0);                    // an Undo has no Undo
  expect(sent).toHaveLength(2);
  expect(sent[1]).toMatchObject({ table: 'occupancy', fields: { subject_id: 'sub-test-dog-1', area_id: 'area-1' } });
});

// The owner 20 Dec 2026, "can't get back to area": the name opens the dog's card; Back returns to Areas where it was.
test('Back from a dog card opened from its name returns to Areas at the same scroll position @regression', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await openHub(page, guard, 'saved');
  const name = row(page, 'area-2', 'sub-test-dog-2').locator('[data-dog-open]');
  await expect.poll(() => name.evaluate((el) => { scrollTo(0, el.getBoundingClientRect().top + scrollY - 150); return scrollY; })).toBeGreaterThan(100);   // scrolled, not at the top (once the page has drawn)
  await page.waitForTimeout(300);
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(100);
  await name.click();
  await expect(page).toHaveURL(/#\/dogs\/sub-test-dog-2$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/areas$/);
  await expect(name).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 3);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
});

test.describe('with the service worker running', () => {
  test.use({ serviceWorkers: 'allow' });
  test('with no signal, once the page files are kept, the Move button opens the room list: move-list.js comes from the kept copy @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/);
    await page.goto('cdhub/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match(new URL('move-list.js', location.href).pathname)))).toBe(true);
    await page.context().route(/\/cdhub\/move-list\.js/, (route) => route.abort('internetdisconnected'));   // no network for it
    const fromSw = [];
    page.on('response', (r) => { if (/\/cdhub\/move-list\.js/.test(r.url())) fromSw.push(r.fromServiceWorker()); });
    await openHub(page, guard, 'saved');
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.context().setOffline(true);
    await row(page, 'area-1', 'sub-test-dog-1').getByRole('button', { name: 'Move…' }).click();
    await expect(page.locator('#main [data-move-panel] [data-move-to="area-2"]')).toBeVisible();
    expect(fromSw.length).toBeGreaterThan(0);
    expect(fromSw.every(Boolean)).toBe(true);
    await page.context().setOffline(false);
  });
});
