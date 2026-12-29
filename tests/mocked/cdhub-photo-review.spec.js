// CD Hub Compliance > Temperature photos: a kept photo shows on the records only after the
// reading is confirmed as matching it AND the owner approves it. Both are link rows; Withdraw ends the approval.
// One screen per round (day, AM | PM), one card per thermometer, Min then Max, flagged cards first.
// Invented rows only; pretend save script and Drive.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const URL_ = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const RULES = ['k1,t,link_kind.evidence,Evidence,2026-01-01,Pretend,,,,', 'k2,t,link_kind.evidence_checked,Reading matches photo,2026-01-01,Pretend,,,,', 'k3,t,link_kind.inspector_view,Shown to inspector,2026-01-01,Pretend,,,,'];

async function setUp(page, guard, o) {
  o = o || {};
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); } catch (e) {} }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'correct' ? 'rdg-new' : 'lnk-new-' + sent.length;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, at: '2026-11-30T10:00:00Z' } }) });
  });
  const w = guard.world, th = o.thermos ? 'th-a' : '';
  put(w, 'BLD-area_reading.csv', csv('id,tenant_id,area_id,taken_at,period_start,min_c,max_c,spot_c,taken_by,corrects_id,thermometer_id', [
    o.removed ? 'rdg-1b,t,area-1,2026-11-29T18:20:00Z,2026-11-29T00:00:00Z,16.8,19.3,,Sample Staff A,rdg-1,' + th : 'rdg-1,t,area-1,2026-11-29T09:00:00Z,2026-11-29T00:00:00Z,17.5,23.9,,Sample Staff A,,' + th,
    'rdg-2,t,area-1,2026-11-29T16:00:00Z,2026-11-29T12:00:00Z,18.0,22.0,,Sample Staff A,,' + th, ...(o.more || [])]));
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,taken_on', ['fil-1,t,photo,DRIVEthermoPhoto1,,image/jpeg,2026-11-29', 'fil-2,t,photo,DRIVEthermoPhoto2,,image/jpeg,2026-11-29', ...(o.moreFiles || [])]));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'l1,t,area_reading,rdg-1,files,fil-1,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:01:00Z,',
    'l2,t,area_reading,rdg-2,files,fil-2,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T16:01:00Z,',
    'l3,t,area_reading,rdg-2,files,fil-2,evidence_checked,,,2026-11-29,,CD Hub,Owner,2026-11-29T17:00:00Z,',
    ...(o.shown ? ['l4,t,area_reading,rdg-2,files,fil-2,inspector_view,,,2026-11-29,,CD Hub,Owner,2026-11-29T17:05:00Z,'] : []), ...(o.moreLinks || [])]));
  if (o.thermos) put(w, 'BLD-thermometer.csv', csv('id,tenant_id,area_id,name', o.thermos.map((x) => x + ',t,area-1,Pretend ' + x.slice(3).toUpperCase())));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', o.noRules ? [] : RULES));
  for (const id of ['DRIVEthermoPhoto1', 'DRIVEthermoPhoto2', 'DRIVEthermoPhoto3', 'DRIVEthermoPhoto4']) w.file(id, id + '.png', '', { mimeType: 'image/png' });
  if (o.fail) await page.unroute(/^https:\/\/script\.google\.com\/macros\//);
  if (o.fail) await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const bad = o.fail(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(bad ? { ok: false, code: 'NOT_SAVED', message: 'Pretend refusal' } : { ok: true, result: { status: 'saved', id: 'lnk-new-' + sent.length, at: '2026-11-29T20:00:00Z' } }) });
  });
  // the photos load as real images, so the screen knows each was seen (All the rest look right needs that)
  await page.route(/\/drive\/v3\/files\/DRIVEthermoPhoto\d\?[^#]*alt=media/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
  await HUBS.cdhub.open(page, guard);
  if (o.stay) return { sent, box: page.locator('#compPhotos') };
  await page.evaluate(() => go('compliance/compPhotos'));                          // its tab (Records), its fold open
  const box = page.locator('#compPhotos');
  await expect(box).toBeVisible();
  // signed out after Compliance has read its tables (a read with no sign-in fails), then drawn again without it
  if (o.signedOut) await page.evaluate(() => { window.TOKEN = ''; prRedraw(); });
  if (o.round) await page.evaluate((r) => { BLDTempPhotos.show(r[0], r[1]); prRedraw(); }, o.round);
  return { sent, box };
}

const card = (box, item) => box.locator('[data-pr-item="' + item + '"]');

test('photo approval @regression @live: Matches photo, then Show to inspector, then Withdraw, each saved as a link row', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  const one = card(box, 'rdg-1|fil-1');
  await expect(one).toHaveAttribute('data-pr-state', 'unchecked');
  await expect(one.getByRole('button', { name: 'Show on records' })).toHaveCount(0);   // never before the check
  await one.getByRole('button', { name: 'Approve' }).click();
  await expect(card(box, 'rdg-1|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent[0]).toMatchObject({ action: 'link_add', fields: { from_table: 'area_reading', from_id: 'rdg-1', role: 'evidence_checked', to_table: 'files', to_id: 'fil-1' } });
  await card(box, 'rdg-1|fil-1').getByRole('button', { name: 'Show on records' }).click();
  await expect(card(box, 'rdg-1|fil-1')).toHaveAttribute('data-pr-state', 'shown');
  expect(sent[1]).toMatchObject({ action: 'link_add', fields: { from_id: 'rdg-1', role: 'inspector_view', to_id: 'fil-1' } });
  await card(box, 'rdg-1|fil-1').getByRole('button', { name: 'Withdraw' }).click();
  await expect(card(box, 'rdg-1|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent[2]).toMatchObject({ action: 'link_end', fields: { id: 'lnk-new-2' } });
});

test('Matches with a different number saves a correction; the first reading is kept and the photo joins the new one @live', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  const one = card(box, 'rdg-1|fil-1');
  await one.getByLabel('Max · top right').fill('23.8');
  await one.getByRole('button', { name: 'Save correction' }).click();
  await expect(card(box, 'rdg-new|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent.map((b) => b.action + ':' + ((b.fields && b.fields.role) || ''))).toEqual(['correct:', 'link_add:evidence', 'link_add:evidence_checked']);
  expect(sent[0]).toMatchObject({ table: 'area_reading', corrects_id: 'rdg-1', fields: { min_c: '17.5', max_c: '23.8' } });
  expect(await page.evaluate(() => T['BLD-area_reading.csv'].some((r) => r.id === 'rdg-1'))).toBe(true);   // the first reading stays
});

// One screen per round; Min before Max, as on every screen; the photo enlarges here.
test('@regression one round per screen: AM | PM switch, Min · bottom right before Max · top right, and the photo enlarges on the page, never in Drive', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  await expect(box.locator('[data-tp-half="am"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(box.locator('[data-pr-item]')).toHaveCount(1);
  await expect(card(box, 'rdg-1|fil-1')).toBeVisible();
  const labels = await card(box, 'rdg-1|fil-1').locator('.tpv label').allTextContents();
  expect(labels).toEqual(['Min · bottom right', 'Max · top right']);   // Min first, as on every screen
  await expect(card(box, 'rdg-1|fil-1').getByLabel('Max · top right')).toHaveValue('23.9');
  await expect(box.locator('a[href*="drive.google.com"]')).toHaveCount(0);
  const big = card(box, 'rdg-1|fil-1').getByRole('button', { name: 'Enlarge photo' });
  await big.click();
  await expect(card(box, 'rdg-1|fil-1')).toHaveClass(/\bbig\b/);
  await expect(card(box, 'rdg-1|fil-1').locator('[data-tp-big]')).toHaveAttribute('aria-expanded', 'true');
  await box.locator('[data-tp-half="pm"]').click();
  await expect(box.locator('[data-pr-item]')).toHaveCount(1);
  await expect(card(box, 'rdg-2|fil-2')).toHaveAttribute('data-pr-state', 'checked');
});

// A room with two thermometers, so two cards (one per thermometer), in the round's order.
test('@regression a room with two thermometers shows one card for each, named', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, {
    round: ['2026-11-29', 'am'],
    more: ['rdg-3,t,area-1,2026-11-29T09:05:00Z,2026-11-29T00:00:00Z,18.1,22.2,,Sample Staff A,,th-b'],
    moreFiles: ['fil-3,t,photo,DRIVEthermoPhoto3,,image/jpeg,2026-11-29'],
    moreLinks: ['l5,t,area_reading,rdg-3,files,fil-3,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:06:00Z,'],
    thermos: ['th-a', 'th-b'],
  });
  await expect(box.locator('[data-tp-key^="area-1|"]')).toHaveCount(2);
  await expect(box.locator('[data-tp-key="area-1|th-a"]')).toContainText('Pretend A');
  await expect(box.locator('[data-tp-key="area-1|th-b"]')).toContainText('Pretend B');
});

// Flagged cards first; chips count them; "All the rest look right" checks only the unflagged ones, one save each.
test('@regression flagged cards come first, chips count them, and All the rest look right checks only unflagged cards; a refused save says so', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, {
    round: ['2026-11-29', 'am'],
    thermos: ['th-a', 'th-b', 'th-c'],
    more: ['rdg-3,t,area-1,2026-11-29T09:05:00Z,2026-11-29T00:00:00Z,,,,Sample Staff A,,th-b', 'rdg-4,t,area-1,2026-11-29T09:07:00Z,2026-11-29T00:00:00Z,18.0,21.0,,Sample Staff A,,th-c'],
    moreFiles: ['fil-3,t,photo,DRIVEthermoPhoto3,,image/jpeg,2026-11-29', 'fil-4,t,photo,DRIVEthermoPhoto4,,image/jpeg,2026-11-29'],
    moreLinks: ['l5,t,area_reading,rdg-3,files,fil-3,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:06:00Z,', 'l6,t,area_reading,rdg-4,files,fil-4,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:08:00Z,'],
    fail: (b) => b.fields && b.fields.from_id === 'rdg-4',
  });
  const keys = await box.locator('[data-tp-key]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tp-key')));
  expect(keys[0]).toBe('area-1|th-b');   // no reading typed: first
  await expect(box.locator('[data-tp-key="area-1|th-b"]')).toContainText('No reading typed for this round');
  await expect(box.locator('[data-tp-key="area-1|th-b"]').getByRole('button', { name: 'Save' })).toBeVisible();
  await box.locator('[data-tp-filter="noReading"]').click();   // the chip shows only those cards
  await expect(box.locator('[data-tp-key="area-1|th-b"]')).toBeVisible();
  await expect(box.locator('[data-tp-key="area-1|th-a"]')).toHaveCount(0);
  await box.locator('[data-tp-filter="all"]').click();
  await expect(box.locator('[data-tp-filter="todo"]')).toHaveText('To check 3');
  await box.getByRole('button', { name: 'All the rest look right' }).click();
  await expect(box.locator('[data-tp-restmsg]')).toContainText('1 of 2 not saved');
  const roles = sent.map((b) => b.fields.from_id + ':' + b.fields.role).sort();
  expect(roles).toEqual(['rdg-1:evidence_checked', 'rdg-4:evidence_checked']);   // never the flagged card
  await expect(card(box, 'rdg-1|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  await expect(card(box, 'rdg-4|fil-4')).toHaveAttribute('data-pr-state', 'unchecked');   // no false "checked"
  await expect(card(box, 'rdg-4|fil-4').locator('[data-pr-msg]')).not.toBeEmpty();
});

test('@regression not set up: the owner gets Turn photo checks on, which saves the two rule rows; no Settings link', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { noRules: true });
  await expect(box.locator('a[href="#/admin"]')).toHaveCount(0);
  await expect(box.locator('[data-pr-item] button:not([data-tp-big])')).toHaveCount(0);
  await box.getByRole('button', { name: 'Turn photo checks on' }).click();
  await expect(box.locator('[data-tp-setup]')).toHaveCount(0);
  expect(sent.map((b) => b.table + ':' + b.fields.rule_key)).toEqual(['breeding_rule:link_kind.evidence_checked', 'breeding_rule:link_kind.inspector_view']);
  await expect(box.getByRole('button', { name: 'Approve' }).first()).toBeVisible();
});

