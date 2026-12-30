// REMOVED MEANS KEPT ASIDE (4 Dec 2026): one tap on Remove dropped every save not yet confirmed, and those never reached the
// records. Remove and Clear all now ask first with the count and kinds; what is removed is kept aside on this phone, never
// sent from there, and Undo puts it back. Invented entries only.
const { test, expect } = require('../support/test');

const old = () => new Date(Date.now() - 30 * 3600000).toISOString();
const ftb = (n, at) => ({ id: 'rid-ftb-' + n, at, body: { table: 'fit_to_breed', action: 'add', fields: { subject_id: 'sub-' + n, handling_finding: 'tolerant' } } });
const chk = (n, at) => ({ id: 'rid-chk-' + n, at, body: { table: 'check_log', action: 'add_session', fields: { check_type_id: 'ct-' + n } } });
const store = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), k);
async function open(page, box, refused, sink) {
  if (sink) await page.addInitScript(() => { localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec'); localStorage.setItem('cdhub.sink.code', 'test-code-1'); });
  await page.addInitScript(([b, r]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('cdhub.outbox', JSON.stringify(b)); if (r) localStorage.setItem('cdhub.outbox.refused', JSON.stringify(r));
    sessionStorage.setItem('seeded', '1');
  }, [box, refused || null]);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  return page.locator('#hub-outbox');
}

test('Remove on saves not confirmed asks first with the count and kinds, and Keep keeps every one @regression', async ({ page }) => {
  const at = old(), box = [ftb(1, at), ftb(2, at), ftb(3, at), chk(1, at)];
  const bar = await open(page, box);
  await bar.locator('[data-outbox-remove-old]').click();
  const ask = bar.locator('[data-outbox-ask]');
  await expect(ask).toContainText('Remove 4 not sent: 3 Fit to Breed, 1 daily checks? They are not in the records.');
  expect(await store(page, 'cdhub.outbox')).toHaveLength(4);   // asking removes nothing
  await ask.getByRole('button', { name: 'Keep' }).click();
  await expect(bar.locator('[data-outbox-ask]')).toHaveCount(0);
  expect((await store(page, 'cdhub.outbox')).map((x) => x.id)).toEqual(box.map((x) => x.id));
  expect(await store(page, 'cdhub.outbox.aside')).toEqual([]);
});

test('removed saves are kept aside on this phone, never sent from there, and Undo puts them back as not confirmed @regression', async ({ page }) => {
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    sent.push(route.request().postData() || '');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x' } }) });
  });
  const at = old(), fresh = new Date().toISOString(), box = [ftb(1, at), chk(1, at)];
  const bar = await open(page, box, null, true);
  await page.evaluate(() => { hubStop = true; });   // the fresh save below stays put; only the old ones are under test
  await page.evaluate((f) => { const a = JSON.parse(localStorage.getItem('cdhub.outbox')); a.push(f); localStorage.setItem('cdhub.outbox', JSON.stringify(a)); hubChipOpen = true; hubBoxDraw(); }, ftb(9, fresh));
  await bar.locator('[data-outbox-remove-old]').click();
  await bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click();
  expect((await store(page, 'cdhub.outbox')).map((x) => x.id)).toEqual(['rid-ftb-9']);   // the fresh one is not touched
  const aside = await store(page, 'cdhub.outbox.aside');
  expect(aside.map((x) => x.id).sort()).toEqual(['rid-chk-1', 'rid-ftb-1']);
  expect(aside.every((x) => x.asideFrom === 'box' && x.body && x.asideAt)).toBe(true);   // kept whole, with when
  await expect(bar.locator('[data-outbox-aside="2"]')).toContainText('2 removed: kept aside on this device, not sent.');
  await page.evaluate(() => hubFlush({ ask: true, old: true }));
  await expect.poll(() => sent.join('\n')).toContain('"subject_id":"sub-9"');   // Send now sends what is in the outbox...
  expect(sent.filter((b) => /"action":"(add|add_session)"/.test(b) && (b.includes('"sub-1"') || b.includes('"ct-1"')))).toEqual([]);   // ...and nothing kept aside
  await bar.locator('[data-outbox-undo]').click();
  expect((await store(page, 'cdhub.outbox')).map((x) => x.id).sort()).toEqual(['rid-chk-1', 'rid-ftb-1']);
  expect((await store(page, 'cdhub.outbox')).find((x) => x.id === 'rid-ftb-1')).toEqual(Object.assign({}, box[0], { checkFirst: true, undone: true }));
  expect(await store(page, 'cdhub.outbox.aside')).toEqual([]);
  await expect(bar.locator('[data-outbox-old="2"]')).toContainText('not confirmed');
});

