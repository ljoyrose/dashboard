const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');
const { build } = require('../fixtures/factory/state');

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const card = (n) => ['LOWPROFIT-900' + n, 'profit', 'Orders', 'Order #900' + n + ': profit £8.00', JSON.stringify({ red: true }), ago(20)];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function food(page, s) {
  s.reads = 0;
  await page.route(/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//, (route) => {
    const req = route.request(), url = decodeURIComponent(req.url());
    if (req.method() !== 'GET') return json(route, {});
    if (/:batchGet/.test(url)) {
      s.reads += 1;
      if (s.bad) return json(route, { error: { code: 500, message: 'made up' } }, 500);
      return json(route, { valueRanges: [{ values: s.cards }, { values: [['order_no']] }, { values: [['si_no']] }, { values: [['tla']] }, { values: [['key', 'value', 'note']] }, { values: [['statement_date']] }] });
    }
    const n = /Cards!A(\d+)/.exec(url);
    return json(route, { values: n ? [s.cards[Number(n[1]) - 2]] : [] });
  });
  await page.goto('food/#/do');
  await page.locator('#view [data-action="signin"]').click();
}
const note = (page, n) => page.locator(`#view [data-note="LOWPROFIT-900${n}"]`);

async function factory(page, guard, s) {
  guard.world.folder(IDS.factoryLogs, 'AF logs (sample)');
  s.file = guard.world.file('af-steady', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [IDS.factoryLogs], mimeType: 'application/json' });
  await page.goto('factory/#/app/links');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#appPick')).toBeVisible();
}

test.describe('A timed read never takes typed text, the cursor or a tap', () => {
  test('Food: a new card arrives while a note is typed: the box is left alone for a minute, then text and cursor stay', async ({ page }) => {
    await page.clock.install();
    const s = { cards: [card(1)] };
    await food(page, s);
    await page.clock.runFor(4.5 * 60000);
    await note(page, 1).fill('ring GA');
    await note(page, 1).evaluate((e) => { e.setSelectionRange(4, 4); window.oldBox = e; });
    s.cards = [card(1), card(2)];
    const n = s.reads;
    await page.clock.runFor(32000);
    await expect.poll(() => s.reads).toBeGreaterThan(n);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.oldBox.isConnected)).toBe(true);
    await page.clock.runFor(61000);
    await expect.poll(() => page.evaluate(() => window.oldBox.isConnected)).toBe(false);
    await expect(note(page, 1)).toBeFocused();
    await page.keyboard.type('up ');
    await expect(note(page, 1)).toHaveValue('ringup  GA');
  });

  test('Food: nothing new leaves the same box on screen; a saved note clears its own box only', async ({ page }) => {
    await page.clock.install();
    const s = { cards: [card(1), card(2)] };
    await food(page, s);
    if (await page.locator('#view [data-action="all"]').count()) await page.locator('#view [data-action="all"]').click();
    await note(page, 1).evaluate((e) => { window.oldBox = e; });
    const n = s.reads;
    await page.clock.runFor(5 * 60000 + 2000);
    await expect.poll(() => s.reads).toBeGreaterThan(n);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.oldBox.isConnected)).toBe(true);
    await note(page, 1).fill('first');
    await note(page, 2).fill('second');
    await page.locator('#view [data-savenote="LOWPROFIT-9001"]').click();
    await expect(note(page, 1)).toHaveValue('');
    await expect(note(page, 2)).toHaveValue('second');
  });

  test('Factory: an address being typed stays through a timed read, and through one that fails', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/500|Failed to load resource/);
    await page.clock.install();
    const s = {};
    await factory(page, guard, s);
    await page.locator('#view [data-addlink-open]').first().click();
    const box = page.locator('#view .addlink input').first();
    await box.fill('https://example.test/mock');
    await box.evaluate((e) => { window.oldBox = e; });
    let bad = true;
    await page.route(/\/files\/af-steady\?/, (route) => (bad ? json(route, {}, 500) : route.fallback()));
    await page.clock.runFor(5 * 60000 + 2000);
    await expect.poll(async () => { await page.clock.runFor(20000); return page.evaluate(() => window.oldBox.isConnected); }).toBe(false);
    bad = false;
    await page.clock.runFor(5 * 60000 + 2000);
    await expect(box).toHaveValue('https://example.test/mock');
  });

  test('Factory: a tap that spans a timed read still counts', async ({ page, guard }) => {
    await page.clock.install();
    await factory(page, guard, {});
    const btn = page.locator('#view [data-addlink-open]').first();
    await btn.scrollIntoViewIfNeeded();
    const at = await btn.boundingBox();
    const st = build(Date.now()); st.lists.apps[0].updated = Date.now() - 30 * 864e5;
    guard.world.byId('af-steady').content = JSON.stringify(st);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.evaluate(() => document.getElementById('refreshBtn').click());
    await page.waitForLoadState('networkidle');
    await page.mouse.up();
    await expect(page.locator('#view .addlink input').first()).toBeVisible();
  });

  for (const hub of ['food', 'factory', 'marketplace']) {
    test(`${hub} still opens when the browser holds an older toolkit.js`, async ({ page }) => {
      await page.route('**/toolkit.js', async (route) => {
        const text = await (await route.fetch()).text();
        if (!text.includes('steady: steady, ')) throw new Error('toolkit.js no longer lists steady');
        await route.fulfill({ status: 200, contentType: 'text/javascript', body: text.replace('steady: steady, ', '') });
      });
      await page.goto(hub + '/');
      await expect(page.locator('#view [data-action="signin"]')).toBeVisible();
    });
  }
});
