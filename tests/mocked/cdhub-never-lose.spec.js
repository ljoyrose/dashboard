// Never lose an entry (OV12 20 Nov 2026): a save that gets no answer (the phone slept, the signal blinked) is kept on the
// phone and sent again with the SAME request id. Pretend script, invented dogs and rooms; the codes are made up.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAmElEQVR4nO3QMREAIBDAsJeDJnTiD2RkoEP2XufsdX82OkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAK0BOkBrgA7QGqADtAboAO0BRAlSDuvH3FYAAAAASUVORK5CYII=', 'base64');
const WHO = { 'river-staff-441': 'River', 'moss-staff-882': 'Moss' };

const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

function rooms(world) {
  setFile(world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\nax-2,area-2,free\n');
  setFile(world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\n'
    + 'cap-1,area-1,free,small,4,2026-01-01,,invented\ncap-2,area-1,free,medium,3,2026-01-01,,invented\n'
    + 'cap-3,area-1,free,medium + pups,1,2026-01-01,,invented\ncap-4,area-2,free,medium,3,2026-01-01,,invented\n');
  setFile(world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n'
    + 'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,\nr4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,\n');
  world.file('drv-photo-new', 'new.png', '', { mimeType: 'image/png' });
  world.byId('drv-photo-new').thumbnailLink = 'https://example.com/pretend-dog-new.png';
}

function answer(body) {
  // 16 Nov 2026: a signed-in hub first sends its Google sign-in; these pretend staff are not owners, so the script says
  // so and the hub asks for the staff code (as the real script does when the account is not on the owner list).
  if (!body.code) return body.google_token
    ? { ok: false, code: 'GOOGLE_NOT_OWNER', message: 'This Google account is not on the owner list. Enter your staff code. Nothing was saved.' }
    : { ok: false, code: 'NO_CODE', message: 'Enter your staff code.' };
  const who = WHO[body.code];
  if (!who) return { ok: false, code: 'BAD_CODE', message: 'That staff code was not recognised.' };
  if (body.action === 'file_add') return { ok: true, result: { status: 'saved', id: 'fil-new', drive_file_id: 'drv-photo-new', who, at: '2026-11-13T10:00:00+00:00' } };
  if (body.action === 'link_add') return { ok: true, result: { status: 'saved', id: 'lnk-new', who, at: '2026-11-13T10:00:00+00:00' } };
  if (body.action === 'dog_photo') return { ok: true, result: { status: 'saved', subject_id: body.fields.subject_id, file_id: 'drv-photo-new', who, at: '2026-11-13T10:00:00+00:00' } };
  return { ok: true, result: { status: 'saved', id: 'occ-new', who, at: '2026-11-13T10:00:00+00:00' } };
}


test('a save with no answer is kept on the phone, says "Not sent yet", and Send now delivers it with the same request id', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  rooms(guard.world);
  const sent = [];
  let reachable = false;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.code) sent.push(body);
    if (body.code && !reachable) return route.abort('failed');   // the phone dropped it
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(body)) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  const dlg = page.getByRole('dialog', { name: 'Staff code' });
  await dlg.getByLabel('Your staff code').fill('river-staff-441');
  await dlg.getByRole('button', { name: 'Use this code' }).click();

  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-waiting="1"]')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('check your connection');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'));
  expect(kept).toHaveLength(1);
  expect(JSON.stringify(kept)).not.toContain('river-staff-441');   // the code is never kept with an entry
  expect(kept[0].body).toMatchObject({ table: 'occupancy', action: 'add', fields: { subject_id: 'sub-test-pup-1', area_id: 'area-1' } });

  reachable = true;
  await bar.locator('[data-outbox-send]').click();
  await expect(bar).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  const ids = sent.map((b) => b.request_id);
  expect(ids.length).toBeGreaterThanOrEqual(2);
  expect(new Set(ids).size).toBe(1);   // every try is the same entry: the script can never save it twice
  expect(sent[sent.length - 1].code).toBe('river-staff-441');
});

test('a validation failure with no code is not retried; one job is one notice, with Clear all and Show what is wrong @regression', async ({ page }) => {
  let calls = 0;
  await page.route(SINK, async (route) => {
    calls += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, message: 'Some details need fixing', fields: { happened_at: 'That is more than 7 days ago.' } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  await page.evaluate(() => Promise.all([
    sinkSend({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'exercise_all-1', outcome: 'ok' } }),
    sinkSend({ table: 'check_log', action: 'add_site', fields: { check_type_id: 'exercise_all-1', outcome: 'ok' } })
  ]));
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(1);
  await expect(bar.locator('[data-outbox-refused]')).toContainText('exercise_all-1');
  await expect(bar.locator('[data-outbox-refused]')).toContainText('2 times');
  await expect(bar.locator('[data-outbox-refused]')).toContainText('happened at');
  await expect(bar.locator('[data-outbox-refused]')).not.toContainText('Enter it again');
  await expect(bar.getByRole('button', { name: 'Clear all' })).toBeVisible();
  await expect(bar.getByRole('button', { name: /Show what.s wrong/ })).toBeVisible();
  await bar.getByRole('button', { name: /Show what.s wrong/ }).click();
  await expect(bar.locator('[data-outbox-detail]')).toContainText('more than 7 days ago');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  const seen = calls;
  await page.waitForTimeout(1500);
  expect(calls).toBe(seen);
  await bar.getByRole('button', { name: 'Clear all' }).click();
  await bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click();   // Clear all asks first (4 Dec 2026)
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-aside]')).toBeVisible();   // kept aside on this phone, with Undo
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
});