test('saves the records refused are kept aside by OK and by Clear all, which asks first, and Undo brings them back @regression', async ({ page }) => {
  const refused = [{ id: 'rid-rf-1', at: old(), job: 'Room move', message: 'That room is full.', body: { table: 'occupancy', action: 'add', fields: {} } },
    { id: 'rid-rf-2', at: old(), job: 'Fit to Breed', message: 'A detail needs fixing.', body: { table: 'fit_to_breed', action: 'add', fields: {} } }];
  const bar = await open(page, [], refused);
  await bar.locator('[data-outbox-clear]').click();
  await expect(bar.locator('[data-outbox-ask]')).toContainText('Remove 2 not saved:');
  expect(await store(page, 'cdhub.outbox.refused')).toHaveLength(2);
  await bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click();
  expect(await store(page, 'cdhub.outbox.refused')).toEqual([]);
  expect((await store(page, 'cdhub.outbox.aside')).map((x) => x.asideFrom)).toEqual(['refused', 'refused']);
  await bar.locator('[data-outbox-undo]').click();
  expect((await store(page, 'cdhub.outbox.refused')).map((x) => x.id)).toEqual(['rid-rf-1', 'rid-rf-2']);
  await bar.locator('[data-outbox-ok]').first().click();
  expect((await store(page, 'cdhub.outbox.aside')).length).toBeGreaterThan(0);   // OK keeps it aside too
});

test('a save kept aside longer than 8 days is never dropped: a new removal and Undo leave it kept, out of sight @regression', async ({ page }) => {
  const at = old(), long = new Date(Date.now() - 20 * 86400000).toISOString();
  await page.addInitScript((l) => { if (!sessionStorage.getItem('aside')) { localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'rid-long-1', at: l, asideAt: l, asideFrom: 'box', body: { table: 'check_log', action: 'add_session', fields: {} } }])); sessionStorage.setItem('aside', '1'); } }, long);
  const bar = await open(page, [ftb(1, at)]);
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);   // older than 8 days: kept, not shown
  await bar.locator('[data-outbox-remove-old]').click();
  await bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click();
  expect((await store(page, 'cdhub.outbox.aside')).map((x) => x.id)).toEqual(['rid-long-1', 'rid-ftb-1']);   // the new removal did not drop it
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();
  await bar.locator('[data-outbox-undo]').click();
  expect((await store(page, 'cdhub.outbox')).map((x) => x.id)).toEqual(['rid-ftb-1']);
  expect((await store(page, 'cdhub.outbox.aside')).map((x) => x.id)).toEqual(['rid-long-1']);   // Undo leaves the old one kept
});

test('Close hides the removed line on the Hub and deletes nothing; it stays closed after a refresh @regression', async ({ page }) => {
  const at = old(), box = [ftb(1, at), chk(1, at)];
  const bar = await open(page, box);
  await bar.locator('[data-outbox-remove-old]').click();
  await bar.locator('[data-outbox-ask]').getByRole('button', { name: 'Remove' }).click();
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
  await bar.locator('[data-outbox-aside-close]').click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  expect((await store(page, 'cdhub.outbox.aside')).map((x) => x.id).sort()).toEqual(['rid-chk-1', 'rid-ftb-1']);   // still kept aside
  expect(await store(page, 'cdhub.outbox')).toEqual([]);   // and not put back to send
  await page.reload();
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);
  expect(await store(page, 'cdhub.outbox.aside')).toHaveLength(2);
});

