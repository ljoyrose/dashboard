// People > Rota (rota PR 3, 20 Dec 2026). The page and its rules load only when Rota opens, and are kept for offline use.
// Before the owner has set it up, the page says what to do; it never breaks. Invented rows only.
const { test, expect } = require('../support/test');
const { openView } = require('../support/tabs');

const ROTA = /\/cdhub\/rota-(rules|view)\.js(\?|$)/;
const signIn = async (page) => {
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};

test('Rota sits in People, loads its two files only when opened, and lists the setup still to do', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (ROTA.test(r.url())) asked.push(new URL(r.url()).pathname.split('/').pop()); });
  await page.goto('cdhub/');
  await signIn(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  expect(asked, 'nothing of the rota is fetched on first open').toEqual([]);
  expect(await page.evaluate(() => HubNav.sectionOf('rota').id)).toBe('people');
  await openView(page, 'rota');
  const card = page.locator('#main section[data-rota]');
  await expect(card).toBeVisible();
  expect(asked.sort()).toEqual(['rota-rules.js', 'rota-view.js']);
  await expect(card.locator('[data-rota-setup]')).toContainText('the duty_assignment table and the leave table');
  await expect(card.locator('table.rota-grid tbody tr')).toHaveCount(7);
  await expect(card).not.toContainText(/\d{2}:\d{2}/);
});

test('the rota files are kept for offline use', async ({ page }) => {
  const sw = await page.request.get('sw.js');
  const text = await sw.text();
  expect(text).toContain("'cdhub/rota-rules.js'");
  expect(text).toContain("'cdhub/rota-view.js'");
});