test('a link the script says has already ended is not kept and is not listed as Not saved @regression', async ({ page }) => {
  let calls = 0;
  await page.route(SINK, async (route) => {
    calls += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NOT_ALLOWED', message: 'That link has already ended.' }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  const j = await page.evaluate(() => sinkSend({ action: 'link_end', fields: { id: 'lnk-p0174', to_date: '2026-11-24', reason: 'Replaced by edited copy' } }));
  expect(j.ok).toBe(false);
  await expect(page.locator('#hub-outbox')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
  const seen = calls;
  await page.waitForTimeout(1500);
  expect(calls).toBe(seen);
});

test('a photo link the script cannot find is listed once and is not sent again @regression', async ({ page }) => {
  let calls = 0;
  await page.route(SINK, async (route) => {
    calls += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NOT_FOUND', message: 'That record was not found, so nothing was saved.' }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  await page.evaluate(() => sinkSend({ action: 'link_add', fields: { from_table: 'subjects', from_id: 'sub-asia', role: 'gallery', to_table: 'files', to_id: 'fil-new' } }));
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(1);
  await expect(bar.locator('[data-outbox-refused]')).toContainText('That record was not found, so nothing was saved.');
  await expect(bar.locator('[data-outbox-refused]')).not.toContainText('Enter it again');
  await expect(bar.locator('[data-outbox-waiting]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  const seen = calls;
  await page.waitForTimeout(1500);
  expect(calls).toBe(seen);
});

test('a refusal (a check failed) is not kept: it is listed as Not saved with the reason, and OK clears it', async ({ page, guard }) => {
  rooms(guard.world);
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    const ans = body.code ? { ok: false, code: 'INVALID', message: 'Some details need fixing before this can be saved.', fields: { area_id: 'That room is full.' } } : answer(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  const dlg = page.getByRole('dialog', { name: 'Staff code' });
  await dlg.getByLabel('Your staff code').fill('river-staff-441');
  await dlg.getByRole('button', { name: 'Use this code' }).click();
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-refused]')).toContainText('Not saved');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  await bar.locator('[data-outbox-ok]').click();
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-aside]')).toBeVisible();   // OK keeps it aside on this phone, with Undo (4 Dec 2026)
});

// ITEMS2 / OV12 22 Nov 2026: saves typed faster than they send go as one list save. A script with no list save yet
// answers "Unknown action": nothing is refused or lost, the same entries go one by one. Form answers go with their item.
async function listPage(page, oldScript) {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    let out;
    if (body.action === 'add_many') {
      out = oldScript ? { ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' }
        : { ok: true, result: { status: 'many', items: body.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-' + i } })) } };
    } else out = { ok: true, result: { status: 'saved', id: 'clg-one' } };
    await new Promise((r) => setTimeout(r, 150));   // a slow script, so the later saves wait in line together
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  const answers = await page.evaluate(() => Promise.all([
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-a', outcome: 'ok' } }),
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-b', outcome: 'ok' }, values: { weight: '12.5' } }),
    sinkSend({ table: 'check_log', action: 'add', fields: { check_type_id: 'cty-c', outcome: 'ok' } })
  ]));
  return { sent, answers };
}

test('a script with no list save yet: the list is answered "Unknown action", nothing is refused or lost, each goes one by one', async ({ page }) => {
  const { sent, answers } = await listPage(page, true);
  expect(answers.map((a) => a.ok)).toEqual([true, true, true]);
  expect(sent.filter((b) => b.action === 'add_many')).toHaveLength(1);
  const adds = sent.filter((b) => b.action === 'add').map((b) => b.fields.check_type_id).sort();
  expect(adds).toEqual(['cty-a', 'cty-b', 'cty-c']);
  expect(sent.find((b) => b.action === 'add' && b.fields.check_type_id === 'cty-b').values).toEqual({ weight: '12.5' });
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
  await expect(page.locator('#hub-outbox')).toBeHidden();
});

test('Send now sends the kept round taps as one list, not one at a time @regression', async ({ page }) => {
  const sent = [];
  const urls = [];
  page.on('request', (r) => { if (r.method() === 'POST') urls.push(r.url()); });
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    const out = body.action === 'add_many'
      ? { ok: true, result: { status: 'many', items: (body.items || []).map((it) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'clg-x' } })) } }
      : { ok: true, result: { status: 'saved', id: 'clg-one' } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    const items = ['a', 'b', 'c'].map((k) => ({
      id: 'cd-kept-' + k + '00001',
      at: new Date().toISOString(),
      body: { v: 1, request_id: 'cd-kept-' + k + '00001', table: 'check_log', action: 'add', fields: { check_type_id: 'cty-' + k, subject_id: 'sub-' + k, outcome: 'recorded' } }
    }));
    localStorage.setItem('cdhub.outbox', JSON.stringify(items));
    hubStopSending();
    hubChipOpen = true;   // R4: stopped shows a chip; open it to reach Send now
    hubBoxDraw();
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-waiting="3"]')).toContainText('held on this phone, not sent');   // stopped (3 Dec 2026 wording)
  await bar.locator('[data-outbox-send]').click();
  await expect(bar).toBeHidden();
  expect(sent.map((b) => b.action), urls.join('\n')).toEqual(['add_many']);
  expect(sent[0].items.map((it) => it.fields.check_type_id).sort()).toEqual(['cty-a', 'cty-b', 'cty-c']);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

test('a list save keeps each item\'s form answers', async ({ page }) => {
  const { sent, answers } = await listPage(page, false);
  expect(answers.map((a) => a.ok)).toEqual([true, true, true]);
  const many = sent.find((b) => b.action === 'add_many');
  expect(many).toBeTruthy();
  const b = many.items.find((it) => it.fields.check_type_id === 'cty-b');
  expect(b.values).toEqual({ weight: '12.5' });
  expect(many.items.filter((it) => it.values)).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// SIGN IN AGAIN (the owner 22 Nov 2026): the owner saves with her Google sign-in, which lasts about an hour. When it has
// ended, a save is kept on the phone (never lost, never "Not saved"), the line asks her to sign in again, and once she
// has, it goes by itself, saved once.
test('owner sign-in ends: the save is kept, the line says sign in again, and it is saved once after signing in again', async ({ page, guard }) => {
  rooms(guard.world);
  const saved = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    let ans;
    if (body.google_token) { saved.push(body.request_id); ans = { ok: true, result: { status: 'saved', id: 'occ-new', who: 'Owner', at: '2026-11-13T10:00:00+00:00' } }; }
    else ans = answer(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  // the hour is up: the sign-in has ended on this phone
  const hold = await page.evaluate(() => { window.hubExpiryCheck = () => {}; const e = TOKEN_EXP; TOKEN_EXP = 0; return e; });   // this test is about the save; the signed-out screen has its own spec
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  // 2 Dec 2026: the owner's device never asks for (or falls back to) a staff code: it asks to sign in again
  await expect(page.getByRole('dialog', { name: 'Sign in again' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Staff code' })).toHaveCount(0);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-waiting="1"][data-outbox-sign-in]')).toContainText('sign in again');
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'));
  expect(kept).toHaveLength(1);
  expect(JSON.stringify(kept)).not.toContain('pretend-token');
  // waiting by itself never asks for a code
  await page.evaluate(() => hubFlush());
  await expect(page.getByRole('dialog', { name: 'Staff code' })).toHaveCount(0);
  expect(saved).toHaveLength(0);
  // signed in again: it goes by itself, once
  await page.evaluate((e) => { TOKEN_EXP = e; return hubFlush(); }, hold);
  await expect(bar).toBeHidden();
  expect(saved).toEqual([kept[0].id]);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// QUIET RENEWAL: an owner Google sign-in ends mid-round. The hub renews it without a prompt and the kept save goes by
// itself, saved once, with the screen left as it is (no reload). If Google cannot renew quietly, the line keeps asking to
// sign in again, the page stays as it is, and Google is not asked again for 5 minutes.
async function ownerRound(page, guard, saved) {
  rooms(guard.world);
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    let ans;
    if (body.google_token) { saved.push({ id: body.request_id, token: body.google_token }); ans = { ok: true, result: { status: 'saved', id: 'occ-new', who: 'Owner', at: '2026-11-13T10:00:00+00:00' } }; }
    else ans = answer(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  await page.evaluate(() => { document.querySelector('.dc[data-dog="sub-test-pup-1"]').dataset.sameNode = '1'; TOKEN_EXP = 0; });
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  await expect(page.getByRole('dialog', { name: 'Sign in again' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Staff code' })).toHaveCount(0);
  await expect(page.locator('#hub-outbox [data-outbox-waiting="1"][data-outbox-sign-in]')).toContainText('sign in again');
  return JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox') || '[]'));
}

test('owner sign-in ends mid-round: it is renewed quietly and the kept save goes by itself, once, with no reload @live', async ({ page, guard }) => {
  const saved = [];
  const kept = await ownerRound(page, guard, saved);
  expect(kept).toHaveLength(1);
  expect(saved).toHaveLength(0);
  await page.evaluate(() => { window.__GIS_MODE = 'silent-ok'; hubRenewAt = 0; });
  const before = await page.evaluate(() => window.__GIS_CALLS.request);
  await page.evaluate(() => hubFlush());   // the minute retry: the save waits for a sign-in, so the hub renews it
  await expect(page.locator('#hub-outbox')).toBeHidden();
  expect(saved).toEqual([{ id: kept[0].id, token: 'FAKE-TEST-TOKEN' }]);
  expect(await page.evaluate(() => window.__GIS_CALLS.request)).toBe(before + 1);
  expect(await page.evaluate(() => window.__GIS_LAST_REQUEST.prompt)).toBe('');   // no pop-up, no account chooser
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  await expect(page.locator('.dc[data-dog="sub-test-pup-1"][data-same-node="1"]')).toHaveCount(1);   // screen not redrawn
});

// 2 Dec 2026 (the owner: "if I'm logged out I should not see [anything] and only see the login screen"): once the hour
// has run out and a quiet renewal fails, the page drops to the sign-in screen. Before, the page stayed as it was.
test('owner sign-in ends and cannot be renewed quietly: the save stays kept, only the sign-in shows, Google is not asked again for 5 minutes', async ({ page, guard }) => {
  const saved = [];
  const kept = await ownerRound(page, guard, saved);
  await page.evaluate(() => { window.__GIS_MODE = 'ok'; hubRenewAt = 0; });   // 'ok': a prompt-less request fails
  const before = await page.evaluate(() => window.__GIS_CALLS.request);
  await page.evaluate(() => hubFlush());
  await expect.poll(() => page.evaluate(() => hubRenewing)).toBe(false);
  await page.evaluate(() => hubFlush());
  expect(await page.evaluate(() => window.__GIS_CALLS.request)).toBe(before + 1);   // one quiet try, not one a minute
  await expect(page.locator('#signinbtn')).toBeVisible();   // the sign-in screen, nothing else
  await expect(page.locator('html')).toHaveClass(/dash-locked/);
  await expect(page.locator('.dc[data-dog="sub-test-pup-1"]')).toHaveCount(0);
  await expect(page.locator('body')).toContainText('Anything waiting to send is kept on this device');
  expect(saved).toHaveLength(0);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox') || '[]'))).toHaveLength(kept.length);
});

// OV13 22 Nov 2026: saves took 19-60 s; the first try saved but its answer never came; the resend was answered
// DUPLICATE and the page said "Not saved". A DUPLICATE after a try with no answer means that try saved it.
test('first try saved but its answer was lost: the resend answered DUPLICATE shows as saved, never Not saved', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  rooms(guard.world);
  let tries = 0;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (!body.code) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(body)) });
    tries++;
    if (tries === 1) return route.abort('failed');   // the script saved it; the answer never reached the phone
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.' }) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  const dlg = page.getByRole('dialog', { name: 'Staff code' });
  await dlg.getByLabel('Your staff code').fill('river-staff-441');
  await dlg.getByRole('button', { name: 'Use this code' }).click();
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-waiting="1"]')).toBeVisible();
  // watch what the page does with the answer: delivered as saved (a round reading would tick), not dropped unshown
  await page.evaluate(() => { window.__delivered = []; const real = hubDelivered; hubDelivered = function (it, j) { window.__delivered.push({ id: it.id, ok: !!(j && j.ok) }); return real(it, j); }; });
  await bar.locator('[data-outbox-send]').click();
  await expect(bar).toBeHidden();
  const kept = await page.evaluate(() => window.__delivered);
  expect(kept).toHaveLength(1);
  expect(kept[0].ok).toBe(true);
  await expect(page.locator('body')).not.toContainText('Not saved');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
  expect(tries).toBe(2);
});

test('temps never wait for Present rows: a kept temperature reading goes in its own lane, with the first requests, on a script with no list save @live', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    const out = body.action === 'add_many' ? { ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' }   // the live script before the list save
      : { ok: true, result: { status: 'saved', id: 'row-one' } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    const at = (m) => new Date(Date.now() - m * 60000).toISOString();
    const pres = (k, m) => ({ id: 'cd-pres-' + k + '0001', at: at(m), body: { v: 1, request_id: 'cd-pres-' + k + '0001', table: 'check_log', action: 'add', fields: { check_type_id: 'cty-round_presence-1', area_id: 'area-1', covered_ids: 'sub-' + k, outcome: 'recorded' } } });
    const temp = { id: 'cd-temp-a0001', at: at(1), body: { v: 1, request_id: 'cd-temp-a0001', table: 'area_reading', action: 'add', fields: { area_id: 'area-1', min_c: '12.0', max_c: '15.0' } } };
    localStorage.setItem('cdhub.outbox', JSON.stringify([pres('a', 9), pres('b', 8), temp]));
    hubStopSending();
    hubChipOpen = true;   // R4: stopped shows a chip; open it to reach Send now
    hubBoxDraw();
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-send]').click();
  await expect(bar).toBeHidden();
  // two lanes (30 Nov 2026): the temperature goes at once in its own lane, never behind the Present rows, and never in their list
  expect(sent.slice(0, 2).map((b) => b.request_id)).toContain('cd-temp-a0001');
  const adds = sent.filter((b) => b.action === 'add').map((b) => b.request_id).sort();
  expect(adds).toEqual(['cd-pres-a0001', 'cd-pres-b0001', 'cd-temp-a0001']);
  sent.filter((b) => b.action === 'add_many').forEach((m) => expect(m.items.map((it) => it.request_id)).not.toContain('cd-temp-a0001'));
});

// the owner 29 Nov 2026: 62 kept readings were "not confirmed (over 5 hours)". The script remembers a request id for
// 6 hours at most, so pressing Send could save some twice. A kept entry first pressed 6 hours or more ago is looked up
// in the records first: found = saved, nothing sent; missing = sent.
test('Send on readings not confirmed: each is looked up in the records first; one already saved is not sent again, the missing one is @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    let out;
    if (body.action === 'read') {
      // the records already hold the 3A overnight reading (entered when the first try's answer was lost)
      const rows = [{ id: 'rdg-saved', area_id: 'area-1', thermometer_id: '', period_start: '2026-11-27 00:00', min_c: '12.0', max_c: '18.0', taken_at: '2026-11-27T08:00:00Z' }];
      out = { ok: true, result: { rows: rows.filter((r) => !body.filter || !body.filter.area_id || r.area_id === body.filter.area_id), truncated: false } };
    } else if (body.action === 'add_many') {
      out = { ok: true, result: { status: 'many', items: (body.items || []).map((it) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'rdg-x' } })) } };
    } else out = { ok: true, result: { status: 'saved', id: 'rdg-one', at: new Date().toISOString() } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    const at = new Date(Date.now() - 30 * 3600000).toISOString();   // first pressed 30 hours ago
    const mk = (k, area, ps) => ({ id: 'cd-old-' + k + '000001', at, body: { v: 1, request_id: 'cd-old-' + k + '000001', table: 'area_reading', action: 'add', fields: { area_id: area, period_start: ps, min_c: '12.0', max_c: '18.0' } } });
    localStorage.setItem('cdhub.outbox', JSON.stringify([mk('a', 'area-1', '2026-11-27T00:00:00+00:00'), mk('b', 'area-2', '2026-11-27T00:00:00+00:00')]));
    hubStopSending();
    hubChipOpen = true;   // R4: stopped shows a chip; open it to reach Send now
    hubBoxDraw();
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-old="2"]')).toContainText('not confirmed');
  await bar.locator('[data-outbox-send-old]').click();
  await expect(bar).toBeHidden();
  const reads = sent.filter((b) => b.action === 'read');
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every((b) => b.table === 'area_reading' && b.filter && b.filter.from && b.filter.to)).toBe(true);
  // only the reading the records do not hold is sent
  const adds = sent.filter((b) => b.action === 'add' || b.action === 'add_many').flatMap((b) => (b.items ? b.items : [b]));
  expect(adds.map((b) => b.fields.area_id)).toEqual(['area-2']);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// The owner 30 Nov 2026: a reading was saved as "Emergency" after her Google sign-in ended; nothing on screen said so.
// When a page that was signed in with Google saves with a staff code instead, the top line names whose code it was.
test('a save that went under a staff code after the Google sign-in ended says whose code on the top line @regression @live', async ({ page }) => {
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rdg-1', at: new Date().toISOString(), who: 'Pretend Cover' } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => !!TOKEN && TOKEN_EXP > Date.now());   // the sign-in has finished
  const r = await page.evaluate(async (url) => {
    window.hubExpiryCheck = () => {};   // this test is about whose code a save used; the signed-out screen has its own spec
    TOKEN_EXP = 1;   // the hour-long Google sign-in has ended; the page still remembers it was signed in
    auth.requestSilent = () => false;   // and Google cannot renew it quietly (as on the phone)
    window.sinkGate = async () => ({ ok: true, url, code: 'pretend-cover-code' });
    return sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-1', room_empty: 'yes', period_start: '2026-11-30T12:00:00+00:00' } });
  }, SINK);
  expect(r.ok).toBe(true);
  await expect(page.locator('#hub-outbox [data-outbox-as-code]')).toHaveText('Saved as Pretend Cover (staff code): your Google sign-in has ended. Sign in again to save as yourself.');
});

// 1 Dec 2026: the same, but the hub was opened fresh after the hour had run out (the phone in the morning). The page held
// no sign-in at all, so the line did not show and a reading went under "Emergency" again.
async function openExpired(page, googleSaves) {
  await page.route(SINK, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rdg-1', at: new Date().toISOString(), who: 'Pretend Cover' } }) });
  });
  await page.goto('cdhub/');
  await page.evaluate((g) => {
    DashAuth.save('pretend-old-token', Date.now() - 60000, SCOPE);   // a sign-in this device had, ended a minute ago
    if (g) localStorage.setItem('cdhub.google.saves', '1');
  }, googleSaves);
  await page.reload();
  expect(await page.evaluate(() => TOKEN)).toBeNull();
  return page.evaluate(async (url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'pretend-cover-code' });
    return sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-1', room_empty: 'yes', period_start: '2026-11-30T12:00:00+00:00' } });
  }, SINK);
}
test('opened after the Google sign-in ended: a save under a staff code still says whose code on the top line @regression @live', async ({ page }) => {
  expect((await openExpired(page, true)).ok).toBe(true);
  await expect(page.locator('#hub-outbox [data-outbox-as-code]')).toHaveText('Saved as Pretend Cover (staff code): your Google sign-in has ended. Sign in again to save as yourself.');
});
test('a device whose Google saves were never accepted (a staff member\'s own account) gets no such line after its sign-in ends', async ({ page }) => {
  expect((await openExpired(page, false)).ok).toBe(true);
  await expect(page.locator('#hub-outbox [data-outbox-as-code]')).toHaveCount(0);
});

// The owner 30 Nov 2026: "11 not confirmed (over 5 hours)" stayed on the phone although every reading was on the
// sheet, and Send or Remove were the only ways out. Now the automatic sends look old entries up in the records (never
// send them): one found leaves as saved by itself; one not found stays, and nothing is sent without Send.
test('readings not confirmed are looked up in the records by themselves: one already saved leaves the list, the missing one stays and is not sent @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    let out;
    if (body.action === 'read') {
      const rows = [{ id: 'rdg-saved', area_id: 'area-1', thermometer_id: '', period_start: '2026-11-27 00:00', min_c: '12.0', max_c: '18.0', taken_at: '2026-11-27T08:00:00Z' }];
      out = { ok: true, result: { rows: rows.filter((r) => !body.filter || !body.filter.area_id || r.area_id === body.filter.area_id), truncated: false } };
    } else out = { ok: true, result: { status: 'saved', id: 'rdg-one', at: new Date().toISOString() } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    const at = new Date(Date.now() - 30 * 3600000).toISOString();
    const mk = (k, area) => ({ id: 'cd-old-' + k + '000001', at, body: { v: 1, request_id: 'cd-old-' + k + '000001', table: 'area_reading', action: 'add', fields: { area_id: area, period_start: '2026-11-27T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } } });
    localStorage.setItem('cdhub.outbox', JSON.stringify([mk('a', 'area-1'), mk('b', 'area-2')]));
    STAFF_MEM = 'river-staff-441';   // someone can send without being asked (a staff code held this session)
    hubOldAt = 0;
    hubBoxDraw();
    hubFlush();   // what the page does by itself (every minute, on open, when the signal returns)
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-old="1"]')).toContainText('1 not confirmed');
  const left = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.body.fields.area_id));
  expect(left).toEqual(['area-2']);
  expect(sent.filter((b) => b.action === 'read').length).toBeGreaterThan(0);
  expect(sent.filter((b) => b.action === 'add' || b.action === 'add_many')).toEqual([]);
    });
// nothing old is ever sent by itself
// The owner 30 Nov 2026: "11 not confirmed", yet every reading was on the sheet. The live script writes a list one row
// at a time (about 8 s a row): a list of 20 took about 3 minutes, the phone gave up at 2½, and every reading in it was
// kept as "not sent" although it was saved. Lists are now 6 at most and the phone waits longer for a longer list.
test('a round list save that takes longer than 2½ minutes is still confirmed: lists of 6 at most, and the phone waits for the answer @regression @live', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-30T14:50:00Z') });
  const sent = [];
  let release;
  const slow = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    if (body.action === 'add_many' && sent.filter((b) => b.action === 'add_many').length === 1) await slow;   // the first list: the script is still writing
    const out = body.action === 'add_many'
      ? { ok: true, result: { status: 'many', items: body.items.map((it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: 'rdg-' + i, at: '2026-11-30T14:52:00Z' } })) } }
      : { ok: true, result: { status: 'saved', id: 'rdg-one', at: '2026-11-30T14:52:00Z' } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }).catch(() => {});
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.__answers = null;
    const rooms = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    Promise.all(rooms.map((k) => sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-' + k, min_c: '12.2', max_c: '12.9', period_start: '2026-11-30T12:00:00+00:00' } })))
      .then((a) => { window.__answers = a; });
  }, SINK);
  await expect.poll(() => sent.filter((b) => b.action === 'add_many').length).toBe(1);
  expect(sent[0].items.length).toBeLessThanOrEqual(6);
  await page.clock.runFor(170000);   // past the old 2½-minute wait, before the script has answered
  release();
  await expect.poll(() => page.evaluate(() => window.__answers && window.__answers.map((a) => a.ok))).toEqual([true, true, true, true, true, true, true, true]);
  expect(sent.filter((b) => b.action === 'add_many').map((b) => b.items.length)).toEqual([6, 2]);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// 1 Dec 2026: a live job save came back UNEXPECTED ("may or may not have saved") and the hub listed it as Not saved,
// so it was typed again. It is now kept and marked not confirmed; before it goes again it is looked up in the records.
test('a save answered UNEXPECTED is kept as not confirmed, not refused; the records are checked before it goes again @regression @live', async ({ page }) => {
  const sent = [];
  let saved = false;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    let out;
    if (body.action === 'read') {
      const rows = saved ? [{ id: 'rdg-saved', area_id: 'area-1', thermometer_id: '', period_start: '2026-12-01 00:00', min_c: '12.0', max_c: '18.0' }] : [];
      out = { ok: true, result: { rows, truncated: false } };
    } else { saved = true; out = { ok: false, code: 'UNEXPECTED', message: 'Something went wrong. It may or may not have saved. Check the records before trying again.' }; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  const r = await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    return sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: '2026-12-01T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } })
      .then((a) => ({ kept: !!a.kept, msg: sinkMsg(a) }));
  }, SINK);
  expect(r.kept).toBe(true);
  expect(r.msg).toMatch(/not confirmed/);
  const box = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'));
  expect(box.length).toBe(1);
  expect(box[0].checkFirst).toBe(true);
  expect(await page.locator('#hub-outbox [data-outbox-refused]').count()).toBe(0);
  // the next try: the records already hold it, so it leaves the box as saved and nothing is sent again
  sent.length = 0;
  await page.evaluate(() => { hubStop = false; if (hubTimer) { clearTimeout(hubTimer); hubTimer = null; } return hubFlush(); });
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.every((b) => b.action === 'read')).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// The owner 30 Nov 2026: "presence and temperatures are different jobs and must not share one save". A presence tap
// waited behind a whole round of temperatures (temperatures went first). They now go in two lanes: a slow temperature
// save never holds a presence save back.
test('a presence save is answered while a slow round of temperatures is still saving: two lanes, neither waits for the other @regression @live', async ({ page }) => {
  const sent = [];
  let release;
  const slow = new Promise((r) => { release = r; });
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    const temps = (body.items || [body]).some((it) => it.table === 'area_reading');
    if (temps) await slow;   // the script is still writing the round
    const ok = (it, i) => ({ request_id: it.request_id, ok: true, result: { status: 'saved', id: (temps ? 'rdg-' : 'clg-') + i, at: '2026-11-30T09:00:00Z' } });
    const out = body.action === 'add_many' ? { ok: true, result: { status: 'many', items: body.items.map(ok) } } : { ok: true, result: ok(body, 0).result };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) }).catch(() => {});
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.__temps = null; window.__presence = null;
    Promise.all(['a', 'b', 'c'].map((k) => sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-' + k, min_c: '12.2', max_c: '12.9', period_start: '2026-11-30T00:00:00+00:00' } })))
      .then((a) => { window.__temps = a; });
    setTimeout(() => { sinkSend({ table: 'check_log', action: 'add_session', fields: { check_type_id: 'cty-present', covered_ids: 'sub-1|sub-2', outcome: 'ok' } }).then((r) => { window.__presence = r; }); }, 50);
  }, SINK);
  await expect.poll(() => page.evaluate(() => window.__presence && window.__presence.ok)).toBe(true);   // presence saved...
  expect(await page.evaluate(() => window.__temps)).toBeNull();                                         // ...while the temperatures still wait
  release();
  await expect.poll(() => page.evaluate(() => window.__temps && window.__temps.every((a) => a.ok))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// 1 Dec 2026: the owner was signed in (not expired) and her reading still went under the remembered staff code, with
// nothing on screen. The script now marks such a save saved_via 'code', and the top line says so.
test('a save the script put under the staff code although the owner is signed in says so on the top line @regression @live', async ({ page }) => {
  await page.route(SINK, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rdg-1', at: new Date().toISOString(), who: 'Pretend Cover', saved_via: 'code' } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => !!TOKEN && TOKEN_EXP > Date.now());   // signed in, and the sign-in has not ended
  const r = await page.evaluate(async (url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'pretend-cover-code', google: TOKEN });
    return sinkSend({ table: 'area_reading', action: 'add', fields: { area_id: 'area-1', room_empty: 'yes', period_start: '2026-12-01T00:00:00+00:00' } });
  }, SINK);
  expect(r.ok).toBe(true);
  await expect(page.locator('#hub-outbox [data-outbox-as-code]')).toHaveText('Saved as Pretend Cover (staff code): your Google sign-in was not accepted as the owner. Sign out and in again, or tell the owner.');
});

// 2 Dec 2026 (the owner's desktop): her Google sign-in ended and the hub saved as a test staff code remembered on the
// device, saying so only afterwards. An owner device whose sign-in has ended never sends a remembered code: the save is
// kept, a box asks to sign in again, and once signed in it goes with the owner's Google sign-in.
test('owner device with a remembered staff code: when the sign-in ends the save is kept, not sent under the code, and goes as the owner after signing in @regression @live', async ({ page, guard }) => {
  rooms(guard.world);
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push({ id: body.request_id, code: body.code || '', google: !!body.google_token });
    const ans = body.google_token ? { ok: true, result: { status: 'saved', id: 'occ-new', who: 'Owner', at: '2026-11-13T10:00:00+00:00' } } : answer(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) });
  });
  await page.addInitScript(() => { localStorage.setItem('cdhub.staff.code', 'river-staff-441'); localStorage.setItem('cdhub.google.saves', '1'); });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  const hold = await page.evaluate(() => { const e = TOKEN_EXP; TOKEN_EXP = 0; auth.requestSilent = () => false; return e; });
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  const ask = page.getByRole('dialog', { name: 'Sign in again' });
  await expect(ask).toBeVisible();
  await expect(page.locator('#hub-outbox [data-outbox-waiting="1"][data-outbox-sign-in]')).toContainText('sign in again');
  await page.evaluate(() => hubFlush());
  expect(sent).toEqual([]);   // nothing went under the remembered code
  await page.evaluate((e) => { TOKEN_EXP = e; return hubFlush(); }, hold);
  await expect(page.locator('#hub-outbox')).toBeHidden();
  await expect(ask).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0].google).toBe(true);   // it went with the owner's Google sign-in (the script saves it as the owner)
});