test('not set up: no gate rule rows, so no buttons and a set-up note; nothing is sent', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { noRules: true, signedOut: true });
  await expect(box.locator('[data-tp-setup]')).toHaveText('Photo checks are off.');
  await expect(box.locator('[data-tp-setup]')).not.toContainText('link_kind');   // plain words only, never an internal key
  await expect(box.locator('[data-pr-item] button:not([data-tp-big])')).toHaveCount(0);
  expect(sent).toHaveLength(0);
});

test('without an owner sign-in the photos are listed with their state but no button can check or show one @regression', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { shown: true, signedOut: true, round: ['2026-11-29', 'pm'] });
  await expect(card(box, 'rdg-2|fil-2')).toHaveAttribute('data-pr-state', 'shown');
  await expect(box.locator('[data-pr-item] button:not([data-tp-big])')).toHaveCount(0);
  await expect(box.locator('[data-tp-why]')).toHaveText('Sign in with Google to approve photos. Sign in');
  await expect(card(box, 'rdg-2|fil-2').locator('[data-tp-blocked]')).toHaveText('Sign in to approve');
  expect(sent).toHaveLength(0);
});

test('saving switched off on this device: each photo says why it cannot be approved, and the top line points to Settings', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  await page.evaluate(() => { localStorage.setItem(SINK_OFF_KEY, '1'); prRedraw(); });
  await expect(box.locator('[data-tp-why]')).toContainText('Saving is off on this device.');
  await expect(box.locator('[data-tp-why] a[href="#/admin"]')).toHaveText('Settings');
  await expect(card(box, 'rdg-1|fil-1').locator('[data-tp-blocked]')).toHaveText('Saving is off on this device');
  await expect(card(box, 'rdg-1|fil-1').getByRole('button', { name: 'Approve' })).toHaveCount(0);
});

