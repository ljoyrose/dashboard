const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');
const { build } = require('../fixtures/factory/state');

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const HUBS = {
  food: { hash: '#/do', word: 'Sample order', box: '#view [data-note="LOWPROFIT-9001"]', main: /:batchGet/,
    card: ['LOWPROFIT-9001', 'profit', 'Orders', 'Sample order #9001', JSON.stringify({ red: true }), ago(20)],
    body: (c) => ({ valueRanges: [{ values: [c] }, { values: [['order_no']] }, { values: [['si_no']] }, { values: [['tla']] }, { values: [['key', 'value', 'note']] }, { values: [['statement_date']] }] }) },
  marketplace: { hash: '#/decide', word: 'Sample mug', box: '#view [data-note="CST|SKU-1"]', main: /!A2:L$/,
    card: ['CST|SKU-1', 'cost', 'Other', 'Sample mug', JSON.stringify({ item_sku: 'SKU-1', suppliers: ['Sample Supplier'], last_supplier: 'Sample Supplier' }), ago(5)],
    body: (c) => ({ values: [c] }) },
};

async function open(page, hub) {
  const h = HUBS[hub], s = { calls: [], wait: null, status: 200, email: 'sample@example.test' };
  await page.clock.install();
  await page.route(/googleapis\.com\/drive\/v3\/files\/[\w-]+\?alt=media/, (route) => { s.calls.push('file'); return route.fulfill({ status: 200, contentType: 'text/csv', body: 'listing_id,image_url\n' }); });
  await page.route(/googleapis\.com\/drive\/v3\/(about|files)\?/, (route) => json(route, { files: [], user: { emailAddress: s.email } }));
  await page.route(/^https:\/\/sheets\.googleapis\.com\//, async (route) => {
    const url = decodeURIComponent(route.request().url());
    s.calls.push(url);
    const status = s.status;
    if (s.wait && h.main.test(url)) await s.wait;
    if (/Cards!A2:L$/.test(url)) return json(route, { values: [] });
    return json(route, h.main.test(url) ? h.body(h.card) : { values: [] }, status);
  });
  await page.goto(hub + '/' + h.hash);
  await page.locator('#view [data-action="signin"]').click();
  await expect(page.locator(h.box)).toBeVisible();
  await page.waitForTimeout(200);
  return s;
}
async function other(context) {
  const tab = await context.newPage();
  await tab.goto('estate/');
  await tab.waitForFunction(() => !!(window.DashAuth && DashAuth.read()));
  return tab;
}
const cleared = async (page, hub) => {
  await expect(page.locator('#view [data-action="signin"]')).toBeVisible();
  const html = await page.locator('body').innerHTML();
  expect(html).not.toContain(HUBS[hub].word);
  expect(html).not.toContain('half typed');
};
const typed = async (page, hub) => { await page.bringToFront(); await page.locator(HUBS[hub].box).click(); await page.keyboard.type('half typed'); await expect(page.locator(HUBS[hub].box)).toHaveValue('half typed'); await page.waitForTimeout(150); };

