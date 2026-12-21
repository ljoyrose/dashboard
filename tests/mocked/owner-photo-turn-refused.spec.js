// Photo turn refused (17 Dec 2026, save audit): a turn the save script refuses never stays on screen looking saved.
// The picture goes back to the turn in force and Save hides; the message says why. Invented rows only (Dog A).
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');


const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

async function open(page, guard, answer) {
  const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, URL_);
  const sent = [], net = { down: false, wait: null };   // answer: an object, or a function of the request body
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (net.down) return route.abort('internetdisconnected');
    sent.push(b);
    if (net.wait) await net.wait;
    const a = typeof answer === 'function' ? answer(b) : answer;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(a) });
  });
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', ['sub-a,t,Dog A,Male,2021-03-02,Stud,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEturnPhoto01,,image/jpeg,,,2026-06-01,,camera,owner,2026-06-01T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on', [
    'm1,t,subjects,sub-a,files,fil-1,main,,,2026-06-01,,dog card,owner,2026-06-01T10:00:00Z']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.main,Main photo,2026-01-01,Pretend,,,,', 'k2,t,photo.rotate.fil-1,90,2026-01-01,Pretend,,,,']));
  w.file('DRIVEturnPhoto01', 'DRIVEturnPhoto01.png', '', { mimeType: 'image/png' });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  const card = page.locator('.dc[data-dog="sub-a"]'), img = card.locator('img.dogphoto');
  await expect(img).toHaveAttribute('data-rot', '90');
  await card.locator('[data-photo-open]').click();
  await card.locator('[data-turn="1"]').click();
  await expect(img).toHaveAttribute('data-rot', '180');
  return { sent, net, card, img, save: card.locator('[data-turn-save]') };
}

test('photo turn: a refused Save puts the picture back to the turn in force and says Not saved @regression @live', async ({ page, guard }) => {
  const { sent, card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  await test.step('live: a refused turn goes back to the saved turn, with Not saved next to the buttons', async () => {
    await save.click();
    await expect(card.locator('[data-photo-msg]')).toHaveText('Not saved: The value is not allowed.');
    await expect(img).toHaveAttribute('data-rot', '90');
    await expect(save).toBeHidden();
  });
  expect(sent).toHaveLength(1);
});

test('photo turn: already turned today puts the picture back and says Not turned @regression', async ({ page, guard }) => {
  const { card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'Please check the highlighted fields.', fields: { effective_from: 'This rule already has a version from 2026-11-16.' } });
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: already turned today. Try again tomorrow.');
  await expect(img).toHaveAttribute('data-rot', '90');
  await expect(save).toBeHidden();
});

// Bugbot on PR 1445 (19 Dec 2026): the screen never shows a turn the save script did not confirm.
// A turn kept on this device (no signal) and refused later goes back to the turn in force, with the reason.
test('photo turn: a turn kept on this device and refused later goes back to the turn in force @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the turn is kept with no signal on purpose
  let answer = { ok: false, code: 'INVALID', message: 'The value is not allowed.' };
  const { net, card, img, save } = await open(page, guard, () => answer);
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  await expect(img).toHaveAttribute('data-rot', '180');   // kept: still turned while it waits
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(img).toHaveAttribute('data-rot', '90');
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: The value is not allowed.');
  await expect(save).toBeHidden();
});

// A kept turn saved later becomes the turn in force here, so a later refusal puts back that turn, not an older one.
test('photo turn: a kept turn saved later is the one a later refusal puts back @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the turn is kept with no signal on purpose
  let answer = { ok: true, result: { status: 'saved', id: 'k9', at: '2026-12-19T10:00:00Z' } };
  const { net, card, img, save } = await open(page, guard, () => answer);
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(card.locator('[data-photo-msg]')).toHaveText(/^Saved /);
  answer = { ok: false, code: 'INVALID', message: 'The value is not allowed.' };
  await card.locator('[data-turn="1"]').click();
  await expect(img).toHaveAttribute('data-rot', '270');
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not saved: The value is not allowed.');
  await expect(img).toHaveAttribute('data-rot', '180');   // the turn saved earlier, not the older 90
});