test('a Google account that is not an owner: the top line says only the owner can approve', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  await page.evaluate(() => { SINK_GOOGLE_NO = true; prRedraw(); });
  await expect(box.locator('[data-tp-why]')).toHaveText('Only the owner\u2019s account can approve.');
  await expect(card(box, 'rdg-1|fil-1').locator('[data-tp-blocked]')).toHaveText('Only the owner can approve');
});

test('Correct puts the cursor in Min and says what to do; typing over the numbers turns Approve into Save correction and back', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { round: ['2026-11-29', 'am'] });
  const one = card(box, 'rdg-1|fil-1');
  await one.getByRole('button', { name: 'Correct' }).click();
  await expect(one.getByLabel('Min · bottom right')).toBeFocused();
  await expect(one.locator('[data-pr-msg]')).toHaveText('Type what the photo shows, then Save correction.');
  await one.getByLabel('Min · bottom right').fill('17.0');
  await expect(one.locator('[data-pr-check]')).toHaveText('Save correction');
  await one.getByLabel('Min · bottom right').fill('17.5');
  await expect(one.locator('[data-pr-check]')).toHaveText('Approve');
  expect(sent).toHaveLength(0);
});

const OLD = {
  more: ['rdg-old,t,area-1,2024-06-01T09:00:00Z,2024-06-01T00:00:00Z,17.0,21.0,,Sample Staff A,,'],
  moreFiles: ['fil-old,t,photo,DRIVEthermoPhoto3,,image/jpeg,2024-06-01'],
  moreLinks: ['l9,t,area_reading,rdg-old,files,fil-old,evidence,,,2024-06-01,,Round,Sample Staff A,2024-06-01T09:01:00Z,']
};

