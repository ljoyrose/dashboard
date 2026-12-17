// Compliance opens slowly, part three (17 Dec 2026, profile on invented live-sized rows on an emulated device: after the
// first-screen reads Compliance waited for all 63 later tables, scores, enquiries and admin among them, then loaded its four
// parts one after another). Compliance now waits only for the later tables it reads (COMP_SKIP in cdhub/index.html lists the
// ones it does not), its parts load while those tables are read, and the parts are fetched at once but still run in order.
// Invented rows only.
const { test, expect } = require('../support/test');
const { csv, put } = require('../support/dog-photo-world');

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
};
// hold the Drive reads of the named files until release() (the folder list and every other file go through)
async function hold(page, world, names) {
  const waiting = [];
  let held = true;
  await page.route((u) => u.hostname === 'www.googleapis.com' && /^\/drive\/v3\/files\/[^/]+/.test(u.pathname), async (route) => {
    const id = decodeURIComponent(/\/files\/([^/?]+)/.exec(new URL(route.request().url()).pathname)[1]);
    const f = world.files.find((x) => x.id === id);
    if (held && f && names.includes(f.name)) { waiting.push(route); return; }
    return route.fallback();
  });
  return { count: () => waiting.length, release: () => { held = false; waiting.splice(0).forEach((r) => r.fallback()); } };
}
// invented rows for tables Compliance does not read (scores, enquiries) and one it does (requirements)
function seed(w) {
  put(w, 'BLD-score_band.csv', csv('id,tenant_id,scheme_id,label,min,max', ['sb-1,t,ss-1,Band A,0,10']));
  put(w, 'BLD-household.csv', csv('id,tenant_id,name', ['hh-1,t,Household A']));
  put(w, 'BLD-credential.csv', csv('id,tenant_id,label,area_id,sop,crucial,issuer,source', ['cr-1,t,Invented licence,,,no,Council A,invented']));
  put(w, 'BLD-credential_version.csv', csv('id,tenant_id,credential_id,from_date,to_date,source', ['cv-1,t,cr-1,2026-01-01,2099-01-01,invented']));
}
const PARTS = ['items-view.js', 'job-calendar.js', 'dog-jobs.js', 'due-list.js'];
const part = (url) => PARTS.find((p) => new URL(url).pathname.endsWith('/' + p));

test.describe('CD Hub: Compliance reads early', () => {
  test('Compliance draws before a table it does not read has arrived @regression', async ({ page, guard }) => {
    seed(guard.world);
    const h = await hold(page, guard.world, ['BLD-score_band.csv', 'BLD-household.csv']);
    await page.goto('cdhub/#/compliance');
    await signIn(page);
    await expect(page.locator('#stateSum')).toBeVisible();
    await expect(page.locator('#compState')).toContainText('Invented licence');
    await expect(page.locator('#cdWait')).toHaveCount(0);
    // neither held table has arrived: Compliance did not wait for them
    expect(h.count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => [LOAD.later, T['BLD-score_band.csv'].length, T['BLD-household.csv'].length])).toEqual(['wait', 0, 0]);
    // the data checks read every table: they say they are still checking, never a verdict on half the tables
    await expect(page.locator('#checksCard .ckrow.wait')).toHaveCount(4);
    h.release();
    await page.waitForFunction(() => LOAD.later === 'ok' && !READING);
    await expect(page.locator('#compState')).toContainText('Invented licence');
    await expect(page.locator('#checksCard .ckrow.wait')).toHaveCount(0);
    expect(await page.evaluate(() => [T['BLD-score_band.csv'].length, T['BLD-household.csv'].length])).toEqual([1, 1]);
  });

  test('while a table Compliance reads is held, the wait card stays and its parts load meanwhile @regression', async ({ page, guard }) => {
    seed(guard.world);
    const h = await hold(page, guard.world, ['BLD-credential.csv']);
    const asked = [];
    page.on('request', (r) => { const p = part(r.url()); if (p) asked.push(p); });
    await page.goto('cdhub/#/compliance');
    await signIn(page);
    await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
    // the parts are fetched while the held table is still being read
    await expect.poll(() => PARTS.every((p) => asked.includes(p))).toBe(true);
    await page.waitForFunction(() => window.CDItems && window.BLDJobCal && window.BLDDogJobs && window.BLDDueList);
    await page.waitForTimeout(500);
    expect(h.count()).toBe(1);
    await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
    await expect(page.locator('#compState, #stateSum, #compUrgent')).toHaveCount(0);
    h.release();
    await expect(page.locator('#compState')).toContainText('Invented licence');
    await expect(page.locator('#cdWait')).toHaveCount(0);
  });

  test('Compliance\'s four parts are all asked for before the first arrives, and still run in order @regression', async ({ page, guard }) => {
    await page.addInitScript(() => {
      window.__ran = [];
      ['CDItems', 'BLDJobCal', 'BLDDogJobs', 'BLDDueList'].forEach((k) => {
        let v;
        Object.defineProperty(window, k, { configurable: true, get: () => v, set(x) { window.__ran.push(k); v = x; } });
      });
    });
    const asked = [], done = [];
    let firstBack = null;
    await page.route((u) => !!part(u.href), async (route) => {
      const p = part(route.request().url());
      asked.push(p);
      if (p === 'items-view.js') { await new Promise((r) => setTimeout(r, 1500)); firstBack = asked.length; }
      return route.fallback();
    });
    page.on('requestfinished', (r) => { const p = part(r.url()); if (p) done.push(p); });
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && !READING);
    await page.evaluate(() => { location.hash = '#/compliance'; });
    await expect(page.locator('#compState')).toBeVisible();
    expect(firstBack).toBe(4);   // all four asked for while the first was held
    expect(await page.evaluate(() => window.__ran)).toEqual(['CDItems', 'BLDJobCal', 'BLDDogJobs', 'BLDDueList']);
    expect(asked.slice().sort()).toEqual(PARTS.slice().sort());   // each fetched once: the script uses its preload
  });

  test('Compliance reads none of the later tables it does not wait for, outside its data checks @regression', async ({ page, guard }) => {
    seed(guard.world);
    await page.goto('cdhub/#/compliance');
    await signIn(page);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && !READING);
    await expect(page.locator('#compState')).toBeVisible();
    const r = await page.evaluate(() => {
      const skip = Object.keys(COMP_SKIP), real = T, got = {};
      T = new Proxy(real, { get(o, k) {
        if (COMP_SKIP[k] && !/\b(refAudit|dateAudit|ruleAudit)\b/.test(new Error().stack)) got[k] = 1;
        return o[k];
      } });
      try { go('compliance', false); document.querySelectorAll('#main details').forEach((d) => { d.open = true; }); go('compliance', false); } finally { T = real; }
      return { skip, later: WANT.filter((t) => LATER[t]), got: Object.keys(got) };
    });
    expect(r.skip.length).toBeGreaterThan(10);
    for (const t of r.skip) expect(r.later, t).toContain(t);   // each is a later table
    expect(r.got).toEqual([]);
  });
});