// 2 Dec 2026 (the owner's desktop): every save went to another (test) script from an address kept on the device, while
// the live address in BLD-save-webapp.json got nothing. The Drive address now wins; the kept one is shown once and replaced.
test('the save address in Drive wins over a different one kept on the device: the save goes to Drive\'s, and the top line says so @regression @live', async ({ page, guard }) => {
  rooms(guard.world);
  const OTHER = 'https://script.google.com/macros/s/PRETENDOTHERSCRIPT/exec';
  setFile(guard.world, 'BLD-save-webapp.json', JSON.stringify({ url: SINK }));
  const live = [], other = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}'); live.push(body.request_id);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'occ-new', who: 'Owner', at: '2026-11-13T10:00:00+00:00' } }) });
  });
  await page.route(OTHER, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}'); other.push(body.request_id);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'occ-other', who: 'Pretend Test', at: '2026-11-13T10:00:00+00:00' } }) });
  });
  await page.addInitScript((u) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdhub.sink.url', u); sessionStorage.setItem('seeded', '1'); } }, OTHER);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  await expect(card.locator('[data-k="moved"]')).toHaveText(/^Moved \d\d:\d\d$/);
  expect(other).toEqual([]);
  expect(live).toHaveLength(1);
  await expect(page.locator('#hub-outbox [data-outbox-url-fixed]')).toContainText('This device had an old save address');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.sink.url'))).toBe(SINK);
  // the replaced address is kept (never used) so it can be traced, and the save panel names its id
  const old = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.sink.url.replaced') || 'null'));
  expect(old).toMatchObject({ url: OTHER, from: 'cdhub.sink.url' });
  expect(typeof old.at).toBe('string');
  await tabClick(page, '#nav button[data-go="round"]');
  await expect(page.locator('#sinkcard [data-save-url-old]')).toHaveText('Old save address (no longer used): PRETENDOTHERSCRIPT');
});

