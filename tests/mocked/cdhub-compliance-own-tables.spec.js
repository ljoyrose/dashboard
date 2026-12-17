// Compliance waits only for its own tables (the owner 17 Dec 2026: "very slow opening" on 4G, stuck on "Getting these
// records ready…"). Measured on main with a slow link (3 reads at once): Home ready at about 7.2 s, Compliance only at
// about 12.3 s, because it waited for every later table, including ones it never reads (prospects, enquiries, scores, Settings).
// - A later page with its own list (PAGE_SKIP) opens once its own later tables are in; the others may still be reading.
// - While it waits, its tables go to the front of the read queue.
// - It never shows a ready state before its own tables are in.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

// later tables Compliance does not read (the same list as PAGE_SKIP.compliance in the page)
const UNRELATED = /^BLD-(association|prospect|prospect_set|export_route|breeder_category|household|household_member|subject_owner|match_candidate|score_\w+|grade_band|viewer_level|audience|retention_setting|code_register|grant_\w+|qr_tag|delegation|person_role)\.csv$/;
const SLOW = { 'BLD-area_reading.csv': 3000, 'BLD-check_log.csv': 2000 };
const MID = ['BLD-checklist_instance.csv', 'BLD-verification.csv', 'BLD-finding.csv', 'BLD-prospect.csv', 'BLD-subject-Archive.csv', 'BLD-match_candidate.csv'];
const fourG = (name) => SLOW[name] || (MID.includes(name) ? 600 : 150 + (name.length * 7) % 150);

// the test world has about 23 tables; the owner's folder has many more. Every other table the hub reads is added, header only.
async function fullFolder(page, world) {
  const want = await page.evaluate(() => WANT.slice());
  const have = new Set(world.files.map((f) => f.name));
  want.filter((n) => !have.has(n)).forEach((n, i) => world.file('bld-x' + i, n, 'id\n', { parents: [IDS.bld], driveId: 'drv-alpha1' }));
}
const slowLink = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { get: () => ({ effectiveType: '3g', downlink: 1 }) }); });
// every Drive file read in order: name, start, end. delay(name): ms. hold(name): true keeps it (now or when it starts) until release(name).
async function watchReads(page, world, delay, hold) {
  const reads = [], held = {}, freed = {};
  await page.route((u) => u.hostname === 'www.googleapis.com' && u.pathname.startsWith('/drive/v3/files/'), async (route) => {
    const m = /\/files\/([^/]+)/.exec(new URL(route.request().url()).pathname);
    const f = world.files.find((x) => x.id === decodeURIComponent(m[1]));
    const r = { name: f ? f.name : m[1], s: Date.now(), e: 0 };
    reads.push(r);
    if (hold && hold(r.name) && !freed[r.name]) await new Promise((res) => { held[r.name] = res; });
    const ms = delay ? delay(r.name) : 0;
    if (ms) await new Promise((res) => setTimeout(res, ms));
    r.e = Date.now();
    return route.fallback();
  });
  const done = (n) => reads.some((r) => r.name === n && r.e);
  return { reads, done, release: (n) => { freed[n] = 1; const go = held[n]; delete held[n]; if (go) go(); }, isHeld: (n) => !!held[n] };
}
async function start(page, world, hash) {
  await page.goto('cdhub/' + hash);
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await fullFolder(page, world);
  await page.locator('#signinbtn').click();
}
const laterOf = (page) => page.evaluate(() => WANT.filter((t) => LATER[t]));
const ready = (page) => expect(page.locator('#compAsOf')).toBeVisible({ timeout: 15000 });