for (const hub of Object.keys(HUBS)) {
  test.describe(hub + ': the sign-in ends in another tab', () => {
    test('a sign-out clears the rows and the typed text at once, and nothing is read afterwards', async ({ page, context }) => {
      const s = await open(page, hub);
      await typed(page, hub);
      const tab = await other(context);
      await tab.evaluate(() => DashAuth.clear());
      await cleared(page, hub);
      await expect(page.locator('#tabs')).toBeHidden();
      const n = s.calls.length;
      await page.clock.runFor(11 * 60000);
      await page.waitForTimeout(200);
      expect(s.calls.slice(n)).toEqual([]);
      await cleared(page, hub);
    });

    test('a read already on its way does not bring the rows back', async ({ page, context }) => {
      const s = await open(page, hub);
      let send; s.wait = new Promise((r) => { send = r; });
      const n = s.calls.length;
      await page.locator('#refresh').click();
      await expect.poll(() => s.calls.length).toBeGreaterThan(n);
      const tab = await other(context);
      await tab.evaluate(() => DashAuth.clear());
      await cleared(page, hub);
      send();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      await cleared(page, hub);
      await expect(page.locator('#banner')).toBeHidden();
      s.wait = new Promise(() => {});
      await page.locator('#view [data-action="signin"]').click();
      await expect(page.locator('#view')).toContainText('Reading');
      await expect(page.locator('body')).not.toContainText(HUBS[hub].word);
    });

    test('a late refusal of the old sign-in does not end the new one', async ({ page, context, allowedConsole }) => {
      allowedConsole.push(/status of 401/);
      const s = await open(page, hub);
      let send; s.wait = new Promise((r) => { send = r; }); s.status = 401;
      const n = s.calls.length;
      await page.locator('#refresh').click();
      await expect.poll(() => s.calls.filter((u) => HUBS[hub].main.test(u)).length).toBeGreaterThan(1);
      expect(s.calls.length).toBeGreaterThan(n);
      const tab = await other(context), was = await tab.evaluate(() => DashAuth.read());
      await tab.evaluate(() => DashAuth.clear());
      await cleared(page, hub);
      s.wait = null; s.status = 200;
      await tab.evaluate((w) => DashAuth.save('NEW-SAMPLE-TOKEN', Date.now() + 3e6, w.scope), was);
      await expect(page.locator(HUBS[hub].box)).toBeVisible();
      send();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      await expect(page.locator(HUBS[hub].box)).toBeVisible();
      await expect(page.locator(HUBS[hub].box)).toHaveValue('');
    });

    test('a sign-in marked as expired clears the page too; the typed text comes back with the new sign-in', async ({ page, context }) => {
      const s = await open(page, hub);
      await typed(page, hub);
      const tab = await other(context);
      const was = await tab.evaluate(() => DashAuth.read());
      await tab.evaluate(() => DashAuth.markExpired());
      await cleared(page, hub);
      const n = s.calls.length;
      await page.clock.runFor(6 * 60000);
      expect(s.calls.slice(n)).toEqual([]);
      await tab.evaluate((w) => DashAuth.save('NEW-SAMPLE-TOKEN', Date.now() + 3e6, w.scope), was);
      await expect(page.locator(HUBS[hub].box)).toHaveValue('half typed');
    });
  });
}

for (const hub of Object.keys(HUBS)) {
  for (const how of ['marked as expired in another tab', 'refused on this page']) {
    test(`${hub}: a sign-in ${how}: text comes back for the same account only`, async ({ page, context, allowedConsole }) => {
      allowedConsole.push(/status of 401/);
      const s = await open(page, hub);
      const tab = await other(context), was = await tab.evaluate(() => DashAuth.read());
      const end = async () => {
        if (/another/.test(how)) return tab.evaluate(() => DashAuth.markExpired());
        s.status = 401;
        await page.locator('#refresh').click();
        await expect(page.locator('#banner')).toContainText('Sign-in expired. Sign in again.');
        s.status = 200;
      };
      let n = 0;
      const back = (email) => { s.email = email; n += 1; return tab.evaluate(([w, k]) => DashAuth.save('NEW-SAMPLE-TOKEN-' + k, Date.now() + 3e6, w.scope), [was, n]); };
      await typed(page, hub);
      await end();
      await cleared(page, hub);
      await back('sample@example.test');
      await expect(page.locator(HUBS[hub].box)).toHaveValue('half typed');
      await end();
      await cleared(page, hub);
      await back('second@example.test');
      await expect(page.locator(HUBS[hub].box)).toHaveValue('');
      await page.clock.runFor(6 * 60000);
      await expect(page.locator(HUBS[hub].box)).toHaveValue('');
    });
  }

  test(`${hub}: a different account signing in over a live one starts clean`, async ({ page, context }) => {
    const s = await open(page, hub);
    const tab = await other(context), was = await tab.evaluate(() => DashAuth.read());
    await typed(page, hub);
    await tab.evaluate((w) => DashAuth.save('NEW-SAMPLE-TOKEN-1', Date.now() + 3e6, w.scope), was);
    await page.waitForTimeout(400);
    await expect(page.locator(HUBS[hub].box)).toHaveValue('half typed');
    s.email = 'second@example.test';
    await tab.evaluate((w) => DashAuth.save('NEW-SAMPLE-TOKEN-2', Date.now() + 3e6, w.scope), was);
    await expect(page.locator(HUBS[hub].box)).toHaveValue('');
  });
}

