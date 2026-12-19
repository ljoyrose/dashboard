// Compliance open (19 Dec 2026): Compliance waits for its parts (Items, job calendar, due list, temperature photos and,
// with a litter, socialisation). They were fetched one after another: about 1.3 s of a warm open on Fast 4G. Now each part
// starts at once; the files inside one part still run in their order, and a part whose first file fails stops there,
// says so, and loads again on the next open. Invented rows only.
const { test, expect } = require('../support/test');

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
const PARTS = /\/cdhub\/(items-view|job-calendar|dog-jobs|staff\/print\/due-list|photo-review|soc-plan|soc-page)\.js$/;
const nameOf = (u) => new URL(u).pathname.split('/').pop();

test('Compliance parts are fetched at the same time, and the files of one part still run in their order @regression', async ({ page }) => {
  const start = {}, end = {};
  await page.route((u) => PARTS.test(u.pathname), async (route) => {
    const n = nameOf(route.request().url());
    start[n] = Date.now();
    const r = await route.fetch();
    const body = '(window.__ran=window.__ran||[]).push(' + JSON.stringify(n) + ');\n' + (await r.text());
    await new Promise((ok) => setTimeout(ok, 600));   // a slow link: each file takes at least 0.6 s to arrive
    end[n] = Date.now();
    await route.fulfill({ response: r, body });
  });
  await page.goto('cdhub/');
  await signIn(page);
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#cdWait')).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('#main h2').first()).toBeVisible();
  const ran = await page.evaluate(() => window.__ran || []);
  for (const f of ['items-view.js', 'job-calendar.js', 'dog-jobs.js', 'due-list.js', 'photo-review.js']) expect(ran, f).toContain(f);
  expect(new Set(ran).size, 'each file runs once').toBe(ran.length);
  // inside a part, the order given
  expect(ran.indexOf('job-calendar.js')).toBeLessThan(ran.indexOf('dog-jobs.js'));
  if (ran.includes('soc-page.js')) expect(ran.indexOf('soc-plan.js')).toBeLessThan(ran.indexOf('soc-page.js'));
  // the first file of every part asked for before any of them had arrived (one after another, each waited for the last)
  const firsts = ['items-view.js', 'job-calendar.js', 'due-list.js', 'photo-review.js'];
  const lastStart = Math.max(...firsts.map((f) => start[f])), firstEnd = Math.min(...firsts.map((f) => end[f]));
  expect(lastStart, 'every part started before the first file arrived').toBeLessThan(firstEnd);
});

test('Compliance: a part whose first file fails does not run the rest of that part; it says so and loads on the next open', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
  let fail = true;
  const asked = [];
  page.on('request', (r) => { if (PARTS.test(new URL(r.url()).pathname)) asked.push(nameOf(r.url())); });
  await page.route('**/cdhub/job-calendar.js*', (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.fallback()));
  await page.goto('cdhub/');
  await signIn(page);
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#cdWait')).toContainText('This page could not load');
  expect(asked, 'the calendar part stops at its failed first file').not.toContain('dog-jobs.js');
  expect(await page.evaluate(() => typeof BLDDogJobs)).toBe('undefined');
  fail = false;
  await page.evaluate(() => go('map'));
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#cdWait')).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('#main h2').first()).toBeVisible();
  expect(await page.evaluate(() => [typeof BLDJobCal, typeof BLDDogJobs])).toEqual(['object', 'object']);
});
