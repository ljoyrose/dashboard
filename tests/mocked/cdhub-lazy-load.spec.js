// CD Hub lazy load (menu PR 4, OV11 15 Nov 2026): Breed Better and Enquiries load the first time a page that uses them
// opens, not on first open. First load must be lighter; each page still works; a failed part says so and tries again.
const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
const LAZY_JS = /\/(breed-better\/(score|dna-panel|hub-view)\.js|enquiries\/(core|reader|requests|examples)\.js|cdhub\/enquiries-view\.js)$/;
const own = (page, list) => page.on('requestfinished', (r) => {
  const u = new URL(r.url());
  if (u.hostname === '127.0.0.1') list.push({ path: u.pathname, size: r.sizes().then((s) => s.responseBodySize).catch(() => 0) });
});
const total = async (list) => (await Promise.all(list.map((x) => x.size))).reduce((a, b) => a + b, 0);

test.describe('CD Hub lazy load', () => {
  test('first open fetches no Breed Better or Enquiries code, and is at least 250 KB lighter than once Dogs has opened', async ({ page }) => {
    const got = [];
    own(page, got);
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForLoadState('load');
    expect(got.filter((x) => LAZY_JS.test(x.path)).map((x) => x.path)).toEqual([]);
    const first = await total(got);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#main #q')).toBeVisible();   // the Dogs page, after its parts have run
    const parts = got.filter((x) => LAZY_JS.test(x.path));
    expect(parts.length).toBe(8);
    const lazyBytes = await total(parts);
    expect(lazyBytes, 'bytes moved off first open').toBeGreaterThan(250000);
    expect(first).toBeLessThan(await total(got) - 250000);
  });

  test('Enquiries opens after its parts load, and each part is fetched only once', async ({ page }) => {
    const got = [];
    own(page, got);
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => go('enquiries'));
    await expect(page.locator('#main h2').first()).toContainText('Enquiries');
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await page.evaluate(() => go('map'));
    await page.evaluate(() => go('enquiries'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    expect(got.filter((x) => /enquiries-view\.js$/.test(x.path))).toHaveLength(1);
  });

  test('the tables each part reads are read from first open, and match the part\'s own list', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => BLDLazy.load(LAZY.bb.src.concat(LAZY.enq.src)));
    const r = await page.evaluate(() => ({ bb: [LAZY.bb.files, BBHubView.FILES], enq: [LAZY.enq.files, CDEnquiries.FILES], want: WANT }));
    expect(r.bb[0].slice().sort()).toEqual(r.bb[1].slice().sort());
    expect(r.enq[0].slice().sort()).toEqual(r.enq[1].slice().sort());
    for (const f of r.bb[0].concat(r.enq[0])) expect(r.want, f).toContain(f);
  });

  // 4 Dec 2026: items-view.js (about 74 KB) loaded on every first open although only Items and Compliance use it.
  test('first open fetches no Items code; Items and Compliance load it once and still show, and its tables match its own list @regression', async ({ page }) => {
    const got = [];
    own(page, got);
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForLoadState('load');
    expect(got.filter((x) => /\/cdhub\/items-view\.js$/.test(x.path))).toHaveLength(0);
    await page.evaluate(() => go('compliance'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect(page.locator('#main h2').first()).toBeVisible();
    await page.evaluate(() => go('items'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect(page.locator('#main h2').first()).toContainText('Items');
    expect(got.filter((x) => /\/cdhub\/items-view\.js$/.test(x.path))).toHaveLength(1);
    const r = await page.evaluate(() => ({ lazy: LAZY.items.files, own: CDItems.FILES, want: WANT }));
    expect(r.lazy.slice().sort()).toEqual(r.own.slice().sort());
    for (const f of r.lazy) expect(r.want, f).toContain(f);
  });

  // 4 Dec 2026: job-calendar.js (about 58 KB) loaded on every first open although only the dog card, Compliance and the yearly print use it.
  test('first open fetches no job calendar code; Compliance and Dogs load it once, with its look @regression', async ({ page }) => {
    const got = [];
    own(page, got);
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForLoadState('load');
    const cal = () => got.filter((x) => /\/cdhub\/job-calendar\.js$/.test(x.path));
    expect(cal()).toHaveLength(0);
    expect(await page.evaluate(() => typeof BLDJobCal)).toBe('undefined');
    await page.evaluate(() => go('compliance'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect(page.locator('#main h2').first()).toBeVisible();
    expect(await page.evaluate(() => typeof BLDJobCal)).toBe('object');
    const css = await page.evaluate(() => [...document.querySelectorAll('style')].filter((s) => s.textContent === BLDJobCal.CSS).length);
    expect(css, 'the calendar look is added once').toBe(1);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#main #q')).toBeVisible();
    expect(cal()).toHaveLength(1);
  });

  // 4 Dec 2026 (job calendar on demand): the yearly print reads the calendar's chosen jobs (calKeys). Opened cold straight to
  // #/yearly, before any other view, it must wait for the calendar and print exactly what it printed when the calendar was there.
  test('yearly print opened cold prints the same as with the calendar already loaded: same text, ticks, chosen jobs and pages @regression', async ({ page, guard }) => {
    const setFile = (name, content) => {   // same as cdhub-yearly-print.spec.js
      const f = guard.world.files.find((x) => x.name === name);
      if (f) { f.content = content; f.size = String(content.length); }
      else guard.world.file('bld-lz-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
    };
    setFile('BLD-check_type.csv', 'id,tenant_id,type_key,label,target,active,effective_from,every_days,site_scope\n'
      + 'ct-h,t,health_check_all,Health check,none,true,2026-01-01,1,per_dog\n');
    setFile('BLD-check_log.csv', 'id,tenant_id,check_type_id,subject_id,outcome,happened_at,taken_by,note\n'
      + 'l1,t,ct-h,sub-test-dog-1,ok,2026-03-02T09:00:00Z,Sample Staff,\n');
    await page.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
    const snap = async () => {
      await expect(page.locator('#ypMonth')).toBeVisible({ timeout: 20000 });
      await expect(page.locator('#cdWait')).toHaveCount(0);
      const before = await page.evaluate(() => ({
        text: document.getElementById('main').innerText,
        ticked: [...document.querySelectorAll('input[name="ypType"]:checked')].map((x) => x.value),
        calKeys: ypCtx(null).calKeys,
      }));
      await page.locator('#ypMonth').selectOption('2');
      await page.locator('#ypYear').selectOption('2026');
      await page.locator('input[name="ypType"][value="check:health_check_all"]').check();
      await page.locator('#ypPrint').click();
      await expect.poll(() => page.evaluate(() => window.__printed || 0)).toBe(1);
      // the page-wide table tidy-up marks each table one frame after it appears: compare the settled print
      await expect(page.locator('#ypReport table:not([data-tidy])')).toHaveCount(0);
      return { ...before, report: await page.locator('#ypReport').innerHTML() };
    };
    await page.goto('cdhub/#/yearly');   // cold: no view before it
    await signIn(page);
    const cold = await snap();
    expect(await page.evaluate(() => typeof BLDJobCal)).toBe('object');
    expect(cold.calKeys.length, 'the calendar chose at least one job').toBeGreaterThan(0);

    await page.goto('cdhub/');
    if (await page.locator('#signinbtn').isVisible()) await signIn(page);
    await page.evaluate(() => BLDLazy.load(['job-calendar.js']));
    await page.evaluate(() => go('yearly'));
    const warm = await snap();
    expect(cold).toEqual(warm);
  });

  test('a part that fails to load says so; the next open tries again and the page shows', async ({ page, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
    let fail = true;
    await page.route('**/enquiries/core.js*', (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.fallback()));
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => go('enquiries'));
    await expect(page.locator('#cdWait')).toContainText('This page could not load');
    fail = false;
    await page.evaluate(() => go('map'));
    await page.evaluate(() => go('enquiries'));
    await expect(page.locator('#cdWait')).toHaveCount(0);
    await expect(page.locator('#main h2').first()).toContainText('Enquiries');
  });

  // 14 Dec 2026 (OV13): a part loaded later could be an older cached copy than the page (the dog card ran last publish's
  // dog-jobs.js for up to 10 minutes). Each lazy part now carries the page's own Last-Modified as ?v=, so a publish is a new address.
  test('each lazy part carries the page build id (its own Last-Modified) as ?v=, so a publish never pairs a new page with an old part @regression', async ({ page }) => {
    const urls = [];
    page.on('requestfinished', (r) => { const u = new URL(r.url()); if (/\/cdhub\/(job-calendar|dog-jobs)\.js$/.test(u.pathname)) urls.push(u); });
    const LM = 'Mon, 14 Dec 2026 20:31:11 GMT', want = Date.parse(LM).toString(36);   // a publish's stamp, as the live site sends it
    await page.route(/\/cdhub\/(index\.html)?(\?|$)/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'last-modified': LM } }); });
    await page.goto('cdhub/');
    await signIn(page);
    expect(await page.evaluate(() => document.lastModified)).toContain('2026');
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#main #q')).toBeVisible();
    await expect.poll(() => urls.length).toBe(2);
    for (const u of urls) expect(u.searchParams.get('v'), u.pathname).toBe(want);
  });

  test('with no Last-Modified from the host, lazy parts keep their plain address (never a new one per open) @regression', async ({ page }) => {
    const urls = [];
    page.on('requestfinished', (r) => { const u = new URL(r.url()); if (/\/cdhub\/(job-calendar|dog-jobs)\.js$/.test(u.pathname)) urls.push(u); });
    await page.route(/\/cdhub\/(index\.html)?(\?|$)/, async (route) => { const r = await route.fetch(), h = { ...r.headers() }; delete h['last-modified']; await route.fulfill({ response: r, headers: h }); });
    await page.goto('cdhub/');
    await signIn(page);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#main #q')).toBeVisible();
    await expect.poll(() => urls.length).toBe(2);
    for (const u of urls) expect(u.search, u.pathname).toBe('');
  });
});
