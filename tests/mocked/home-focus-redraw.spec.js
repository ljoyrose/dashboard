// Home: keyboard focus survives a late redraw (1 Dec 2026). On the Bin, reads such as the bin-guard lookup land after the
// Bin's own read and redraw the view. The button the person had tabbed to was replaced, focus fell to the page and the next
// Enter did nothing (seen as job34b-home-gaps failing under load). Pretend Google and Drive only; invented names.
const { test, expect } = require('../fixtures/job34/load');

test('a late read that redraws the Bin keeps keyboard focus on the button and on the fold heading @regression', async ({ page, guard }) => {
  guard.world.addDrive('drv-app1', 'APP-A drive');
  guard.world.file('trash-app1', 'sample-binned-1.txt', 'invented', { parents: ['drv-app1'], driveId: 'drv-app1', mimeType: 'text/plain', trashed: true, trashedTime: new Date(Date.now() - 3600e3).toISOString() });
  let release; const held = new Promise((r) => { release = r; });
  let asked = 0;
  // the bin-guard address lookup, one of the reads that land after the Bin's own, is held until the test has focused a
  // control; then it lands and redraws the view
  await page.route((u) => decodeURIComponent(String(u)).indexOf('BIN-GUARD-WEBAPP') >= 0, async (route) => { asked++; await held; return route.fallback(); });
  await page.goto('./#/bin');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#binCard > summary .state')).toHaveText(/^Read \d/);
  await expect.poll(() => asked).toBeGreaterThan(0);
  const btn = '#needsNow [data-action="foldjump"][data-key="check"]';
  await page.locator(btn).focus();
  await page.evaluate(() => { window.__redraws = 0; new MutationObserver(() => { window.__redraws++; }).observe(document.getElementById('view'), { childList: true }); });
  release();
  await expect.poll(() => page.evaluate(() => window.__redraws)).toBeGreaterThan(0);   // the late read redrew the view
  expect(await page.evaluate((s) => document.activeElement && document.activeElement.matches(s), btn)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('details[data-fold="check"]')).toHaveAttribute('open', '');
  await expect(page.locator('details[data-fold="check"] > summary')).toBeFocused();
});