test('a kept photo whose reading is older than the loaded readings is fetched, counted and shown @regression', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, OLD);
  await expect.poll(() => page.evaluate(() => photosToApprove())).toBe(2);
  await expect(page.locator('#compPhotos summary').first()).toContainText('2');
  await page.evaluate(() => { BLDTempPhotos.show('2024-06-01', 'am'); prRedraw(); });
  await expect(card(box, 'rdg-old|fil-old')).toHaveAttribute('data-pr-state', 'unchecked');
});

test('older readings are fetched only once Temperature photos is opened, never for Main or the rest of Compliance @regression', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, Object.assign({ stay: true }, OLD));
  await expect.poll(() => page.evaluate(() => photosToApprove())).toBe(1);
  await page.evaluate(() => go('compliance'));
  await page.locator('[data-ctab="rec"]').click();
  await expect(box.locator('details').first()).not.toHaveAttribute('open', '');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [RD.all, !!RD.p, PR_OLD])).toEqual([false, false, 0]);
  await box.locator('summary').first().click();
  await expect.poll(() => page.evaluate(() => [RD.all, photosToApprove()])).toEqual([true, 2]);
  await expect(page.locator('#compPhotos details').first()).toHaveAttribute('open', '');
  await expect(page.locator('#compPhotos [data-old-wait]')).toHaveCount(0);
});