test('marketplace: an open drop-off code goes with the sign-out', async ({ page, context }) => {
  await open(page, 'marketplace');
  await page.evaluate(() => { const q = document.getElementById('qr'); q.innerHTML = '<div class="code">half typed</div>'; q.className = 'qr'; });
  const tab = await other(context);
  await tab.evaluate(() => DashAuth.clear());
  await cleared(page, 'marketplace');
  await expect(page.locator('#qr')).toBeHidden();
});

test('factory: a refused sign-in clears the rows at once while the cursor stays in a box; the text comes back', async ({ page, context, guard, allowedConsole }) => {
  allowedConsole.push(/status of 401/);
  await page.clock.install();
  guard.world.folder(IDS.factoryLogs, 'AF logs (sample)');
  guard.world.file('af-steady', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [IDS.factoryLogs], mimeType: 'application/json' });
  await page.goto('factory/#/app/links');
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#appPick')).toBeVisible();
  await page.locator('#view [data-addlink-open]').first().click();
  const box = page.locator('#view .addlink input').first();
  await box.fill('https://example.test/mock');
  await page.addStyleTag({ content: 'html.dash-locked #view .addlink input{visibility:visible!important}' });
  await page.evaluate(() => { window.__GIS_MODE = 'error'; });
  let bad = true;
  await page.route(/\/files\/af-steady\?/, (route) => (bad ? json(route, {}, 401) : route.fallback()));
  await page.evaluate(() => { document.querySelector('#view .addlink input').focus(); document.getElementById('refreshBtn').click(); });
  await expect(page.locator('#view .addlink')).toHaveCount(0, { timeout: 3000 });
  bad = false;
  const tab = await other(context), was = await tab.evaluate(() => DashAuth.read());
  await tab.evaluate((w) => DashAuth.save(w.access_token, Date.now() + 3e6, w.scope), was);
  await expect(page.locator('html')).not.toHaveClass(/dash-locked/);
  await expect(box).toHaveValue('https://example.test/mock');
});

for (const same of [true, false]) {
  test('factory: after a refused sign-in, typed text ' + (same ? 'comes back for the same account' : 'and saved drafts are gone for a different account'), async ({ page, context, guard, allowedConsole }) => {
    allowedConsole.push(/status of 401/);
    const who = { email: 'sample@example.test' };
    let bad = false;
    guard.world.folder(IDS.factoryLogs, 'AF logs (sample)');
    guard.world.file('af-steady', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [IDS.factoryLogs], mimeType: 'application/json' });
    await page.route(/\/drive\/v3\/about\?/, (route) => json(route, { user: { emailAddress: who.email } }));
    await page.route(/\/files\/af-steady\?/, (route) => (bad ? json(route, {}, 401) : route.fallback()));
    await page.goto('factory/#/app/links');
    await page.locator('#signInBtn').click();
    await expect(page.locator('#appPick')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('af-drafts', JSON.stringify({ x: 'half typed' })));
    await page.locator('#view [data-addlink-open]').first().click();
    const box = page.locator('#view .addlink input').first();
    await box.fill('https://example.test/mock');
    const tab = await other(context), was = await tab.evaluate(() => DashAuth.read());
    bad = true;
    await page.locator('#refreshBtn').click();
    await expect(page.locator('#view .addlink')).toHaveCount(0);
    bad = false;
    if (!same) who.email = 'second@example.test';
    await tab.evaluate((w) => DashAuth.save(w.access_token, Date.now() + 3e6, w.scope), was);
    await expect(page.locator('#appPick')).toBeVisible();
    if (same) await expect(box).toHaveValue('https://example.test/mock');
    else await expect(page.locator('#view .addlink')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('af-drafts'))).toBe(same ? '{"x":"half typed"}' : null);
  });
}