// 2 Dec 2026 (the owner's phone): a Present tap sat as "1 not sent yet ... Sending..." for 22 minutes. Each automatic send
// first looked up to 20 old entries in the records, one read after another, before today's entry went; a send that never
// ended also held every later try. Today's entries now go first, a stuck send is let go, the line says what waits and
// since when, and kept entries are tried every 30 s while the page is shown.
const PRESENT = (id, minsAgo) => ({ id, at: new Date(Date.now() - minsAgo * 60000).toISOString(),
  body: { v: 1, request_id: id, table: 'check_log', action: 'add', fields: { check_type_id: 'cty-round_presence-1', subject_id: 'sub-test-pup-1', result: 'present' } } });
const OLD_READING = (k) => ({ id: 'cd-old-' + k, at: new Date(Date.now() - 30 * 3600000).toISOString(),
  body: { v: 1, request_id: 'cd-old-' + k, table: 'area_reading', action: 'add', fields: { area_id: 'area-' + k, period_start: '2026-11-27T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } } });

test('a kept Present tap is sent before old entries are looked up in the records @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body.action);
    const out = body.action === 'read' ? { ok: true, result: { rows: [], truncated: false } } : { ok: true, result: { status: 'saved', id: 'chk-1', at: new Date().toISOString() } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a, b, c]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    localStorage.setItem('cdhub.outbox', JSON.stringify([a, b, c]));
    STAFF_MEM = 'river-staff-441';
    hubOldAt = 0;
    hubFlush();
  }, [SINK, OLD_READING('a'), OLD_READING('b'), PRESENT('cd-present-000001', 22)]);
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  expect(sent[0]).toBe('add');   // today's tap first, not a read of old entries
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id))).not.toContain('cd-present-000001');
});