test('a kept photo whose older reading cannot be read: the page says so and Try again fetches it @regression', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, OLD);
  await expect.poll(() => page.evaluate(() => RD.all)).toBe(true);
  await page.evaluate(() => {
    const real = readDriveFile;
    window.__oldDown = true;
    window.readDriveFile = (f, ...a) => (window.__oldDown && f.name === AR ? Promise.reject(new Error('down')) : real(f, ...a));
    T[AR] = rdRows(T[AR]);
    prRedraw();
  });
  await expect(box.locator('[data-old-fail]')).toHaveText('Older readings could not be read. Try again');
  await expect(card(box, 'rdg-1|fil-1')).toHaveCount(1);
  await page.evaluate(() => { window.__oldDown = false; });
  await box.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => page.evaluate(() => photosToApprove())).toBe(2);
  await expect(page.locator('#compPhotos [data-old-fail]')).toHaveCount(0);
});

test('@regression no inspector wording on Temperature photos', async ({ page, guard }) => {
  const { box } = await setUp(page, guard, { shown: true, round: ['2026-11-29', 'pm'] });
  await expect(box).toContainText('A photo shows on your records only after you approve it.');
  await expect(box).toContainText('On records');
  expect((await box.innerText()).toLowerCase()).not.toContain('inspector');
});

// The round's Amend keeps the old reading row and adds a correction, with no photo
// link on the new row. The photo was dropped from every card ("No photo") and left out of "n of m checked".
test('@regression a photo whose reading was amended in The round shows on the reading in force; Matches links it there first', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, {
    round: ['2026-11-29', 'am'],
    more: ['rdg-1c,t,area-1,2026-11-29T10:00:00Z,2026-11-29T00:00:00Z,17.6,23.9,,Sample Staff A,rdg-1,'],
  });
  const one = card(box, 'rdg-1c|fil-1');
  await expect(one).toHaveAttribute('data-pr-state', 'unchecked');
  await expect(one.getByLabel('Min · bottom right')).toHaveValue('17.6');
  await expect(box.locator('[data-pr-item$="|fil-1"]')).toHaveCount(1);
  await one.getByRole('button', { name: 'Approve' }).click();
  await expect(card(box, 'rdg-1c|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent.map((b) => [b.action, b.fields.from_id, b.fields.role])).toEqual([['link_add', 'rdg-1c', 'evidence'], ['link_add', 'rdg-1c', 'evidence_checked']]);
});

// "All the rest look right" must not check a card whose Min was just retyped (against the old
// number), nor cards hidden by a filter.
test('@regression All the rest look right skips a card whose numbers were retyped, and is not offered under a filter that hides those cards', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, {
    round: ['2026-11-29', 'am'],
    thermos: ['th-a', 'th-b'],
    more: ['rdg-4,t,area-1,2026-11-29T09:07:00Z,2026-11-29T00:00:00Z,18.0,21.0,,Sample Staff A,,th-b'],
    moreFiles: ['fil-4,t,photo,DRIVEthermoPhoto4,,image/jpeg,2026-11-29'],
    moreLinks: ['l6,t,area_reading,rdg-4,files,fil-4,evidence,,,2026-11-29,,Round,Sample Staff A,2026-11-29T09:08:00Z,'],
  });
  await box.locator('[data-tp-filter="noPhoto"]').click();
  await expect(box.getByRole('button', { name: 'All the rest look right' })).toHaveCount(0);
  await box.locator('[data-tp-filter="all"]').click();
  await expect(box.locator('[data-pr-item] img[src^="blob:"]')).toHaveCount(2);   // both photos seen here
  await card(box, 'rdg-4|fil-4').getByLabel('Min · bottom right').fill('17.5');
  await box.getByRole('button', { name: 'All the rest look right' }).click();
  await expect(card(box, 'rdg-1|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent.map((b) => b.fields.from_id + ':' + b.fields.role)).toEqual(['rdg-1:evidence_checked']);   // never the retyped card
  await expect(card(box, 'rdg-4|fil-4')).toHaveAttribute('data-pr-state', 'unchecked');
});

