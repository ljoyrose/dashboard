// Factory New idea in four groups with a Show menu (the owner, 17 Dec 2026: long pages get a group menu, as on CD Hub's
// Compliance page). Each group has a counted heading and a Back to menu that never sends the form. Invented data only.
const { test, expect } = require('../support/test');
const { build } = require('../fixtures/factory/state');
const LOGS = require('../support/world').IDS.factoryLogs;

async function open(page, guard) {
  guard.world.folder(LOGS, 'AF logs (sample)');
  guard.world.file('af-state-sample', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [LOGS], mimeType: 'application/json' });
  await page.goto('factory/#/new');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#appPick')).toBeVisible();
}

test('New idea: four counted groups, the Show menu jumps and resets', async ({ page, guard }) => {
  await open(page, guard);
  const pick = page.locator('#view select[data-sm]');
  await expect(pick).toBeVisible();
  const heads = page.locator('#view h2.cg');
  await expect(heads).toHaveCount(4);
  await expect(heads.nth(0)).toContainText('About the idea');
  await expect(heads.nth(3)).toContainText('Sharing and money');
  for (const t of await heads.allTextContents()) expect(t).toMatch(/\d+\s*$/);
  // The heading counts add up to every question on the form: nothing lost by grouping.
  const sum = (await heads.allTextContents()).reduce((a, t) => a + +t.match(/(\d+)\s*$/)[1], 0);
  await expect(page.locator('#view .fq')).toHaveCount(sum);
  await pick.selectOption({ label: 'People and access' });
  await expect(pick).toHaveValue('');
  await expect(page.locator('#q-ROLE')).toBeInViewport();
});

test('New idea: Back to menu is a plain button and never sends the form', async ({ page, guard }) => {
  await open(page, guard);
  const writes = [];
  page.on('request', (r) => { if (r.method() !== 'GET') writes.push(r.url()); });
  const back = page.locator('#view [data-sm-back]');
  await expect(back).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(back.nth(i)).toHaveAttribute('type', 'button');
  await back.nth(2).click();
  await expect(page.locator('#view select[data-sm]')).toBeInViewport();
  await expect(page).toHaveURL(/#\/new$/);
  await expect(page.locator('#view .ferr')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('New idea: if section-menu.js cannot load, all four groups still show under their titles', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource/);
  await page.route(/section-menu\.js$/, (r) => r.abort());
  await open(page, guard);
  await expect(page.locator('#view select[data-sm]')).toHaveCount(0);
  for (const n of ['About the idea', 'Who and reach', 'People and access', 'Sharing and money']) await expect(page.locator('#view h2').filter({ hasText: new RegExp('^' + n + '$') })).toHaveCount(1); // plain titles, at the page's heading level
  await expect(page.locator('#q-PAY')).toHaveCount(1);
});

test('New idea: the Show menu wears the same box as the form fields', async ({ page, guard }) => {
  await open(page, guard);
  const pick = page.locator('#view select[data-sm]');
  await expect(pick).toBeVisible();
  const look = (l) => l.evaluate((e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.borderTopLeftRadius, s.backgroundColor, s.paddingLeft].join(' '); });
  expect(await look(pick)).toBe(await look(page.locator('#view .fin').first()));
});