// The turn arrows wait while a save is on its way, so a refusal can only put back the turn that was being saved.
test('photo turn: the turn arrows wait while a save is on its way @regression', async ({ page, guard }) => {
  let release;
  const { net, card, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  net.wait = new Promise((r) => { release = r; });
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Saving\u2026');
  await expect(card.locator('[data-turn="1"]')).toBeDisabled();
  await expect(card.locator('[data-turn="-1"]')).toBeDisabled();
  release();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not saved: The value is not allowed.');
  await expect(card.locator('[data-turn="1"]')).toBeEnabled();
});

// The code that sets a kept turn right is a lazy file kept at install, so it loads from the kept copy, not the network.
test.describe('with the service worker running', () => {
  test.use({ serviceWorkers: 'allow' });
  test('photo turn: a kept turn refused later is put back by code from the kept copy, with no network for it @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/);
    await page.goto('cdhub/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match(new URL('photo-turn-settle.js', location.href).pathname)))).toBe(true);
    const { net, card, img } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    net.down = true;
    await card.locator('[data-turn-save]').click();
    await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
    const fromSw = [];
    page.on('response', (r) => { if (/\/cdhub\/photo-turn-settle\.js/.test(r.url())) fromSw.push(r.fromServiceWorker()); });
    await page.context().route(/\/cdhub\/photo-turn-settle\.js/, (route) => route.abort('internetdisconnected'));   // no network for it
    net.down = false;
    await page.evaluate(() => hubFlush());
    await expect(img).toHaveAttribute('data-rot', '90');
    await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: The value is not allowed.');
    expect(fromSw).toEqual([true]);
  });
});

// If the code that sets a kept turn right cannot load, the card says so instead of keeping a turn that was never confirmed.
test('photo turn: a kept turn answered when its settle code cannot load says to reload @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to load resource|photo-turn-settle/);
  const { net, card } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  net.down = true;
  await card.locator('[data-turn-save]').click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  await page.route(/\/cdhub\/photo-turn-settle\.js/, (route) => route.abort('failed'));
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: reload the page to see the saved turn.');
});

// A newer turn saved while an older kept turn waits owns the card message: the older turn's answer cannot overwrite it.
test('photo turn: a later saved turn keeps its Saved message when an earlier kept turn is refused @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the first turn is kept with no signal on purpose
  let n = 0;
  const { net, card, img, save } = await open(page, guard, (b) => (b.table === 'breeding_rule' && n++ === 0)
    ? { ok: true, result: { status: 'saved', id: 'k9', at: '2026-12-19T10:00:00Z' } }
    : { ok: false, code: 'INVALID', message: 'Already turned today.' });
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  net.down = false;
  await card.locator('[data-turn="1"]').click();
  await expect(img).toHaveAttribute('data-rot', '270');
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('\u2713 Saved');
  await page.evaluate(() => hubFlush());
  await expect.poll(() => n).toBeGreaterThan(1);
  await expect(card.locator('[data-photo-msg]')).toHaveText('\u2713 Saved');
  await expect(img).toHaveAttribute('data-rot', '270');
});

// An arrow press starts no save, so a kept turn answered later still writes its reason on the card.
test('photo turn: an arrow press after a kept turn still shows that turn\'s refusal @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the turn is kept with no signal on purpose
  const { net, card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  net.down = false;
  await card.locator('[data-turn="1"]').click();
  await expect(img).toHaveAttribute('data-rot', '270');
  await page.evaluate(() => hubFlush());
  await expect(img).toHaveAttribute('data-rot', '90');
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: The value is not allowed.');
});

// The cards can redraw while a save is on its way (a batch of records landing); a turn that saves shows turned on the redrawn card.
test('photo turn: a turn saved while the cards redraw shows turned on the redrawn card @regression', async ({ page, guard }) => {
  let release;
  const { net, card } = await open(page, guard, { ok: true, result: { status: 'saved', id: 'k9', at: '2026-12-19T10:00:00Z' } });
  net.wait = new Promise((r) => { release = r; });
  await card.locator('[data-turn-save]').click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Saving\u2026');
  await page.evaluate(() => drawDogs());
  release();
  await expect(page.locator('.dc[data-dog="sub-a"] img.dogphoto')).toHaveAttribute('data-rot', '180');
});

// "Already in the records" means the turn did save: it joins the list, so a redraw still shows it turned.
test('photo turn: a save answered already in the records counts as saved and stays turned after a redraw @regression', async ({ page, guard }) => {
  const { card, save } = await open(page, guard, { ok: false, code: 'DUPLICATE', message: 'Already saved.' });
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Saved (already in the records)');   // what the save script said, never a bare Saved
  await expect(save).toBeHidden();
  await page.evaluate(() => drawDogs());
  await expect(page.locator('.dc[data-dog="sub-a"] img.dogphoto')).toHaveAttribute('data-rot', '180');
});