// 17 Dec 2026 (P1): a correction removed the reading its photo was kept with (rdg-1 is gone; rdg-1b corrects it). The photo
// shows under the reading in force, and Matches first gives that reading its own evidence link, so the gates (all three
// links on one reading) can open later.
test('@regression a photo kept with a reading a correction removed shows under the reading in force; Matches photo links it there first', async ({ page, guard }) => {
  const { sent, box } = await setUp(page, guard, { removed: true, round: ['2026-11-29', 'am'] });
  const one = card(box, 'rdg-1b|fil-1');
  await expect(one).toHaveAttribute('data-pr-state', 'unchecked');
  await expect(one.getByLabel('Min · bottom right')).toHaveValue('16.8');
  await expect(one.getByLabel('Max · top right')).toHaveValue('19.3');
  await one.getByRole('button', { name: 'Approve' }).click();
  await expect(card(box, 'rdg-1b|fil-1')).toHaveAttribute('data-pr-state', 'checked');
  expect(sent.map((b) => [b.action, b.fields.from_id, b.fields.role, b.fields.to_id])).toEqual([['link_add', 'rdg-1b', 'evidence', 'fil-1'], ['link_add', 'rdg-1b', 'evidence_checked', 'fil-1']]);
  await expect(box.locator('[data-pr-item$="|fil-1"]')).toHaveCount(1);   // listed once, under the reading in force
});

// #/compliance/compPhotos opens the fold and scrolls to it, as compJobs does.
test('@regression #/compliance/compPhotos opens Temperature photos and brings it into view', async ({ page, guard }) => {
  await setUp(page, guard);
  await page.evaluate(() => { COMP.shut.photos = true; go('compliance/compPhotos'); });
  await expect(page.locator('#compPhotos details.compfold')).toHaveAttribute('open', '');
  await expect(page.locator('#compPhotos')).toBeFocused();
});

// 17 Dec 2026 (OV13): photo-review.js loads with Compliance, not on the hub's first open (the first load may not grow).
test('@regression photo-review.js is never part of the first load (it may follow it, for Main), and Temperature photos still shows', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForLoadState('load');
  const t = await page.evaluate(() => { const nav = performance.getEntriesByType('navigation')[0];
    return { load: nav.loadEventStart, got: performance.getEntriesByType('resource').filter((r) => /\/(photo-review|temp-photos)\.js(\?|$)/.test(r.name)).map((r) => r.startTime) }; });
  for (const st of t.got) expect(st, 'fetched after the first load').toBeGreaterThanOrEqual(t.load);
  await page.evaluate(() => go('compliance'));
  await page.locator('[data-ctab="rec"]').click();
  await expect(page.locator('#compPhotos')).toBeVisible();
});

test('photos to approve: Compliance Needs you, Main and Decide each list them, and each opens Temperature photos', async ({ page, guard }) => {
  const { box } = await setUp(page, guard);
  await page.locator('[data-ctab="need"]').click();
  await expect(page.locator('#compPhotoWait')).toContainText('1 temperature photo to approve');
  await page.locator('#compPhotoWait').getByRole('button', { name: 'Show' }).click();
  await expect(box).toBeInViewport();
  await page.evaluate(() => go('decide'));
  const row = page.locator('#decideCard .mrow', { hasText: '1 temperature photo to approve' });
  await expect(row).toContainText('Compliance › Temperature photos');
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] .hm-needs')).toBeVisible();
  const main = await page.evaluate(() => mainRows().filter((r) => /temperature photo/.test(r.text)));   // Main draws the first rows, then +N more
  expect(main).toEqual([expect.objectContaining({ text: '1 temperature photo to approve', href: '#/compliance/compPhotos' })]);
});