test('the top line says what is waiting and for how long', async ({ page }) => {
  await page.goto('cdhub/');
  await page.evaluate(([a, b]) => { localStorage.setItem('cdhub.outbox', JSON.stringify([a, b])); hubStop = true; hubChipOpen = true; hubBoxDraw(); }, [PRESENT('cd-present-000002', 22), PRESENT('cd-present-000003', 3)]);
  await expect(page.locator('#hub-outbox [data-outbox-waiting="2"]')).toContainText('2 held on this phone, not sent.');   // 3 Dec 2026: was "2 paused."
  await expect(page.locator('#hub-outbox [data-outbox-what]')).toHaveText('Round: present / not here ×2 · waiting 22 min');
});

test('a send that never answers is let go when the page is shown again, and the entry goes again with the same request id @regression', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body.request_id);
    if (sent.length === 1) return;   // the first try never answers (cut off while the phone slept)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'chk-2', at: new Date().toISOString() } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
    STAFF_MEM = 'river-staff-441';
    hubFlush();
  }, [SINK, PRESENT('cd-present-000004', 1)]);
  await expect.poll(() => sent.length).toBe(1);
  await page.evaluate(() => {   // the phone slept and woke: hidden, then shown again
    hubHiddenAt = Date.now() + 1;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toBe(sent[0]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

test('kept entries are tried every 30 seconds while the page is shown', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-02T16:00:00Z') });
  const sent = [];
  let answer = false;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body.request_id);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer ? { ok: true, result: { status: 'saved', id: 'chk-3', at: '2026-12-02T16:01:00Z' } } : { ok: false, code: 'UNREACHABLE', message: 'pretend: no script' }) });
  });
  await page.goto('cdhub/');
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};   // only the 30 s tick, not the minute timer
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
    STAFF_MEM = 'river-staff-441';
  }, [SINK, { id: 'cd-present-000005', at: '2026-12-02T15:59:00Z', body: { v: 1, request_id: 'cd-present-000005', table: 'check_log', action: 'add', fields: { check_type_id: 'cty-round_presence-1', subject_id: 'sub-test-pup-1', result: 'present' } } }]);
  answer = true;
  await page.clock.runFor(31000);
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// 3 Dec 2026 (the owner pressed Stop sending; the bar still said "1 paused. not sent yet" and still offered Stop sending, so
// it looked as if nothing had stopped). Stopped: the entry is held on the phone, only Send now is offered, nothing is lost.
test('stop sending: the bar says the entry is held on this phone and offers only Send now, which still delivers it @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  rooms(guard.world);
  let reachable = false;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.code && !reachable) return route.abort('failed');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(body)) });
  });
  await page.goto('cdhub/');
  await page.evaluate((url) => { DASH_CONFIG.cdhub.saveScriptUrl = url; }, SINK);
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  const card = page.locator('.dc[data-dog="sub-test-pup-1"]');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Place' }).click();
  await page.locator('[data-move-panel] [data-move-to="area-1"]').click();
  const dlg = page.getByRole('dialog', { name: 'Staff code' });
  await dlg.getByLabel('Your staff code').fill('river-staff-441');
  await dlg.getByRole('button', { name: 'Use this code' }).click();

  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-waiting="1"]')).toBeVisible();
  await expect(bar.locator('[data-outbox-stop]')).toBeVisible();   // while it is trying, Stop sending is there
  await bar.locator('[data-outbox-stop]').click();
  await bar.locator('[data-outbox-chip]').click();   // R4: stopped shows a small chip; tap it for the detail
  await expect(bar.locator('[data-outbox-held]')).toHaveText('1 held on this phone, not sent. Press Send now when ready.');
  await expect(bar.locator('[data-outbox-stop]')).toHaveCount(0);
  await expect(bar.locator('[data-outbox-send]')).toHaveText('Send now');
  await expect(bar.locator('[data-outbox-what]')).toBeVisible();   // what waits, and since when, still shown
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(1);   // held, never dropped

  reachable = true;
  await bar.locator('[data-outbox-send]').click();
  await expect(bar).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

