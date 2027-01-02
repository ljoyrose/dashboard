// Studio page (28 Oct 2026): the asset hub shell. Example data until the engine writes studio-state.json;
// the real state renders; tabs, find bar, Review write-back with Undo, Tools warnings, phone width, dark mode, text size.
// Pretend Google and Drive only; the data is tests/fixtures/studio/state.js (invented) or the page's own example.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test, expect } = require('../support/test');
const { tabClick } = require('../support/tabs');
const { build } = require('../fixtures/studio/state');

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'config.js'), 'utf8'), ctx);
const ST = ctx.window.DASH_CONFIG.studio; // folder ids and file name come from config.js, so the tests follow a change there
const NOW = new Date('2026-10-28T10:10:00'); // fixed clock: the Undo window (until the engine's next run) is then known
const TABS = ['me', 'decide', 'do', 'line', 'ideas', 'assets', 'review', 'brands', 'library', 'kits', 'tools', 'new'];
const KIT_SUBS = ['kits/playbooks', 'kits/packs', 'kits/kits', 'kits/bricks', 'kits/styles', 'kits/formats'];
const UPLOAD = /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files/;

async function open(page, guard, hash, { state = true, change } = {}) {
  await page.clock.setFixedTime(NOW);
  if (state) {
    const s = build(NOW.getTime());
    if (change) change(s);
    guard.world.folder(ST.logsFolderId, 'Studio logs (sample)');
    guard.world.file('studio-state-sample', ST.stateFile, JSON.stringify(s), { parents: [ST.logsFolderId], mimeType: 'application/json' });
  }
  await page.goto('studio/' + (hash || '#/me'));
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#enginePill')).not.toHaveClass(/\bhidden\b/); // drawn: Studio has read its state
  if (page.viewportSize().width > 600) await expect(page.locator('#enginePill')).toBeVisible(); // the pill shows on a desktop only (no room in the 56px phone bar)
}
// Pretend Drive upload: records each request file and adds it to the pretend Drive, so Undo (PATCH trashed) can find it.
async function uploads(page, guard) {
  const got = [];
  await page.route(UPLOAD, (route) => {
    const parts = route.request().postData().split(/\r\n--st\d+(?:--)?/).map((p) => p.slice(p.indexOf('\r\n\r\n') + 4)).filter((p) => p.trim().startsWith('{'));
    const meta = JSON.parse(parts[0]), body = JSON.parse(parts[1]), id = 'req-' + (got.length + 1);
    got.push({ meta, body, id });
    guard.world.file(id, meta.name, parts[1], { parents: meta.parents, mimeType: 'application/json' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, name: meta.name }) });
  });
  return got;
}
const rows = (page) => page.locator('#view .crow');
// Calm rows (28 Oct 2026): chips, preview and small tools sit in the item's details, opened from its title.
const details = async (page, id) => {
  const d = page.locator(`[data-more="${id}"]`);
  if (await page.locator('#fpanel').count()) await page.keyboard.press('Escape'); // the Filter panel would cover the rows
  if (!(await d.count())) await page.locator(`.crow[data-row="${id}"] .ttl`).first().click();
  await expect(d).toBeVisible();
  return d;
};
// The find bar is one row (Search · Filter · Sort); every filter group sits in the Filter panel.
const openFilters = async (page) => { await page.locator('#filtersBtn').click(); await expect(page.locator('#fpanel')).toBeVisible(); };
// Old tab names are now pages under the five bottom tabs (Me, Decide, Do, Line, Kits): open them by address.
const go = async (page, key) => { await page.evaluate((k) => { location.hash = '#/' + k; }, key); await expect(page.locator('#view')).toHaveAttribute('data-view', key.split('/')[0]); };
const NAV = { me: 'me', decide: 'decide', do: 'do', line: 'line', ideas: 'line', assets: 'line', review: 'decide', brands: 'kits', library: 'line', kits: 'kits', tools: 'kits', new: 'line' };
const noSidewaysScroll = async (page, where) => {
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, screen: window.innerWidth }));
  expect(w.doc, `${where}: page is ${w.doc}px wide on a ${w.screen}px screen`).toBeLessThanOrEqual(w.screen + 1);
  expect(w.body, `${where}: body is ${w.body}px wide on a ${w.screen}px screen`).toBeLessThanOrEqual(w.screen + 1);
};

