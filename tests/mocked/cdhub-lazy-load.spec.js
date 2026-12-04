// CD Hub lazy load (menu PR 4, OV11 15 Nov 2026): Breed Better and Enquiries load the first time a page that uses them
// opens, not on first open. First load must be lighter; each page still works; a failed part says so and tries again.
const { test, expect } = require('../support/test');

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

  test('a part that fails to load says so; the next open tries again and the page shows', async ({ page, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
    let fail = true;
    await page.route('**/enquiries/core.js', (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.fallback()));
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
});