// R4 (3 Dec 2026, the owner via the overseer): a stopped outbox is a small calm chip, says why entries wait, names them,
// stays stopped after a reload, stops by itself after 3 "busy" answers in a row, and is never printed.
const KEPT = (id, body) => ({ id, at: new Date(Date.now() - 4 * 60000).toISOString(), body: Object.assign({ v: 1, request_id: id }, body) });
const CORRECT = KEPT('cd-corr-000001', { table: 'area_reading', action: 'correct', corrects_id: 'rdg-pretend01', reason: 'typed it wrong',
  fields: { area_id: 'area-1', period_start: '2026-12-03T00:00:00+00:00', min_c: '11.0', max_c: '14.0' } });

test('stopped: a small calm chip that opens on tap, stays stopped after a reload, and is never printed @regression', async ({ page }) => {
  let posts = 0;
  await page.route(SINK, async (route) => { posts++; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x' } }) }); });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((a) => { localStorage.setItem('cdhub.outbox', JSON.stringify([a])); hubStopSending('you'); }, CORRECT);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-chip]')).toHaveText('1 held · 1 temperature · paused');
  await expect(bar).toHaveClass(/hob-small/);
  await expect(bar.locator('[data-outbox-send], [data-outbox-stop]')).toHaveCount(0);
  const box = await bar.boundingBox(), vw = page.viewportSize().width;
  expect(box.width).toBeLessThan(vw * 0.6);   // beside the content, not a bar across it
  await bar.locator('[data-outbox-chip]').click();
  await expect(bar.locator('[data-outbox-held]')).toBeVisible();
  await expect(bar.locator('[data-outbox-what]')).toContainText('Correction:');
  await expect(bar.locator('[data-outbox-what]')).toContainText(/ am · waiting/);
  await bar.locator('[data-outbox-chip-close]').click();
  await expect(bar.locator('[data-outbox-chip]')).toBeVisible();
  await page.reload();
  if (await page.locator('#signinbtn').isVisible()) await page.locator('#signinbtn').click();
  await page.waitForTimeout(1500);
  await expect(page.locator('#hub-outbox [data-outbox-chip]')).toHaveText('1 held · 1 temperature · paused');   // still stopped
  expect(posts).toBe(0);   // nothing was sent by itself
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#hub-outbox')).toBeHidden();
});

