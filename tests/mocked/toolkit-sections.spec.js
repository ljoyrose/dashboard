// DashKit.sections (toolkit.js): one shared lazy hook for long pages in groups (the owner, 17 Dec 2026). section-menu.js loads
// once on first need and the page redraws; until then, or if it never loads, every group shows in order under a plain title.
const { test, expect } = require('../support/test');

const G = [['Alpha & <b>', '<p><span class="cnt">2</span><span class="cnt need">3</span></p>'], ['Beta', '<p>b</p>', 0, ' need']];
// One redraw function per page, as the hubs pass (their render): it carries the once-flag.
// The result goes on the page, as a hub's render does: the redraw only runs while the plain titles are still shown.
const call = (page) => page.evaluate((g) => {
  window.__f = window.__f || (() => { window.__redrawn = (window.__redrawn || 0) + 1; });
  const h = DashKit.sections(g, { id: 'tk', head: 'h2' }, window.__f);
  let box = document.getElementById('tkBox');
  if (!box) { box = document.createElement('div'); box.id = 'tkBox'; document.body.appendChild(box); }
  box.innerHTML = h;
  return h;
}, G);

test('before it loads: plain titles; loads section-menu.js once, redraws, then gives the menu', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (/section-menu\.js$/.test(r.url())) asked.push(r.url()); });
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  const first = await call(page);
  expect(first).toBe('<h3 data-smf>Alpha &amp; &lt;b&gt;</h3>' + G[0][1] + '<h3 data-smf>Beta</h3>' + G[1][1]);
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
  expect(again).toBe('<h3 data-smf>Alpha &amp; &lt;b&gt;</h3>' + G[0][1] + '<h3 data-smf>Beta</h3>' + G[1][1]);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});

// Bugbot on #1491/#1492/#1490 (17 Dec 2026): the redraw when section-menu.js arrives must not wipe typing, must still happen
// once the box is left, and must not rebuild a page that no longer shows the plain-title fallback.
// A bare page on the site with only toolkit.js, so nothing else on the page moves the focus.
async function bare(page) {
  await page.goto('marketplace/privacy.html'); // a site page with no scripts of its own
  await page.setContent('<!doctype html><title>t</title><body></body>');
  await page.addScriptTag({ url: '../toolkit.js' });
  await page.waitForFunction(() => !!window.DashKit);
}
async function slowMenu(page) {
  let release; const gate = new Promise((r) => { release = r; });
  await page.route(/section-menu\.js$/, async (route) => { await gate; await route.fallback(); });
  return () => release();
}
const draw = (page) => page.evaluate((g) => {
  window.__f = window.__f || (() => { window.__redrawn = (window.__redrawn || 0) + 1; if (window.__onRedraw) window.__onRedraw(); });
  let box = document.getElementById('tkBox');
  if (!box) { box = document.createElement('div'); box.id = 'tkBox'; document.body.appendChild(box); }
  box.innerHTML = DashKit.sections(g, 0, window.__f) + '<input id="tkIn">';
}, G);

test('typing when the menu arrives: no redraw until the box is left, then one', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.locator('#tkIn').focus();
  await page.keyboard.type('half a sentence');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('tkIn');
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
  await expect(page.locator('#tkIn')).toHaveValue('half a sentence');
  await page.locator('#tkIn').blur();
  await expect.poll(() => page.evaluate(() => window.__redrawn || 0)).toBe(1);
});

test('moved on before the menu arrives (no fallback on screen): no redraw', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.evaluate(() => { document.getElementById('tkBox').innerHTML = '<p>another view</p>'; });
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});

// Bugbot on #1489 (19 Dec 2026): during blur the focus is still "body", so the redraw ran at once. It could swallow the click
// that left the box, and it did not see a move into a second box.
test('leaving the box for a second box: no redraw while typing there either', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.evaluate(() => { document.getElementById('tkBox').insertAdjacentHTML('beforeend', '<input id="tkIn2">'); });
  await page.locator('#tkIn').focus();
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.locator('#tkIn2').focus();
  await page.keyboard.type('second box');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
  await expect(page.locator('#tkIn2')).toHaveValue('second box');
});

test('leaving the box by pressing a button: the button press still counts', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  // A redraw re-makes the box, as a hub render does; the button press must still land.
  await page.evaluate(() => {
    window.__pressed = 0;
    const box = document.getElementById('tkBox'), go = '<button id="tkGo" onclick="window.__pressed++">Go</button>';
    box.insertAdjacentHTML('beforeend', go);
    window.__onRedraw = () => { box.innerHTML = '<input id="tkIn">' + go; };
  });
  await page.locator('#tkIn').focus();
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.locator('#tkGo').click();
  await expect.poll(() => page.evaluate(() => window.__redrawn || 0)).toBe(1);
  expect(await page.evaluate(() => window.__pressed)).toBe(1);
});
