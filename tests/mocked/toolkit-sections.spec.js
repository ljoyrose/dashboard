// DashKit.sections (toolkit.js): one shared lazy hook for long pages in groups (the owner, 17 Dec 2026). section-menu.js loads
// once on first need and the page redraws; until then, or if it never loads, every group shows in order under a plain title.
// Since #1515 there is no redraw: when it arrives, SectionMenu.up() turns those titles into the menu where they stand, so
// typing, focus and a press all stay.
const { test, expect } = require('../support/test');

const G = [['Alpha & <b>', '<p><span class="cnt">2</span><span class="cnt need">3</span></p>'], ['Beta', '<p>b</p>', 0, ' need']];
// The page's redraw function: it carries the once-flag. It must never be called now (no redraw when the menu arrives).
const call = (page) => page.evaluate((g) => {
  window.__f = window.__f || (() => { window.__redrawn = (window.__redrawn || 0) + 1; });
  const h = DashKit.sections(g, { id: 'tk', head: 'h2' }, window.__f);
  let box = document.getElementById('tkBox');
  if (!box) { box = document.createElement('div'); box.id = 'tkBox'; document.body.appendChild(box); }
  box.innerHTML = h;
  return h;
}, G);
const PLAIN = '<h2 data-smf="[[[&quot;Alpha &amp; &lt;b&gt;&quot;,null,null],[&quot;Beta&quot;,0,&quot; need&quot;]],{&quot;id&quot;:&quot;tk&quot;,&quot;head&quot;:&quot;h2&quot;}]">Alpha &amp; &lt;b&gt;</h2>' + G[0][1] + '<h2 data-smf>Beta</h2>' + G[1][1] + '<!--sme-->';

test('before it loads: plain titles at the page heading level; loads section-menu.js once; then the menu, in place, no redraw', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (/section-menu\.js$/.test(r.url())) asked.push(r.url()); });
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  expect(await call(page)).toBe(PLAIN);
  await expect(page.locator('#tkBox select#tkSel[data-sm]')).toBeAttached();
  await expect(page.locator('#tkBox h2.cg')).toHaveText(['Alpha & <b> 5', 'Beta']); // a count of 0 shows no pill (house rule)
  await expect(page.locator('#tkBox h2.cg .cnt.need')).toHaveCount(1);
  await expect(page.locator('#tkBox [data-sm-back="tk"]')).toHaveCount(2);
  await expect(page.locator('#tkBox [data-smf]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
  expect(asked).toHaveLength(1);
  expect(new URL(asked[0]).pathname).toMatch(/\/section-menu\.js$/);
  expect(new URL(asked[0]).pathname).not.toMatch(/factory\/section-menu/);
  const after = await call(page);
  expect(after).toContain('data-section-menu');
  expect(after).toContain('id="tkSel"');
  expect(await page.evaluate(() => document.querySelectorAll('script[src$="section-menu.js"]').length)).toBe(1);
});