test('the bar says why an entry waits, and after 3 busy answers in a row stops trying by itself @regression', async ({ page, allowedConsole }) => {
  test.setTimeout(60000);   // 4 Dec 2026: 3 sends x (1 + 3 busy retries, each after a real 1.5-4 s pause) is 13-36 s, past the 30 s default under load
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);   // the first try is cut off: "No signal"
  const sent = [];
  let mode = 'drop';
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body.request_id);
    if (mode === 'drop') return route.abort('failed');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'BUSY', message: 'Someone else is saving right now.' }) });
  });
  // 20 Dec 2026 (overseer): busy retries now wait about 3, 8 and 20 s; the page clock skips the waits
  await page.clock.install();
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};   // the test sends by hand, not on the timer
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
  }, [SINK, CORRECT]);
  const bar = page.locator('#hub-outbox');
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);   // signed in before the first send (it raced the sign-in)
  await page.evaluate(() => hubFlush());
  await expect(bar.locator('[data-outbox-why-waits]')).toHaveText('No signal');
  mode = 'busy';
  for (let i = 0; i < 3; i++) {
    let done = false;
    const f = page.evaluate(() => hubFlush()).then(() => { done = true; });
    while (!done) { await page.clock.fastForward(5000); await new Promise((r) => setTimeout(r, 50)); }
    await f;
  }
  await expect(bar.locator('[data-outbox-chip]')).toHaveText('1 held · 1 busy, retrying · 1 temperature · paused');   // stopped by itself (4 Dec 2026: the chip says what is held and why)
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.stopped'))).toBe('busy');
  const n = sent.length;
  await page.evaluate(() => hubFlush());   // the timer, a reload or the signal coming back: nothing goes
  expect(sent.length).toBe(n);
  await bar.locator('[data-outbox-chip]').click();
  await expect(bar.locator('[data-outbox-why-waits]')).toHaveText('Busy 3 times: stopped trying');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).length).toBe(1);   // still kept
});

// The owner 4 Dec 2026, 04:08: a temperature correction kept since the afternoon before showed "1 not confirmed (over 5
// hours)", said it was "looked up in the records" (a correction never is), and pressing Send showed nothing although it
// could not go: the sign-in had ended overnight. Send now always ends in words, and the correction goes once signed in.
test('Send on an old kept correction says why it did not go, never claims a records look-up, and sends it once signed in @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rdg-fix', at: new Date().toISOString() } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: false, code: 'GOOGLE_SIGNIN_EXPIRED' });   // the overnight sign-in has ended
    const at = new Date(Date.now() - 13 * 3600000).toISOString();
    localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'cd-fix-0000000001', at, body: { v: 1, request_id: 'cd-fix-0000000001', table: 'area_reading', action: 'correct', corrects_id: 'rdg-pretend-1', reason: 'typed wrong', fields: { area_id: 'area-1', period_start: '2026-12-03T00:00:00+00:00', min_c: '11.0', max_c: '17.0' } } }]));
    window.__url = url;
    hubBoxDraw();
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-old="1"]')).toContainText('a repeat is refused');
  await bar.locator('[data-outbox-kinds] summary').click();
  const kind = bar.locator('[data-outbox-kind]');
  await expect(kind).toContainText('corrections of temperatures');
  await expect(kind).not.toContainText('looked up in the records');
  await bar.locator('[data-outbox-send-old]').click();
  await expect(bar.locator('[data-outbox-old-msg]')).toContainText('sign in again');
  await expect(bar.locator('[data-outbox-send-old]')).toBeEnabled();
  expect(sent.filter((b) => b.action === 'correct')).toHaveLength(0);
  // signed in again: Send delivers it, once, with the same request id
  await page.evaluate(() => { window.sinkGate = async () => ({ ok: true, url: window.__url, code: 'river-staff-441' }); });
  await bar.locator('[data-outbox-send-old]').click();
  await expect(bar).toBeHidden();
  const fixes = sent.filter((b) => b.action === 'correct');
  expect(fixes.map((b) => b.request_id)).toEqual(['cd-fix-0000000001']);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

test('Send on old readings when the records cannot be looked up says so, and sends nothing @regression', async ({ page }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    sent.push(body);
    const out = body.action === 'read' ? { ok: false, code: 'READ_OFF', message: 'Reading is switched off.' } : { ok: true, result: { status: 'saved', id: 'rdg-x' } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    const at = new Date(Date.now() - 30 * 3600000).toISOString();
    localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'cd-old-z000001', at, body: { v: 1, request_id: 'cd-old-z000001', table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: '2026-11-27T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } } }]));
    hubBoxDraw();
  }, SINK);
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-send-old]').click();
  await expect(bar.locator('[data-outbox-old-msg]')).toContainText('could not be looked up');
  expect(sent.filter((b) => b.action === 'add' || b.action === 'add_many')).toHaveLength(0);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(1);
});

