const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

function world(on) {
  const d = buildWorld();
  if (on) d.file('x', 'BLD-field_visibility.csv', 'k\n1\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return d;
}
const asOn = base.extend({ world: async ({}, use) => use(world(true)) });
const asOff = base.extend({ world: async ({}, use) => use(world(false)) });

async function ready(page) {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
}

asOff('print link stays out of the menu without the check rows', async ({ page }) => {
  await ready(page);
  await page.locator('#nav [data-house-more]').click();
  await expect(page.locator('#houseMore .htl', { hasText: 'Print QR cards' })).toHaveCount(0);
  expect(await page.evaluate(() => HubNav.html({ links: 'href' }).includes('Print QR cards'))).toBe(false);
});

asOn('print link uses the menu markup and opens the print page', async ({ page }) => {
  await ready(page);
  await page.locator('#nav [data-house-more]').click();
  const item = page.locator('#houseMore > a', { hasText: 'Print QR cards' });
  await expect(item).toBeVisible();
  await expect(item.locator(':scope > span.htl')).toHaveText('Print QR cards');
  await expect(item.locator(':scope > svg.hi use')).toHaveAttribute('href', '#hi-t-print');
  await expect(item).toHaveAttribute('data-slot', '8');
  expect(await page.evaluate(() => !!document.getElementById('hi-t-print'))).toBe(true);
  const labels = await page.locator('#houseMore > :is(a, button) .htl').allTextContents();
  expect(labels).not.toContain('Bin');
  expect(labels.slice(-2)).toEqual(['Settings', 'Print QR cards']);
  expect(labels).not.toContain('Import & export');
  const href = await item.getAttribute('href');
  expect(href).toBe(await page.evaluate(() => location.origin + location.pathname.replace(/[^/]*$/, '') + 'staff/print/'));
  await page.locator('#nav button[data-go="staff"]').click();
  await expect(page.locator('#main a.adm-card').first()).toBeVisible();
  const card = await page.evaluate(() => {
    const a = [...document.querySelectorAll('#main a.adm-card')].find((el) => (el.querySelector('span') || {}).textContent === 'Print');
    return a ? a.getAttribute('href') : '';
  });
  expect(card).toBe(href);
  await page.locator('#nav [data-house-more]').click();
  await page.locator('#houseMore > a', { hasText: 'Print QR cards' }).click();
  await expect(page).toHaveURL(href);
  await expect(page.locator('h1')).toHaveText('Print QR cards');
});

asOn('Settings has an Import & export button that opens the page; an old link still opens it and Back returns to Settings', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => { location.hash = '#/admin'; });
  const card = page.locator('#main .adm-card', { hasText: 'Import & export' });
  await expect(card).toHaveCount(1);
  await expect.poll(async () => { const b = await card.boundingBox(); return b ? b.height : 0; }).toBeGreaterThanOrEqual(44);
  await card.click();
  await expect(page).toHaveURL(/#\/imports$/);
  await expect(page.locator('main h2').first()).toHaveText('Import & export');
  await expect(page.locator('#nav button[data-go="admin"]')).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page.locator('#main h2').first()).toContainText('Settings');
  await page.goto('cdhub/#/imports');
  await page.reload();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
  await expect(page.locator('main h2').first()).toHaveText('Import & export');
});

asOn('Import & export switched off by the owner has no button on Settings', async ({ page }) => {
  const rule = { rule_key: 'nav.view.imports', value: '0', effective_from: '2020-01-01' };
  await ready(page);
  await page.evaluate((r) => { (T['BLD-breeding_rule.csv'] = T['BLD-breeding_rule.csv'] || []).push(r); go('admin', false); }, rule);
  await expect(page.locator('#main .adm-grid').first()).toBeVisible();
  await expect(page.locator('#main .adm-card', { hasText: 'Import & export' })).toHaveCount(0);
});

asOff('someone who is not the owner gets no Import & export button on Settings or in More', async ({ page }) => {
  await ready(page);
  await page.evaluate(() => { location.hash = '#/admin'; });
  await expect(page.locator('#main .adm-card', { hasText: 'Import & export' })).toHaveCount(0);
  await expect(page.locator('#houseMore .htl', { hasText: 'Import & export' })).toHaveCount(0);
});