test('if section-menu.js cannot load: every group still shows under its title, and nothing redraws', async ({ page, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await call(page);
  await page.waitForTimeout(300);
  expect(await call(page)).toBe(PLAIN);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});

// History (the redraw these guarded is gone since #1515):
// Bugbot on #1491/#1492/#1490 (17 Dec 2026): the redraw when section-menu.js arrives must not wipe typing, must still happen
// once the box is left, and must not rebuild a page that no longer shows the plain-title fallback.
// Bugbot on #1489 (19 Dec 2026): during blur the focus is still "body", so the redraw ran at once. It could swallow the click
// that left the box, and it did not see a move into a second box.
// Bugbot on #1490 (19 Dec 2026): a redraw when section-menu.js arrived could lose a press already under way (only typing
// held it off). Now nothing is redrawn: the page's own nodes stay, so typing, focus and a press all survive.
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
// A page's controls inside the groups (a box, a button), drawn by the hook's fallback; window.__go counts presses.
const draw = (page) => page.evaluate((g) => {
  window.__f = window.__f || (() => { window.__redrawn = (window.__redrawn || 0) + 1; });
  window.__go = 0;
  const box = document.createElement('div'); box.id = 'tkBox'; document.body.appendChild(box);
  box.innerHTML = DashKit.sections([[g[0][0], g[0][1] + '<input id="tkIn">'], [g[1][0], '<button id="tkGo" onclick="window.__go++">Go</button>']], 0, window.__f) + '<p id="tkAfter">after</p>';
  document.getElementById('tkIn').__mine = document.getElementById('tkGo').__mine = 1;
}, G);
const arrived = (page) => page.waitForFunction(() => !!window.SectionMenu && !document.querySelector('#tkBox [data-smf]'));

test('typing when the menu arrives: the box, its words and the focus stay; the menu appears; no redraw', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.locator('#tkIn').focus();
  await page.keyboard.type('half a');
  release();
  await arrived(page);
  await page.keyboard.type(' sentence');
  await expect(page.locator('#tkIn')).toHaveValue('half a sentence');
  expect(await page.evaluate(() => document.activeElement.id + document.activeElement.__mine)).toBe('tkIn1');
  await expect(page.locator('#tkBox select#smSel')).toBeVisible();
  await expect(page.locator('#tkBox h3.cg')).toHaveCount(2);
  await expect(page.locator('#tkBox [data-sm-back]')).toHaveCount(2);
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});

test('a press under way when the menu arrives: the same button stays, and the press counts', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  const go = page.locator('#tkGo');
  await go.hover();
  await page.mouse.down();
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.waitForTimeout(200);
  // Bugbot on #1515 (19 Dec 2026): a press that stays where it started must still land, so nothing may move under it.
  await expect(page.locator('#tkBox [data-smf]')).toHaveCount(2);
  await page.mouse.up();
  await arrived(page);
  expect(await page.evaluate(() => [window.__go, document.getElementById('tkGo').__mine])).toEqual([1, 1]);
});

test('the groups end where the hook said: content after them is left alone, and Back to menu sits before it', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  release();
  await arrived(page);
  const order = await page.evaluate(() => [...document.getElementById('tkBox').children].map((e) => e.id || e.getAttribute('data-sm-back') && 'back' || e.className || e.tagName));
  expect(order.slice(-3)).toEqual(['tkGo', 'back', 'tkAfter']);
  await page.locator('#tkBox [data-sm-back]').first().click();
  await expect(page.locator('#smSel')).toBeFocused();
});

test('moved on before the menu arrives (no fallback on screen): nothing changes, no redraw', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.evaluate(() => { document.getElementById('tkBox').innerHTML = '<p>another view</p>'; });
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.waitForTimeout(200);
  await expect(page.locator('#tkBox')).toHaveText('another view');
  expect(await page.evaluate(() => window.__redrawn || 0)).toBe(0);
});

// The house control height (house.css section 4): 36px with a mouse, 44px when the screen is phone-narrow. section-menu.js
// set a fixed 44px, which the house-look check caught on Factory at 1280px (19 Dec 2026).
test('the Show menu is 36px tall with a mouse and 44px on a phone-narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('factory/');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await call(page);
  const sel = page.locator('#tkSel');
  await expect(sel).toBeAttached();
  const h = () => sel.evaluate((e) => Math.round(e.getBoundingClientRect().height));
  expect(await h()).toBe(36);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(h).toBe(44);
});

// Bugbot on #1515 (19 Dec 2026): a tap's click can come a moment after the finger lifts, and a held Space key makes a button
// :active with no pointer release at all. The menu waits until nothing is pressed, then a beat more, and never stalls.
test('a tap whose click comes just after the finger lifts still lands before the menu moves anything', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  const box = await page.locator('#tkGo').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.evaluate(() => { window.__late = (e) => { e.stopImmediatePropagation(); e.preventDefault(); }; document.addEventListener('click', window.__late, true); });
  await page.mouse.up(); // the release; the real click is held back, as a touch screen may do
  await page.evaluate(() => document.removeEventListener('click', window.__late, true));
  await page.waitForTimeout(150);
  await expect(page.locator('#tkBox [data-smf]')).toHaveCount(2); // nothing has moved yet
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // the late click, where the finger was
  expect(await page.evaluate(() => window.__go)).toBe(1);
  await arrived(page);
});

