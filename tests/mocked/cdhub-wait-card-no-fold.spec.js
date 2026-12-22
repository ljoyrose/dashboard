// THE WAITING CARD HAS NO FOLD (21 Dec 2026). A page that waits for its lazy parts (Dogs: Breed Better, enquiries, the job
// calendar, the SOC line) first draws a waiting card headed with the page's name, then the page itself. The waiting card
// had its own fold button, gone a moment later: a fold pressed then did nothing, and checks that found it raced the redraw
// (the fold check's "Fold Dogs" was that card's, and failed on busy test runs). Now the waiting card has no fold.
// Pretend Google and Drive; one lazy file is held back by the test so the waiting card stays up.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('the waiting card a page shows while its parts load has no fold button, and the page replaces it @regression', async ({ page, guard }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(/\/cdhub\/job-calendar\.js/, async (route) => { await held; return route.fallback(); });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { location.hash = '#/dogs'; });
  const wait = page.locator('#cdWait');
  await expect(wait).toBeVisible();
  await page.waitForTimeout(300);   // the fold pass runs after a draw: give it time to add one
  await expect(wait.locator('button.house-fold')).toHaveCount(0);
  await expect(wait).toHaveAttribute('data-wait', 'loading');   // the mark the page checks wait for
  release();
  await expect(wait).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('#main h2', { hasText: 'Dogs' })).toBeVisible();   // the page itself (its heading is not a card, so it has no fold)
  await expect(page.locator('#main article').first()).toBeVisible();
});