test.describe('Studio page', () => {
  test('no studio-state.json yet: the example banner, example brands, and every write switched off', async ({ page, guard }) => {
    await open(page, guard, '#/me', { state: false });
    await expect(page.locator('#exBanner')).toBeVisible();
    await expect(page.locator('#exBanner')).toHaveText('Example data · Studio helper off');
    await expect(page.locator('#stamp')).toHaveText('TEST');
    await expect(page.locator('#enginePill')).toContainText('Off');
    await go(page, 'brands');
    await expect(page.locator('[data-brandcard]')).toHaveCount(3); // two owner brands, one client brand
    await expect(page.locator('[data-brandcard="ex-a"]')).toContainText('Example Brand A');
    await go(page, 'review');
    await expect(page.locator('[data-act="approve"]').first()).toBeDisabled();
    await go(page, 'new');
    await expect(page.locator('[data-action="sendidea"]')).toBeDisabled();
    // Read by folder + exact name, and never written to in example mode.
    expect(guard.world.calls.some((c) => c.query.includes(`'${ST.logsFolderId}' in parents`) && c.query.includes(`name = '${ST.stateFile}'`))).toBe(true);
    expect(guard.world.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('the real state renders: TEST stamp, engine on with its last run, budget, and Me lists Review, Gates and Tasks', async ({ page, guard }) => {
    await open(page, guard, '#/me');
    await expect(page.locator('#exBanner')).toBeHidden();
    await expect(page.locator('#stamp')).toHaveText('TEST');
    await expect(page.locator('#enginePill')).toContainText('On · 10:00');
    await expect(page.locator('#budgetPill')).toHaveText('£20 / £50');
    await expect(page.locator('#budgetPill')).toHaveAttribute('href', '#/tools');
    await expect(page.locator('#nMe')).toHaveText('4');
    // Main is the house Main (Next, Needs you, 3 numbers); Review and Gates live on Decide, Tasks on Do (the owner, 2 Nov).
    await expect(page.locator('[data-hub-main="studio"]')).toBeVisible();
    await go(page, 'decide');
    await expect(page.locator('[data-sect="review"] .crow')).toHaveCount(2);
    await expect(page.locator('[data-sect="gate"] .crow[data-row="sa-gate"]')).toContainText('Lock the spec?');
    await go(page, 'do');
    await expect(page.locator('[data-sect="hand"] .crow[data-row="sa-hand"]')).toBeVisible();
    // TEST items stay out of lists and counts until the TEST switch is on.
    await go(page, 'assets');
    await expect(page.locator('.crow[data-row="sa-test"]')).toHaveCount(0);
    await page.locator('#filtersBtn').click();
    await page.locator('[data-action="ftest"]').click();
    await expect(page.locator('.crow[data-row="sa-test"]')).toBeVisible();
  });

  test('five bottom tabs (Me, Decide, Do, Line, Kits) light up; every old page opens under its tab with a sub-row', async ({ page, guard }) => {
    await open(page, guard, '#/me');
    await expect(page.locator('nav.tabs a')).toHaveCount(5);
    for (const key of ['me', 'decide', 'do', 'line', 'kits']) {
      await tabClick(page, `nav.tabs a[data-nav="${key}"]`);
      await expect(page.locator('#view')).toHaveAttribute('data-view', key);
      await expect(page.locator('nav.tabs a[aria-current="page"]')).toHaveCount(1);
      await expect(page.locator(`nav.tabs a[data-nav="${key}"]`)).toHaveAttribute('aria-current', 'page');
    }
    for (const key of TABS) {
      await go(page, key);
      await expect(page.locator(`nav.tabs a[data-nav="${NAV[key]}"]`)).toHaveAttribute('aria-current', 'page');
    }
    await expect(page.locator('[data-meter]')).toHaveCount(0); // New form, not Tools
    await go(page, 'library');
    await expect(page.locator('.subnav a[data-sub="library"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.crow[data-row="sa-lib"] a[href="#/new?from=sa-lib"]')).toBeVisible();
    await page.locator('.subnav a[data-sub="ideas"]').click();
    await expect(page.locator('#view')).toHaveAttribute('data-view', 'ideas');
    await tabClick(page, 'nav.tabs a[data-nav="decide"]');
    await expect(page.locator('[data-sect="gate"] .crow[data-row="sa-gate"]')).toBeVisible();
    await tabClick(page, 'nav.tabs a[data-nav="do"]');
    await expect(page.locator('[data-sect="hand"] .crow[data-row="sa-hand"]')).toBeVisible();
  });

  test('find bar: a brand chip filters Assets, the address carries it, All clears it, and it is remembered', async ({ page, guard }) => {
    await open(page, guard, '#/assets');
    await expect(rows(page)).toHaveCount(6);
    await openFilters(page);
    const south = page.locator('#view [data-fx="brand"][data-val="sb-south"]');
    await expect(south.locator('.cnt')).toHaveText('3');
    await page.locator('#view [data-fx="brand"][data-val="sb-north"]').click();
    await expect(page).toHaveURL(/#\/assets\?brand=sb-north$/);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.locator('.crow[data-row="sa-gate"]')).toHaveCount(0);
    await page.reload();
    await expect(rows(page)).toHaveCount(3);
    await openFilters(page);
    await page.locator('#view [data-fx="brand"][data-val=""]').click();
    await expect(rows(page)).toHaveCount(6);
    await page.locator('#view [data-f="fq"]').fill('webclass');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('.crow[data-row="sa-make"]')).toBeVisible();
  });

  test('Review: Approve writes one approve request into the requests folder, shows ✓ HH:MM · applies by HH:MM, and Undo trashes it', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/review');
    const r = page.locator('.crow[data-row="sa-rev1"]');
    await expect((await details(page, 'sa-rev1')).locator('a.lk[aria-label="Preview"]')).toHaveAttribute('href', 'https://drive.google.com/file/d/1SAMPLEreviewDoc00000000000/view');
    await r.locator('[data-act="approve"]').click();
    await expect(r.locator('[data-sent]')).toHaveText('✓ 10:10 · applies by 10:19');
    expect(got).toHaveLength(1);
    expect(got[0].meta.parents).toEqual([ST.requestsFolderId]);
    expect(got[0].meta.name).toMatch(/^approve-\d+\.json$/);
    expect(got[0].body).toMatchObject({ kind: 'approve', assetId: 'sa-rev1', accountId: 'acc-owner' });
    expect(got[0].body.by).toMatch(/@/);
    await expect(page.locator('.subnav a[data-sub="review"] .cnt')).toHaveText('1');
    await r.locator('[data-undo]').click();
    await expect(r.locator('[data-act="approve"]')).toBeVisible();
    expect(guard.world.byId('req-1').trashed).toBe(true);
    // Redo needs a note; it goes in the same request file.
    await r.locator('[data-panel="redo"]').click();
    await r.locator('#note-sa-rev1').fill('Shorter intro');
    await r.locator('#note-sa-rev1').press('Enter');
    await expect(r.locator('[data-sent]')).toBeVisible();
    expect(got[1].body).toMatchObject({ kind: 'redo', assetId: 'sa-rev1', note: 'Shorter intro' });
  });

  test('a gate verdict and a new idea each write one request file', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/decide'); // Gates moved from Main to Decide (the owner, 2 Nov)
    await page.locator('.crow[data-row="sa-gate"] [data-act="gate"][data-verdict="RESHAPE"]').click();
    await expect(page.locator('.crow[data-row="sa-gate"] [data-sent]')).toBeVisible();
    expect(got[0].body).toMatchObject({ kind: 'gate', assetId: 'sa-gate', verdict: 'RESHAPE' });
    await go(page, 'new');
    await page.locator('[data-action="sendidea"]').click();
    await expect(page.locator('.ferr')).toHaveCount(3); // name, brand, type
    await page.locator('[data-f="n-name"]').fill('Sample guide idea');
    await page.locator('[data-multi="brands"][data-val="sb-south"]').click();
    await page.locator('[data-pick="type"][data-val="ebook"]').click();
    await page.locator('[data-pick="provider"][data-val="Gemini"]').click();
    await page.locator('[data-action="sendidea"]').click();
    await expect(page).toHaveURL(/#\/ideas$/);
    expect(got[1].body).toMatchObject({ kind: 'idea', accountId: 'acc-owner', name: 'Sample guide idea', brandIds: ['sb-south'], type: 'ebook', provider: 'Gemini', evergreen: true });
  });

  test('accounts: owner and client kept apart; Account chips filter; an idea cannot mix two accounts', async ({ page, guard }) => {
    await open(page, guard, '#/assets');
    const acct = (v) => page.locator(`#view [data-fx="acct"][data-val="${v}"]`);
    await openFilters(page);
    await expect(acct('acc-client').locator('.cnt')).toHaveText('1');
    await acct('acc-client').click();
    await expect(page).toHaveURL(/acct=acc-client/);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('.crow[data-row="sa-client"]')).toContainText('Sample client ebook');
    await expect((await details(page, 'sa-client')).locator('.tag[title="Product"]')).toHaveText('Sample client book');
    await openFilters(page);
    await acct('').click();
    await expect(rows(page)).toHaveCount(6);
    await go(page, 'brands');
    await expect(page.locator('[data-brandcard="sb-client"]')).toContainText('Sample client');
    await go(page, 'new');
    await page.locator('[data-f="n-name"]').fill('Mixed idea');
    await page.locator('[data-multi="brands"][data-val="sb-north"]').click();
    await page.locator('[data-multi="brands"][data-val="sb-client"]').click();
    await page.locator('[data-pick="type"][data-val="pdf"]').click();
    await page.locator('[data-action="sendidea"]').click();
    await expect(page.locator('.ferr')).toHaveText('One account per idea');
  });

  test('one account only: no Account chips', async ({ page, guard }) => {
    await open(page, guard, '#/assets', { change: (s) => { s.accounts = s.accounts.slice(0, 1); s.brands = s.brands.slice(0, 2); s.assets = s.assets.filter((a) => a.accountId === 'acc-owner'); } });
    await expect(rows(page)).toHaveCount(5);
    await openFilters(page);
    await expect(page.locator('#view [data-frow="acct"]')).toHaveCount(0);
  });

  test('example data shows the owner and one client account apart', async ({ page, guard }) => {
    await open(page, guard, '#/assets', { state: false });
    await openFilters(page);
    await expect(page.locator('#view [data-fx="acct"][data-val="ex-owner"]')).toContainText('Example owner');
    await expect(page.locator('#view [data-fx="acct"][data-val="ex-client"]')).toContainText('Example client');
    await expect(page.locator('.crow[data-row="ex-8"]')).toBeVisible();
  });

  test('Tools: a meter at 85% shows its warning, and the Tools tab counts it', async ({ page, guard }) => {
    await open(page, guard, '#/tools');
    await expect(page.locator('[data-meter]')).toHaveCount(2);
    await expect(page.locator('[data-meter="high"]')).toContainText('85% used');
    await expect(page.locator('[data-meter="ok"]')).toBeVisible();
    await expect(page.locator('#nKits')).toHaveText('1');
  });

  test('390px phone: every tab fits with no sideways scroll', async ({ page, guard }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, guard, '#/me');
    for (const key of TABS) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + key);
      await expect(page.locator('#view')).toHaveAttribute('data-view', key);
      await noSidewaysScroll(page, key);
    }
    for (const key of KIT_SUBS) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + key);
      await expect(page.locator(`#view [data-kits="${key.split('/')[1]}"]`)).toBeVisible();
      await noSidewaysScroll(page, key);
    }
    await page.evaluate(() => { location.hash = '#/tools'; });
    await page.locator('[data-action="addtool"]').click();
    await page.locator('[data-action="tmore"]').click();
    await noSidewaysScroll(page, 'tools with Add tool and More open');
    await page.evaluate(() => { location.hash = '#/new'; });
    await page.locator('[data-action="nmore"]').click();
    await page.locator('[data-action="addsrc"]').click();
    await noSidewaysScroll(page, 'new brief with More and a source open');
    await page.evaluate(() => { location.hash = '#/assets'; });
    await page.locator('#filtersBtn').click();
    await noSidewaysScroll(page, 'assets with filters open');
    // Phone top bar (the owner's pick A, it replaced the More menu): Home, Studio, New, Refresh and Look in one 56px row, all 44px;
    // the engine and budget pills stay on a desktop; Sign out sits inside Look.
    expect(Math.round((await page.locator('header').boundingBox()).height)).toBe(56);
    await expect(page.locator('#moreBtn, #moreMenu')).toHaveCount(0);
    await expect(page.locator('#enginePill')).not.toHaveClass(/\bhidden\b/); // drawn: Studio has read its state
    for (const id of ['#enginePill', '#budgetPill', '#signOutBtn']) await expect(page.locator(id)).toBeHidden();
    for (const id of ['#backHome', '#newBtn', '#refreshBtn', '#lookBtn']) {
      await expect(page.locator(id)).toBeVisible();
      expect((await page.locator(id).boundingBox()).height, id).toBe(44);
    }
    await expect(page.locator('#backHome')).toHaveAttribute('href', '../');
    await page.locator('#lookBtn').click();
    const look = page.locator('#lookMenu');
    await expect(look).toBeVisible();
    for (const t of ['Background', 'Selected', 'Mode', 'Sign out']) await expect(look).toContainText(t);
    for (const b of await look.locator('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await noSidewaysScroll(page, 'Look menu open');
    await page.keyboard.press('Escape');
    await expect(look).toBeHidden();
    await expect(page.locator('#lookBtn')).toBeFocused();
  });

  test('dark mode: dark page, light text, and the words read clearly on every tab', async ({ page, guard }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page, guard, '#/me', { state: false });
    for (const key of TABS) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + key);
      await expect(page.locator('#view')).toHaveAttribute('data-view', key);
      const worst = await page.evaluate(() => {
        const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
        const bgOf = (e) => { for (let a = e; a; a = a.parentElement) { const c = getComputedStyle(a).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return rgb(c); } return [255, 255, 255]; };
        let min = 99, at = '';
        document.querySelectorAll('#view *, header *').forEach((e) => {
          if (!e.offsetParent || !Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) return;
          const a = lum(rgb(getComputedStyle(e).color)), b = lum(bgOf(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (r < min) { min = r; at = e.textContent.trim().slice(0, 30); }
        });
        const body = rgb(getComputedStyle(document.body).backgroundColor);
        return { min, at, body: body[0] + body[1] + body[2] };
      });
      expect(worst.body, 'page background should be dark').toBeLessThan(150);
      expect(worst.min, `${key}: "${worst.at}" is hard to read`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('no text smaller than 13px on any tab', async ({ page, guard }) => {
    await open(page, guard, '#/me');
    for (const key of TABS.concat(['engine', 'asset/sa-make'], KIT_SUBS)) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + key);
      await expect(page.locator('#view')).toHaveAttribute('data-view', key.split('/')[0]);
      if (key === 'assets') await page.locator('#filtersBtn').click();
      const small = await page.evaluate(() => {
        const bad = [];
        document.querySelectorAll('body *').forEach((e) => {
          if (!e.offsetParent) return;
          if (!Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) return;
          const px = parseFloat(getComputedStyle(e).fontSize);
          if (px < 13) bad.push(`${px}px "${e.textContent.trim().slice(0, 30)}"`);
        });
        return bad.slice(0, 5);
      });
      expect(small, `${key}: text smaller than 13px`).toEqual([]);
    }
  });

  /* ---------- v0.2: groups, kits, styles, formats, variants, sources, tools by capability, gaps, Done, set-up ticks ---------- */
  test('group chips: Dogs and Client services filter Assets, the address carries it; Group shows on brand cards; hidden with one group', async ({ page, guard }) => {
    await open(page, guard, '#/assets');
    const grp = (v) => page.locator(`#view [data-fx="grp"][data-val="${v}"]`);
    await openFilters(page);
    await expect(page.locator('#fpanel > :first-child [data-frow]')).toHaveAttribute('data-frow', 'grp'); // first in the Filter panel
    await expect(grp('grp-dogs').locator('.cnt')).toHaveText('5');
    await expect(grp('grp-services').locator('.cnt')).toHaveText('1');
    await expect(grp('grp-apps')).toHaveCount(0); // no items, no chip
    await grp('grp-services').click();
    await expect(page).toHaveURL(/grp=grp-services/);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('.crow[data-row="sa-client"]')).toBeVisible();
    await grp('').click();
    await expect(rows(page)).toHaveCount(6);
    await go(page, 'brands');
    await expect(page.locator('[data-brandcard="sb-client"] .stn')).toContainText('Client services');
    await expect(page.locator('[data-brandcard="sb-north"] .stn')).toContainText('Dogs');
  });

  test('one group only: no Group chips', async ({ page, guard }) => {
    await open(page, guard, '#/assets', { change: (s) => { s.brands.forEach((b) => { b.groupId = 'grp-dogs'; }); s.assets.forEach((a) => { a.groupId = null; }); } });
    await expect(rows(page)).toHaveCount(6);
    await openFilters(page);
    await expect(page.locator('#view [data-frow="grp"]')).toHaveCount(0);
  });

  test('Kits tab: playbooks by outcome, packs, kits with their needs, styles (frameworks, voices, looks), formats', async ({ page, guard }) => {
    await open(page, guard, '#/kits');
    await expect(page.locator('nav.tabs a[data-nav="kits"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#view [data-kits="playbooks"] [data-outcome]')).toHaveCount(5);
    await expect(page.locator('[data-outcome]')).toHaveText([/Attract/, /Convert/, /Deliver/, /Keep/, /Reuse/]);
    const launch = page.locator('[data-outcome="convert"] [data-playbook="pb-launch"]');
    await expect(launch.locator('li')).toHaveText(['Sample webclass funnel', 'Sample email kit', 'Post the replay link']);
    await expect(page.locator('[data-outcome="attract"] [data-playbook="pb-grow"]')).toBeVisible();
    await expect(page.locator('[data-outcome="convert"] .grp .cnt')).toHaveText('1');
    await expect(page.locator('[data-kitnav="kits"] .cnt')).toHaveText('5');
    await page.locator('[data-kitnav="packs"]').click();
    await expect(page.locator('[data-pack="pk-funnel"]')).toContainText('Sample webclass kit');
    await page.locator('[data-kitnav="kits"]').click();
    await expect(page.locator('[data-kit]')).toHaveCount(5);
    await expect(page.locator('[data-kit="kit-webclass"] [data-cap="video-reformat"]')).toBeVisible();
    await expect(page.locator('[data-kit="kit-webclass"]')).toContainText('9:16');
    await page.locator('[data-kitnav="styles"]').click();
    await expect(page.locator('[data-style="framework"]')).toHaveCount(3);
    await expect(page.locator('[data-style="framework"][data-id="fw-hso"] li')).toHaveText(['Hook', 'Story', 'Offer']);
    await expect(page.locator('[data-style="framework"][data-id="fw-hso"] .when')).toHaveText('Short posts and emails');
    await expect(page.locator('[data-style="voice"]')).toHaveCount(1);
    await expect(page.locator('[data-style="look"]')).toHaveCount(2);
    await page.locator('[data-kitnav="formats"]').click();
    await expect(page.locator('[data-format]')).toHaveCount(5);
    await expect(page.locator('[data-format="fmt-reel"]')).toContainText('9:16');
    await expect(page.locator('[data-format="fmt-reel"]')).toContainText('1080x1920');
  });

  test('asset rows show framework, format and variant chips, and a master link on a variant', async ({ page, guard }) => {
    await open(page, guard, '#/review');
    const v = await details(page, 'sa-rev2');
    await expect(v.locator('[data-chip="framework"]')).toHaveText('Hook, story, offer');
    await expect(v.locator('[data-chip="format"]')).toHaveText('Email header');
    await expect(v.locator('[data-chip="purpose"]')).toHaveText('Refresh');
    await expect(v.locator('a[data-chip="master"]')).toHaveAttribute('href', '#/asset/sa-lib');
    await expect(page.locator('.crow[data-row="sa-rev1"] a[data-chip="master"]')).toHaveCount(0);
    await go(page, 'assets');
    await expect((await details(page, 'sa-make')).locator('[data-chip="format"]')).toHaveText(['16:9', '9:16']);
  });

  test('New brief: group filters brands; More holds the style, formats, variant and sources; Send writes them all', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/new');
    await expect(page.locator('[data-pick="playbook"]')).toHaveCount(0); // behind More
    await page.locator('[data-f="n-name"]').fill('Sample reel brief');
    await page.locator('[data-pick="group"][data-val="grp-dogs"]').click();
    await expect(page.locator('[data-multi="brands"][data-val="sb-client"]')).toHaveCount(0);
    await page.locator('[data-multi="brands"][data-val="sb-north"]').click();
    await page.locator('[data-pick="type"][data-val="social"]').click();
    await page.locator('[data-action="nmore"]').click();
    await page.locator('[data-pick="playbook"][data-val="pb-grow"]').click();
    await expect(page.locator('[data-pick="outcome"][data-val="attract"]')).toHaveClass(/\bon\b/); // the playbook's outcome
    await page.locator('[data-pick="kit"][data-val="kit-social"]').click();
    await page.locator('[data-pick="framework"][data-val="fw-hso"]').click();
    await page.locator('[data-pick="voice"][data-val="vo-warm"]').click();
    await page.locator('[data-pick="look"][data-val="look-wordmark"]').click();
    await page.locator('[data-multi="formats"][data-val="fmt-reel"]').click();
    await page.locator('[data-multi="formats"][data-val="fmt-fb-feed"]').click();
    await page.locator('[data-pick="language"][data-val="en-GB"]').click();
    await page.locator('[data-f="n-length"]').fill('30s');
    await page.locator('[data-f="n-master"]').selectOption('sa-rev1');
    await page.locator('[data-action="addsrc"]').click();
    await page.locator('[data-f="s-0-url"]').fill('https://www.youtube.com/watch?v=sample');
    await page.locator('[data-action="addsrc"]').click();
    await page.locator('[data-src="1"] [data-key="kind"][data-val="upload"]').click();
    await expect(page.locator('[data-src="1"] a[data-inbox]')).toHaveAttribute('href', 'https://drive.google.com/drive/folders/' + ST.inboxFolderId);
    await page.locator('[data-f="s-1-fileName"]').fill('sketch.jpg');
    await page.locator('[data-src="1"] [data-key="rights"][data-val="own"]').click();
    await page.locator('[data-action="sendidea"]').click();
    await expect(page.locator('.ferr')).toHaveText('Pick why'); // a variant needs a purpose
    expect(got).toHaveLength(0);
    await page.locator('[data-pick="purpose"][data-val="rebrand"]').click();
    await page.locator('[data-action="sendidea"]').click();
    await expect(page).toHaveURL(/#\/ideas$/);
    expect(got).toHaveLength(1);
    expect(got[0].meta.name).toMatch(/^idea-\d+\.json$/);
    expect(got[0].body).toMatchObject({
      kind: 'idea', accountId: 'acc-owner', name: 'Sample reel brief', brandIds: ['sb-north'], type: 'social',
      groupId: 'grp-dogs', playbookId: 'pb-grow', outcome: 'attract', kitId: 'kit-social', frameworkId: 'fw-hso', voiceId: 'vo-warm', lookId: 'look-wordmark',
      formatIds: ['fmt-reel', 'fmt-fb-feed'], language: 'en-GB', length: '30s', masterId: 'sa-rev1', purpose: 'rebrand',
      sources: [{ kind: 'link', url: 'https://www.youtube.com/watch?v=sample', rights: 'inspiration' }, { kind: 'upload', fileName: 'sketch.jpg', rights: 'own' }]
    });
  });

  test('Tools: Add tool writes one tool request with capabilities, fit, outputs and meter fields', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/tools');
    await expect(page.locator('[data-toolform]')).toHaveCount(0);
    await page.locator('[data-action="addtool"]').click();
    await page.locator('[data-action="sendtool"]').click();
    await expect(page.locator('[data-toolform] .ferr')).toHaveCount(2); // product, capability
    await page.locator('[data-f="t-product"]').fill('Sample reel tool');
    await page.locator('[data-tmulti="caps"][data-val="video-reformat"]').click();
    await page.locator('[data-tmulti="caps"][data-val="video-captions"]').click();
    await page.locator('[data-tpick="fit"][data-val="BANNED:client"]').click();
    await page.locator('[data-tmulti="outputs"][data-val="fmt-reel"]').click();
    await page.locator('[data-action="tmore"]').click();
    await page.locator('[data-f="t-allowance"]').fill('30');
    await page.locator('[data-f="t-unit"]').fill('min');
    await page.locator('[data-tpick="period"][data-val="month"]').click();
    await page.locator('[data-f="t-cost"]').fill('0.5');
    await page.locator('[data-f="t-audit"]').fill('https://example.com/audit');
    await page.locator('[data-action="sendtool"]').click();
    await expect(page.locator('[data-toolform]')).toHaveCount(0);
    expect(got).toHaveLength(1);
    expect(got[0].meta.name).toMatch(/^tool-\d+\.json$/);
    expect(got[0].meta.parents).toEqual([ST.requestsFolderId]);
    expect(got[0].body).toMatchObject({ kind: 'tool', accountId: 'acc-owner', product: 'Sample reel tool', capabilities: ['video-reformat', 'video-captions'], fit: 'BANNED:client',
      outputs: ['fmt-reel'], allowance: 30, unit: 'min', period: 'month', costPerUnit: 0.5, audit: 'https://example.com/audit' });
    expect(got[0].body.by).toMatch(/@/);
  });

  test('Tools: gaps list what no owned tool can do; capability and fit chips; a tool we do not own has no meter', async ({ page, guard }) => {
    await open(page, guard, '#/tools');
    await expect(page.locator('[data-gaps] .sect .cnt')).toHaveText('2');
    const g = page.locator('[data-gap="video-reformat|fmt-reel"]');
    await expect(g).toContainText('Resize video');
    await expect(g).toContainText('9:16');
    await expect(g.locator('a.cnt')).toHaveAttribute('href', '#/asset/sa-make');
    await expect(page.locator('[data-gap="video-reformat|fmt-youtube"]')).toContainText('16:9');
    await expect(page.locator('[data-tool="Sample image tool"] [data-cap="image-generate"]')).toBeVisible();
    await expect(page.locator('[data-tool="Sample writing tool"] [data-fit="HAND"]')).toBeVisible();
    const nope = page.locator('[data-tool="Sample video tool"]');
    await expect(nope.locator('[data-fit="NOT_OWNED"]')).toHaveText('Not owned');
    await expect(nope).not.toHaveAttribute('data-meter', /.*/);
    await expect(page.locator('#nKits')).toHaveText('1');
  });

  test('Me: Done on a Task writes done with creditsUsed (tool + units); Undo is offered', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/do'); // Tasks moved from Main to Do (the owner, 2 Nov)
    const r = page.locator('[data-sect="hand"] .crow[data-row="sa-hand"]');
    await r.locator('[data-panel="done"]').click();
    await expect(r.locator('[data-dtool="Sample video tool"]')).toHaveCount(0); // not owned
    await r.locator('[data-dtool="Sample image tool"]').click();
    await r.locator('#units-sa-hand').fill('3');
    await r.locator('[data-act="done"]').click();
    await expect(r.locator('[data-sent]')).toHaveText('✓ 10:10 · applies by 10:19');
    await expect(r.locator('[data-undo]')).toBeVisible();
    expect(got).toHaveLength(1);
    expect(got[0].meta.name).toMatch(/^done-\d+\.json$/);
    expect(got[0].body).toMatchObject({ kind: 'done', assetId: 'sa-hand', accountId: 'acc-owner', creditsUsed: { product: 'Sample image tool', units: 3 } });
  });

  test('Brands: ticking a set-up item writes one check request and shows at once', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/brands');
    const item = page.locator('[data-check="sb-north"][data-item="Email list"]');
    await expect(item).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-brandcard="sb-north"] .sect .cnt')).toHaveText('2/3');
    await item.click();
    await expect(item).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-brandcard="sb-north"] .sect .cnt')).toHaveText('3/3');
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].meta.name).toMatch(/^check-\d+\.json$/);
    expect(got[0].body).toMatchObject({ kind: 'check', accountId: 'acc-owner', brandId: 'sb-north', item: 'Email list', ok: true });
  });

  test('hardening: a javascript: link is made dead, and a double tap on Approve writes one file', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/review', { change: (s) => { s.assets.filter((a) => a.id === 'sa-rev1')[0].reviewLink = 'javascript:alert(1)'; } });
    const r = page.locator('.crow[data-row="sa-rev1"]');
    await expect((await details(page, 'sa-rev1')).locator('a.lk[aria-label="Preview"]')).toHaveAttribute('href', '#');
    await r.locator('[data-act="approve"]').dblclick();
    await expect(r.locator('[data-sent]')).toBeVisible();
    expect(got).toHaveLength(1);
  });

  test('hardening: an engine last run over an hour ago turns the pill red; a failed refresh keeps the page', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource|ERR_FAILED|net::/);
    await open(page, guard, '#/decide', { change: (s) => { s.health.lastRun = new Date(NOW.getTime() - 3 * 36e5).toISOString(); } });
    await expect(page.locator('#enginePill')).toHaveClass(/bad/);
    await page.route(/googleapis\.com\/drive\/v3\/files\?/, (route) => route.abort());
    await page.locator('#refreshBtn').click();
    await expect(page.locator('#banner')).toContainText('Offline');
    await expect(page.locator('[data-sect="review"] .crow')).toHaveCount(2);
  });

  test('clients: Ask on a client item writes ask (sent by the owner account); Deliver on a client library item; owner items have neither; chips show', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/assets', { change: (s) => {
      const c = s.assets.filter((a) => a.id === 'sa-client')[0];
      c.delivery = null; c.ask = { question: 'Which cover photo?', at: s.generated_at, status: 'link ready (not sent)' };
      s.assets.push(Object.assign({}, c, { id: 'sa-client-done', title: 'Sample client video', type: 'video', stage: 8, ask: null, delivery: { status: 'ready (not sent)', at: s.generated_at, mode: 'file', link: 'https://drive.google.com/file/d/1SAMPLEout/view' } }));
    } });
    const r = page.locator('.crow[data-row="sa-client"]');
    await expect((await details(page, 'sa-rev1')).locator('[data-panel="ask"]')).toHaveCount(0);
    const dc = await details(page, 'sa-client');
    await expect(dc.locator('[data-chip="ask"]')).toContainText('Ask ready');
    await dc.locator('[data-panel="ask"]').click();
    await r.locator('#askq-sa-client').fill('Which cover photo do you prefer?');
    await r.locator('#askq-sa-client').press('Enter');
    await expect(r.locator('[data-sent]')).toBeVisible();
    expect(got[0].body).toMatchObject({ kind: 'ask', assetId: 'sa-client', accountId: 'acc-owner', question: 'Which cover photo do you prefer?' });
    await go(page, 'library');
    const d = page.locator('.crow[data-row="sa-client-done"]');
    const dd = await details(page, 'sa-client-done');
    await expect(dd.locator('[data-chip="delivery"]')).toContainText('Ready');
    await expect(dd.locator('[data-chip="delivery"]')).toHaveAttribute('href', 'https://drive.google.com/file/d/1SAMPLEout/view');
    await d.locator('[data-act="deliver"]').click();
    await expect(d.locator('[data-sent]')).toBeVisible();
    expect(got[1].body).toMatchObject({ kind: 'deliver', assetId: 'sa-client-done', accountId: 'acc-owner' });
  });

  test('results: Add results on a library item checks channel and numbers, then writes one result request; the results chip shows totals', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/library', { change: (s) => { const l = s.assets.filter((a) => a.stage === 8)[0]; l.results = { views: 1200, clicks: 40, leads: 6, sales: 2, revenue: 90, last: '2026-10-27', channels: ['facebook'] }; } });
    const r = page.locator('#view .crow').first();
    await expect((await details(page, await r.getAttribute('data-row'))).locator('[data-chip="results"]')).toContainText('1200');
    await r.locator('[data-panel="result"]').click();
    await r.locator('.rform [type="submit"]').click();
    await expect(r.locator('.rform .ferr')).toHaveText('Pick a channel');
    await r.locator('[data-rch="facebook"]').click();
    await r.locator('[data-rf="views"]').fill('350');
    await r.locator('[data-rf="sales"]').fill('1');
    await r.locator('.rform [type="submit"]').click();
    await expect(r.locator('[data-sent]')).toBeVisible();
    expect(got).toHaveLength(1);
    expect(got[0].body).toMatchObject({ kind: 'result', accountId: 'acc-owner', channel: 'facebook', date: '2026-10-28', views: 350, sales: 1 });
    expect(got[0].body.clicks).toBeUndefined();
  });

  test('spec: an early item with no legal set shows Legal?; the Where panel sets destination and legal set (same company only) with one set request each', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/decide', { change: (s) => { // Gates moved from Main to Decide (the owner, 2 Nov)
      s.legalSets = [{ id: 'LS-N', name: 'North website', kind: 'brand website', entity: 'Sample Ltd', brandIds: ['sb-north'], status: 'live' },
        { id: 'LS-APP', name: 'Sample app', kind: 'app', entity: 'Sample Ltd', brandIds: [], status: 'live' },
        { id: 'LS-X', name: 'Other company', kind: 'brand website', entity: 'Other Ltd', brandIds: ['sb-other'], status: 'live' }];
      const g = s.assets.filter((a) => a.id === 'sa-gate')[0]; g.brandIds = ['sb-north']; g.legal = { entity: 'Sample Ltd', setId: null };
    } });
    // On Decide the item's details open beside the list, so the Where tools and their chips are found by the item's id.
    await expect(page.locator('[data-sect="gate"] .crow[data-row="sa-gate"]')).toBeVisible();
    const where = async () => (await details(page, 'sa-gate')).locator('[data-panel="where"]').click();
    const chip = (f, v) => page.locator(`[data-set="${f}"][data-id="sa-gate"]` + (v ? `[data-val="${v}"]` : ''));
    await expect((await details(page, 'sa-gate')).locator('[data-chip="legal-missing"]')).toBeVisible();
    await where();
    await expect(chip('legalSetId')).toHaveCount(2);
    await chip('destination', 'funnel').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'set', assetId: 'sa-gate', destination: 'funnel' });
    await expect((await details(page, 'sa-gate')).locator('[data-chip="dest"]')).toContainText('Funnel');
    await where();
    await chip('legalSetId', 'LS-APP').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toMatchObject({ kind: 'set', assetId: 'sa-gate', legalSetId: 'LS-APP' });
    await expect((await details(page, 'sa-gate')).locator('[data-chip="legal"]')).toContainText('Sample app');
  });

  test('brand kit: swatches, fonts, Canva kit and Brand sheet links on the brand card; Canva preview label and thumbnail on an item', async ({ page, guard }) => {
    await page.route(/^https:\/\/drive\.google\.com\/thumbnail/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));
    await open(page, guard, '#/brands', { change: (s) => {
      const b = s.brands.filter((x) => x.id === 'sb-north')[0];
      b.kit = { colours: ['#A570D1', 'javascript:x', '#129FE7'], fontHeading: 'Lexend', fontBody: 'Inter', canvaKitUrl: 'https://www.canva.com/brand/sample', designRoute: 'Google templates + Canva by Claude' };
      b.sheetRowUrl = 'https://docs.google.com/spreadsheets/d/1SAMPLEbrands/edit#gid=1&range=A2';
      const a = s.assets.filter((x) => x.id === 'sa-rev1')[0]; a.reviewLink = 'https://www.canva.com/design/SAMPLE/view'; a.linkKind = 'canva'; a.thumbUrl = 'https://drive.google.com/thumbnail?id=1SAMPLEthumb0000000000000&sz=w400';
    } });
    const c = page.locator('[data-brandcard="sb-north"]');
    await expect(c.locator('.sw')).toHaveCount(2);
    await expect(c.locator('.kit')).toContainText('Lexend · Inter');
    await expect(c.locator('[data-kit="canva"]')).toHaveAttribute('href', 'https://www.canva.com/brand/sample');
    await expect(c.locator('[data-kit="sheet"]')).toHaveAttribute('href', /spreadsheets\/d\/1SAMPLEbrands/);
    await go(page, 'review');
    const r = page.locator('.crow[data-row="sa-rev1"]');
    await expect(r.locator('.pthumb img')).toHaveAttribute('src', /thumbnail\?id=1SAMPLEthumb/); // the card shows the real preview
    // Every row has a 44×44 thumb with its format word; without an image it is a line drawing of the format.
    for (const th of await page.locator('#view .crow .pthumb').all()) {
      const b = await th.locator('svg, img').boundingBox();
      expect([Math.round(b.width), Math.round(b.height)]).toEqual([44, 44]);
      await expect(th.locator('.fmt')).not.toHaveText('');
    }
    await expect(r.locator('.pthumb img')).toHaveCSS('object-fit', 'cover');
    await expect(page.locator('.crow[data-row="sa-rev2"] .pthumb svg')).toHaveCount(1);
    const d = await details(page, 'sa-rev1');
    await expect(d.locator('a.lk')).toHaveAttribute('title', 'Open in Canva');
    await expect(r.locator('img.thumb')).toHaveAttribute('src', /thumbnail\?id=1SAMPLEthumb/);
  });

  test('books: a Large item shows part progress, Add part writes part with order; Assemble appears when every part is approved', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/line', { change: (s) => {
      const b = s.assets.filter((a) => a.id === 'sa-make')[0]; b.size = 'L'; b.stage = 5; b.parts = { total: 2, approved: 1, inProgress: 1, words: 9000, targetWords: 20000 };
      s.assets.push(Object.assign({}, b, { id: 'sa-ch1', title: 'Sample chapter 1', size: 'M', stage: 8, parentId: 'sa-make', order: 1, parts: null }));
    } });
    const r = page.locator('.crow[data-row="sa-make"]');
    const dm = await details(page, 'sa-make');
    await expect(dm.locator('[data-chip="parts"]')).toContainText('1/2 · 9k/20k');
    await dm.locator('[data-panel="part"]').click();
    await r.locator('#pname-sa-make').fill('Chapter 3: settling in');
    await r.locator('#pwords-sa-make').fill('4000');
    await r.locator('#pname-sa-make').press('Enter');
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'part', parentId: 'sa-make', accountId: 'acc-owner', name: 'Chapter 3: settling in', order: 2, targetWords: 4000 });
    await expect(r.locator('[data-act="assemble"]')).toHaveCount(0);
  });

  test('feedback: stars and reasons go with Approve; suggestions on Decide accept with one suggestion request', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/decide', { change: (s) => { s.suggestions = [{ id: 'sg-1', kind: 'prompt', targetId: 'br-prompt-chapter', reason: 'length', proposal: 'Draft version 2 of the chapter prompt: shorter', at: s.generated_at }]; } });
    const r = page.locator('[data-sect="review"] .crow[data-row="sa-rev1"]');
    await r.locator('[data-panel="fb"]').click();
    await r.locator('[data-star="4"]').click();
    await r.locator('[data-reason="length"]').click();
    await r.locator('[data-act="approve"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'approve', assetId: 'sa-rev1', stars: 4, reasons: ['length'] });
    const g = page.locator('[data-suggest="sg-1"]');
    await expect(g).toContainText('Draft version 2 of the chapter prompt');
    await g.locator('[data-sug][data-val="accepted"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toMatchObject({ kind: 'suggestion', id: 'sg-1', status: 'accepted', accountId: 'acc-owner' });
    await expect(page.locator('[data-suggest="sg-1"]')).toHaveCount(0);
  });

  test('Tools: Edit fills the form from the tool and Send writes one tool request for the same product', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/tools');
    const name = await page.locator('[data-edittool]').first().getAttribute('data-edittool');
    await page.locator('[data-edittool]').first().click();
    await expect(page.locator('[data-toolform] .grp')).toContainText('Edit ' + name.split('|')[0]);
    await expect(page.locator('[data-f="t-product"]')).toHaveValue(name.split('|')[0]);
    await page.locator('[data-action="sendtool"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'tool', product: name.split('|')[0] });
  });

  test('search and sort everywhere: Decide and Do have the find bar; Tools, Kits and Brands have a search box; new sorts and Where/Series/Kit filters', async ({ page, guard }) => {
    await open(page, guard, '#/decide');
    await expect(page.locator('[data-bar="decide"] [data-f="fq"]')).toBeVisible();
    await page.locator('[data-bar="decide"] [data-f="fq"]').fill('checklist');
    await expect(page.locator('[data-sect="review"] .crow')).toHaveCount(1);
    await go(page, 'do');
    await expect(page.locator('[data-bar="do"]')).toBeVisible();
    await go(page, 'line');
    await page.locator('#sortBtn').click();
    await expect(page.locator('[data-frow="sort"] [data-val="due"]')).toBeVisible();
    await expect(page.locator('[data-frow="sort"] [data-val="priority"]')).toBeVisible();
    await go(page, 'tools');
    const before = await page.locator('[data-tool]').count();
    await page.locator('[data-lq="tools"]').fill('zzzz-nothing');
    await expect(page.locator('[data-tool]')).toHaveCount(0);
    await page.locator('[data-lq="tools"]').fill('');
    await expect(page.locator('[data-tool]')).toHaveCount(before);
    await page.locator('[data-tsort="reset"]').click();
    await expect(page.locator('[data-tsort="reset"]')).toHaveAttribute('aria-pressed', 'true');
    await go(page, 'brands');
    await page.locator('[data-lq="brands"]').fill('north');
    await expect(page.locator('[data-brandcard]')).toHaveCount(1);
    await go(page, 'kits/kits');
    await expect(page.locator('[data-lq="kits"]')).toBeVisible();
  });

  test('example data has groups, kits, styles, formats, a variant and a gap (fictional), and sends nothing', async ({ page, guard }) => {
    await open(page, guard, '#/kits', { state: false });
    await expect(page.locator('[data-playbook="ex-pb1"]')).toBeVisible();
    await page.locator('[data-kitnav="styles"]').click();
    await expect(page.locator('[data-style="framework"]')).toHaveCount(3);
    await go(page, 'tools');
    await expect(page.locator('[data-gap]')).toHaveCount(1);
    await page.locator('[data-action="addtool"]').click();
    await expect(page.locator('[data-action="sendtool"]')).toBeDisabled();
    await go(page, 'assets');
    await expect((await details(page, 'ex-9')).locator('a[data-chip="master"]')).toHaveAttribute('href', '#/asset/ex-5');
    await go(page, 'brands');
    await expect(page.locator('[data-check="ex-a"]').first()).toBeDisabled();
    expect(guard.world.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  /* ---------- Clear board look (28 Oct 2026): columns per stage, Board/List switch, Look menu ---------- */
  test('board: Line has a column per stage that scrolls inside itself; details open on the right; the page itself does not scroll', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    await expect(page.locator('.bwrap[data-board="line"]')).toBeVisible(); // desktop starts on Board
    await expect(page.locator('[data-vmode="board"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.col[data-stage]')).toHaveCount(7);
    await expect(page.locator('.col[data-stage="5"] .col-head')).toContainText('Make');
    await expect(rows(page)).toHaveCount(6);
    for (const c of await page.locator('.col-list').all()) await expect(c).toHaveCSS('overflow-y', 'auto');
    // One even 1px border round each column; the stage colour is a short tab inside the head, clear of the corners.
    await expect(page.locator('.col[data-stage="5"]')).toHaveCSS('border-top-width', '1px');
    await expect(page.locator('.col[data-stage="5"]')).toHaveCSS('overflow', 'hidden');
    await expect(page.locator('.col[data-stage="5"] .col-head')).toHaveCSS('box-shadow', 'none');
    // Stage colour: a small upright 3×18 bar left of "Step N:" (Links dashboard cards use 3px), no top tab.
    expect(await page.locator('.col[data-stage="5"] .col-head').evaluate((e) => getComputedStyle(e, '::before').content)).toBe('none');
    const sb = await page.locator('.col[data-stage="5"] .col-head .sbar').boundingBox(), slab = await page.locator('.col[data-stage="5"] .col-head .lab').boundingBox();
    expect([Math.round(sb.width), Math.round(sb.height)]).toEqual([3, 18]);
    expect(sb.x).toBeLessThan(slab.x);
    // One spacing step: 16px from the head line to the first card, 12px to the sides, between cards, between columns, and inside cards.
    const gaps = await page.evaluate(() => {
      const r = (e) => e.getBoundingClientRect(), cols = [...document.querySelectorAll('.col')], two = cols.find((c) => c.querySelectorAll('.col-list .crow').length >= 2) || null;
      const c = cols.find((x) => x.querySelector('.col-list .crow')), list = c.querySelector('.col-list'), card = list.querySelector('.crow'), head = c.querySelector('.col-head');
      const out = { top: Math.round(r(card).top - r(head).bottom), side: Math.round(r(card).left - r(list).left), right: Math.round(r(list).right - r(card).right),
        cols: Math.round(r(cols[1]).left - r(cols[0]).right), pad: getComputedStyle(card).padding };
      if (two) { const cs = two.querySelectorAll('.col-list .crow'); out.between = Math.round(r(cs[1]).top - r(cs[0]).bottom); }
      return out;
    });
    expect(gaps).toMatchObject({ top: 16, side: 12, right: 12, cols: 12, pad: '12px' });
    // An empty column is one short "Empty" line, not a tall blank; full columns keep the full height.
    const empty = page.locator('.col.col-empty').first(), full = page.locator('.col:not(.col-empty)').first();
    for (const part of ['.col-head', '.col-list', '.col-foot']) expect((await empty.locator(part).boundingBox()).width, part + ' spans the column').toBeGreaterThan(270);
    await expect(empty.locator('.col-list')).toHaveText('Nothing waiting.');
    // Friendly empty state: a small green ring with a tick and plain words.
    const tick = await empty.locator('.okempty').evaluate((e) => { const c = getComputedStyle(e, '::before'); return [c.content, c.borderTopWidth, c.borderTopColor === c.color]; });
    expect(tick.slice(0, 2)).toEqual(['"✓"', '1px']);
    await go(page, 'decide');
    await page.locator('[data-bar="decide"] [data-f="fq"]').fill('zzzz-nothing');
    await expect(page.locator('.col[data-sect="review"] .okempty')).toHaveText('All decided.');
    await page.locator('[data-bar="decide"] [data-f="fq"]').fill('');
    await go(page, 'line');
    const eh = (await empty.boundingBox()).height, fh = (await full.boundingBox()).height;
    expect(eh).toBeLessThan(160);
    expect(fh).toBeGreaterThan(eh + 100);
    expect((await empty.boundingBox()).width).toBe(280);
    if (gaps.between !== undefined) expect(gaps.between).toBe(12);
    await expect(page.locator('.col[data-stage="1"] .col-foot')).toContainText('need you');
    await expect(page.locator('.col[data-stage="1"] .col-foot')).toContainText('AI');
    const h = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, screen: innerHeight }));
    expect(h.doc, 'the page should not scroll up and down on a desktop board').toBeLessThanOrEqual(h.screen + 1);
    const r = page.locator('.crow[data-row="sa-make"]');
    // Brand on its own small line above the title; the title is the title only.
    await expect(r.locator('.bline .bn')).toHaveText('Sample Brand North');
    await expect(r.locator('.ttl')).toHaveText('Sample webclass slides');
    expect((await r.locator('.bline').boundingBox()).y).toBeLessThan((await r.locator('.ttl').boundingBox()).y);
    await r.locator('.ttl').click();
    await expect(page.locator('.side[data-side="sa-make"] .kv')).toContainText('Stage');
    // Details sit straight on the white panel: no grey box; rows split by a 1px line, none above the first.
    const box = await page.locator('.side .panel').evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopStyle]; });
    expect(box).toEqual(['rgba(0, 0, 0, 0)', 'none']);
    await expect(page.locator('.side .kv dt').first()).toHaveCSS('border-top-style', 'none');
    await expect(page.locator('.side .kv dt').nth(1)).toHaveCSS('border-top-width', '1px');
    await expect(r).toHaveClass(/\bsel\b/);
    await expect(r.locator('.panel')).toHaveCount(0); // not under the card on a desktop
    // Hover and selected never move or resize anything; stage names are ink (colour only in the ring and the top line).
    const other = page.locator('.crow[data-row="sa-gate"]');
    await other.scrollIntoViewIfNeeded();
    const box0 = await other.boundingBox();
    await other.hover();
    expect(await other.boundingBox()).toEqual(box0);
    expect(await other.evaluate((e) => { const c = getComputedStyle(e), pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove(); return { s: c.outlineStyle, w: c.outlineWidth, line: c.outlineColor === line, grey: c.backgroundColor === hov }; }), 'hover = the pale grey fill and a thin quiet grey line').toEqual({ s: 'solid', w: '1px', line: true, grey: true });
    const lab = await page.locator('.col[data-stage="5"] .col-head .lab').evaluate((e) => getComputedStyle(e).color);
    expect(lab).toBe(await page.evaluate(() => getComputedStyle(document.body).color));
    // Keyboard focus is a 1px ink line inside, never the browser blue.
    await page.locator('[data-vmode="list"]').focus();
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return { o: c.outlineColor, w: c.outlineWidth, off: c.outlineOffset, ink: getComputedStyle(document.body).color }; });
    expect(ring.o).toBe(ring.ink);
    expect(ring.w).toBe('1px');   // one 1px line inside (the owner, 3 Nov 2026)
    expect(ring.off).toBe('-1px');
    await page.locator('.side [aria-label="Close details"]').click();
    await expect(page.locator('.side')).toHaveCount(0);
    // Bottom tabs: no ring; the colour bar above the label grows on the selected tab and on hover, and nothing moves.
    const cur = page.locator('nav.tabs a[data-nav="line"]'), me = page.locator('nav.tabs a[data-nav="me"]');
    await expect(cur).toHaveCSS('outline-style', 'none');
    await expect(cur).toHaveCSS('box-shadow', 'none');
    await expect(cur.locator('.bar')).toHaveCSS('width', '40px');
    await expect(me.locator('.bar')).toHaveCSS('width', '18px');
    const tb = await me.boundingBox();
    await me.hover();
    await expect(me.locator('.bar')).toHaveCSS('width', '40px');
    await expect(me).toHaveCSS('outline-style', 'none');
    expect(await me.boundingBox()).toEqual(tb);
    // Decide keeps its sections as columns.
    await go(page, 'decide');
    await expect(page.locator('.bwrap[data-board="decide"] .col[data-sect="gate"] .crow[data-row="sa-gate"]')).toBeVisible();
    await expect(page.locator('.col[data-sect="review"] .crow')).toHaveCount(2);
  });

  test('Board / List switch: kept per page across a reload; the phone starts on List', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    await page.locator('[data-vmode="list"]').click();
    await expect(page.locator('.bwrap')).toHaveCount(0);
    await expect(page.locator('#view .card.appcard').first()).toBeVisible();
    await page.reload(); // still signed in (saved token)
    await expect(page.locator('#enginePill')).not.toHaveClass(/\bhidden\b/); // drawn: Studio has read its state
    if (page.viewportSize().width > 600) await expect(page.locator('#enginePill')).toBeVisible(); // the pill shows on a desktop only (no room in the 56px phone bar)
    await expect(page.locator('[data-vmode="list"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bwrap')).toHaveCount(0);
    await go(page, 'decide');
    await expect(page.locator('.bwrap[data-board="decide"]')).toBeVisible(); // Decide kept its own (default) choice
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('st-view')))).toEqual({ line: 'list' });
    await page.evaluate(() => localStorage.removeItem('st-view'));
    await page.setViewportSize({ width: 390, height: 844 });
    await go(page, 'line');
    await expect(page.locator('[data-vmode="list"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bwrap')).toHaveCount(0);
  });

  test('phone board: one column per screen, details open under the card (never on top), no sideways scroll in either view', async ({ page, guard }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, guard, '#/line');
    await noSidewaysScroll(page, 'line list');
    await page.locator('[data-vmode="board"]').click();
    await expect(page.locator('.bwrap[data-board="line"]')).toBeVisible();
    const w = await page.locator('.col').first().evaluate((e) => e.getBoundingClientRect().width);
    expect(w).toBeGreaterThan(300);
    await noSidewaysScroll(page, 'line board');
    const r = page.locator('.crow[data-row="sa-make"]');
    await r.locator('.ttl').click();
    await expect(r.locator('.panel .kv')).toContainText('Stage');
    await expect(page.locator('.side')).toHaveCount(0);
    await expect(r.locator('.panel')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)'); // no grey box under the card either
    for (const id of ['#lookBtn', '#refreshBtn', '#newBtn']) await expect(page.locator(id)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)'); // the top bar's icon buttons sit on the dark frame
    await noSidewaysScroll(page, 'line board with details open');
    // Tab counts sit in the top-right corner of the tab, clear of the label; the selected line is 40px on the phone too (the owner's tab picks, 2 Nov).
    const tab = page.locator('nav.tabs a[data-nav="me"]'), tb = await tab.boundingBox(), nb = await tab.locator('.n').boundingBox(), lb = await tab.locator('.htl').boundingBox();
    expect(nb.x + nb.width).toBeLessThanOrEqual(tb.x + tb.width);
    expect(nb.y).toBeGreaterThanOrEqual(tb.y);
    const apart = nb.x >= lb.x + lb.width || nb.y + nb.height <= lb.y; // never on top of the label
    expect(apart, 'the count should not sit on the label').toBe(true);
    await expect(page.locator('nav.tabs a[data-nav="line"] .bar')).toHaveCSS('width', '40px');
    await go(page, 'decide');
    await noSidewaysScroll(page, 'decide list');
    await page.locator('[data-vmode="board"]').click();
    await expect(page.locator('.bwrap[data-board="decide"]')).toBeVisible();
    await noSidewaysScroll(page, 'decide board');
  });

  test('frame: dark top bar and a step-lighter bottom bar (never black); light tab buttons; every word on the frame reads clearly', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    const bg = (sel) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await bg('header')).toBe('rgb(58, 54, 50)'); // #3A3632
    expect(await bg('nav.tabs')).toBe('rgb(70, 65, 59)'); // #46413B
    expect(await bg('nav.tabs a')).toBe('rgb(255, 255, 255)');
    const band = await page.locator('nav.tabs').boundingBox();
    expect(band.x).toBe(0);
    expect(band.width).toBe(page.viewportSize().width); // edge to edge on a desktop, like the top bar
    const gap = await page.evaluate(() => { const d = document.querySelector('.top h1 .dot').getBoundingClientRect(), a = document.querySelector('.top h1 a'), r = document.createRange(); r.selectNodeContents(a); const t = Array.from(r.getClientRects()).pop(); return Math.round(t.left - d.right); });
    expect(gap, 'dot to "Studio"').toBe(8);
    const worst = await page.evaluate(() => {
      const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const frame = rgb(getComputedStyle(document.querySelector('header')).backgroundColor);
      let min = 99, at = '';
      document.querySelectorAll('header .top > *, header .top > * *').forEach((e) => {
        if (!e.offsetParent || e.closest('#lookMenu') || !Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) return;
        const r = ratio(rgb(getComputedStyle(e).color), frame); if (r < min) { min = r; at = e.textContent.trim().slice(0, 20); }
      });
      const ok = ratio(rgb(getComputedStyle(document.querySelector('#enginePill')).borderTopColor), frame);
      return { min, at, ok, cls: document.querySelector('#enginePill').className };
    });
    expect(worst.min, `"${worst.at}" on the frame`).toBeGreaterThanOrEqual(4.5);
    expect(worst.cls).toContain('ok');
    expect(worst.ok, 'the green On outline on the frame').toBeGreaterThanOrEqual(3);
    await page.locator('#lookBtn').click();
    await page.locator('#lookMenu [data-look="bg"][data-val="cool"]').click();
    expect(await bg('header')).toBe('rgb(51, 71, 91)'); // #33475B
    expect(await bg('nav.tabs')).toBe('rgb(64, 85, 105)'); // #405569
    await page.locator('#lookMenu [data-look="mode"][data-val="dark"]').click();
    expect(await bg('header')).toBe('rgb(36, 50, 63)'); // #24323F, still a frame in dark mode
  });

  test('find bar is one row: Search · Filter · Sort; the panel holds the groups; chips remove filters; focus and typing are kept', async ({ page, guard }) => {
    await open(page, guard, '#/assets');
    const bar = page.locator('#view .fbar > .srow');
    expect((await bar.boundingBox()).height, 'one row, no taller than 44px').toBeLessThanOrEqual(44);
    await expect(page.locator('#view [data-frow]')).toHaveCount(0); // no stacked filter rows
    await expect(page.locator('#view [data-f="fq"]')).toHaveAttribute('placeholder', 'Search');
    await expect(page.locator('#filtersBtn')).toContainText('Filter'); // words, so it never shows empty if the icons fail
    await expect(page.locator('#sortBtn')).toContainText('Sort');
    await openFilters(page);
    await expect(page.locator('#filtersBtn')).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => !!document.activeElement.closest('#fpanel')), 'focus moves into the panel').toBe(true);
    for (const k of ['grp', 'acct', 'brand', 'type']) await expect(page.locator(`#fpanel [data-frow="${k}"]`)).toBeVisible();
    await page.locator('#fpanel [data-fx="brand"][data-val="sb-north"]').click();
    await page.locator('#fpanel [data-fx="type"][data-val="pdf"]').click();
    await expect(page.locator('#filtersBtn .n')).toHaveText('2');
    await page.keyboard.press('Escape');
    await expect(page.locator('#fpanel')).toHaveCount(0);
    await expect(page.locator('#filtersBtn')).toBeFocused();
    const chip = page.locator('.achip[data-fxoff="brand"][data-val="sb-north"]');
    await expect(chip).toContainText('Brand: Sample Brand North');
    await chip.click();
    await expect(page.locator('.achip[data-fxoff="brand"]')).toHaveCount(0);
    await expect(page).not.toHaveURL(/brand=/);
    await page.locator('.achip[data-fxoff="type"]').click();
    await expect(rows(page)).toHaveCount(6);
    // Typing in Search: the page redraws on every letter but the box keeps its focus and text.
    await page.locator('#view [data-f="fq"]').click();
    await page.keyboard.type('webclass', { delay: 20 });
    await expect(page.locator('#view [data-f="fq"]')).toBeFocused();
    await expect(page.locator('#view [data-f="fq"]')).toHaveValue('webclass');
    await expect(rows(page)).toHaveCount(1);
    // Sort opens its own small panel; Done and a click outside close the Filter panel.
    await page.locator('#sortBtn').click();
    await page.locator('#sortpanel [data-fx="sort"][data-val="name"]').click();
    await expect(page.locator('#sortBtn')).toContainText('Sort: Name');
    await openFilters(page);
    await page.locator('#fpanel [data-action="fdone"]').click();
    await expect(page.locator('#fpanel')).toHaveCount(0);
    await openFilters(page);
    await page.locator('h1').click();
    await expect(page.locator('#fpanel')).toHaveCount(0);
    // Phone: the row wraps, the panel is a sheet above the bottom tabs, and nothing scrolls sideways.
    await page.setViewportSize({ width: 390, height: 844 });
    await noSidewaysScroll(page, 'find bar on the phone');
    await openFilters(page);
    await expect(page.locator('#fpanel')).toHaveCSS('position', 'fixed');
    const sheet = await page.locator('#fpanel').boundingBox(), tabs = await page.locator('nav.tabs').boundingBox();
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(tabs.y + 1);
    await noSidewaysScroll(page, 'Filter panel on the phone');
  });

  test('hover rule: every control type hovers with the pale grey fill and a thin grey line, and nothing moves', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    await openFilters(page);
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    const kinds = { pill: '#fpanel [data-fx="brand"][data-val="sb-north"]', button: '.crow[data-row="sa-gate"] [data-act="gate"]', subnav: '.subnav a[data-sub="ideas"]', switch: '[data-vmode="list"]',
      card: '.crow[data-row="sa-gate"]', icon: '.side [data-panel="flag"]', filter: '#sortBtn' };
    await page.keyboard.press('Escape');
    await details(page, 'sa-make');
    await openFilters(page);
    for (const [k, sel] of Object.entries(kinds)) {
      const el = page.locator(sel).first();
      await el.scrollIntoViewIfNeeded();
      const b0 = await el.boundingBox();
      await el.hover();
      const st = await el.evaluate((e) => { const c = getComputedStyle(e), pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove(); return { s: c.outlineStyle, w: c.outlineWidth, line: c.outlineColor === line, grey: c.backgroundColor === hov }; });
      expect(st, `${k} hover`).toEqual({ s: 'solid', w: '1px', line: true, grey: true });
      expect(await el.boundingBox(), `${k} must not move`).toEqual(b0);
      if (k === 'pill') { await page.mouse.move(0, 400); await page.keyboard.press('Escape'); } // close the Filter panel so it covers nothing
    }
    // Meaning-coloured buttons rest on their own colour line and keep it; hover is the same pale grey fill and the thin quiet grey line.
    await page.locator('#filtersBtn').hover();
    expect(await page.locator('#filtersBtn').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(await page.locator('#sortBtn').evaluate((e) => getComputedStyle(e).backgroundColor));
    await go(page, 'review');
    const yes = page.locator('.crow[data-row="sa-rev1"] [data-act="approve"]'), no = page.locator('.crow[data-row="sa-rev1"] [data-act="bin"]');
    const y0 = await yes.boundingBox();
    const yRest = await yes.evaluate((e) => getComputedStyle(e).backgroundColor);
    await yes.hover();
    const yb0 = await yes.evaluate((e) => getComputedStyle(e).borderTopColor);
    const ys = await yes.evaluate((e) => { const c = getComputedStyle(e), pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove();
      return { s: c.outlineStyle, oc: c.outlineColor, line, b: c.borderTopColor, bg: c.backgroundColor, hov }; });
    expect([ys.s, [ys.line, ys.b].includes(ys.oc)], 'a thin line on hover, the quiet grey or its own colour').toEqual(['solid', true]);
    expect(ys.b).not.toBe(ink); // rests on its green line and keeps it on hover
    expect(ys.bg, 'the pale grey fill on hover').toBe(ys.hov);
    expect(ys.bg).not.toBe(yRest);
    expect(await yes.boundingBox()).toEqual(y0);
    await no.hover();
    const ns = await no.evaluate((e) => { const c = getComputedStyle(e), pr = document.createElement('span'); pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const line = getComputedStyle(pr).color; pr.remove(); return { s: c.outlineStyle, oc: c.outlineColor, line, b: c.borderTopColor }; });
    expect([ns.s, [ns.line, ns.b].includes(ns.oc)], 'a thin line on hover, the quiet grey or its own colour').toEqual(['solid', true]); expect(ns.b).not.toBe(ink); // rose resting line kept
    await go(page, 'line');
    // Selected: the pale grey fill plus a 1px line in the quiet control grey, never ink.
    await page.mouse.move(0, 0);
    const sel = await page.locator('.subnav a[aria-current="page"]').evaluate((e) => { const c = getComputedStyle(e), p = document.createElement('span'); p.style.color = 'var(--sel-bd)'; p.style.background = 'var(--hov)'; e.parentElement.appendChild(p);
      const ps = getComputedStyle(p), r = [c.outlineWidth, c.outlineColor === ps.color, c.backgroundColor === ps.backgroundColor]; p.remove(); return r; });
    expect(sel).toEqual(['1px', true, true]);
    expect(await page.evaluate(() => { const p = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; }; return [p('var(--sel-bd)') === p('color-mix(in srgb, var(--house-muted) 55%, var(--house-card))'), p('var(--hov-line)') === p('color-mix(in srgb, var(--house-muted) 28%, var(--house-card))')]; }), 'selected 55% and pointing 28% of muted into card').toEqual([true, true]);
  });

  test('numbers: every standalone count wears the same 1px ink ring; a tab count is rose only when one is late (sweep, 3 Nov); steps keep their stage circle', async ({ page, guard }) => {
    await open(page, guard, '#/line?brand=sb-north');
    await openFilters(page);
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    const look = (sel) => page.locator(sel).first().evaluate((e) => { const c = getComputedStyle(e); return { b: c.borderTopWidth + ' ' + c.borderTopStyle, bc: c.borderTopColor, bg: c.backgroundColor, w: c.fontWeight, fs: c.fontSize, r: c.borderTopLeftRadius, num: c.fontVariantNumeric }; });
    for (const [k, sel] of Object.entries({ column: '.col-head .cnt', subnav: '.subnav .cnt', chip: '#fpanel [data-fx] .cnt', filter: '#filtersBtn .n' })) {
      const l = await look(sel);
      expect(l, k).toMatchObject({ b: '1px solid', bc: ink, w: '600', fs: '14px', num: 'tabular-nums' });
      expect(parseFloat(l.r), `${k} is a pill`).toBeGreaterThan(9);
    }
    // Bottom-tab counts follow the owner's tab picks (2 Nov): ring only, grey while waiting, rose when late; never a fill.
    const tab = await look('nav.tabs #nLine');
    expect(tab, 'tab').toMatchObject({ b: '1px solid', bc: 'rgb(107, 98, 87)', bg: 'rgba(0, 0, 0, 0)', w: '600', num: 'tabular-nums', r: '12px', fs: '14px' }); // the grey read-only ring (--house-ring); a 14px number (the owner's pick A, 2 Nov)
    const need = await look('nav.tabs #nMe');
    // Rose = late only (the owner's sweep, 3 Nov 2026: a rose count is read out as "N late"): rose edge (--ljr-2) when one is late, else grey.
    const late = await page.locator('nav.tabs #nMe').evaluate((e) => e.classList.contains('need'));
    expect(need).toMatchObject({ b: '1px solid', bc: late ? 'rgb(180, 35, 24)' : 'rgb(107, 98, 87)', bg: 'rgba(0, 0, 0, 0)', w: '600' });
    // Steps are words, not ringed numbers: the only ringed number in a column head is its count.
    await expect(page.locator('.col[data-stage="5"] .col-head .step')).toHaveText('Step 5:');
    await expect(page.locator('.col[data-stage="5"] .col-head .cnt')).toHaveAttribute('aria-label', /^\d+ items$/);
    await expect(page.locator('.col-head .num')).toHaveCount(0);
    await expect(page.locator('#fpanel [data-fx="st"]').first()).toContainText('Step ');
    await expect(page.locator('.col-foot b').first()).toHaveCSS('border-top-style', 'none'); // inside a sentence: bold text
  });

  test('no solid colour fills: asset-page steps are outlined (done ✓ green tint, current purple tint, future grey ring); small markers are tint + 1px ring', async ({ page, guard }) => {
    await open(page, guard, '#/asset/sa-make');
    const st = (sel) => page.locator(sel).first().evaluate((e) => { const c = getComputedStyle(e); return { bc: c.borderTopColor, bg: c.backgroundColor, color: c.color, w: c.borderTopWidth, text: e.textContent }; });
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    const done = await st('.stage.d .n'), cur = await st('.stage.c .n'), fut = await st('.stage:not(.d):not(.c) .n');
    expect(done).toMatchObject({ w: '1px', color: ink, text: '✓' });
    await expect(page.locator('.stage.c')).toContainText('Step 5:');
    await expect(page.locator('.hero .step')).toHaveText('Step 5:');
    expect(done.bg).not.toBe('rgba(0, 0, 0, 0)'); // light green tint
    expect(cur).toMatchObject({ w: '1px', color: ink });
    expect(fut).toMatchObject({ w: '1px', bg: 'rgba(0, 0, 0, 0)' });
    await expect(page.locator('.stage.c')).toHaveCSS('font-weight', '600');
    // Nothing small is a solid stage colour: every marker's fill is lighter than its own ring colour.
    const solid = await page.evaluate(() => {
      const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number), k = /^color\(/.test(c) ? 255 : 1; return (m[3] === 0) ? 999 : (m[0] + m[1] + m[2]) * k; };
      const bad = [];
      document.querySelectorAll('.stage .n, .disc, .strip i, .row .bar, .meter .bar, .meter .track i, .sw i').forEach((e) => {
        const c = getComputedStyle(e), ring = c.borderTopWidth !== '0px' ? c.borderTopColor : (c.boxShadow.match(/rgba?\([^)]*\)/) || ['rgb(0,0,0)'])[0];
        if (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && ring && lum(c.backgroundColor) <= lum(ring)) bad.push(e.className + ' ' + c.backgroundColor + ' vs ' + ring);
      });
      return bad;
    });
    expect(solid).toEqual([]);
  });

  test('two pill sizes only (24px to read, 36px / 44px to press) and one 12px corner radius', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    await openFilters(page);
    const h = (sel) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
    for (const sel of ['.crow .tag', '#stamp']) expect(await h(sel), sel).toBe(24);
    for (const sel of ['.col-head .cnt:not(:empty)', '.subnav .cnt:not(:empty)']) expect(await h(sel), sel).toBe(24); // counts: one fixed size, the 24px read size (0 shows none)
    expect(await h('nav.tabs #nLine'), 'tab count').toBe(24); // the corner ring on the bottom tabs, holding a 14px number (the owner's pick A, 2 Nov)
    for (const sel of ['#newBtn', '#fpanel [data-fx]', '#filtersBtn', '#sortBtn', '.subnav a', '[data-vmode="list"]', '.crow .ico', '.crow .btn', '#enginePill']) expect(await h(sel), sel).toBe(36);
    // One corner radius (12px) on everything; circles only for status dots.
    const r = (sel) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    for (const sel of ['.col', '.col-list .crow', '#fpanel', '#newBtn', '#fpanel [data-fx]', '.subnav a', 'nav.tabs a', '.fbar .sbox', '.crow .tag', '.pthumb svg']) expect(await r(sel), sel).toBe('12px');
    expect(await r('.col-head .cnt:not(:empty)')).toBe('12px');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const sel of ['#lookBtn', '#refreshBtn', '#filtersBtn', '.subnav a', '.crow .ico']) await expect.poll(() => h(sel), sel + ' on the phone').toBe(44); // the page redraws when it crosses into phone width
    expect(await h('nav.tabs #nLine'), 'tab count on the phone').toBe(8); // on the phone the count is an 8px dot (the owner's pick b, 2 Nov)
    expect(await page.locator('nav.tabs #nLine').evaluate((e) => getComputedStyle(e).borderTopLeftRadius), 'the dot is round').toBe('50%');
  });

  test('two font weights only (400 and 600) on every tab', async ({ page, guard }) => {
    await open(page, guard, '#/me');
    for (const key of TABS.concat(['engine', 'asset/sa-make'], KIT_SUBS)) {
      await page.evaluate((h) => { location.hash = h; }, '#/' + key);
      await expect(page.locator('#view')).toHaveAttribute('data-view', key.split('/')[0]);
      const odd = await page.evaluate(() => {
        const bad = new Set();
        document.querySelectorAll('body *').forEach((e) => {
          if (!e.offsetParent || !Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) return;
          const w = getComputedStyle(e).fontWeight; if (w !== '400' && w !== '600') bad.add(w + ' "' + e.textContent.trim().slice(0, 20) + '"');
        });
        return [...bad].slice(0, 5);
      });
      expect(odd, key).toEqual([]);
    }
  });

  test('titles wrap to two lines, then end in …', async ({ page, guard }) => {
    await open(page, guard, '#/line', { change: (s) => { s.assets.filter((a) => a.id === 'sa-make')[0].title = 'A very long sample title that goes on and on well past two lines of a 280px column card so it must stop with an ellipsis'; } });
    const t = page.locator('.crow[data-row="sa-make"] .ttl');
    await expect(t).toHaveCSS('-webkit-line-clamp', '2');
    const lines = await t.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
    expect(lines).toBe(2);
    expect(await t.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true); // the rest is cut, not lost: the panel shows it
  });

  test('dark mode (device and Look › Dark): today\'s board, frame, panels, counts, steps and menus read clearly; rings and lines show', async ({ page, guard }) => {
    const check = async (where) => {
      const r = await page.evaluate(() => {
        const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number), k = /^color\(/.test(c) ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m[3] === undefined ? 1 : m[3]]; };
        const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const bgOf = (e) => { for (let a = e; a; a = a.parentElement) { const c = rgb(getComputedStyle(a).backgroundColor); if (c[3] > 0.5) return c; } return [0, 0, 0, 1]; };
        let text = { min: 99, at: '' }, ring = { min: 99, at: '' };
        document.querySelectorAll('body *').forEach((e) => {
          if (!e.offsetParent) return;
          const c = getComputedStyle(e);
          if (Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) { const v = ratio(rgb(c.color), bgOf(e)); if (v < text.min) text = { min: v, at: e.className + ' "' + e.textContent.trim().slice(0, 20) + '"' }; }
          if (e.matches('.btn, .pill, .ch, .fbtn, .achip, .tag, .cnt, .seg button, .vsw button, .stage .n, nav.tabs .n') && c.borderTopStyle !== 'none' && rgb(c.borderTopColor)[3] > 0) {
            const v = ratio(rgb(c.borderTopColor), bgOf(e.parentElement)); if (v < ring.min) ring = { min: v, at: e.className + ' "' + e.textContent.trim().slice(0, 20) + '"' };
          }
        });
        return { text, ring, body: rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3).reduce((a, b) => a + b, 0) };
      });
      expect(r.body, `${where}: dark page`).toBeLessThan(150);
      expect(r.text.min, `${where}: text ${r.text.at}`).toBeGreaterThanOrEqual(4.5);
      expect(r.ring.min, `${where}: ring ${r.ring.at}`).toBeGreaterThanOrEqual(3);
    };
    const tour = async (mode) => {
      await go(page, 'line');
      await page.locator('.crow[data-row="sa-make"] .ttl').click();
      await check(mode + ' board + details');
      await openFilters(page);
      await check(mode + ' filter panel');
      await page.keyboard.press('Escape');
      await go(page, 'decide'); await check(mode + ' decide');
      await go(page, 'asset/sa-make'); await check(mode + ' item page');
      await page.locator('#lookBtn').click(); await check(mode + ' Look menu'); await page.keyboard.press('Escape');
    };
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page, guard, '#/line');
    await tour('device dark');
    await page.locator('#lookBtn').click();
    await page.locator('#lookMenu [data-look="bg"][data-val="cool"]').click();
    await page.keyboard.press('Escape');
    await tour('device dark, cool');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.locator('#lookBtn').click();
    await page.locator('#lookMenu [data-look="mode"][data-val="dark"]').click();
    await page.locator('#lookMenu [data-look="bg"][data-val="warm"]').click();
    await page.keyboard.press('Escape');
    await tour('Look › Dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#lookBtn').click();   // the phone's Look menu (it now also holds Sign out)
    await expect(page.locator('#lookMenu [data-house-menu-signout]')).toBeVisible();
    await check('Look › Dark, phone Look menu');
  });

  test('every grey follows the background: no warm grey anywhere on Cool clear (light and dark)', async ({ page, guard }) => {
    await page.addInitScript(() => { try { localStorage.setItem('dash-look', JSON.stringify({ bg: 'cool' })); } catch (e) {} });
    const warm = () => page.evaluate(() => {
      const bad = new Set();
      const rgb = (c) => { const m = c.match(/[\d.]+/g); if (!m) return null; const n = m.map(Number), k = /^color\(/.test(c) ? 255 : 1; return [n[0] * k, n[1] * k, n[2] * k, n[3] === undefined ? 1 : n[3]]; };
      document.querySelectorAll('body *').forEach((e) => {
        if (!e.offsetParent) return;
        const c = getComputedStyle(e);
        [c.backgroundColor, c.borderTopColor, c.color].forEach((v) => {
          const x = rgb(v); if (!x || x[3] < 0.5) return;
          const spread = Math.max(x[0], x[1], x[2]) - Math.min(x[0], x[1], x[2]);
          if (spread < 16 && x[0] - x[2] > 6) bad.add(e.className + ' ' + v);
        });
      });
      return [...bad].slice(0, 6);
    });
    await open(page, guard, '#/line');
    await page.locator('.crow[data-row="sa-make"] .ttl').click();
    await openFilters(page);
    expect(await warm(), 'Cool clear, light').toEqual([]);
    await page.keyboard.press('Escape');
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await warm(), 'Cool clear, dark').toEqual([]);
  });

  test('calm cards: brand line with the due-date pill, a thumb, the title and at most one need chip; the rest is in the details', async ({ page, guard }) => {
    const day = (n) => new Date(NOW.getTime() + n * 864e5).toISOString().slice(0, 10);
    await open(page, guard, '#/line', { change: (s) => {
      const f = (id) => s.assets.filter((a) => a.id === id)[0];
      Object.assign(f('sa-make'), { dated: true, eventDate: day(-2) });
      Object.assign(f('sa-gate'), { dated: true, eventDate: day(2) });
    } });
    const rowsAll = page.locator('#view .crow');
    for (const r of await rowsAll.all()) {
      await expect(r.locator(':scope > .cfoot .tag')).toHaveCount(await r.locator('[data-chip="need"]').count());
      expect(await r.locator('[data-chip="need"]').count()).toBeLessThanOrEqual(1);
      for (const gone of ['.strip', '.icons', 'a.lk', '.lk.no', '[data-chip="format"]', '[data-panel="who"]']) await expect(r.locator(gone), gone + ' is in the details, not the card').toHaveCount(0);
    }
    const late = page.locator('.crow[data-row="sa-make"] .bline .dpill'), soon = page.locator('.crow[data-row="sa-gate"] .bline .dpill');
    await expect(late).toHaveClass(/\blate\b/);
    await expect(late).toHaveCSS('border-top-color', 'rgb(180, 35, 24)');
    await expect(soon).toHaveClass(/\bsoon\b/);
    for (const dp of await page.locator('#view .dpill').all()) await expect(dp).toHaveCSS('border-top-width', '1px'); // no ringless dates
    const plain = page.locator('#view .dpill:not(.late):not(.soon)').first();
    if (await plain.count()) await expect(plain).toHaveCSS('border-top-style', 'solid');
    await expect(page.locator('.crow[data-row="sa-make"] [data-chip="need"]')).toHaveText('Overdue');
    await expect(page.locator('.crow[data-row="sa-gate"] [data-chip="need"]')).toHaveText('Gate');
  });

  test('Main: no greeting, Next with one button, Needs you (5 at most, each opens its item), Approve · Due Today · Sold; phone keeps the three in one row', async ({ page, guard }) => {
    // Main is the house Main (the owner, 2 Nov 2026); the old three (On track / Needs you / Overdue) open from the top of Do, and the
    // fuller late-first, "–" and empty cases are in hub-main-studio.spec.js. This checks Main with the real sample state.
    await open(page, guard, '#/me');
    await expect(page.locator('#view .hello'), 'no greeting (2 Nov: no unnecessary words)').toHaveCount(0);
    const nums = page.locator('[data-hm="nums"] a.hm-n');
    await expect(nums.locator('.hm-l')).toHaveText(['Approve', 'Due Today', 'Sold']);
    await expect(nums.nth(0).locator('.hm-v')).toHaveText('2'); // the two pieces waiting at Review
    await expect(nums.nth(2).locator('.hm-v')).toHaveText('–'); // no dated sales: never invented
    for (let i = 0; i < 3; i++) {
      const b = await nums.nth(i).locator('.hm-v').evaluate((e) => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.backgroundColor]; });
      expect(b, 'number ' + i).toEqual(['18px', '600', 'rgba(0, 0, 0, 0)']);
    }
    const n = page.locator('[data-hm="next"]');
    await expect(n.locator('a.btn')).toHaveCount(1);
    await expect(n.locator('a.btn')).toHaveAttribute('href', /^#\/asset\//);
    const m = page.locator('[data-hm="needs"] .hm-row');
    expect(await m.count()).toBeGreaterThan(0);
    expect(await m.count()).toBeLessThanOrEqual(5);
    // Each row is a link to its item, with its action; no empty circle in front of it (the owner, 2 Nov: it looked like a checkbox).
    await expect(m.first().locator('.ic')).toHaveCount(0);
    await expect(m.first().locator('.hm-t a')).toHaveAttribute('href', /^#\/asset\//);
    await expect(m.first().locator('a[data-hm-act]')).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    const ys = await nums.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(ys).size, 'the three fit in one row').toBe(1);
    await noSidewaysScroll(page, 'Main on the phone');
  });

  test('who has it: a ring on every card (L ink = waiting on you, C grey = Claude, client initial = waiting on the client); parts under the thumb; details say how long in this step', async ({ page, guard }) => {
    await open(page, guard, '#/line', { change: (s) => {
      const b = s.assets.filter((a) => a.id === 'sa-make')[0]; b.size = 'L'; b.parts = { total: 12, approved: 3 };
      b.stageSince = new Date(NOW.getTime() - 5 * 864e5).toISOString();
      const c = s.assets.filter((a) => a.id === 'sa-client')[0]; c.ask = { question: 'Which cover?', status: 'sent', at: s.generated_at };
    } });
    for (const r of await page.locator('#view .crow').all()) await expect(r.locator('.cfoot .whor')).toHaveCount(1); // bottom-right, in the footer row
    const you = page.locator('.crow[data-row="sa-gate"] .whor');
    await expect(you.locator('svg')).toHaveCount(1); // a person icon
    await expect(page.locator('.crow[data-row="sa-make"] .whor')).toHaveAttribute('aria-label', 'Claude is on it');
    const card = await page.locator('.crow[data-row="sa-gate"]').boundingBox(), wb = await you.boundingBox();
    expect(wb.x + wb.width).toBeGreaterThan(card.x + card.width - 40);
    await expect(you).toHaveAttribute('aria-label', 'Waiting on you');
    await expect(you).toHaveCSS('border-top-color', await page.evaluate(() => getComputedStyle(document.body).color));
    await expect(page.locator('.crow[data-row="sa-client"] .whor')).toHaveAttribute('aria-label', 'Waiting on the client');
    await expect(page.locator('.crow[data-row="sa-client"] .whor')).toHaveText('SC'); // "Sample client"
    await expect(page.locator('.crow[data-row="sa-make"] [data-parts]')).toHaveText('3/12');
    const d = await details(page, 'sa-make');
    const panel = page.locator('.side .kv');
    await expect(panel).toContainText('In this step5 days · stuck?');
    await expect(panel).toContainText('Brand ownerOwn brand');
    await expect(panel).toContainText('With');
    await expect(page.locator('.crow[data-row="sa-make"] .l1 .selmark')).toHaveText('✓');
    const tt = await page.locator('.crow[data-row="sa-make"] .ttl').boundingBox(), mk = await page.locator('.crow[data-row="sa-make"] .selmark').boundingBox();
    expect(mk.x - (tt.x + tt.width)).toBeLessThan(12); // the tick sits right after the title text
    void d;
  });

  test('consistency: every pressable on every tab rests on one clear 1px line, 12px, 36px, 14px/600; read-only things never hover; counts are one size', async ({ page, guard }) => {
    await open(page, guard, '#/me');
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    for (const key of TABS.concat(['engine', 'asset/sa-make'], KIT_SUBS)) {
      await go(page, key);
      if (key === 'line') { await page.locator('.crow .ttl').first().click(); await openFilters(page); }
      const bad = await page.evaluate(() => {
        const press = getComputedStyle(document.documentElement).getPropertyValue('--press').trim();
        const hex = (h) => { const m = h.replace('#', '').match(/../g).map((x) => parseInt(x, 16)); return 'rgb(' + m.join(', ') + ')'; };
        // The control line, or a meaning button's own colour line (yes green, no rose: --house-ok / --house-risk, 3:1 on a card).
        const col = (v) => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        const ok = [hex(press), col('--house-ok'), col('--house-risk')];
        const out = [];
        document.querySelectorAll('#view button, #view a.btn, #view a.pill, #view a.tag, #view .lk, .fbar .sbox').forEach((e) => {
          if (!e.offsetParent || e.matches('.ttl, .subnav a, .mrow, [data-kitnav]') || e.closest('.subnav, #moreMenu, .kv, .chk')) return;
          const c = getComputedStyle(e), h = Math.round(e.getBoundingClientRect().height);
          const why = [];
          if (c.borderTopWidth !== '1px' || c.borderTopStyle !== 'solid') why.push('border ' + c.borderTopWidth + ' ' + c.borderTopStyle);
          if (ok.indexOf(c.borderTopColor) < 0) why.push('line ' + c.borderTopColor);
          if (c.borderTopLeftRadius !== '12px') why.push('radius ' + c.borderTopLeftRadius);
          if (h !== 36) why.push('height ' + h);
          if (!e.matches('.sbox') && (c.fontSize !== '14px' || c.fontWeight !== '600')) why.push('font ' + c.fontSize + '/' + c.fontWeight);
          if (why.length) out.push((e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 14) + '": ' + why.join(', '));
        });
        document.querySelectorAll('.cnt').forEach((e) => {
          if (!e.offsetParent) return; const c = getComputedStyle(e);
          // a count that is a link draws its ring with ::before inside a house tap (house.css, 2 Dec 2026): the ring is the count
          const p = e.matches('a') ? getComputedStyle(e, '::before') : null;
          const b = p && p.content !== 'none' ? { width: parseFloat(p.width), height: parseFloat(p.height) } : e.getBoundingClientRect();
          if (Math.round(b.height) !== 24 || c.borderTopLeftRadius !== '12px' || c.fontSize !== '14px' || (e.textContent.trim().length <= 2 && Math.round(b.width) !== 30)) out.push('count "' + e.textContent + '" ' + Math.round(b.width) + 'x' + Math.round(b.height) + ' r' + c.borderTopLeftRadius);
        });
        return out.slice(0, 6);
      });
      expect(bad, key).toEqual([]);
    }
    // The resting line on pressables is at least 3:1 against the page, warm and cool.
    const pressContrast = () => page.evaluate(() => {
      const rgb = (c) => { if (c.startsWith('#')) return c.slice(1).match(/../g).map((x) => parseInt(x, 16)); return c.match(/[\d.]+/g).slice(0, 3).map(Number); };
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const a = lum(rgb(getComputedStyle(document.documentElement).getPropertyValue('--press').trim())), b = lum(rgb(getComputedStyle(document.body).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(await pressContrast(), 'warm').toBeGreaterThanOrEqual(3);
    await page.evaluate(() => document.documentElement.classList.add('look-cool'));
    expect(await pressContrast(), 'cool').toBeGreaterThanOrEqual(3);
    await page.evaluate(() => document.documentElement.classList.remove('look-cool'));
    // Read-only things never hover; pressables always do.
    await go(page, 'line');
    for (const sel of ['.col-head .cnt:not(:empty)', '.crow .dpill', '.crow [data-chip="need"]']) {
      const el = page.locator(sel).first(); if (!(await el.count())) continue;
      await el.hover();
      await expect(el, sel + ' is read-only').toHaveCSS('outline-style', 'none');
    }
    const b = page.locator('#filtersBtn'); const bRest = await b.evaluate((e) => getComputedStyle(e).backgroundColor); await b.hover();
    await expect(b).toHaveCSS('outline-style', 'solid');   // the thin hover line
    expect(await b.evaluate((e) => getComputedStyle(e).backgroundColor), 'pressables hover with the pale grey fill').not.toBe(bRest);
  });

  test('brand website: a small "↗ host" link on the brand card and in item details, new tab; hidden when missing', async ({ page, guard }) => {
    await open(page, guard, '#/brands');
    const l = page.locator('[data-brandcard="sb-north"] a.site');
    await expect(l).toHaveText('↗ example.com');
    await expect(l).toHaveAttribute('href', 'https://www.example.com/north');
    await expect(l).toHaveAttribute('target', '_blank');
    await expect(l).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('[data-brandcard="sb-south"] a.site')).toHaveCount(0);
    await go(page, 'assets');
    await expect((await details(page, 'sa-make')).locator('xpath=..').locator('.kv a.site[data-site="sb-north"]')).toHaveText('↗ example.com');
  });

  for (const state of [true, false]) test('no empty count rings anywhere: a count of 0 or unknown shows no pill' + (state ? '' : ' (example data)'), async ({ page, guard }) => {
    {
      await open(page, guard, '#/me', { state });
      for (const key of TABS.concat(['engine', 'asset/sa-make'], KIT_SUBS)) {
        await page.evaluate((h) => { location.hash = h; }, '#/' + key);
        await expect(page.locator('#view')).toHaveAttribute('data-view', key.split('/')[0]);
        const empty = await page.evaluate(() => [...document.querySelectorAll('.cnt, .n, .fbtn .n, nav.tabs .n')].filter((e) => e.offsetParent && !e.textContent.trim()).map((e) => e.className + ' in ' + (e.parentElement.textContent || '').trim().slice(0, 20)));
        expect(empty, key).toEqual([]);
      }
    }
  });

  test('comments: two threads, Team (default, internal) and Client (labelled, "Client can see this"); never mixed; Send writes one comment request', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/assets');
    const d = await details(page, 'sa-client');
    const c = page.locator('[data-comments="sa-client"]');
    await expect(c).toHaveAttribute('data-thread', 'team'); // Team is the default
    await expect(c.locator('[data-ctab="team"]')).toHaveAttribute('aria-selected', 'true');
    await expect(c.locator('.cthread .cm')).toHaveCount(1);
    await expect(c.locator('.cthread')).toContainText('Check the cover crop');
    await expect(c.locator('.cthread')).not.toContainText('blue cover');
    await expect(c.locator('.cvis')).toHaveCount(0);
    await c.locator('textarea').fill('Use the second photo.');
    await c.locator('button[type="submit"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'comment', assetId: 'sa-client', thread: 'team', text: 'Use the second photo.', accountId: 'acc-owner' }); // the owner's account, even on a client item
    await expect(c.locator('.cthread .cm.pend')).toContainText('Use the second photo.');
    // The client thread: every comment labelled, the warning above the box, and the team's own note is not there.
    await c.locator('[data-ctab="client"]').click();
    await expect(c).toHaveAttribute('data-thread', 'client');
    await expect(c.locator('.cthread .cm')).toHaveCount(2);
    for (const m of await c.locator('.cthread .cm').all()) await expect(m.locator('.cvis-tag')).toHaveText('Client');
    await expect(c.locator('.cthread')).not.toContainText('Check the cover crop');
    await expect(c.locator('.cthread')).not.toContainText('second photo');
    await expect(c.locator('.cvis')).toHaveText('Client can see this');
    await expect(c.locator('textarea')).toHaveAttribute('placeholder', 'Comment the client will see');
    await c.locator('textarea').fill('Blue version attached.');
    await c.locator('button[type="submit"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toMatchObject({ kind: 'comment', thread: 'client' });
    // An own-brand item has the Team thread only.
    await details(page, 'sa-make');
    await expect(page.locator('[data-comments="sa-make"] [data-ctab="client"]')).toHaveCount(0);
    void d;
  });

  test('brand mark: always a 20x20 slot; logo when there is one, initials avatar when not or when it fails; names line up', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/Failed to load resource.*404/);
    await page.route('https://www.example.com/north-logo.png', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));
    await page.route('https://www.example.com/broken.png', (route) => route.fulfill({ status: 404, body: '' }));
    await open(page, guard, '#/brands', { change: (s) => { s.brands.filter((b) => b.id === 'sb-client')[0].kit.logo = 'https://www.example.com/broken.png'; } });
    const card = (id) => page.locator(`[data-brandcard="${id}"]`);
    await expect(card('sb-north').locator('img.bmark')).toHaveAttribute('src', 'https://www.example.com/north-logo.png');
    await expect(card('sb-south').locator('.bmark.bav')).toHaveText('SS');
    await expect(card('sb-client').locator('.bmark.bav')).toHaveText('SB'); // the broken logo swapped to initials
    const xs = [];
    for (const id of ['sb-north', 'sb-south', 'sb-client']) {
      const m = await card(id).locator('.bmark').boundingBox(), n = await card(id).locator('.grp .bn').boundingBox(), c = await card(id).boundingBox();
      expect([Math.round(m.width), Math.round(m.height)], id).toEqual([20, 20]);
      xs.push(Math.round(n.x - c.x));
    }
    expect(new Set(xs).size, 'the name starts at the same x with a logo, no logo and a broken logo').toBe(1);
    await expect(card('sb-south').locator('.bav')).toHaveCSS('border-top-left-radius', '4px');
    await go(page, 'line');
    await expect(page.locator('.crow[data-row="sa-make"] .bline .bmark')).toHaveCount(1);
  });

  test('list view: each row has a 3px stage-colour bar down its left edge, the same colour as the board column bar', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    const colBar = await page.locator('.col[data-stage="5"] .col-head .sbar').evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.locator('[data-vmode="list"]').click();
    // the owner's pick (2 Nov): the bar runs the row's full height, 3px, and a square row's bar is straight, never a "(" (../house.css section 10).
    const bar = await page.locator('.crow[data-row="sa-make"]').evaluate((e) => { const c = getComputedStyle(e, '::before'); return { w: c.borderLeftWidth, bg: c.borderLeftColor, l: c.left, full: Math.abs(parseFloat(c.height) - e.getBoundingClientRect().height) <= 1, straight: parseFloat(c.borderTopLeftRadius) === 0 && parseFloat(c.borderBottomLeftRadius) === 0 }; });
    expect(bar).toEqual({ w: '3px', bg: colBar, l: '0px', full: true, straight: true });
    await page.locator('[data-vmode="board"]').click();
    expect(await page.locator('.crow[data-row="sa-make"]').evaluate((e) => getComputedStyle(e, '::before').content)).toBe('none'); // not on board cards
  });

  test('library: + New and Edit on Playbooks, Packs, Kits and Bricks (checked fields), and a Suggest box that waits for the owner', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/kits/kits');
    await page.locator('[data-libnew="kits"]').click();
    const f = page.locator('[data-libform="kits"]');
    await expect(f.locator('.grp')).toHaveText('New kit');
    await f.locator('[data-action="libsend"]').click();
    await expect(f.locator('[data-lfq="name"] .ferr')).toHaveText('Needed');
    await expect(f.locator('[data-lfq="type"] .ferr')).toHaveText('Needed');
    expect(got).toHaveLength(0);
    await f.locator('[data-lf="name"]').fill('Sample launch kit');
    await f.locator('[data-lfx="type"][data-val="email"]').click();
    await f.locator('[data-lfx="brickIds"][data-val="br-hook"]').click();
    await f.locator('[data-lf="link"]').fill('http://not-secure.example');
    await f.locator('[data-action="libsend"]').click();
    await expect(f.locator('[data-lfq="link"] .ferr')).toHaveText('A link starting https://');
    await f.locator('[data-lf="link"]').fill('');
    await f.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'library', accountId: 'acc-owner', table: 'kits', op: 'new', fields: { name: 'Sample launch kit', type: 'email', brickIds: ['br-hook'], link: '' } });
    await expect(page.locator('[data-libform]')).toHaveCount(0);
    // Edit a playbook: the form starts from what is there.
    await go(page, 'kits/playbooks');
    const pb = page.locator('[data-playbook]').first(), pid = await pb.getAttribute('data-playbook');
    await pb.locator('[data-libedit]').click();
    const ef = page.locator('[data-libform="playbooks"]');
    await expect(ef.locator('.grp')).toHaveText('Edit playbook');
    const name0 = await ef.locator('[data-lf="name"]').inputValue();
    expect(name0.length).toBeGreaterThan(0);
    await ef.locator('[data-lf="steps"]').fill('Draft the hook\nkit:no-such-kit');
    await ef.locator('[data-action="libsend"]').click();
    await expect(ef.locator('[data-lfq="steps"] .ferr')).toHaveText('No kit called no-such-kit');
    await ef.locator('[data-lf="steps"]').fill('Draft the hook; then the offer');
    await ef.locator('[data-action="libsend"]').click();
    await expect(ef.locator('[data-lfq="steps"] .ferr')).toHaveText('No ; in a step (one step per line)');
    await expect(ef.locator('[data-lfq="status"]')).toBeVisible(); // status (live / archived / retired) on edit only
    await ef.locator('[data-lf="steps"]').fill('Draft the hook');
    await ef.locator('[data-lf="name"]').fill(name0 + ' v2');
    await ef.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toMatchObject({ kind: 'library', table: 'playbooks', op: 'edit', id: pid, fields: { name: name0 + ' v2', steps: ['Draft the hook'] } });
    // Bricks have their own tab; the Suggest box sends a pending suggestion.
    await go(page, 'kits/bricks');
    await expect(page.locator('[data-brick="br-hook"]')).toContainText('Sample hook line');
    await page.locator('[data-libnew="bricks"]').click();
    const bf = page.locator('[data-libform="bricks"]');
    await expect(bf.locator('[data-lfq="status"]')).toHaveCount(0);
    await bf.locator('[data-lf="name"]').fill('Sample CTA');
    await bf.locator('[data-lf="kind"]').fill('Call To Action');
    await bf.locator('[data-lf="text"]').fill('Book a call today.');
    await bf.locator('[data-action="libsend"]').click();
    await expect(bf.locator('[data-lfq="kind"] .ferr')).toHaveText('Lowercase letters, numbers and dashes');
    await bf.locator('[data-lf="kind"]').fill('cta');
    await bf.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(3);
    expect(got[2].body).toMatchObject({ kind: 'library', table: 'bricks', op: 'new', fields: { name: 'Sample CTA', kind: 'cta', text: 'Book a call today.' } });
    expect(Object.keys(got[2].body.fields)).not.toContain('id');
    expect(Object.keys(got[2].body.fields)).not.toContain('status');
    const sg = page.locator('[data-libsuggest="bricks"]');
    await sg.locator('textarea').fill('Add a short call-to-action brick for emails.');
    await sg.locator('button[type="submit"]').click();
    await expect.poll(() => got.length).toBe(4);
    expect(got[3].body).toMatchObject({ kind: 'libsuggest', accountId: 'acc-owner', table: 'bricks', text: 'Add a short call-to-action brick for emails.' });
    await expect(sg.locator('[data-libsent]')).toHaveText('Suggested · waiting for Lisa');
  });

  test('library: Kit and Pack prices switch between ex and inc VAT; the form works out the other figure; VAT rates are listed', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/kits/kits');
    const line = page.locator('[data-kit="kit-lead"] [data-price]');
    await expect(line).toHaveText('£100 ex VAT · 3 days'); // the state's default (priceShow: ex)
    await page.locator('[data-pshow="inc"]').click();
    await expect(line).toHaveText('£120 inc VAT · 3 days');
    await page.locator('[data-pshow="both"]').click();
    await expect(line).toHaveText('£100 ex · £120 inc VAT · 3 days');
    expect(await page.evaluate(() => localStorage.getItem('st-pshow'))).toBe('both'); // this viewer's choice, kept in the browser
    await page.reload();
    await expect(page.locator('[data-kit="kit-lead"] [data-price]')).toHaveText('£100 ex · £120 inc VAT · 3 days');
    // The form: price, ex / inc, and a live line with the other figure at the home rate.
    await page.locator('[data-kit="kit-lead"] [data-libedit]').click();
    const f = page.locator('[data-libform="kits"]');
    await expect(f.locator('[data-lf="price"]')).toHaveValue('100');
    await expect(f.locator('[data-vatline]')).toHaveText('= £120.00 inc VAT at 20%');
    await f.locator('[data-lf="price"]').fill('150');
    await expect(f.locator('[data-vatline]')).toHaveText('= £180.00 inc VAT at 20%');
    await f.locator('[data-lbasis="inc"]').click();
    await expect(f.locator('[data-vatline]')).toHaveText('= £125.00 ex VAT at 20%');
    await f.locator('[data-lf="price"]').fill('12.345');
    await f.locator('[data-lf="readyDays"]').fill('400');
    await f.locator('[data-action="libsend"]').click();
    await expect(f.locator('[data-lfq="price"] .ferr')).toHaveText('A price from 0 to 100000, up to 2 decimals');
    await expect(f.locator('[data-lfq="readyDays"] .ferr')).toHaveText('Whole days from 0 to 365');
    await f.locator('[data-lf="price"]').fill('99.50');
    await f.locator('[data-lf="readyDays"]').fill('5');
    await f.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'library', table: 'kits', op: 'edit', id: 'kit-lead', fields: { price: 99.5, priceBasis: 'inc', readyDays: 5 } });
    await go(page, 'kits/packs');
    await page.locator('[data-libnew="packs"]').click();
    await page.locator('[data-libform="packs"] [data-lf="name"]').fill('Sample pack');
    await page.locator('[data-libform="packs"] [data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(Object.keys(got[1].body.fields)).not.toContain('price'); // optional: left out when empty
    expect(Object.keys(got[1].body.fields)).not.toContain('priceBasis');
    // VAT rates: read-only, under Kits › Brands.
    await go(page, 'brands');
    await expect(page.locator('[data-vatrates]')).toContainText('United Kingdom · home');
    await expect(page.locator('[data-vatrates]')).toContainText('20%');
    await expect(page.locator('[data-vatrates]')).toContainText('Ireland');
    await expect(page.locator('[data-vatrates] input, [data-vatrates] button')).toHaveCount(0);
  });

  test('ownership: client material and source files in the details send one rights request; client material is never reused', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/assets', { change: (s) => { s.assets.filter((a) => a.stage === 8)[0].clientMaterial = 'yes'; } });
    const d = await details(page, 'sa-client');
    const r = page.locator('[data-rights="sa-client"]');
    await expect(r.locator('[data-rset="clientMaterial"][data-val="false"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(r.locator('[data-rset="sourceRights"][data-val="kept"]')).toHaveAttribute('aria-pressed', 'true');
    await r.locator('[data-rset="clientMaterial"][data-val="true"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'rights', accountId: 'acc-owner', assetId: 'sa-client', clientMaterial: 'yes', sourceRights: 'kept' });
    await expect(page.locator('.crow[data-row="sa-client"] [data-chip="client-only"]')).toHaveText('Client-only · never reused');
    await page.locator('[data-rights="sa-client"] [data-rset="sourceRights"][data-val="sold"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toMatchObject({ kind: 'rights', assetId: 'sa-client', clientMaterial: 'yes', sourceRights: 'sold' });
    // A library item marked as client material cannot be reused; the reason shows.
    await go(page, 'library');
    const lib = page.locator('#view .crow').first();
    await expect(lib.locator('[data-noreuse]')).toBeDisabled();
    await expect(lib.locator('[data-noreuse-why]')).toHaveText('Client material · never reused');
    await expect(lib.locator('a[href^="#/new?from="]')).toHaveCount(0);
    void d;
  });

  test('library: Kit and Pack forms take an optional source-files add-on price on the same ex / inc basis', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/kits/packs');
    await page.locator('[data-libnew="packs"]').click();
    const f = page.locator('[data-libform="packs"]');
    await f.locator('[data-lf="name"]').fill('Sample pack with sources');
    await f.locator('[data-lf="price"]').fill('200');
    await f.locator('[data-lf="sourcePrice"]').fill('50');
    await f.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body.fields).toMatchObject({ price: 200, priceBasis: 'ex', sourcePrice: 50 });
  });

  test('protection: proof view only, low-res + watermark reminder, full size held until approved + paid, Paid switch, delivery waits for payment', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/library', { change: (s) => {
      const c = s.assets.filter((a) => a.id === 'sa-client')[0]; Object.assign(c, { protect: 'yes', paid: 'no', disclose: 'yes', hasProof: true, hasFinal: false, needsWatermark: true, proofLowRes: 'Proof: low-res (max 1200px wide) + watermark', finalLink: 'https://drive.google.com/file/d/SHOULD-NEVER-SHOW/view' });
      s.assets.push(Object.assign({}, c, { id: 'sa-client-done', title: 'Sample client video', type: 'video', stage: 8, needsWatermark: false, proofLowRes: null, hasFinal: true, delivery: null, ask: null }));
    } });
    const d = page.locator('.crow[data-row="sa-client-done"]');
    await expect(d.locator('[data-nodeliver]')).toBeDisabled();
    await expect(d.locator('[data-nodeliver-why]')).toHaveText('Final files wait for payment');
    const dd = await details(page, 'sa-client-done');
    const box = page.locator('[data-delivery="sa-client-done"]');
    await expect(box.locator('[data-protect]')).toContainText('Protected');
    await expect(box.locator('[data-fullsize]')).toContainText('Held until approved + paid');
    await expect(box.locator('[data-tick="Approved"]')).toHaveText('Approved ✓');
    await expect(box.locator('[data-tick="Paid"]')).toHaveText('Paid ✗');
    await expect(box.locator('[data-disc="yes"]')).toHaveAttribute('aria-pressed', 'true'); // AI note on by default
    await expect(page.locator('#view')).not.toContainText('SHOULD-NEVER-SHOW'); // the final file's link never shows before release
    await box.locator('[data-paid="yes"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'paid', accountId: 'acc-owner', assetId: 'sa-client-done', paid: 'yes' });
    await expect(page.locator('.crow[data-row="sa-client-done"] [data-act="deliver"]')).toBeVisible(); // paid: delivery opens
    // A protected proof still in progress: chip on the card, reminder in the details.
    await go(page, 'assets');
    await expect(page.locator('.crow[data-row="sa-client"] [data-chip="proof"]')).toHaveText('Proof · view only');
    await details(page, 'sa-client');
    await expect(page.locator('[data-delivery="sa-client"] [data-chip="lowres"]')).toHaveText('Low-res + watermark');
    await expect(page.locator('[data-delivery="sa-client"] [data-watermark]')).toHaveText('Add Studio watermark layer');
    // Switches (engine v0.2.19): AI note and item protection go in a rights request on their own; project and account in a protect request.
    const box2 = page.locator('[data-delivery="sa-client"]');
    await box2.locator('[data-disc="no"]').click();
    await expect.poll(() => got.length).toBe(2);
    expect(got[1].body).toEqual(expect.objectContaining({ kind: 'rights', assetId: 'sa-client', disclose: 'no' }));
    expect(got[1].body.clientMaterial).toBeUndefined();
    await page.locator('[data-delivery="sa-client"] [data-iprot="sa-client"][data-val="no"]').click();
    await expect.poll(() => got.length).toBe(3);
    expect(got[2].body).toMatchObject({ kind: 'rights', assetId: 'sa-client', protect: 'no' });
    await expect(page.locator('[data-delivery="sa-client"] [data-protect-eff]')).toHaveText('Off · set here');
    await page.locator('[data-delivery="sa-client"] [data-pprot="sp-client"][data-val="yes"]').click();
    await expect.poll(() => got.length).toBe(4);
    expect(got[3].body).toMatchObject({ kind: 'protect', accountId: 'acc-owner', target: 'project', id: 'sp-client', protect: 'yes' });
    await expect(page.locator('[data-projprot="sp-client"]')).toContainText('account default: Protected');
    await go(page, 'brands');
    const acc = page.locator('[data-accounts] [data-account="acc-client"]');
    await expect(acc).toContainText('Protection default: Protected');
    await acc.locator('[data-aprot="acc-client"][data-val="no"]').click();
    await expect.poll(() => got.length).toBe(5);
    expect(got[4].body).toMatchObject({ kind: 'protect', target: 'account', id: 'acc-client', protect: 'no' });
    await expect(page.locator('[data-accounts] [data-account="acc-client"]')).toContainText('Protection default: Off');
    void dd;
  });

  test('save as a kit: a finished item opens the kit form filled in and sends fromAssetId; never from client material', async ({ page, guard }) => {
    const got = await uploads(page, guard);
    await open(page, guard, '#/library');
    const id = await page.locator('#view .crow').first().getAttribute('data-row');
    await details(page, id);
    await page.locator('[data-savekit="' + id + '"]').click();
    await expect(page.locator('#view')).toHaveAttribute('data-view', 'kits');
    const f = page.locator('[data-libform="kits"]');
    expect((await f.locator('[data-lf="name"]').inputValue()).length).toBeGreaterThan(0);
    await f.locator('[data-action="libsend"]').click();
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'library', table: 'kits', op: 'new', fromAssetId: id });
  });

  for (const role of ['team', 'owner']) test(`signed in as the ${role}: requests carry that account; ${role === 'team' ? 'owner-only controls are switched off with "Owner only"' : 'nothing is switched off'}`, async ({ page, guard }) => {
    const got = await uploads(page, guard);
    guard.world.email = role === 'team' ? 'Backup@Example.test' : 'owner@example.test'; // matched case-blind to accounts[].emails
    await open(page, guard, '#/decide', { change: (s) => { s.accounts.push({ id: 'acc-team', name: 'Sample backup', kind: 'owner', role: 'team', emails: ['backup@example.test'], protect: '', protectEffective: 'no' }); } });
    const team = role === 'team';
    const gate = page.locator('.crow[data-row="sa-gate"] [data-act="gate"]').first();
    await expect.poll(() => gate.isDisabled()).toBe(team); // the role is known once the page has asked Drive who is signed in
    if (team) {
      await expect(gate).toHaveAttribute('title', 'Owner only');
      await expect(page.locator('.crow[data-row="sa-gate"] [data-owneronly-why]')).toHaveText('Owner only');
      await expect(page.locator('.crow[data-row="sa-rev1"] [data-act="bin"]')).toBeDisabled();
    }
    await expect(page.locator('#view [data-fx="acct"][data-val="acc-team"]')).toHaveCount(0); // the backup account owns no work
    await page.locator('.crow[data-row="sa-rev1"] [data-act="approve"]').click(); // team may approve
    await expect.poll(() => got.length).toBe(1);
    expect(got[0].body).toMatchObject({ kind: 'approve', assetId: 'sa-rev1', accountId: team ? 'acc-team' : 'acc-owner' });
    // Item details: Paid, Source files and Protection are the owner's; Client material and the AI note are not.
    await go(page, 'assets');
    await details(page, 'sa-client');
    for (const sel of ['[data-paid="yes"]', '[data-rset="sourceRights"][data-val="sold"]', '[data-iprot="sa-client"][data-val="yes"]']) await expect(page.locator('[data-delivery="sa-client"] ' + sel + ', [data-rights="sa-client"] ' + sel).first()).toBeEnabled({ enabled: !team });
    await expect(page.locator('[data-rights="sa-client"] [data-rset="clientMaterial"][data-val="true"]')).toBeEnabled();
    await expect(page.locator('[data-delivery="sa-client"] [data-disc="no"]')).toBeEnabled();
    // Library: prices are the owner's.
    await go(page, 'kits/kits');
    await page.locator('[data-libnew="kits"]').click();
    await expect(page.locator('[data-libform="kits"] [data-lf="price"]')).toHaveCount(team ? 0 : 1);
    if (team) await expect(page.locator('[data-libform="kits"] [data-owneronly-why]')).toHaveText('Prices: Owner only');
    await go(page, 'engine');
    await expect(page.locator('[data-action="studio"]')).toBeEnabled({ enabled: !team });
  });

  test('library: example data has the buttons switched off and sends nothing', async ({ page, guard }) => {
    await open(page, guard, '#/kits/packs', { state: false });
    await expect(page.locator('[data-libnew="packs"]')).toBeDisabled();
    await expect(page.locator('[data-libsuggest="packs"] button[type="submit"]')).toBeDisabled();
    expect(guard.world.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('Look menu: background, selected, words, text, spacing and mode change the page and survive a reload', async ({ page, guard }) => {
    await open(page, guard, '#/line');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/look-cool/);
    const bg0 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg0).toBe('rgb(248, 246, 241)');
    await page.locator('#lookBtn').click();
    await expect(page.locator('#lookMenu')).toBeVisible();
    for (const [k, v] of [['bg', 'cool'], ['sel', 'side'], ['words', 'light'], ['text', 'lg'], ['space', 'roomy']]) await page.locator(`#lookMenu [data-look="${k}"][data-val="${v}"]`).click();
    await expect(page.locator('#lookMenu [data-look="bg"][data-val="cool"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(html).toHaveClass(/look-cool/);
    await expect(html).toHaveClass(/sel-side/);   // a colour look only when picked; Calm (grey) is the default, no class
    await expect(html).toHaveClass(/words-light/);
    await expect(html).toHaveClass(/text-lg/);
    await expect(html).toHaveClass(/space-roomy/);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(242, 244, 246)'); // Cool clear
    await page.locator('#lookMenu [data-look="mode"][data-val="dark"]').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.locator('h1').click(); // a click outside closes it
    await expect(page.locator('#lookMenu')).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dash-look')))).toEqual({ bg: 'cool', sel: 'side', words: 'light', text: 'lg', space: 'roomy', mode: 'dark' });
    await page.reload();
    await expect(html).toHaveClass(/look-cool/);
    await expect(html).toHaveAttribute('data-theme', 'dark');
    const d = await page.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0, 3).reduce((t, x) => t + +x, 0));
    expect(d, 'Mode Dark gives a dark page').toBeLessThan(150);
    await page.locator('#lookBtn').click();
    await page.locator('#lookMenu [data-look="mode"][data-val="device"]').click();
    await expect(html).not.toHaveAttribute('data-theme', /./);
  });
});
