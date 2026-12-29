const { test, expect } = require('../support/test');
const OWNER = require('../support/owner');
const { IDS } = require('../support/world');
const { build } = require('../fixtures/factory/state');

const NAME = 'DASH_CONFIG.json';
const MINE = { parents: [], driveId: null, mimeType: 'application/json' };
const FILE = JSON.stringify({ money: { owner: OWNER.EMAIL } });
const BUSY = 'Google is busy. Wait a minute, then try again.';
const isLookup = (url) => /\/drive\/v3\/files\?/.test(url.href) && url.searchParams.get('q').includes(NAME);

const click = async (page) => {
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
};
const loads = (page) => { const n = { n: 0 }; page.on('load', () => { n.n++; }); return n; };
const factory = (guard) => {
  guard.world.folder(IDS.factoryLogs, 'AF logs (sample)');
  guard.world.file('af-first', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [IDS.factoryLogs], mimeType: 'application/json' });
};
async function held(page) {
  let open; const gate = new Promise((r) => { open = r; });
  await page.route(isLookup, async (route) => { await gate; await route.fallback(); });
  return open;
}
const shortWait = (page) => page.route('**/config.js', async (route) => {
  const body = await (await route.fetch()).text(), from = 'dryRun: false,\n      fileName';
  if (!body.includes(from)) throw new Error('config.js no longer has: ' + from);
  await route.fulfill({ status: 200, contentType: 'text/javascript', body: body.replace(from, 'timeoutMs: 500,\n      ' + from) });
});
const home = (page) => page.evaluate(() => ({
  needs: document.querySelector('#homeTop .needsline').textContent,
  split: document.getElementById('needsSplit') ? document.getElementById('needsSplit').textContent : '',
  tiles: [...document.querySelectorAll('.hks')].map((e) => e.textContent),
}));
const keptHome = async (page) => { await page.reload(); return readHome(page); };
const readHome = async (page) => { await expect(page.locator('#homeTop .needsline')).toHaveText(/^Needs you: \d/); return home(page); };

test.describe('First sign-in: the owner address comes from the settings file', () => {
  test.describe('no address kept', () => {
    test.use({ ownerStore: false });

    test('Home: a tap while the file is read never gives a short count, and the page does not reload', async ({ page, guard }) => {
      factory(guard);
      guard.world.file('cfg-o', NAME, FILE, MINE);
      const n = loads(page), open = await held(page);
      await page.goto('./');
      await click(page);
      await page.mouse.click(5, 300);
      await expect(page.locator('#homeTop .needsline')).toHaveText('Needs you: …');
      await page.waitForTimeout(300);
      await expect(page.locator('#homeTop .needsline')).toHaveText('Needs you: …');
      open();
      const first = await readHome(page);
      expect(n.n).toBe(1);
      expect((await page.evaluate(() => window.DashConfigLoader.status())).pendingReload).toBe(false);
      expect(first).toEqual(await keptHome(page));
      expect(first.tiles.join()).toContain('Overdue');
      expect(first.tiles.join()).not.toContain('– Overdue');
    });

    test('Money: a tap while the file is read shows Reading, then the hub, never Owner only', async ({ page, guard }) => {
      guard.world.file('cfg-o', NAME, FILE, MINE);
      await page.addInitScript(() => {
        window.__seen = [];
        document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__seen.push(document.getElementById('view').textContent)).observe(document.getElementById('view'), { childList: true }));
      });
      const n = loads(page), open = await held(page);
      await page.goto('money/');
      await click(page);
      await page.mouse.click(5, 300);
      await expect(page.locator('#view')).toHaveText('Reading…');
      open();
      await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
      expect((await page.evaluate(() => window.__seen)).filter((t) => /Owner only/.test(t))).toEqual([]);
      expect(n.n).toBe(1);
    });

    test('Factory: the owner tasks are the same as with the address kept', async ({ page, guard, context }) => {
      factory(guard);
      guard.world.file('cfg-o', NAME, FILE, MINE);
      const open = await held(page), rows = () => page.locator('#view').innerText();
      await page.goto('factory/#/do');
      await click(page);
      open();
      await expect(page.locator('#appPick')).toBeVisible();
      const first = await rows();
      expect(await page.evaluate(() => window.DASH_CONFIG.money.owner)).toBe(OWNER.EMAIL);
      await page.reload();
      await expect(page.locator('#appPick')).toBeVisible();
      expect(first).toBe(await rows());
      expect(context.pages()).toHaveLength(1);
    });

    for (const [why, setup] of [
      ['slow', async (page) => { await shortWait(page); return held(page); }],
      ['unreadable', async (page) => {
        let bad = true;
        await page.route(isLookup, (route) => (bad ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.fallback()));
        return () => { bad = false; };
      }],
    ]) {
      test(`Money, settings file ${why}: says it could not read, and Try again opens the hub`, async ({ page, guard, allowedConsole }) => {
        allowedConsole.push(/500|Failed to load resource/);
        guard.world.file('cfg-o', NAME, FILE, MINE);
        const fix = await setup(page);
        await page.goto('money/');
        await click(page);
        await expect(page.locator('#view')).toContainText(BUSY);
        await expect(page.locator('#view')).not.toContainText('Owner only');
        fix();
        await page.locator('#view [data-action="refresh"]').first().click();
        await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
        await expect(page.locator('#view')).not.toContainText(BUSY);
      });

      test(`Home, settings file ${why}: the Money read shows as failed, never as nothing to do`, async ({ page, guard, allowedConsole }) => {
        allowedConsole.push(/500|Failed to load resource/);
        factory(guard);
        guard.world.file('cfg-o', NAME, FILE, MINE);
        const fix = await setup(page);
        await page.goto('./');
        await click(page);
        await readHome(page);
        await expect(page.locator('#view')).toContainText('Money Hub files');
        await expect(page.locator('#needsSplit')).toContainText('urgent');
        fix();
        await page.locator('#refreshBtn').click();
        await expect(page.locator('#view')).not.toContainText('Money Hub files');
        const after = await readHome(page);
        expect(after).toEqual(await keptHome(page));
      });
    }

    test('two settings files: Money says so instead of Owner only', async ({ page, guard }) => {
      guard.world.file('cfg-o', NAME, FILE, MINE);
      guard.world.file('cfg-p', NAME, FILE, MINE);
      await page.goto('money/');
      await click(page);
      await expect(page.locator('#view')).toContainText('Two DASH_CONFIG.json files. One must go.');
    });
  });
});