// Review 21 Dec 2026: the save script answers a turn already saved today as a repeat (saved, nothing written) even when a
// later turn the same day replaced it. Turned 180 then back to 90 the same day: the records keep 180, so 90 never shows as saved.
const REPEAT = { ok: true, result: { status: 'saved', id: 'k-am', at: '', repeat: true } };
async function laterToday(page) {
  await page.evaluate(() => { const d = todayLondon(); T['BLD-breeding_rule.csv'].push(
    { id: 'k-am', rule_key: 'photo.rotate.fil-1', value: '180', effective_from: d, source: 'Turned on the dog card', note: '', set_at: '' },
    { id: 'k-pm', rule_key: 'photo.rotate.fil-1', value: '270', effective_from: d, source: 'Turned on the dog card', note: '', set_at: '' }); });
}
test('photo turn: a repeat of a turn a later turn today replaced is not shown as saved @regression', async ({ page, guard }) => {
  const { card, img, save } = await open(page, guard, REPEAT);
  await laterToday(page);   // today: 180 then 270; the picture shows 180 again (the arrows), and the script says it is a repeat
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: a later turn today stands. Try tomorrow.');
  await expect(img).toHaveAttribute('data-rot', '270');   // the turn in force, never the repeat
  await expect(save).toBeHidden();
});
test('photo turn: a kept turn answered as a repeat a later turn replaced goes back to the turn in force @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // kept with no signal on purpose
  const { net, card, img, save } = await open(page, guard, REPEAT);
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  await laterToday(page);
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(card.locator('[data-photo-msg]')).toHaveText('Not turned: a later turn today stands. Try tomorrow.');
  await expect(img).toHaveAttribute('data-rot', '270');
  await expect(save).toBeHidden();
});
// Review 21 Dec 2026: if the settle code cannot load, a kept turn that was saved never says Not turned.
test('photo turn: a kept turn saved when its settle code cannot load says Saved and stays turned @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to load resource|photo-turn-settle/);
  const { net, card, img } = await open(page, guard, { ok: true, result: { status: 'saved', id: 'k9', at: '2026-12-21T10:00:00Z' } });
  net.down = true;
  await card.locator('[data-turn-save]').click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  await page.route(/\/cdhub\/photo-turn-settle\.js/, (route) => route.abort('failed'));
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(card.locator('[data-photo-msg]')).toHaveText('\u2713 Saved');
  await expect(img).toHaveAttribute('data-rot', '180');
  await page.evaluate(() => drawDogs());   // the saved row is in the list: a redraw keeps the turn
  await expect(page.locator('.dc[data-dog="sub-a"] img.dogphoto')).toHaveAttribute('data-rot', '180');
});

// Review of the fix (21 Dec 2026): a kept turn answered "waiting for approval" says so, not "a later turn today stands".
test('photo turn: a kept turn answered waiting for approval says so, never that a later turn stands @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // kept with no signal on purpose
  const { net, card, img, save } = await open(page, guard, { ok: true, result: { status: 'queued', id: 'q1' } });
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(card.locator('[data-photo-msg]')).toHaveText('Sent, waiting for approval');
  await expect(img).toHaveAttribute('data-rot', '90');   // not in force until approved
  await expect(save).toBeHidden();
});
// A repeat of a row this page has not read (saved from another device today): the page cannot tell which turn is in force,
// so it never says Saved.
test('photo turn: a repeat of a row this page has not read never says Saved @regression', async ({ page, guard }) => {
  const { card, save } = await open(page, guard, { ok: true, result: { status: 'saved', id: 'k-other-device', at: '', repeat: true } });
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText('Already saved today. Reload to see the turn in force.');
  await expect(save).toBeHidden();
});
// When the settle code cannot load, Save is hidden too once the answer is in.
test('photo turn: a kept turn refused when its settle code cannot load hides Save @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to load resource|photo-turn-settle/);
  const { net, card, img, save } = await open(page, guard, { ok: false, code: 'INVALID', message: 'The value is not allowed.' });
  net.down = true;
  await save.click();
  await expect(card.locator('[data-photo-msg]')).toHaveText(/Not sent yet/);
  await page.route(/\/cdhub\/photo-turn-settle\.js/, (route) => route.abort('failed'));
  net.down = false;
  await page.evaluate(() => hubFlush());
  await expect(img).toHaveAttribute('data-rot', '90');
  await expect(save).toBeHidden();
});
