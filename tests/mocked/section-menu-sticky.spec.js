// Overseer 17 Dec 2026 (Bugbot on the layout PRs: at 390px a jumped-to heading sat under a 56px / 120px sticky top bar).
// SectionMenu keeps the heading, and the menu after Back to menu, below any sticky or fixed bar at the top, on a page that
// sets no scroll-padding of its own. Invented page; no hub data.
const path = require('path');
const { test, expect } = require('@playwright/test');
test.use({ viewport: { width: 390, height: 844 } });
const SM = path.join(__dirname, '..', '..', 'section-menu.js');
const bar = (h, more) => `<body style="margin:0"><header style="position:sticky;top:0;height:${h}px;background:#333;z-index:9">bar</header>${more || ''}<main id="m"></main></body>`;
async function page390(page, h, more) {
  await page.setContent(bar(h, more));
  await page.addScriptTag({ path: SM });
  await page.evaluate(() => {
    const g = [1, 2, 3, 4].map((i) => ['Group ' + i, '<p style="height:900px">part ' + i + '</p>', i]);
    document.getElementById('m').innerHTML = SectionMenu.html(g, { id: 'tg' });
  });
}
for (const [h, more] of [[56], [120], [56, '<nav style="position:sticky;top:56px;height:64px;background:#666;z-index:8">chips</nav>']]) {
  test(`SectionMenu: a jump keeps the heading below a ${h}px sticky top bar${more ? ' and a sticky row under it' : ''} @regression`, async ({ page }) => {
    await page390(page, h, more);
    const under = more ? h + 64 : h;
    for (const g of ['Group 2', 'Group 3', 'Group 4']) {
      await page.locator('#tgSel').selectOption({ label: g });
      const y = (await page.locator('h3.cg', { hasText: g }).boundingBox()).y;
      expect(y, `${g}: heading at ${y}px, bar ends ${under}px`).toBeGreaterThanOrEqual(under);
      await expect(page.locator('#tgSel')).toHaveValue('');
    }
    await page.locator('#tg4 ~ button').first().click();
    const s = (await page.locator('#tgSel').boundingBox()).y;
    expect(s, `menu at ${s}px, bar ends ${under}px`).toBeGreaterThanOrEqual(under);
    await expect(page.locator('#tgSel')).toBeFocused();
  });
}