// 4 Dec 2026 (the owner's phone 05:18-05:24: 17 daily checks said "waiting under a minute" for 6 minutes, and "No signal"
// while other saves got through). The age on the line is worked out again every 30 s even while a send is under way, and
// the why says what really happened: no answer in time is a slow script, a page that is not the script's is a script error.
test('the waiting time on the line keeps counting while a send is under way @regression @live', async ({ page }) => {
  await page.route(SINK, () => {});   // the script never answers
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};
    a.at = new Date(Date.now() - 4 * 60000 - 5000).toISOString();   // pressed 4 minutes ago
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
  }, [SINK, KEPT('cd-wait-000001', { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } })]);
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);
  await page.evaluate(() => { hubFlush(); hubBoxDraw(); });   // under way, never answered
  const what = page.locator('#hub-outbox [data-outbox-what]');
  await expect(what).toContainText('waiting 4 min');
  // ten minutes on: the kept entry is now 14 minutes old
  await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('cdhub.outbox')); a[0].at = new Date(Date.now() - 14 * 60000).toISOString(); localStorage.setItem('cdhub.outbox', JSON.stringify(a)); hubTick(); });
  await expect(what).toContainText('waiting 14 min');
});

test('a save script that answers too late says the script is slow, and one that answers with an error page says so, not "No signal" @regression @live', async ({ page }) => {
  let mode = 'hang';
  await page.route(SINK, async (route) => {
    if (mode === 'hang') return;   // no answer: the phone gives up after its wait
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Pretend error page</body></html>' });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};
    SINK_WAIT_BASE = 300;   // the phone's wait, short for the test
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
  }, [SINK, KEPT('cd-slow-000001', { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } })]);
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);
  const why = page.locator('#hub-outbox [data-outbox-why-waits]');
  await page.evaluate(() => hubFlush());
  await expect(why).toHaveText('No answer yet: the save script is slow');
  mode = 'html';
  await page.evaluate(() => hubFlush());
  await expect(why).toHaveText('Save script error, retrying');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(1);   // still kept
});

// 4 Dec 2026 (overseer: BUSY retries wore out while one long list from this phone held the script's lock, then the outbox
// stopped after 3 busy). A BUSY while this phone's own other save is on its way waits for it, without using up a try.
test('a save answered BUSY while another save from this phone is on its way waits for it, then goes, without wearing out its tries @regression @live', async ({ page }) => {
  let hotDone = false, busy = 0;
  await page.route(SINK, async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.table === 'area_reading') {   // the long save holding the lock: 15 s
      await new Promise((r) => setTimeout(r, 15000)); hotDone = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rdg-long' } }) });
    }
    if (!hotDone) { busy++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'BUSY', message: 'Someone else is saving right now.' }) }); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'chk-after' } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a, b]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};
    localStorage.setItem('cdhub.outbox', JSON.stringify([a, b]));
  }, [SINK,
    KEPT('cd-long-0000001', { table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: '2026-12-04T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } }),
    KEPT('cd-chk-00000001', { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } })]);
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);
  await page.evaluate(() => hubFlush());
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox')), { timeout: 30000 }).toBeNull();   // both saved
  expect(busy).toBeGreaterThanOrEqual(1);
  expect(busy).toBeLessThanOrEqual(2);   // it waited, rather than knocking every 2-4 s
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.stopped'))).toBeNull();
});

// The owner 4 Dec 2026, 06:06: "Hide is not really doing much". With older entries and refusals waiting, Hide left the
// whole bar up. Hidden, the line is ONE small chip that says what is held and why; nothing is removed.
test('Hide on a stopped bar leaves one small chip saying what is held and why, even with older entries and refusals, and removes nothing @regression @live', async ({ page }) => {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(() => {
    const now = Date.now(), at = (h) => new Date(now - h * 3600000).toISOString();
    const chk = (k, h, code) => ({ id: 'cd-hide-' + k + '0000001', at: at(h), why: code === 'TABLE_OFF' ? 'update' : 'signal', code, body: { v: 1, request_id: 'cd-hide-' + k + '0000001', table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } } });
    localStorage.setItem('cdhub.outbox', JSON.stringify([chk('a', 0.1, 'TABLE_OFF'), chk('b', 0.2, 'TABLE_OFF'), chk('c', 0.3, 'NETWORK'), chk('d', 9, 'TABLE_OFF')]));   // d is over 5 hours old
    localStorage.setItem('cdhub.outbox.refused', JSON.stringify([{ id: 'cd-hide-r0000001', table: 'check_log', fields: { check_type_id: 'cty-pretend' }, code: 'INVALID', message: 'Pretend reason' }]));
    hubStopSending();
  });
  const bar = page.locator('#hub-outbox');
  const chip = bar.locator('[data-outbox-chip]');
  await expect(chip).toHaveText('4 held · 3 switched off · 1 no signal · 4 daily checks · 1 not saved · paused');
  await expect(bar).toHaveClass(/hob-small/);
  await expect(bar.locator('[data-outbox-old], [data-outbox-refused], [data-outbox-waiting]')).toHaveCount(0);   // only the chip
  await chip.click();
  await expect(bar.locator('[data-outbox-old]')).toBeVisible();
  await bar.locator('[data-outbox-chip-close]').first().click();   // Hide
  await expect(chip).toBeVisible();
  await expect(bar.locator('[data-outbox-old]')).toHaveCount(0);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(4);   // nothing removed
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused')))).toHaveLength(1);
});

// The owner 4 Dec 2026, 06:06: "Sending…" on the button while the bar said "held on this phone, not sent". Send now while an
// earlier send was still waiting returned before it ended the stop. Now the stop ends at once and the line agrees.
test('Send now while an earlier send is still waiting ends the stop at once: the line says sending, not held, and the entry goes @regression @live', async ({ page }) => {
  let release; const gate = new Promise((r) => { release = r; });
  let n = 0;
  await page.route(SINK, async (route) => {
    n++;
    if (n === 1) await gate;   // the first send waits
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'chk-ok' } }) });
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.evaluate(([url, a]) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' });
    window.hubRetry = () => {};
    localStorage.setItem('cdhub.outbox', JSON.stringify([a]));
  }, [SINK, KEPT('cd-send-0000001', { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } })]);
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);
  await page.evaluate(() => { hubFlush(); });
  await expect.poll(() => n).toBe(1);   // under way
  await page.evaluate(() => { hubStopSending(); hubChipOpen = true; hubBoxDraw(); });
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-held]')).toBeVisible();
  await bar.locator('[data-outbox-send]').click();
  await expect(bar.locator('[data-outbox-held]')).toHaveCount(0);   // no longer "held"
  await expect(bar.locator('[data-outbox-send]')).toHaveText('Sending…');
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.stopped'))).toBeNull();
  release();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox')), { timeout: 15000 }).toBeNull();
  await expect(bar).toBeHidden();
});
