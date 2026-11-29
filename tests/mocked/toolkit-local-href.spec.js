// toolkit.js localHref (29 Nov 2026, found by a live test): a link from a page in a folder to that folder's index.html
// with a hash is ANOTHER page and must load it. On the live host it was cut to the bare hash, so "Back to the round" on
// Temperature history (cdhub/history.html -> ./index.html#/round) stayed on the history page. Pretend Drive only.
const { test, expect } = require('../support/test');

test('localHref @regression: from cdhub/history.html an old-host link to cdhub/index.html#/round stays a page link, not a bare hash', async ({ page, guard }) => {
  await page.goto('cdhub/history.html');
  const r = await page.evaluate(() => ({
    other: DashKit.localHref('https://ljoyrose.github.io/dashboard/cdhub/index.html#/round'),
    same: DashKit.localHref('https://ljoyrose.github.io/dashboard/cdhub/history.html#report'),
    hash: DashKit.localHref('#/round'),
  }));
  expect(r.other).toMatch(/\/cdhub\/index\.html#\/round$/);   // another page in the same folder: load it
  expect(r.same).toBe('#report');                              // this very page: a hash stays a hash
  expect(r.hash).toBe('#/round');
});

test('localHref @regression: on the hub page itself, a link to its own index.html with a hash stays a hash (no reload)', async ({ page, guard }) => {
  await page.goto('cdhub/');
  const r = await page.evaluate(() => DashKit.localHref('https://ljoyrose.github.io/dashboard/cdhub/index.html#/round'));
  expect(r).toBe('#/round');
});