test('photos to approve: Main lists them on a fresh load, before Compliance is opened', async ({ page, guard }) => {
  const { box } = await setUp(page, guard);
  await expect(box).toBeVisible();
  await page.evaluate(() => go('map'));
  await expect(page).toHaveURL(/#\/map$/);
  await page.reload();                                                               // opens on Main: Compliance is never drawn
  await expect(page.locator('[data-hub-main="cdhub"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => mainRows().map((r) => r.text)), { timeout: 15000 }).toContain('1 temperature photo to approve');
  await expect(page.locator('#compPhotos')).toHaveCount(0);
});

const PHOTO_FILES = '**/cdhub/temp-photos.js*';
const quietNeeds = (page) => page.evaluate(() => { const all = needsToday; window.needsToday = () => all().filter((x) => /temperature photo/.test(x.title)); CD._needs = null; });
test('photos to approve: while their files are still loading, Main and Decide show what is there at once, else say getting ready, never nothing', async ({ page, guard }) => {
  let free; const held = new Promise((ok) => { free = ok; });
  let hold = false;
  await page.route(PHOTO_FILES, async (r) => { if (hold) await held; await r.fallback(); });
  await setUp(page, guard);
  await page.evaluate(() => go('map'));
  hold = true;
  await page.reload();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] [data-hm="next"]')).toBeVisible();
  await expect(page.locator('[data-hub-main="cdhub"] [data-hm="wait"]')).toHaveCount(0);
  await page.evaluate(() => { window.needsWas = needsToday; window.needsToday = () => needsWas().concat([{ title: 'Pretend item', sub: '', go: 'work', tone: '', kind: 'record' }]); go('decide'); });
  await expect(page.locator('#decideCard')).toContainText('Pretend item');
  await expect(page.locator('#decideCard')).not.toContainText('Getting these records ready');
  expect(await page.evaluate(() => photosWait())).toBe('loading');
  await page.evaluate(() => { window.needsToday = needsWas; });
  await quietNeeds(page);
  await page.evaluate(() => go('decide'));
  await expect(page.locator('#decideCard')).toHaveText('Getting these records ready…');
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] [data-hm="wait"]')).toHaveText('Getting these records ready…');
  await expect(page.locator('[data-hub-main="cdhub"]')).not.toContainText('Nothing needs you');
  expect(await page.evaluate(() => [chipCounts().decide, document.querySelector('#nav').textContent.includes('0')])).toEqual([0, false]);
  free();
  await expect.poll(() => page.evaluate(() => mainRows().map((r) => r.text)), { timeout: 15000 }).toContain('1 temperature photo to approve');
  await expect(page.locator('[data-hub-main="cdhub"] [data-hm="next"]')).toContainText('1 temperature photo to approve');
});

test('photos to approve: when their files fail, Main and Decide say so; Try again brings the count', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
  let fail = false;
  await page.route(PHOTO_FILES, (r) => (fail ? r.fulfill({ status: 500, body: '' }) : r.fallback()));
  await setUp(page, guard);
  await page.evaluate(() => go('map'));
  fail = true;
  await page.reload();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok');
  await quietNeeds(page);
  await expect.poll(() => page.evaluate(() => photosWait()), { timeout: 15000 }).toBe('err');
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] [data-hm="fail"]')).toContainText('Could not read');
  await page.evaluate(() => go('decide'));
  await expect(page.locator('#decideCard')).toContainText('These records could not be read.');
  fail = false;
  await page.locator('#decideCard').getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => page.evaluate(() => mainRows().map((r) => r.text)), { timeout: 15000 }).toContain('1 temperature photo to approve');
  await expect(page.locator('#decideCard')).toContainText('1 temperature photo to approve');
});

test('the temperature photo files are fetched only after the page has loaded and settled', async ({ page, guard }) => {
  await setUp(page, guard);
  await page.evaluate(() => go('map'));
  let loadedAt = 0, fetchedAt = 0;
  page.on('load', () => { loadedAt = Date.now(); });
  page.on('request', (r) => { if (/\/cdhub\/photo-review\.js/.test(r.url()) && !fetchedAt) fetchedAt = Date.now(); });
  await page.reload();
  await page.waitForFunction(() => LAZY.pr.ready(), null, { timeout: 15000 });
  expect(loadedAt).toBeGreaterThan(0);
  expect(fetchedAt - loadedAt).toBeGreaterThan(1500);
});