test('a Space key held on a button when the menu arrives: the menu still comes once the key is let go', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  await page.locator('#tkGo').focus();
  await page.keyboard.down(' ');
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.keyboard.up(' ');
  await arrived(page);
  await expect(page.locator('#tkBox select#smSel')).toBeVisible();
});

// Bugbot on #1515 (19 Dec 2026, tracked to #1491): a quick second tap inside the wait got no wait of its own.
test('a quick second tap inside the wait gets its own wait: its late click still lands before anything moves', async ({ page }) => {
  const release = await slowMenu(page);
  await bare(page);
  await draw(page);
  const box = await page.locator('#tkGo').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  release();
  await page.waitForFunction(() => !!window.SectionMenu);
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.evaluate(() => { window.__late = (e) => { e.stopImmediatePropagation(); e.preventDefault(); }; document.addEventListener('click', window.__late, true); });
  await page.mouse.down(); await page.mouse.up(); // the second tap; its click held back
  await page.evaluate(() => document.removeEventListener('click', window.__late, true));
  await page.waitForTimeout(250);
  await expect(page.locator('#tkBox [data-smf]')).toHaveCount(2);
  await page.mouse.click(x, y); // the late click, where the finger was
  expect(await page.evaluate(() => window.__go)).toBe(2);
  await arrived(page);
});

// The overseer (19 Dec 2026): one default box for the Show select, added once by section-menu.js, weighing nothing.
test('a page with no select style: the Show select gets the house box (line, corners, surface), once', async ({ page }) => {
  await bare(page);
  await page.addStyleTag({ content: ':root{--ctl:rgb(1, 2, 3);--radius:12px;--surface:rgb(250, 250, 250)}' });
  await draw(page);
  await arrived(page);
  const s = await page.locator('#smSel').evaluate((e) => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderTopStyle, c.borderTopColor, c.borderTopLeftRadius, c.backgroundColor]; });
  expect(s).toEqual(['1px', 'solid', 'rgb(1, 2, 3)', '12px', 'rgb(250, 250, 250)']);
  await page.addScriptTag({ url: '../section-menu.js' }); // loaded twice: still one style
  expect(await page.locator('style#smCss').count()).toBe(1);
});

test('a page with its own select rule keeps it: the default box weighs nothing', async ({ page }) => {
  await bare(page);
  await page.addStyleTag({ content: ':root{--ctl:rgb(1, 2, 3);--radius:12px;--surface:rgb(250, 250, 250)} .frow select{border:2px dashed rgb(9, 9, 9);border-radius:3px}' });
  await draw(page);
  await arrived(page);
  const s = await page.locator('#smSel').evaluate((e) => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderTopStyle, c.borderTopColor, c.borderTopLeftRadius]; });
  expect(s).toEqual(['2px', 'dashed', 'rgb(9, 9, 9)', '3px']);
});

// The overseer (19 Dec 2026): on a real hub page a 0-count group shows no ring, and its heading is as tall as a counted one.
for (const [hub, ready] of [['factory/', '#signInBtn'], ['enquiries/', '#view [data-action="signin"]']]) {
  test(`${hub}: a group with a count of 0 shows no pill and keeps the heading height`, async ({ page }) => {
    await page.goto(hub);
    await expect(page.locator(ready)).toBeEnabled();
    await call(page);
    await expect(page.locator('#tkSel')).toBeAttached();
    const s = await page.locator('#tkBox h2.cg').evaluateAll((hs) => hs.map((h) => [Math.round(h.getBoundingClientRect().height), getComputedStyle(h.querySelector('.cnt')).display]));
    expect(s[1][1]).toBe('none'); // Beta: 0
    expect(s[0][1]).not.toBe('none'); // Alpha: 5
    expect(s[1][0]).toBe(s[0][0]);
  });
}
