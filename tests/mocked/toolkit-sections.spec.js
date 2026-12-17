// DashKit.sections (toolkit.js): one shared lazy hook for long pages in groups (the owner, 17 Dec 2026). section-menu.js loads
// once on first need and the page redraws; until then, or if it never loads, every group shows in order under a plain title.
const { test, expect } = require('../support/test');

const G = [['Alpha & <b>', '<p><span class="cnt">2</span><span class="cnt need">3</span></p>'], ['Beta', '<p>b</p>', 0, ' need']];
// One redraw function per page, as the hubs pass (their render): it carries the once-flag.
const call = (page) => page.evaluate((g) => { window.__f = window.__f || (() => { window.__redrawn = (window.__redrawn || 0) + 1; }); return DashKit.sections(g, { id: 'tk', head: 'h2' }, window.__f); }, G);

test('before it loads: plain titles; loads section-menu.js once, redraws, then gives the menu', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (/section-menu\.js$/.test(r.url())) asked.push(r.url()); });
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  const first = await call(page);
  expect(first).toBe('<h3>Alpha &amp; &lt;b&gt;</h3>' + G[0][1] + '<h3>Beta</h3>' + G[1][1]);
  await call(page);
  await expect.poll(() => page.evaluate(() => window.__redrawn || 0)).toBe(1);
  expect(asked).toHaveLength(1);
  expect(new URL(asked[0]).pathname).toMatch(/\/section-menu\.js$/);
  expect(new URL(asked[0]).pathname).not.toMatch(/factory\/section-menu/);
  const after = await call(page);
  expect(after).toContain('data-section-menu');
  expect(after).toContain('id="tkSel"');
  expect(await page.evaluate(() => document.querySelectorAll('script[src$="section-menu.js"]').length)).toBe(1);
});

test('if section-menu.js cannot load: no redraw, and every group still shows under its title', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await call(page);
  await page.waitForTimeout(300);
  const again = await call(page);
  expect(again).toBe('<h3>Alpha &amp; &lt;b&gt;</h3>' + G[0][1] + '<h3>Beta</h3>' + G[1][1]);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});