test.describe('CD Hub: Compliance waits only for its own tables', () => {
  test('Compliance opens once its own tables are in, while unrelated later tables are still reading @regression', async ({ page, guard }) => {
    const w = await watchReads(page, guard.world, 0, (n) => n === 'BLD-prospect.csv' || n === 'BLD-household.csv');
    await start(page, guard.world, '#/compliance');
    await ready(page);
    await expect(page.locator('#cdWait')).toHaveCount(0);
    expect(w.done('BLD-prospect.csv') || w.done('BLD-household.csv')).toBe(false);   /* not read yet: held, or still queued behind its tables */
    expect(await page.evaluate(() => LOAD.later)).toBe('wait');   /* the other pages still wait for every later table */
    w.release('BLD-prospect.csv'); w.release('BLD-household.csv');
    await page.waitForFunction(() => LOAD.later === 'ok' && !READING);
    await expect(page.locator('#compAsOf')).toHaveAttribute('data-state', 'live');
  });

  test('no ready state before its own tables are in: a held Compliance table keeps "Getting these records ready…" @regression', async ({ page, guard }) => {
    const w = await watchReads(page, guard.world, 0, (n) => n === 'BLD-credential.csv' || n === 'BLD-prospect.csv');
    await start(page, guard.world, '#/compliance');
    const later = await laterOf(page);
    // every read but the two held ones has finished
    await expect.poll(() => w.reads.length >= later.length && w.reads.filter((r) => !r.e).every((r) => w.isHeld(r.name)), { timeout: 15000 }).toBe(true);
    await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
    await page.waitForTimeout(300);
    await expect(page.locator('#compAsOf')).toHaveCount(0);
    await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
    w.release('BLD-credential.csv');
    await ready(page);   /* its own tables are in: it opens while the unrelated table is still reading */
    expect(w.done('BLD-prospect.csv')).toBe(false);
    w.release('BLD-prospect.csv');
    await page.waitForFunction(() => LOAD.later === 'ok' && !READING);
  });

  test('its tables jump the read queue when it is opened at sign-in @regression', async ({ page, guard }) => {
    await slowLink(page);
    const w = await watchReads(page, guard.world, () => 60);
    await start(page, guard.world, '#/compliance');
    await page.waitForFunction(() => LOAD.later === 'ok' && !READING, null, { timeout: 30000 });
    const later = await laterOf(page);
    const order = w.reads.filter((r) => later.includes(r.name)).map((r) => UNRELATED.test(r.name));
    expect(order.filter((u) => !u).length).toBeGreaterThan(10);
    expect(order.indexOf(true)).toBeGreaterThan(order.lastIndexOf(false));   /* every Compliance table starts before any unrelated one */
    await expect(page.locator('#compAsOf')).toBeVisible();
  });

  test('its tables jump the read queue when it is opened from Home while the later tables are reading @regression', async ({ page, guard }) => {
    await slowLink(page);
    const w = await watchReads(page, guard.world, () => 60);
    await start(page, guard.world, '');
    await page.waitForFunction(() => LOAD.state === 'ok');
    expect(await page.evaluate(() => LOAD.later)).toBe('wait');
    await page.evaluate(() => { location.hash = '#/compliance'; });
    const n0 = w.reads.length;
    await page.waitForFunction(() => LOAD.later === 'ok' && !READING, null, { timeout: 30000 });
    const later = await laterOf(page);
    const order = w.reads.slice(n0 + 3).filter((r) => later.includes(r.name)).map((r) => UNRELATED.test(r.name));   /* reads under way when it opened finish first */
    expect(order.filter((u) => u).length).toBeGreaterThan(5);
    expect(order.filter((u) => !u).length).toBeGreaterThan(5);
    expect(order.indexOf(true)).toBeGreaterThan(order.lastIndexOf(false));
    await expect(page.locator('#compAsOf')).toBeVisible();
  });

  test('Settings rows it reads (field_visibility, for the owner page button) are its own: it waits for them @regression', async ({ page, guard }) => {
    const w = await watchReads(page, guard.world, 0, (n) => n === 'BLD-field_visibility.csv');
    await start(page, guard.world, '#/compliance');
    await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
    await page.waitForTimeout(300);
    await expect(page.locator('#compAsOf')).toHaveCount(0);
    w.release('BLD-field_visibility.csv');
    await ready(page);
  });

  test('an unrelated later table that fails after Compliance opened still shows the read error and Try again @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 403/);
    const w = await watchReads(page, guard.world, 0, (n) => n === 'BLD-prospect.csv');
    await start(page, guard.world, '#/compliance');
    await ready(page);   /* opened from its own tables; the unrelated one is still held */
    guard.world.failFor = guard.world.files.find((x) => x.name === 'BLD-prospect.csv').id;
    guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal' };
    w.release('BLD-prospect.csv');
    await expect.poll(() => page.evaluate(() => LOAD.later), { timeout: 15000 }).toBe('err');
    await expect(page.locator('#cdWait')).toContainText('These records could not be read');
    await expect(page.locator('#cdWait').getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('simulated slow 4G: Compliance is ready before the unrelated later tables finish @regression', async ({ page, guard }) => {
    await slowLink(page);
    await page.addInitScript(() => {
      window.__m = {};
      setInterval(() => { const m = window.__m, now = performance.now();
        if (!m.home && window.LOAD && LOAD.state === 'ok') m.home = now;
        if (!m.later && window.LOAD && LOAD.later === 'ok') m.later = now;
        if (!m.comp && document.getElementById('compAsOf') && !document.getElementById('cdWait')) m.comp = now; }, 10);
    });
    await watchReads(page, guard.world, fourG);
    await page.goto('cdhub/#/compliance');
    await expect(page.locator('#signinbtn')).toBeEnabled();
    await fullFolder(page, guard.world);
    await page.evaluate(() => { window.__m.click = performance.now(); });
    await page.locator('#signinbtn').click();
    await page.waitForFunction(() => window.__m.comp && window.__m.later, null, { timeout: 60000 });
    const m = await page.evaluate(() => window.__m);
    const t = { home: Math.round(m.home - m.click), comp: Math.round(m.comp - m.click), later: Math.round(m.later - m.click) };
    console.log('slow 4G, ms from sign-in:', JSON.stringify(t));
    expect(t.comp).toBeLessThan(t.later);
  });
});