test('after Close, one new removal says 1 removed and names it; Undo puts back only that one @regression', async ({ page }) => {
  const at = old();
  const bar = await open(page, [], [{ id: 'rid-rf-1', at, job: 'Room move', message: 'That room is full.', body: { table: 'occupancy', action: 'add', fields: {} } },
    { id: 'rid-rf-2', at, job: 'Fit to Breed', message: 'A detail needs fixing.', body: { table: 'fit_to_breed', action: 'add', fields: {} } }]);
  await bar.locator('[data-outbox-ok]').first().click();
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();
  await bar.locator('[data-outbox-aside-close]').click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  await page.waitForTimeout(5);   // the next removal is stamped after the Close mark
  await bar.locator('[data-outbox-ok]').first().click();
  await expect(bar.locator('[data-outbox-aside]')).toHaveAttribute('data-outbox-aside', '1');   // was "2 removed": the closed one counted again
  await expect(bar.locator('[data-outbox-aside-what]')).toHaveText('1 Fit to Breed');
  await bar.locator('[data-outbox-undo]').click();
  expect((await store(page, 'cdhub.outbox.refused')).map((x) => x.id)).toEqual(['rid-rf-2']);   // only the one named
  expect((await store(page, 'cdhub.outbox.aside')).map((x) => x.id)).toEqual(['rid-rf-1']);   // the closed one stays kept aside
});

test('a removed reading leaves the Hub line and Undo once the same reading is saved again, and stays kept @regression', async ({ page }) => {
  const at = new Date().toISOString(), ps = '2026-12-16T12:00:00+00:00';
  const rd = (n, area, th) => ({ id: 'rid-rd-' + n, at, asideAt: at, asideFrom: 'box', body: { table: 'area_reading', action: 'add', fields: Object.assign({ area_id: area, min_c: '15', max_c: '16', period_start: ps }, th ? { thermometer_id: th } : {}) } });
  await page.addInitScript((a) => { if (!sessionStorage.getItem('seeded-aside')) { localStorage.setItem('cdhub.outbox.aside', JSON.stringify(a)); sessionStorage.setItem('seeded-aside', '1'); } }, [rd(1, 'area-h5', 'th-1'), rd(2, 'area-h6')]);
  const bar = await open(page, []);
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
  await page.evaluate((p) => hubAsideCover({ area_id: 'area-h5', period_start: p, thermometer_id: 'th-1' }, { ok: true, result: { status: 'queued' } }), ps);   // queued: not in the records yet
  await expect(bar.locator('[data-outbox-aside="2"]')).toBeVisible();
  await page.evaluate((p) => hubAsideCover({ area_id: 'area-h5', period_start: p, thermometer_id: 'th-1' }, { ok: true, result: { status: 'saved', id: 'x' } }), ps);   // H5 resent and saved
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();   // only H6 is left
  await page.evaluate((p) => hubAsideCover({ area_id: 'area-h6', period_start: p, thermometer_id: 'th-9' }, { ok: false, code: 'DUPLICATE' }), ps);   // already in the records; a blank thermometer matches
  await expect(bar.locator('[data-outbox-aside]')).toHaveCount(0);
  const kept = await store(page, 'cdhub.outbox.aside');
  expect(kept.map((x) => x.id)).toEqual(['rid-rd-1', 'rid-rd-2']);   // still kept, never dropped
  expect(kept.every((x) => x.coveredAt)).toBe(true);
  await page.evaluate(() => hubUndoAside());
  expect(await store(page, 'cdhub.outbox')).toEqual([]);   // Undo never puts back a reading already saved again
});