const KEPT = { 'af-drafts': { x: 'half typed' }, 'af-asked': { y: { text: 'half typed', at: 0 } }, 'af-idea': { name: 'half typed', at: 0 } };
async function savedFactory(page, context, guard, o = {}) {
  const s = { email: 'sample@example.test', refuse: 0, bad: false, seen: 0 };
  guard.world.folder(IDS.factoryLogs, 'AF logs (sample)');
  guard.world.file('af-steady', 'af-state.json', JSON.stringify(build(Date.now())), { parents: [IDS.factoryLogs], mimeType: 'application/json' });
  await page.route(/\/drive\/v3\/about\?/, (route) => { s.seen += 1; if (s.refuse > 0) { s.refuse -= 1; return json(route, {}, 403); } return json(route, { user: { emailAddress: s.email } }); });
  await page.route(/\/files\/af-steady\?/, (route) => (s.bad ? json(route, {}, 401) : route.fallback()));
  if (o.firstRefused) s.refuse = 1;
  await page.goto('factory/#/new');
  await page.evaluate((k) => { const now = Date.now(); k['af-asked'].y.at = now; k['af-idea'].at = now; Object.keys(k).forEach((x) => localStorage.setItem(x, JSON.stringify(k[x]))); }, KEPT);
  await page.reload();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#appPick')).toBeVisible();
  await expect.poll(() => s.seen).toBeGreaterThan(0);
  await page.waitForTimeout(150);
  s.saved = () => page.evaluate((ks) => ks.map((k) => localStorage.getItem(k) || ''), Object.keys(KEPT));
  s.tab = await other(context);
  s.was = await s.tab.evaluate(() => DashAuth.read());
  s.end = async (how) => {
    if (how === 'signed out') { await s.tab.evaluate(() => DashAuth.clear()); return expect(page.locator('#view [data-action="signin"]')).toBeVisible(); }
    s.bad = true;
    await page.locator('#refreshBtn').click();
    await expect(page.locator('#view')).toContainText('Sign-in expired.');
    s.bad = false;
  };
  s.back = async () => { await s.tab.evaluate((w) => DashAuth.save(w.access_token, Date.now() + 3e6, w.scope), s.was); await expect(page.locator('#appPick')).toBeVisible(); };
  return s;
}
const all = (list) => list.every((v) => v.includes('half typed'));

for (const how of ['expired', 'signed out']) {
  test('factory: ' + how + ', the account cannot be checked once at the next sign-in: saved drafts stay, out of sight, and come back once it is known', async ({ page, context, guard, allowedConsole }) => {
    allowedConsole.push(/status of 40[13]/);
    const s = await savedFactory(page, context, guard);
    await s.end(how);
    s.refuse = 2;
    await s.back();
    await page.waitForTimeout(300);
    expect(all(await s.saved())).toBe(true);
    expect(await page.locator('#view').innerHTML()).not.toContain('half typed');
    await page.locator('#refreshBtn').click();
    await expect.poll(() => page.locator('#view').innerHTML()).toContain('half typed');
    expect(all(await s.saved())).toBe(true);
  });

  test('factory: ' + how + ', checked late and a different account: saved drafts go then', async ({ page, context, guard, allowedConsole }) => {
    allowedConsole.push(/status of 40[13]/);
    const s = await savedFactory(page, context, guard);
    await s.end(how);
    s.refuse = 2; s.email = 'second@example.test';
    await s.back();
    await page.waitForTimeout(300);
    expect(all(await s.saved())).toBe(true);
    expect(await page.locator('#view').innerHTML()).not.toContain('half typed');
    await page.locator('#refreshBtn').click();
    await expect.poll(async () => (await s.saved()).join('')).not.toContain('half typed');
    expect(await page.locator('#view').innerHTML()).not.toContain('half typed');
  });
}

test('factory: an account never known before a sign-out: saved drafts are not deleted', async ({ page, context, guard, allowedConsole }) => {
  allowedConsole.push(/status of 403/);
  const s = await savedFactory(page, context, guard, { firstRefused: true });
  await s.end('signed out');
  await s.back();
  await page.waitForTimeout(300);
  expect(all(await s.saved())).toBe(true);
});

test('factory: the same account after a sign-out keeps its saved drafts', async ({ page, context, guard }) => {
  const s = await savedFactory(page, context, guard);
  await s.end('signed out');
  await s.back();
  await expect.poll(() => page.locator('#view').innerHTML()).toContain('half typed');
  expect(all(await s.saved())).toBe(true);
});
