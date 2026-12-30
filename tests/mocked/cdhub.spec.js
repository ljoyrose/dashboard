const { test, expect, buildWorld } = require('../support/test');
const OWNER = require('../support/owner');
const { tabClick, tabTo, openView } = require('../support/tabs');
const { openDevice } = require('../support/fold-open');
const { IDS, WANT_BLD, FIX } = require('../support/world');
const { londonDay } = require('../support/london-day');
const fs = require('fs');
const path = require('path');

const SECTIONS = ['map', 'work', 'shape', 'today', 'round', 'dogs', 'areas', 'litters', 'buyers', 'sops'];
const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};

test('dates use 3-letter months, "2 Sep 2026" never "Sept" (16 Nov 2026)', () => {
  const D = require('../../cdhub/staff/lib/date-words.js');
  D.setLocale([{ language_tag: 'en-GB' }]);
  expect(D.long('2026-09-30')).toBe('30 Sep 2026');
  expect(D.long('2026-03-02')).toBe('2 Mar 2026');
});

test.describe('CD Hub: loads', () => {
  test('page loads with HTTP 200 and asks for sign-in; no tables shown yet', async ({ page }) => {
    const res = await page.goto('cdhub/');
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(/CD Hub/);
    await expect(page.locator('h1')).toHaveText('Cobberdog Hub');
    await expect(page.locator('#main')).toContainText('Sign in to see the tables');
    await expect(page.locator('#livepill')).toHaveText('signed out');
    await expect(page.locator('#nav button')).toHaveCount(0);
  });

  // Tables are kept only as the owner's device copy (IndexedDB, owner speed 13 Nov 2026), wiped on Sign out: cdhub-speed.spec.js
  test('nothing but the shared sign-in in local storage, one key in this browser; Sign out clears it and the device copy', async ({ page, context }) => {
    await page.goto('cdhub/');
    await expect(page.locator('#main')).toContainText('Read-only. One sign-in for the whole site.');
    await expect(page.locator('#main')).not.toContainText(/from Drive|live from/i);
    await signIn(page);
    const stores = await page.evaluate((k) => ({ local: Object.keys(localStorage).sort(), session: sessionStorage.length, key: window.DashAuth.KEY, saved: JSON.parse(localStorage.getItem(window.DashAuth.KEY)), kept: JSON.parse(localStorage.getItem(k)) }), OWNER.STORE_KEY);
    expect(stores.local).toEqual([stores.key, OWNER.STORE_KEY].sort());
    expect(stores.kept.values).toEqual({ money: { owner: OWNER.EMAIL } });
    expect(stores.session).toBe(0);
    expect(Object.keys(stores.saved).sort()).toEqual(['access_token', 'expires_at', 'scope']); // no refresh token, no secret
    expect(await context.cookies()).toEqual([]);
    await openDevice(page);
    await page.locator('#devicePanel button[data-signout]').click();
    expect(await page.evaluate(() => sessionStorage.length + localStorage.length)).toBe(0);
    await expect.poll(() => page.evaluate(async () => !!(await copyGet()))).toBe(false);
  });
});

test.describe('CD Hub: sign-in and reading the BLD tables (mocked)', () => {
  test('asks for read-only Drive access only', async ({ page, guard }) => {
    await page.goto('cdhub/');
    await signIn(page);
    const cfg = await page.evaluate(() => window.__GIS_LAST_CONFIG);
    expect(cfg.scope).toBe('https://www.googleapis.com/auth/drive.readonly');
    expect(guard.world.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('lists the BLD-app-tables folder and reads each sample BLD-*.csv', async ({ page, guard }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForFunction(() => LOAD.later === 'ok');   // the tables the first screen does not need are read straight after it
    // folder listing used the right folder
    const listing = guard.world.calls.find((c) => c.path === '/files' && c.query.includes(IDS.bld));
    expect(listing, 'folder listing call').toBeTruthy();
    // every sample file that exists in the pretend folder was fetched exactly once
    const sampleCount = fs.readdirSync(path.join(FIX, 'bld')).filter((f) => f.endsWith('.csv')).length;
    const reads = guard.world.calls.filter((c) => /^\/files\/bld-\d+$/.test(c.path));
    expect(reads.length).toBe(sampleCount);
  });

  test('live pill shows live and read-only, without a table count or a folder name', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('#livepill')).toContainText(/^live · read-only · read \d{1,2}:\d\d [AP]M/);
    const leak = await page.evaluate(() => {
      const p = document.getElementById('livepill');
      const blob = (p.textContent || '') + ' ' + (p.getAttribute('title') || '');
      const folder = (window.DASH_CONFIG.cdhub && window.DASH_CONFIG.cdhub.folderName) || '';
      return /from Drive|\d+ tables|BLD-/i.test(blob) || (folder && blob.indexOf(folder) !== -1);
    });
    expect(leak).toBe(false);
    expect(WANT_BLD.length).toBeGreaterThan(40);
  });

  // Load stays concurrent (READ_AT_ONCE in cdhub/index.html). One-by-one reads, or naming files on the boot line, fail this.
  test('boot stays friendly and present files are read together @regression', async ({ page }) => {
    await page.goto('cdhub/');
    await expect(page.locator('#signinbtn')).toBeEnabled();
    await page.evaluate(() => {
      const orig = window.fetch;
      let inflight = 0;
      window.__cdReads = { max: 0, n: 0 };
      window.fetch = function (url) {
        const u = String(url || '');
        const read = /\/files\/[^/?]+/.test(u) && /alt=media|\/export/.test(u);
        const self = this, args = arguments;
        if (!read) return orig.apply(self, args);
        window.__cdReads.n++;
        inflight++;
        window.__cdReads.max = Math.max(window.__cdReads.max, inflight);
        return new Promise((res) => setTimeout(res, 250)).then(() => orig.apply(self, args)).finally(() => { inflight--; });
      };
    });
    await page.locator('#signinbtn').click();
    const boot = page.locator('#boot');
    await expect(boot).toBeVisible();
    await expect(boot.locator('.bootline')).toHaveText('Getting things ready…');
    await expect(boot.locator('.bootspin')).toBeVisible();
    await expect(boot.locator('#bootrows .bootdots i')).toHaveCount(3);
    const bootText = await boot.innerText();
    expect(bootText).not.toMatch(/Drive|BLD-|\.csv/i);
    await expect(page.locator('header button[data-reload]')).toHaveAttribute('title', 'Refresh');
    await expect(page.locator('#livepill')).toContainText('live', { timeout: 20_000 });
    const stats = await page.evaluate(() => window.__cdReads);
    expect(stats.n).toBeGreaterThan(6);
    expect(stats.max).toBeGreaterThan(1);
    expect(stats.max).toBeLessThanOrEqual(10);   // READ_AT_ONCE (10 since 22 Nov 2026): never an unlimited burst
    await expect(page.locator('#boot')).toHaveCount(0);
  });

  test('boot hangs about 15s then shows Retry @regression', async ({ page }) => {
    test.setTimeout(25_000);
    await page.clock.install();
    let hold = true;
    const waiting = [];
    await page.route('https://www.googleapis.com/drive/v3/**', async (route) => {
      if (hold) { waiting.push(route); return; }
      return route.fallback();
    });
    await page.goto('cdhub/');
    await page.clock.runFor(2000);
    await expect(page.locator('#signinbtn')).toBeEnabled();
    await page.locator('#signinbtn').click();
    await page.clock.runFor(200);
    const boot = page.locator('#boot');
    await expect(boot.locator('.bootline')).toHaveText('Getting things ready…');
    await page.clock.fastForward(15_000);
    await expect(boot.locator('.bootline')).toHaveText('Taking longer than usual');
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    const again = page.waitForRequest(/googleapis\.com\/drive\/v3\/files\?/);
    await page.getByRole('button', { name: 'Retry' }).click();
    await again;
    hold = false;
    await Promise.all(waiting.splice(0).map((r) => r.fallback().catch(() => {})));
    await expect(page.locator('#livepill')).toContainText('live');
    await expect(page.locator('#boot')).toHaveCount(0);
    await expect(page.locator('#nav button[data-go]')).toHaveCount(16);   // Rota under People; Socialisation added under Compliance; Yearly print beside Items; Decide in Main
  });

  test('a failed Drive read shows the message @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 403/);
    guard.world.failFor = 'alt=media';
    guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal' };
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#boot')).toHaveCount(0);
    await expect(page.locator('#main')).toContainText('The records could not be read');
    await expect(page.locator('#main')).toContainText('Google refused access');
    await expect(page.locator('#main')).not.toContainText('Getting things ready');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('the sample CSVs are parsed into the right things on the Dogs page', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await tabClick(page, '#nav button[data-go="dogs"]');
    const main = page.locator('#main');
    await expect(main).toContainText('Test Dog One');
    await expect(main).toContainText('Test Dog Two');
    await expect(main).toContainText('Test Pup One');
    await expect(main).toContainText('3 of 3');
  });

  test('joined tables work: cabins show their dogs, litters show dam and sire, weighings are counted @regression', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await tabClick(page, '#nav button[data-go="round"]');
    await expect(page.locator('#main')).toContainText('Test Cabin A');
    await expect(page.locator('#main')).toContainText('Test Dog One');
    await tabClick(page, '#nav button[data-go="litters"]');
    await expect(page.locator('#main')).toContainText('Test Dog One'); // dam
    await expect(page.locator('#main')).toContainText('Test Dog Two'); // sire
  });

  test('the Outstanding page reads BLD-WORK.csv', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await tabClick(page, '#nav button[data-go="work"]');
    await expect(page.locator('#main')).toContainText('Sample item waiting on the owner');
    await expect(page.locator('#main')).toContainText('Sample item waiting on Claude');
    await expect(page.locator('#main')).not.toContainText('Sample finished item');   // 17 Nov 2026: the Done list is cleared from view
    await expect(page.locator('[data-work-sum]')).toContainText('done 1');
  });

  test('tables missing from the folder are reported, not hidden', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('#main')).toContainText(/\d+ files? not in the folder/);   // plain plural, never "file(s)" (audit 17 Nov 2026)
  });
});

test.describe('CD Hub: navigation', () => {
  for (const id of SECTIONS) {
    test(`section button "${id}" opens that section`, async ({ page }) => {
      await page.goto('cdhub/');
      await signIn(page);
      await openView(page, id);
      await expect(page.locator('#main')).not.toBeEmpty();
      await expect(page.locator('#main')).not.toContainText('Sign in to see the tables');
    });
  }

  test('menu option A (14 Nov 2026): Main, then the starting sections Compliance, Records, People, then More with the rest in colour order; Refresh and Sign out sit in the top bar', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    const bar = page.locator('#nav > button.ht[data-section]');
    await expect(bar.locator('.htl')).toHaveText(['Main', 'Compliance', 'Records', 'People']);
    expect(await bar.evaluateAll((b) => b.map((x) => [x.dataset.go, x.dataset.slot]))).toEqual([['map', '1'], ['compliance', '2'], ['dogs', '4'], ['staff', '5']]);
    const more = page.locator('#nav .house-more > [data-slot]');
    expect(await more.evaluateAll((b) => b.map((x) => x.dataset.slot))).toEqual(await more.evaluateAll((b) => b.map((x) => x.dataset.slot).sort()));   // colour order
    const lit = await page.evaluate(() => HubNav.VIEWS.litters.label);   // the species group word
    await expect(page.locator('#nav .house-more > [data-slot] .htl')).toHaveText(['Today', 'Do', 'Decide', 'Socialisation', 'Items', 'Yearly print', lit, 'Areas', 'The round', 'SOPs', 'Temps', 'Rota', 'Enquiries']);
    await expect(page.locator('#nav .house-more a[href="./history.html"]')).toHaveText('Temps');
    await expect(page.locator('#nav button[data-reload], #nav button[data-signout]')).toHaveCount(0);
    await expect(page.locator('header button[data-reload]')).toHaveCount(1);
    await expect(page.locator('#devicePanel button[data-signout]')).toHaveCount(1);
  });

  test('Assocs and Table map are off the bar and More (13 Nov) but still open by link', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('#nav [data-go="buyers"], #nav [data-go="shape"]')).toHaveCount(0);
    await expect(page.locator('#nav .house-more button[data-go="sops"] .htl')).toHaveText('SOPs');
    await openView(page, 'shape');
    await expect(page.locator('#main')).not.toBeEmpty();
    await openView(page, 'buyers');
    await expect(page.locator('#main h2')).toHaveText('Assocs');
  });

  test('chips at the top of a section reach each of its views in one tap; no "Next:" buttons at the foot @regression', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await tabClick(page, '#nav button[data-go="dogs"]');
    const chips = page.locator('#chips');
    await expect(chips).toBeVisible();
    await expect(chips.locator('.hchip .hcl')).toHaveText(['Dogs', await page.evaluate(() => HubNav.VIEWS.litters.label), 'Areas', 'The round', 'SOPs', 'Temps']);
    await expect(chips.locator('[data-go="dogs"]')).toHaveAttribute('aria-current', 'page');
    await expect(chips.locator('[data-go="dogs"] .cnt')).toHaveText(/^\d+$/);
    await chips.locator('[data-go="areas"]').click();
    await expect(page.locator('#main h2').first()).toHaveText('Areas');
    await expect(chips.locator('[data-go="areas"]')).toHaveAttribute('aria-current', 'page');
    await expect(chips.locator('[data-go="dogs"]')).not.toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#next')).toHaveCount(0);
    await expect(page.getByText(/^Next: /)).toHaveCount(0);
    // Temps is its own page: its chip is a link there
    await expect(chips.locator('a.hchip', { hasText: 'Temps' })).toHaveAttribute('href', './history.html');
  });

  test('the view a section opens on is an owner setting row per role or person, not code', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    const r = await page.evaluate(() => {
      const row = (k, v) => ({ rule_key: k, value: String(v), effective_from: '2026-11-01' });
      const has = () => true;
      return {
        none: HubNav.layout({ rows: [], role: 'OWNER', has }).first.ops,
        role: HubNav.layout({ rows: [row('nav.first.OWNER.ops', 3)], role: 'OWNER', has }).first.ops,
        person: HubNav.layout({ rows: [row('nav.first.OWNER.ops', 3), row('nav.first.person.p1.ops', 2)], role: 'OWNER', person: 'p1', has }).first.ops,
        tab: HubNav.html({ layout: HubNav.layout({ rows: [row('nav.first.OWNER.ops', 3)], role: 'OWNER', has }), has }).includes('data-go="areas"')
      };
    });
    expect(r).toEqual({ none: undefined, role: 'areas', person: 'litters', tab: true });
  });

  test('Reread reads the folder again', async ({ page, guard }) => {
    await page.goto('cdhub/');
    await signIn(page);
    const before = guard.world.calls.filter((c) => c.path === '/files' && c.query.includes(IDS.bld)).length;
    await page.locator('header button[data-reload]').click();
    await expect(page.locator('#livepill')).toContainText('live');
    await expect.poll(() => guard.world.calls.filter((c) => c.path === '/files' && c.query.includes(IDS.bld)).length).toBe(before + 1);
  });

  test('Sign out forgets everything and shows the sign-in card again', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await openDevice(page);
    await page.locator('#devicePanel button[data-signout]').click();
    await expect(page.locator('#main')).toContainText('Sign in to see the tables');
    await expect(page.locator('#livepill')).toHaveText('signed out');
    await expect(page.locator('#main')).not.toContainText('Test Dog One');
    expect(await page.evaluate(() => window.__GIS_CALLS.revoke)).toBe(1);
  });

  test('saving is off: The round loads without a saving-off notice', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await tabClick(page, '#nav button[data-go="round"]');
    await expect(page.locator('#rstat')).toHaveText('');
    await expect(page.locator('#main')).not.toContainText('Saving off');
  });
});

test.describe('CD Hub: things that go wrong', () => {
  test('two files with the same title: refuses to guess which is current', async ({ page, guard }) => {
    const w = buildWorld({ bld: { duplicate: ['BLD-subject.csv'] } });
    guard.world.files = w.files; guard.world.drives = w.drives;
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#main')).toContainText('More than one file shares a title');
    await expect(page.locator('#main')).toContainText('BLD-subject.csv');
    await expect(page.locator('#livepill')).toHaveText('duplicate file titles');
  });

  test('Drive refuses the folder (403): shows an error card, not a blank page', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 403/);
    guard.world.failWith = { status: 403, reason: 'forbidden', message: 'Sample refusal' };
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#main')).toContainText('The folder could not be read');
    await expect(page.locator('#main')).toContainText('Google refused access');
    const named = await page.evaluate(() => {
      const folder = (window.DASH_CONFIG.cdhub && window.DASH_CONFIG.cdhub.folderName) || '';
      return folder && document.getElementById('main').innerText.indexOf(folder) !== -1;
    });
    expect(named).toBe(false);
    await expect(page.locator('#livepill')).toHaveText('read failed');
  });

  test('folder not found (404) says the folder cannot be seen by this account', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/status of 404/);
    guard.world.failWith = { status: 404, reason: 'notFound', message: 'Not found' };
    await page.goto('cdhub/');
    await page.locator('#signinbtn').click();
    await expect(page.locator('#main')).toContainText('Folder not found, or this account cannot see it');
  });

  test.describe('Drive permission not granted', () => {
    test.use({ gisMode: 'denied-scope' });
    test('explains the tables cannot be read', async ({ page }) => {
      await page.goto('cdhub/');
      await page.locator('#signinbtn').click();
      await expect(page.locator('#main')).toContainText('Read access was not granted');
      await expect(page.locator('#main')).not.toContainText(/Drive/i);
    });
  });
  test.describe('Sign-in window closed', () => {
    test.use({ gisMode: 'popup-closed' });
    test('explains the window was closed', async ({ page }) => {
      await page.goto('cdhub/');
      await page.locator('#signinbtn').click();
      await expect(page.locator('#main')).toContainText('The sign-in window was closed before it finished');
    });
  });
  test.describe('Sign-in window blocked', () => {
    test.use({ gisMode: 'popup-blocked' });
    test('tells the person to allow pop-ups', async ({ page }) => {
      await page.goto('cdhub/');
      await page.locator('#signinbtn').click();
      await expect(page.locator('#main')).toContainText('Allow pop-ups');
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// House look (Master design rules, LINKS-COMFORT-BRIEF v3, 28 Oct 2026) and the Bloodline screens, by computed style.
// Invented data only: the sample BLD tables, plus rows added inside a test (invented names, no real dogs or buyers).
// ---------------------------------------------------------------------------------------------------------------
const LOOK_TABS = ['map', 'work', 'shape', 'today', 'round', 'dogs', 'areas', 'litters', 'buyers', 'sops'];
const iso = londonDay;
const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
// Writes the three Moxiclear columns on the invented subject table. Addresses stay example.test.
const setRx = (world, byId) => {
  const f = world.files.find((x) => x.name === 'BLD-subject.csv');
  const lines = f.content.replace(/\r/g, '').replace(/\n$/, '').split('\n');
  const head = lines[0].split(',');
  const ix = { date: head.indexOf('rx_moxi_date'), exp: head.indexOf('rx_moxi_expiry'), url: head.indexOf('rx_moxi_file_url') };
  const rows = lines.slice(1).filter(Boolean).map((line) => {
    const c = line.split(',');
    while (c.length < head.length) c.push('');
    const rx = byId[c[0]];
    if (rx) { c[ix.date] = rx.date || ''; c[ix.exp] = rx.exp || ''; c[ix.url] = rx.url || ''; }
    return c.join(',');
  });
  f.content = [lines[0], ...rows].join('\n') + '\n';
  f.size = String(f.content.length);
};
const MATINGS = () => 'id,dam_subject_id,sire_subject_id,mated_on,mating_no,method,is_first_of_season,due_from_this_mating,litter_id,produced_litter,notes\n'
  + `mat-x1,sub-test-dog-1,sub-test-dog-2,${iso(-66)},1,natural,yes,,,,invented\nmat-x2,sub-test-pup-1,sub-test-dog-2,${iso(-58)},1,natural,yes,,,,invented\n`;
// Gestation timings are dated rows now (12 Nov 2026: no hard-coded limits). Pretend values, pretend source.
const GEST = (world) => setFile(world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n'
  + ['gestation.due_days,63', 'gestation.window_from_days,57', 'gestation.window_to_days,72', 'gestation.alert_from_day,50', 'nav.view.litters,1', 'nav.view.buyers,1', 'nav.view.shape,1', 'nav.view.vet,1', 'nav.view.enquiries,1']   // the views a new kennel starts with off; this kennel has them on
    .map((kv, i) => `g${i},t,${kv},2010-01-01,Pretend source,,,`).join('\n') + '\n');
const openTab = (page, id) => openView(page, id);
// Walks every visible element and returns plain-English problems, one list per rule.
function cdAudit() {
  const rgb = (s) => { let m = /^rgba?\(([^)]+)\)/.exec(s); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; }
    m = /^color\(srgb ([^)]+)\)/.exec(s); if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] === undefined ? 1 : p[3]]; } return null; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => { for (let a = el; a; a = a.parentElement) { const c = rgb(getComputedStyle(a).backgroundColor); if (c && c[3] > 0.5) return c; } return rgb(getComputedStyle(document.body).backgroundColor); };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '') + ' "' + (el.textContent || '').trim().slice(0, 24) + '"';
  const seen = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); if (r.width <= 1 || r.height <= 1 || s.visibility !== 'visible' || s.display === 'none') return false; for (let a = el; a && a !== document.body; a = a.parentElement) { const ar = a.getBoundingClientRect(); if (ar.width <= 1 || ar.height <= 1) return false; } return true; };
  const ROUND = '.dot, .mk, .whor, .sexdot, .ic, .sw, .nose, .gicon';
  const out = { small: [], weight: [], upper: [], colour: [], radius: [], line: [], text: [], ring: [] };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || /^(SCRIPT|STYLE|OPTION)$/.test(el.tagName) || el.closest('#dashSearch') || !seen(el)) continue;
    const s = getComputedStyle(el), own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) {
      if (parseFloat(s.fontSize) < 13) out.small.push(name(el) + ' ' + s.fontSize);
      if (!['400', '600'].includes(s.fontWeight)) out.weight.push(name(el) + ' ' + s.fontWeight);
      if (s.textTransform === 'uppercase') out.upper.push(name(el));
      const c = rgb(s.color); if (c && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 40) out.colour.push(name(el) + ' ' + s.color);
      if (!el.disabled && !el.closest('[disabled]')) { const r = ratio(c, bgOf(el)); if (r < 4.5) out.text.push(name(el) + ' ' + r.toFixed(2)); }
    }
    const bw = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(s['border' + k + 'Width']) || 0);
    if (Math.max(...bw) > 1) out.line.push(name(el) + ' ' + bw.join('/'));
    const rad = s.borderTopLeftRadius;
    const okRad = rad === '0px' || rad === '12px' || (rad === '50%' && el.matches(ROUND)) || (rad === '2px' && el.matches('nav#nav .bar')) || (rad === '50%' && el.matches('nav#nav .hic'));   // the bottom tabs (Lisa's picks, 2 Nov): a rounded line, a round count ring, the icon's round place
    if (!okRad) out.radius.push(name(el) + ' ' + rad);
    // Rings on things you press or read as a pill: 3:1 against what they sit on.
    if (el.matches('#main button:not([disabled]), #main select, .btn, .pill, .dpill, .cnt, .achip, .sfb') && bw[0] === 1 && s.borderTopStyle !== 'none') {
      const r = ratio(rgb(s.borderTopColor), bgOf(el.parentElement)); if (r < 3) out.ring.push(name(el) + ' ' + r.toFixed(2));
    }
  }
  return out;
}

test.describe('CD Hub house look', () => {
  for (const look of ['warm', 'cool']) for (const scheme of ['light', 'dark']) {
    test(`${look} ${scheme}: every tab: nothing under 13px, weights 400/600, one 12px radius, 1px lines, no uppercase, no coloured words, text 4.5:1, rings 3:1`, async ({ page, guard }) => {
      test.setTimeout(90_000);
      setFile(guard.world, 'BLD-mating.csv', MATINGS()); GEST(guard.world);   // late and soon date pills on screen too
      await page.addInitScript((bg) => localStorage.setItem('dash-look', JSON.stringify({ bg })), look);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('cdhub/');
      await signIn(page);
      await expect(page.locator('html')).toHaveClass(look === 'cool' ? /look-cool/ : /^(?!.*look-cool)/);
      for (const tab of LOOK_TABS) {
        await openTab(page, tab);
        if (tab === 'dogs') await page.locator('[data-fpanel="fp-dogs"]').click(); // the open Filter panel is checked too
        await page.mouse.move(0, 0);   // opening More leaves the pointer on the page; the check is the resting look
        const a = await page.evaluate(cdAudit);
        for (const k of Object.keys(a)) expect(a[k], `${look} ${scheme} #/${tab}: ${k}`).toEqual([]);
      }
    });
  }

  // A row that opens wears the pale grey hover fill ; the controls on it keep their 1px line at 3:1 or more
  // against that fill, in every look (warm dark mixes less muted into --hov for this, tokens.css --house-hov-mix).
  for (const look of ['warm', 'cool']) for (const scheme of ['light', 'dark']) {
    test(`${look} ${scheme}: on a hovered row the control rings stay 3:1 against the hover fill`, async ({ page, guard }) => {
      await page.addInitScript((bg) => localStorage.setItem('dash-look', JSON.stringify({ bg })), look);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('cdhub/');
      await signIn(page);
      await openTab(page, 'shape');
      const row = page.locator('#main [data-open-row]:has(.house-open), #main .mrow.go:has(button)').first();
      await expect(row).toBeVisible();
      await row.scrollIntoViewIfNeeded();
      const b = await row.boundingBox();
      await page.mouse.move(b.x + 4, b.y + b.height / 2);   // on the row, off its buttons
      const r = await row.evaluate((e) => {
        const rgb = (s) => { let m = /^rgba?\(([^)]+)\)/.exec(s); if (m) return m[1].split(/[ ,/]+/).filter(Boolean).map(Number).slice(0, 3);
          m = /^color\(srgb ([^)]+)\)/.exec(s); return m ? m[1].split(/[ /]+/).filter(Boolean).slice(0, 3).map((x) => x * 255) : null; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const pr = document.createElement('span'); pr.style.background = 'var(--hov)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor; pr.remove();
        const bg = getComputedStyle(e).backgroundColor;
        const rings = [...e.querySelectorAll('button, a.btn')].filter((c) => c.getBoundingClientRect().width > 0).map((c) => ratio(rgb(getComputedStyle(c).borderTopColor), rgb(bg)));
        return { hovered: bg === hov, rings };
      });
      expect(r.hovered, 'the row wears the pale grey hover fill').toBe(true);
      expect(r.rings.length).toBeGreaterThan(0);
      for (const x of r.rings) expect(x, `${look} ${scheme}: control ring on the hovered row`).toBeGreaterThanOrEqual(3);
    });
  }

  test('reads Studio\'s saved look (dash-look) and never writes it; Cool clear turns the page and the frame cool, never black', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    const frame = () => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('header')).backgroundColor, getComputedStyle(document.querySelector('#nav')).backgroundColor]);
    const warm = await frame();
    await expect(page.locator('header')).toHaveCSS('background-color', 'rgb(58, 54, 50)');   // warm #3A3632
    await page.evaluate(() => localStorage.setItem('dash-look', JSON.stringify({ bg: 'cool' })));
    await page.reload();
    await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/look-cool/);
    const cool = await frame();
    const blue = (s) => { const v = s.match(/[\d.]+/g).map(Number); return v[2] - v[0]; };
    for (const c of warm) expect(blue(c), 'warm ' + c).toBeLessThan(0);
    for (const c of cool) expect(blue(c), 'cool ' + c).toBeGreaterThan(0);
    await expect(page.locator('header')).toHaveCSS('background-color', 'rgb(51, 71, 91)');   // slate #33475B
    expect(await page.evaluate(() => localStorage.getItem('dash-look'))).toBe(JSON.stringify({ bg: 'cool' }));   // untouched
    await page.evaluate(() => localStorage.setItem('dash-look', JSON.stringify({ mode: 'dark' })));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('controls: every one rests on the same clear 1px line (never ink, 3:1), 12px corners, 14px/600, 36px tall; hover = the pale grey fill and the thin grey line, nothing moves', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('cdhub/');
    await signIn(page);
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    const lines = new Set();
    for (const tab of ['map', 'today', 'round', 'dogs', 'litters', 'areas']) {
      await openTab(page, tab);
      await expect(page.locator('#cdWait')).toHaveCount(0);
      const ctls = page.locator('#main button:visible:not(.tile):not(.phbtn), #main select:visible');
      const n = await ctls.count();
      expect(n, tab).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const el = ctls.nth(i);
        const st = await el.evaluate((e) => { const s = getComputedStyle(e); return { w: s.borderTopWidth, c: s.borderTopColor, r: s.borderTopLeftRadius, fs: s.fontSize, fw: s.fontWeight, h: e.getBoundingClientRect().height, bg: s.backgroundColor, sel: e.getAttribute('aria-pressed') === 'true' }; });
        expect(st.w).toBe('1px'); expect(st.r).toBe('12px'); expect(st.c).not.toBe(ink); expect(st.h).toBeGreaterThanOrEqual(36);
        // A select is a typing box: 16px on every page so a phone never zooms in on it (3 Nov 2026); every other control is 14px.
        expect(st.fs).toBe((await el.evaluate((e) => e.tagName)) === 'SELECT' ? '16px' : '14px'); expect(st.fw).toBe('600');
        lines.add(st.c);
        if (st.sel) continue;
        const where = () => el.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + scrollX, r.y + scrollY, r.width, r.height]; });   // page position, so a scroll is not a move
        let before = await where();
        if (before[2] === 0 && before[3] === 0) {
          await expect.poll(where, { timeout: 3000 }).not.toEqual([0, 0, 0, 0]);
          before = await where();
        }
        await el.hover();
        const hv = await el.evaluate((e) => { const s = getComputedStyle(e), pr = document.createElement('span'); pr.style.background = 'var(--hov)'; pr.style.color = 'var(--hov-line)'; e.parentElement.appendChild(pr); const hov = getComputedStyle(pr).backgroundColor, line = getComputedStyle(pr).color; pr.remove();
          return { os: s.outlineStyle, ow: s.outlineWidth, oc: s.outlineColor, bw: s.borderTopWidth, bg: s.backgroundColor, hov, line }; });
        // hover shows a thin outline. Every control,
        // the fold chevron too, hovers with the pale grey fill and a 1px quiet grey line inside.
        expect({ os: hv.os, ow: hv.ow, oc: hv.oc, bw: hv.bw }, `${tab} control ${i}`).toEqual({ os: 'solid', ow: '1px', oc: hv.line, bw: '1px' });
        expect(hv.bg, `${tab} control ${i}: the pale grey fill on hover`).toBe(hv.hov);
        expect(await where(), `${tab} control ${i}: nothing moves`).toEqual(before);
        await page.mouse.move(0, 0);
      }
    }
    expect([...lines], 'one control line').toHaveLength(1);
    const ratio = await page.evaluate((c) => { const v = c.match(/\d+/g).map(Number), b = getComputedStyle(document.querySelector('.card') || document.body).backgroundColor.match(/\d+/g).map(Number);
      const L = (x) => { const f = (n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }; return 0.2126 * f(x[0]) + 0.7152 * f(x[1]) + 0.0722 * f(x[2]); };
      const a = L(v), d = L(b); return (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05); }, [...lines][0]);
    expect(ratio, 'control line against the card').toBeGreaterThanOrEqual(3);
  });

  test('read-only pills, counts and checklist marks never hover; bottom tabs have no ring, only the colour bar widens, nothing moves', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    // Main's three numbers open what they count (2 Nov), so they are links and do hover; see hub-main-others.spec.js.
    await expect(page.locator('[data-hub-main] a.hm-n')).toHaveCount(3);
    // Needs you in full now sits on Do and the data checks on Tables (Hub Mains, 2 Nov 2026).
    for (const [tab, sel] of [['work', '#needsCard h3 .cnt'], ['shape', '#checksCard .mk'], ['map', '#nav .ht .n']]) {
      await openTab(page, tab);
      const el = page.locator(sel).first();
      await el.hover();
      expect(await el.evaluate((e) => getComputedStyle(e).outlineStyle), sel).toBe('none');
    }
    const tab = page.locator('#nav button[data-go="dogs"]');
    const before = await tab.boundingBox();
    await tab.hover();
    await expect.poll(() => tab.locator('.bar').evaluate((e) => e.getBoundingClientRect().width)).toBe(40);
    expect(await tab.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('none');
    expect(await tab.boundingBox()).toEqual(before);
    await page.mouse.move(0, 0);
    await expect.poll(() => page.locator('#nav button[data-go="map"] .bar').evaluate((e) => e.getBoundingClientRect().width)).toBe(40);   // selected
  });

  test('count pills are one fixed box: 30 x 24px for 1 and 2 digits (a 14px number), even with a wider font; 3 digits grow', async ({ page, guard }) => {
    const rows = ['id,area,item,status,owner,blocked_on,evidence,note'];
    for (let i = 1; i <= 12; i++) rows.push(`W1${i},sample,Invented ask ${i},BLOCKED,Owner,,,`);
    setFile(guard.world, 'BLD-WORK.csv', rows.join('\n') + '\n');
    await page.goto('cdhub/');
    await signIn(page);
    // 3 Dec 2026: "Tables read needs a look" (files not in the folder) joins Main once the later reads land: 16 before, 17 after
    // (the unset-rules row left Needs you, Dec 2026). The overdue programme line makes that 18.
    // Measuring straight after sign-in raced it (2 of 3 runs failed on main), so wait for the later reads.
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    // the programme line comes with soc-plan.js, fetched 2 s after the page load when a litter is current (16 Dec 2026)
    await page.waitForFunction(() => [...document.querySelectorAll('.cnt')].some((e) => e.textContent === '18'));
    const measure = () => page.evaluate(() => [...document.querySelectorAll('.cnt')].filter((e) => e.getBoundingClientRect().width > 1).map((e) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [e.textContent, r.width, r.height, s.borderTopLeftRadius, s.whiteSpace, s.fontVariantNumeric]; }));
    for (const wide of [false, true]) {
      if (wide) await page.addStyleTag({ content: '.cnt{font-family:Verdana,"DejaVu Sans",sans-serif!important;letter-spacing:.12em!important}' });
      const sizes = await measure();
      expect(sizes.map((x) => x[0]), 'one- and two-digit counts on Main').toEqual(expect.arrayContaining(['18']));   // 17 after the later reads, plus the overdue programme line
      // The tab counts are the corner ring (tab picks, 2 Nov) holding a 14px number (pick A): 24 x 24 whatever the font, the two digits on one line.
      const tc = await page.locator('#nav button[data-section="main"] .n').evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [e.textContent, r.width, r.height, s.borderTopLeftRadius, s.whiteSpace, s.fontSize]; });
      expect(tc[0], 'the Main tab count holds Do (12) and Decide').toMatch(/^\d{2}$/);   // menu option A: Do sits inside Main
      expect(tc.slice(1), 'the Main tab count' + (wide ? ' (wider font)' : '')).toEqual([24, 24, '12px', 'nowrap', '14px']);
      for (const x of sizes) expect(x.slice(1), `count ${x[0]}${wide ? ' (wider font)' : ''}`).toEqual([30, 24, '12px', 'nowrap', 'tabular-nums']);
    }
    const big = await page.evaluate(() => { const h = document.createElement('div'); h.innerHTML = cntPill(123); document.querySelector('#main').appendChild(h); const r = h.firstChild.getBoundingClientRect(); return [r.width, r.height]; });
    expect(big[0]).toBeGreaterThan(30); expect(big[1]).toBe(24);
  });

  test('no solid colour fills: counts, pills, date pills, checklist marks, summary numbers, tabs and chosen chips are rings or light tints', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-mating.csv', MATINGS()); GEST(guard.world);
    await page.goto('cdhub/');
    await signIn(page);
    const fills = () => page.evaluate(() => [...document.querySelectorAll('.cnt, .pill, .dpill, .mk, .sum .big, .st, .sfb, .achip, .whor, .ic, nav#nav button, .btn, .tile, .mcard, .card, .live')].filter((e) => e.getBoundingClientRect().width > 1).map((e) => {
      const v = getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number), a = v[3] === undefined ? 1 : v[3];
      return { el: e.className + ' ' + e.textContent.trim().slice(0, 20), a, light: (v[0] + v[1] + v[2]) / 3, spread: Math.max(v[0], v[1], v[2]) - Math.min(v[0], v[1], v[2]) };
    }).filter((x) => x.a > 0.1 && (x.light < 200 || x.spread > 40)));
    expect(await fills()).toEqual([]);
    for (const tab of ['dogs', 'today', 'round', 'work']) { await openTab(page, tab); expect(await fills(), tab).toEqual([]); }
  });

  test('a phone (390px): no sideways scroll on any tab, every control 44px tall, the one 56px top bar (Look holds Sign out), tab counts in the top-right corner', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('cdhub/');
    await signIn(page);
    for (const tab of LOOK_TABS) {
      await openTab(page, tab);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, '#/' + tab).toBeLessThanOrEqual(0);
      const short = await page.evaluate(() => [...document.querySelectorAll('#main button, #main select, #chips .hchip, header .btn, #nav button')].filter((e) => e.getBoundingClientRect().width > 1 && e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim()));
      expect(short, '#/' + tab).toEqual([]);
    }
    // The top bar (the owner's pick A): one 56px row with Home, Search, Refresh and Look; Sign out and the read time sit inside Look.
    expect(Math.round((await page.locator('header').boundingBox()).height)).toBe(56);
    await expect(page.locator('#backHome')).toBeVisible();
    await expect(page.locator('#backHome')).toHaveAttribute('href', '../');
    await expect(page.locator('#nav button[data-reload]')).toBeHidden();
    await expect(page.locator('header button[data-reload]')).toHaveAttribute('aria-label', 'Refresh');
    await expect(page.locator('header button[data-reload]')).toBeVisible();
    await expect(page.locator('header button[data-signout]')).toBeHidden();
    await openDevice(page);
    await page.locator('#houseLookBtn').click();
    await expect(page.locator('#houseLook')).toBeVisible();
    await expect(page.locator('#houseLook [data-house-mread]')).toHaveText(/^Read \d{1,2}:\d\d [AP]M$/);
    await expect(page.locator('#devicePanel').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#houseLook')).toBeHidden();
    await expect(page.locator('header .srchbtn')).toBeVisible();
    await page.locator('header .srchbtn').click();
    await expect(page.locator('#dashSearch')).toBeVisible();
    expect(await page.locator('#nav .ht .n').first().evaluate((e) => getComputedStyle(e).position)).toBe('absolute');   // the owner's tab picks: the count sits in the tab's top-right corner
  });
});

test.describe('CD Hub Bloodline screens (built from what the page already reads)', () => {
  test('Main: Next, Needs you (5) and Temps · Unplaced · Bitches; the old Live cards sit on Do, Today and Tables', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('#summary')).toHaveCount(0);   // the On track / Needs you / Overdue trio became the 3 numbers
    await expect(page.locator('[data-hm="next"] .hm-what')).toHaveText('Tables read needs a look');
    await expect(page.locator('[data-hm="needs"] .hm-row')).toHaveCount(5);
    await expect(page.locator('[data-hm="needs"] .hm-head .cnt')).toHaveText('7');   // socialisation overdue joins the list; unset breeding rules are no longer a row (Dec 2026)
    await expect(page.locator('[data-hm="nums"] .hm-n[data-k="Temps"] .hm-v')).toHaveText('0 of 2');
    await expect(page.locator('#nav button[data-section="main"] .n')).toHaveText('7');   // Main holds Decide plus the overdue programme line; Do's waiting item is already in that count (audit 17 Nov 2026)
    // Each row carries its action: a failed data check opens Compliance; the waiting item now sits on Do (Outstanding).
    await page.locator('[data-hm="needs"] .hm-row', { hasText: 'Room limits' }).locator('a[data-hm-act]').click();
    await expect(page.locator('#nav button[data-go="compliance"]')).toHaveAttribute('aria-current', 'page');
    await openTab(page, 'work');
    await expect(page.locator('#needsCard .mrow')).toHaveCount(7);
    await expect(page.locator('#needsCard')).toContainText('Sample item waiting on the owner');
    // Rose = late only (the owner's sweep, 3 Nov 2026): the count is rose exactly when one of its rows is late.
    const anyLate = (await page.locator('#needsCard .mrow .ic.late').count()) > 0;
    if (anyLate) await expect(page.locator('#needsCard h3 .cnt')).toHaveClass(/need/); else await expect(page.locator('#needsCard h3 .cnt')).not.toHaveClass(/need/);
    await openTab(page, 'today');
    await expect(page.locator('#onSiteCard .big')).toHaveText('3');
    await expect(page.locator('#tempsCard')).toContainText('0 of 2');
    await expect(page.locator('#tempsCard')).toContainText('No reading today');
    await openTab(page, 'shape');
    await expect(page.locator('#checksCard h3 .cnt')).toHaveText('5');   // the unset-rules meta-check is gone (Dec 2026)
    await expect(page.locator('#checksCard .mk.bad')).toHaveCount(5);
    // Failed checks are broken: the black badge, never rose, read out as "5 failed" (3 Nov 2026).
    await expect(page.locator('#checksCard h3 .cnt')).toHaveClass(/\bbroken\b/);
    await expect(page.locator('#checksCard h3 .cnt')).not.toHaveClass(/\bneed\b/);
    await expect(page.locator('#checksCard h3')).toContainText('5 failed');
  });

  test('Needs you: late first, then soon; Next is the most urgent and opens Today; Do keeps the date pills; Litters shows both', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-mating.csv', MATINGS()); GEST(guard.world);
    await page.goto('cdhub/');
    await signIn(page);
    const main = page.locator('[data-hm="needs"] .hm-row');
    await expect(main.nth(0)).toContainText('Test Dog One in whelp');
    await expect(main.nth(0)).toHaveAttribute('data-kind', 'late');
    await expect(page.locator('[data-hm="next"] .hm-what')).toHaveText('Test Dog One in whelp');
    await openTab(page, 'work');
    const rows = page.locator('#needsCard .mrow');
    await expect(rows.nth(0)).toContainText('Test Dog One in whelp');
    await expect(rows.nth(0).locator('.dpill')).toHaveClass(/late/);
    await expect(rows.nth(1)).toContainText('Test Pup One in whelp');
    await expect(rows.nth(1).locator('.dpill')).toHaveClass(/soon/);
    await expect(rows.nth(2).locator('.dpill')).toHaveCount(0);   // undated rows carry no date pill
    const due = iso(-66 + 63).split('-');
    await expect(rows.nth(0).locator('.dpill')).toContainText(`${+due[2]} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+due[1] - 1]} ${due[0]}`);
    const ring = (sel) => page.locator(sel).first().evaluate((e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.borderTopColor, s.backgroundColor]; });
    const late = await ring('#needsCard .dpill.late'), soon = await ring('#needsCard .dpill.soon');
    expect(late[0]).toBe('1px'); expect(late[1]).toBe(await page.evaluate(() => getComputedStyle(document.querySelector('.cnt.need')).borderTopColor));
    expect(soon[1]).not.toBe(late[1]);
    // a date that is neither late nor soon still wears a plain 1px ring, no fill
    const plain = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = dpill('2026-01-01', ''); document.querySelector('#main').appendChild(d); const s = getComputedStyle(d.firstChild); return [s.borderTopWidth, s.borderTopStyle, s.backgroundColor]; });
    expect(plain).toEqual(['1px', 'solid', 'rgba(0, 0, 0, 0)']);
    await openTab(page, 'litters');
    await expect(page.locator('#littersCard h3 .cnt')).toHaveText('3');   // 2 in whelp + the fixture litter with a puppy still on site
    await expect(page.locator('#littersCard .dpill.late')).toHaveCount(1);
    await expect(page.locator('#littersCard .dpill.soon')).toHaveCount(1);
    await openTab(page, 'map');
    await page.locator('[data-hm="next"] a[data-hm-act]').click();
    await expect(page.locator('#nav button[data-go="today"]')).toHaveAttribute('aria-current', 'page');
  });

  test('Main shows 5 and "+N more" opens Do, where Needs you shows 7 and Show all opens the rest', async ({ page, guard }) => {
    const rows = ['id,area,item,status,owner,blocked_on,evidence,note'];
    for (let i = 1; i <= 6; i++) rows.push(`W2${i},sample,Invented waiting ask ${i},BLOCKED,Owner,,,`);
    setFile(guard.world, 'BLD-WORK.csv', rows.join('\n') + '\n');
    await page.goto('cdhub/');
    await signIn(page);
    await expect(page.locator('[data-hm="needs"] .hm-row')).toHaveCount(5);
    await page.waitForFunction(() => typeof BLDSocPlan !== 'undefined');   // the programme line comes with soc-plan.js, 2 s after the page load (16 Dec 2026)
    await page.locator('[data-hm-more]').click();
    await expect(page.locator('#needsCard .mrow:visible')).toHaveCount(7);
    await expect(page.locator('#needsCard .mfoot')).toContainText('Showing 7 of 12');
    await page.locator('#needsCard [data-needall]').click();
    await expect(page.locator('#needsCard .mrow:visible')).toHaveCount(12);
  });

  test('Temperatures today: no saving-off notice, and Temperature history opens history.html @regression', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'today');
    const card = page.locator('#tempsCard');
    await expect(card).not.toContainText('Saving off');
    await expect(page.locator('#todayChecklist')).not.toContainText('Saving off');
    await expect(card).toHaveAttribute('data-open-row', '');
    const foot = card.locator('.mfoot');
    await expect(foot).toHaveCount(1);
    const link = foot.getByRole('link', { name: 'Temperature history' });
    await expect(link).toHaveAttribute('href', /^\.?\/?history\.html$/);
    await expect(link).not.toHaveAttribute('data-skip');
    await expect(foot.getByRole('button', { name: 'The round' })).toHaveClass(/house-open/);
    await expect(foot.getByRole('button', { name: 'The round' })).toHaveAttribute('data-go', 'round');
    expect(await page.locator('[data-skip]').evaluateAll((els) => els.map((e) => e.getAttribute('data-skip')))).toEqual(['main']);
    // The history page reads a spreadsheet CSV export. Answer it here so the click is a real navigation.
    await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export/, (route) =>
      route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date\n' }));
    await link.click();
    await expect(page).toHaveURL(/\/history\.html$/);
    await expect(page.locator('h1')).toHaveText('Temperatures');
    await expect(page.locator('h1')).not.toContainText(/outdoor/i);
  });

  // Report 11 Nov 2026: "+ Thermometer" on the owner's hub (signed in with Google) opens the owner print page at Add
  // thermometer. The staff page never shows it, and only an OWNER code can save on the print page.
  test('Temperatures today has "+ Thermometer", which opens the print page in add mode', async ({ page }) => {
    await page.goto('cdhub/');
    await expect(page.locator('#addThermo')).toHaveCount(0);   // nothing before the owner signs in
    await signIn(page);
    await openTab(page, 'today');
    const add = page.locator('#tempsCard .mfoot').getByRole('link', { name: '+ Thermometer' });
    await expect(add).toHaveAttribute('href', './staff/print/?add=thermometer');
    const box = await add.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(36);
  });

  test('Temperatures today shows the next 6 outdoor days across, with words for cold, rain and wind', async ({ page, guard }) => {
    const head = 'on_date,reading_kind,min_temp,max_temp,rain_value,wind_kmh,phrase,cloud_cover_pct,source';
    const line = (days, kind, min, max, rain, wind, phrase) =>
      `${iso(days)},${kind},${min},${max},${rain},${wind},${phrase},40,invented`;
    setFile(guard.world, 'BLD-outdoor_temp.csv', [
      head,
      line(-3, 'forecast', 1, 2, 0, 10, 'old forecast phrase'),
      line(2, 'forecast', 1, 2, 0, 5, 'stale twin phrase'),
      line(0, 'forecast', 8, 10, 1.2, 23, 'invented long phrase for outside only'),
      line(1, 'forecast', 20, 29, 0, 10, 'hot day phrase'),
      line(2, 'forecast', 12, 18, 15, 41, 'wet windy phrase'),
      line(3, 'forecast', 11, 16, 4, 39, 'light day phrase'),
      line(4, 'forecast', 10, 14, 0, 0, 'dry day phrase'),
      line(5, 'forecast', 9, 12, 9.9, 40, 'edge day phrase'),
      line(6, 'forecast', 10, 13, 10, 39, 'ten mm phrase'),
      line(7, 'forecast', 1, 2, 0, 99, 'eighth day phrase'),
    ].join('\n') + '\n');
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'today');
    const card = page.locator('#tempsCard');
    const strip = card.locator('.wk');
    const cells = strip.locator('.wkday');
    await expect(cells).toHaveCount(6);
    await expect(card.locator('.mrow')).toHaveCount(3);
    await expect(card.locator('.mrow', { hasText: 'Outside' })).toContainText('invented long phrase for outside only');
    await expect(card.locator('.mrow', { hasText: 'AM' })).toBeVisible();
    await expect(card.locator('.mrow', { hasText: 'PM' })).toBeVisible();
    const wd = (days) => new Date(`${iso(days)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' });
    await expect(cells.nth(0)).toContainText(wd(1));
    await expect(cells.nth(0)).toContainText('20–29°');
    await expect(cells.nth(0)).not.toContainText('Hot');
    await expect(cells.nth(0)).not.toContainText('none');
    await expect(cells.nth(0)).not.toContainText('Windy');
    await expect(cells.nth(1)).toContainText('12–18°');
    await expect(cells.nth(1)).not.toContainText('OK');
    // the owner, 8 Nov 2026: the rain amount in mm is removed from the week strip; the drop icon alone says it is wet.
    await expect(cells.nth(1).locator('.wr svg')).toHaveCount(1);
    await expect(cells.nth(1)).not.toContainText('mm');
    await expect(cells.nth(1)).toContainText('Windy');
    await expect(cells.nth(2)).not.toContainText('light');
    await expect(cells.nth(2)).not.toContainText('Windy');
    await expect(cells.nth(3)).not.toContainText('none');
    await expect(cells.nth(3)).not.toContainText('OK');
    await expect(cells.nth(4)).not.toContainText('Cold');
    await expect(cells.nth(4)).not.toContainText('light');
    await expect(cells.nth(4)).toContainText('Windy');
    await expect(cells.nth(5).locator('.wr svg')).toHaveCount(1);
    await expect(cells.nth(5)).not.toContainText('mm');
    await expect(cells.nth(5)).not.toContainText('Windy');
    await expect(strip).not.toContainText('old forecast phrase');
    await expect(strip).not.toContainText('stale twin phrase');
    await expect(strip).not.toContainText('eighth day phrase');
    await expect(strip).not.toContainText('invented long phrase');
    await expect(strip).not.toContainText('invented');
    await expect(strip).not.toContainText('Saving off');
    await expect(strip).not.toContainText('forecast');
    await expect(card).not.toContainText(/\bactual/i);
    await expect(card).not.toContainText('Source');
    const foot = card.locator('.mfoot');
    await expect(foot.getByRole('link', { name: 'Temperature history' })).toHaveAttribute('href', /^\.?\/?history\.html$/);
    await expect(foot.getByRole('button', { name: 'The round' })).toHaveAttribute('data-go', 'round');
    const box = await cells.first().boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(true);
    await expect(strip).toHaveAttribute('tabindex', '0');
    await strip.focus();
    await expect(strip).toBeFocused();
  });

  test('Temperatures today (on Today) shows today\'s outdoor reading; a data check\'s Show (on Tables) opens its list on Today', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-outdoor_temp.csv', `on_date,reading_kind,min_temp,max_temp,phrase,captured_at,source\n${iso(0)},forecast,8,14,invented mild day,${iso(0)}T07:00:00Z,invented\n`);
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'today');
    await expect(page.locator('#tempsCard')).toContainText('8–14 °C');
    await expect(page.locator('#tempsCard')).toContainText('invented mild day');
    await expect(page.locator('#tempsCard')).not.toContainText(/\bactual/i);
    await expect(page.locator('#tempsCard')).not.toContainText('Source');
    await openTab(page, 'shape');
    await page.locator('#checksCard button[data-list="nochip"]').click();
    await expect(page.locator('#nav button[data-go="today"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#tpanel')).toContainText('No microchip recorded');
  });

  test('Outside today does not show the reading kind when the phrase is empty @regression', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-outdoor_temp.csv', `on_date,reading_kind,min_temp,max_temp,phrase,captured_at,source\n${iso(0)},actual,8,14,,${iso(0)}T07:00:00Z,invented\n`);
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'today');
    const outside = page.locator('#tempsCard .mrow', { hasText: 'Outside' });
    await expect(outside).toContainText('8–14 °C');
    await expect(outside).not.toContainText(/\bactual/i);
    await expect(page.locator('#tempsCard')).not.toContainText(/source/i);
    await expect(page.locator('#tempsCard .wk')).toHaveCount(0);
  });

  test('Today checklist: one line per check on the round, a tick or a cross, and how many are done', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'today');
    const card = page.locator('#todayChecklist');
    await expect(card.locator(':scope > .mrow.ckrow:not(.ck-sum)')).toHaveCount(5);   // only show if problem (4 Dec 2026): the 5 not done in full
    await expect(card.locator('[data-ck-ok="2"]')).toHaveText('✓All 2 others OK');   // the done ones fold into one line, with Details
    await expect(card).toContainText('2 of 7 done');   // + No temperature out of band (none open here)
    await expect(card.locator('.mrow', { hasText: 'No temperature out of band' }).locator('.mk')).toHaveText('✓');
    await expect(card.locator('.mrow', { hasText: 'No cabin over its headcount' }).locator('.mk')).toHaveText('✓');
    await expect(card.locator('.mrow', { hasText: 'AM temperature in every cabin' }).locator('.mk')).toHaveText('✗');
    await expect(card.locator('.mrow', { hasText: 'AM temperature' })).toContainText('0 of 2 cabins');
  });

  test('The round names each place "Step N: name" in words', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'round');
    await expect(page.locator('.card[data-area] .step').first()).toHaveText('1.');
    await expect(page.locator('.card[data-area]').first()).toContainText('1. Test Cabin A');
  });

  test('Dogs: one filter row (Search, Filter panel, Sort, removable chips); record cards have a name line, title, 72px thumbnail and who-has-it ring', async ({ page }) => {
    // 2 Dec 2026: the test pup was born 2026-01-20, so from 20 Jan 2027 the real clock makes it an adult. Fixed day, timers run.
    await page.clock.setFixedTime(new Date('2026-06-15T12:00:00Z'));
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'dogs');
    // Age groups come from the owner's adult-age rule (15 Nov 2026: two in the SOP); no rule = no Age filter
    await expect(page.locator('#fa')).toHaveCount(0);
    await page.evaluate(() => { T['BLD-breeding_rule.csv'] = (T['BLD-breeding_rule.csv'] || []).concat([{ id: 'ad', rule_key: 'dog.adult_from_months', value: '12', effective_from: '2010-01-01', source: 'Pretend SOP' }]); });
    await openTab(page, 'round');
    await openTab(page, 'dogs');
    await expect(page.locator('#fp-dogs')).toBeHidden();
    await page.locator('[data-fpanel="fp-dogs"]').click();
    await expect(page.locator('[data-fpanel="fp-dogs"]')).toHaveAttribute('aria-expanded', 'true');
    expect(await page.locator('#fa option').allInnerTexts()).toEqual(['Any', 'Puppy', 'Adult', 'no DOB']);
    await page.locator('#fa').selectOption('p');
    await expect(page.locator('#cnt')).toHaveText('1 of 3');
    await expect(page.locator('#ach-dogs .achip')).toHaveText(/Age: Puppy/);
    await expect(page.locator('[data-fpanel="fp-dogs"] .cnt')).toHaveText('1');
    await page.locator('#ach-dogs .achip').click();
    await expect(page.locator('#cnt')).toHaveText('3 of 3');
    await expect(page.locator('#ach-dogs .achip')).toHaveCount(0);
    await page.locator('.sfb[data-code="ST"]').click();
    await expect(page.locator('#ach-dogs .achip')).toHaveText(/Status: Stud/);
    await page.locator('#ach-dogs .achip').click();
    await expect(page.locator('.sfb[data-code=""]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#dsort').selectOption('young');
    await expect(page.locator('.dc .nm').first()).toHaveText('Test Pup One');
    await page.locator('#dsort').selectOption('name');
    expect(await page.locator('.dc .nm').allInnerTexts()).toEqual(['Test Dog One', 'Test Dog Two', 'Test Pup One']);
    const card = page.locator('.dc').first();
    await expect(card.locator('.nl')).not.toContainText('Bitch');   // sex is the photo icon; no role word on top (12 Nov)
    const ph = await card.locator('.ph').boundingBox();
    expect([ph.width, ph.height]).toEqual([160, 160]);   // tighter card (15 Nov 2026): bigger photo on wide screens, full width on phones
    // Where the dog is: one icon on the place line, beside the room you tap to move it (15 Nov: the corner badge sat over More, dead on a tap)
    await expect(card.locator('.whor')).toHaveCount(1);
    await expect(card.locator('.meta .whor')).toHaveAttribute('aria-label', 'On site, Test Cabin A');
    await expect(card.locator('.meta a[data-room-open]')).toHaveText('Test Cabin A');   // the room name opens the room (1 Dec 2026)
    await expect(card.locator('.meta [data-cabin-move]')).toHaveText('Move');
    const overlap = await card.evaluate((e) => { const w = e.querySelector('.whor').getBoundingClientRect(), m = e.querySelector('.dcs.more > summary').getBoundingClientRect(); return !(w.bottom <= m.top || w.top >= m.bottom || w.right <= m.left || w.left >= m.right); });
    expect(overlap).toBe(false);
    expect(await card.locator('.nm').evaluate((e) => getComputedStyle(e).webkitLineClamp)).toBe('2');
  });

  test('Dogs: the prescription date and its link are read from the subject table and sit under Medicines', async ({ page, guard }) => {
    setRx(guard.world, {
      'sub-test-dog-1': { date: '2026-10-01', exp: '2026-11-06', url: 'https://example.test/rx/sample-one' },
      'sub-test-dog-2': { exp: '', url: 'https://example.test/rx/sample-two' },
      'sub-test-pup-1': { exp: '2026-03-02', url: '' },
    });
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'dogs');
    const card = (name) => page.locator('.dc', { has: page.locator('.nm', { hasText: name }) });
    const uk = (iso) => page.evaluate((d) => ukDate(d), iso);
    const line = (c) => c.locator('details.meds [data-k="med-rxs"] [data-k="med-rx-old"]');
    for (const n of ['Test Dog One', 'Test Dog Two', 'Test Pup One']) {
      await card(n).locator('details.meds > summary').click();
      await expect(line(card(n))).toHaveCount(1);
      await expect(card(n).locator('details.more')).not.toContainText('Rx');
    }
    const one = card('Test Dog One');
    await expect(line(one).locator('b')).toHaveText('Prescription');
    await expect(line(one).locator('.pill')).toHaveText('Expired ' + await uk('2026-11-06'));
    const rx = one.getByRole('link', { name: 'Rx' });
    await expect(rx).toHaveAttribute('href', 'https://example.test/rx/sample-one');
    await expect(rx).toHaveAttribute('target', '_blank');
    await expect(rx).toHaveAttribute('rel', 'noopener');
    const look = await rx.evaluate((e) => {
      const s = getComputedStyle(e);
      return { h: e.getBoundingClientRect().height, fs: s.fontSize, fw: s.fontWeight, r: s.borderTopLeftRadius, bw: s.borderTopWidth };
    });
    expect(look).toEqual({ h: 36, fs: '14px', fw: '600', r: '12px', bw: '1px' });
    const two = card('Test Dog Two');
    await expect(two.getByRole('link', { name: 'Rx' })).toHaveAttribute('href', 'https://example.test/rx/sample-two');
    await expect(line(two).locator('b')).toHaveText('Prescription');
    await expect(line(two).locator('.pill')).toHaveCount(0);
    const pup = card('Test Pup One');
    await expect(line(pup).locator('.pill')).toHaveText('Expired ' + await uk('2026-03-02'));
    await expect(pup.getByRole('link', { name: 'Rx' })).toHaveCount(0);

    const pill = (iso) => page.evaluate((on) => { const e = document.createElement('div'); e.innerHTML = medRxOldHtml({ rxExpiry: on }); return e.querySelector('.pill').textContent; }, iso);
    expect(await pill(await page.evaluate(() => todayLondon()))).toMatch(/^Valid to /);
    expect(await pill('2099-01-02')).toBe('Valid to ' + await uk('2099-01-02'));

    setRx(guard.world, {
      'sub-test-dog-1': { exp: '', url: '' },
      'sub-test-dog-2': { exp: '', url: 'javascript:alert(1)' },
      'sub-test-pup-1': { exp: 'not-a-date', url: 'not a url' },
    });
    await page.locator('header button[data-reload]').click();
    await expect(page.locator('#nav button[data-go="dogs"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.dc a', { hasText: 'Rx' })).toHaveCount(0);
    await expect(page.locator('[data-k="med-rx-old"]')).toHaveCount(0);
    await expect(page.locator('#rows')).not.toContainText('javascript:');
  });

  test('Litters: the same filter row; Sort changes the order', async ({ page, guard }) => {
    setFile(guard.world, 'BLD-litter.csv', 'id,dam_subject_id,sire_subject_id,dob,pairing,status,notes\nlit-a,sub-test-dog-1,sub-test-dog-2,2025-02-01,Alpha pairing,born,invented\nlit-b,sub-test-dog-1,sub-test-dog-2,2026-02-01,Beta pairing,born,invented\n');
    await page.goto('cdhub/');
    await signIn(page);
    await openTab(page, 'litters');
    await expect(page.locator('#lrows tr').first()).toContainText('Beta pairing');
    await page.locator('#lsort').selectOption('old');
    await expect(page.locator('#lrows tr').first()).toContainText('Alpha pairing');
    await page.locator('[data-fpanel="fp-litters"]').click();
    await page.locator('#ly').selectOption('2025');
    await expect(page.locator('#lcnt')).toHaveText('1 of 2');
    await expect(page.locator('#ach-litters .achip')).toHaveText(/Year: 2025/);
  });
});

test.describe('CD Hub: In whelp reads the parsed mating rows (the #111 fix), invented fixture data', () => {
  test('build() keeps the parsed matings; the fixture mating that produced a litter is not a pregnancy', async ({ page }) => {
    // The sample fixture's only mating (mat-test-1) produced lit-test-1, so nobody is in whelp.
    await page.goto('cdhub/');
    await signIn(page);
    const before = await page.evaluate(() => ({ keys: Object.keys(CD.matings[0]), n: inWhelp().length }));
    expect(before.keys).toContain('dam');                 // parsed shape...
    expect(before.keys).not.toContain('dam_subject_id');  // ...not the raw rows
    expect(before.n).toBe(0);
  });

  test('an open mating added to the fixture file is found, from the parsed rows and from raw rows alike', async ({ page, guard }) => {
    const fixture = fs.readFileSync(path.join(FIX, 'bld', 'BLD-mating.csv'), 'utf8').trimEnd();
    setFile(guard.world, 'BLD-mating.csv', fixture + `\nmat-test-2,sub-test-dog-1,sub-test-dog-2,${iso(-40)},1,natural,yes,,,,invented open mating\n`);
    GEST(guard.world);
    await page.goto('cdhub/');
    await signIn(page);
    const r = await page.evaluate(() => {
      const parsed = inWhelp().map((x) => [x.dam, x.day, x.matings]);
      const keep = CD.matings;
      CD.matings = T['BLD-mating.csv'];                 // raw column names are still read
      const raw = inWhelp().map((x) => [x.dam, x.day, x.matings]);
      CD.matings = keep;
      return { parsed, raw };
    });
    expect(r.parsed).toEqual([['sub-test-dog-1', 40, 1]]);
    expect(r.raw).toEqual(r.parsed);
    await openTab(page, 'today');
    await expect(page.locator('#main')).toContainText('In whelp');
    await expect(page.locator('#main')).toContainText('day 40');
  });

  test("a mating's own due date wins over first mating + due days (SOP Mating Plan)", async ({ page, guard }) => {
    const fixture = fs.readFileSync(path.join(FIX, 'bld', 'BLD-mating.csv'), 'utf8').trimEnd();
    setFile(guard.world, 'BLD-mating.csv', fixture
      + `\nmat-test-2,sub-test-dog-1,sub-test-dog-2,${iso(-40)},1,natural,yes,${iso(30)},,,invented open mating with own due date`
      + `\nmat-test-3,sub-test-dog-2,sub-test-dog-1,${iso(-20)},1,natural,yes,,,,invented open mating with no due date\n`);
    GEST(guard.world);
    await page.goto('cdhub/');
    await signIn(page);
    const r = await page.evaluate(() => inWhelp().map((x) => ({ dam: x.dam, due: x.due, own: x.dueOwn, ruleDue: addDays(x.on, x.g.due) })));
    const own = r.find((x) => x.dam === 'sub-test-dog-1'), rule = r.find((x) => x.dam === 'sub-test-dog-2');
    expect(own.due).toBe(iso(30));
    expect(own.own).toBe(true);
    expect(own.due).not.toBe(own.ruleDue);
    expect(rule.due).toBe(rule.ruleDue);
    expect(rule.own).toBe(false);
  });
});

test('CD Hub: gestation and adult age come from dated rows; no row = not set, judged on the mating date', async ({ page, guard }) => {
  setFile(guard.world, 'BLD-mating.csv', MATINGS());
  await page.goto('cdhub/');
  await signIn(page);
  // No gestation rows: no due date is invented, Today says not set.
  await openTab(page, 'today');
  await expect(page.locator('#main')).toContainText('gestation timings');
  await expect(page.locator('#main')).not.toContainText('working due (+63)');
  const r = await page.evaluate(() => {
    const unset = inWhelp().map((x) => !!x.unset);
    // A rule that starts AFTER the mating does not apply to it; one in force on the mating date does.
    const m = inWhelp()[0].on;
    T['BLD-breeding_rule.csv'] = [
      { id: 'a', rule_key: 'gestation.due_days', value: '60', effective_from: '2010-01-01', source: 'Old pretend' },
      { id: 'b', rule_key: 'gestation.window_from_days', value: '55', effective_from: '2010-01-01', source: 'Old pretend' },
      { id: 'c', rule_key: 'gestation.window_to_days', value: '70', effective_from: '2010-01-01', source: 'Old pretend' },
      { id: 'd', rule_key: 'gestation.due_days', value: '65', effective_from: addDays(m, 1), source: 'New pretend' },
    ];
    const g = inWhelp()[0];
    const adultNone = adultMonths();
    T['BLD-breeding_rule.csv'].push({ id: 'e', rule_key: 'dog.adult_from_months', value: '6', effective_from: '2010-01-01', source: 'Pretend' });
    return { unset, due: g.due, want: addDays(m, 60), adultNone, adult: adultMonths(), pup: isPupM(3), grown: isAdultM(7) };
  });
  expect(r.unset.every(Boolean)).toBe(true);
  expect(r.due).toBe(r.want);
  expect(r.adultNone).toBeNull();
  expect([r.adult, r.pup, r.grown]).toEqual([6, true, true]);
});

test('CD Hub: The round shows a Readings card (from BLD-area_reading.csv), not a Bloodline placeholder', async ({ page }) => {
  await page.goto('cdhub/');
  await signIn(page);
  await openTab(page, 'round');
  await expect(page.locator('#kept-readings h3')).toHaveText('Readings 4 to take');
  await expect(page.locator('#arrive-reading')).toHaveCount(0);
  await page.locator('#rdate').fill('2026-01-15');
  await page.locator('#rdate').dispatchEvent('change');
  const rows = page.locator('#kept-readings tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('td').nth(1).locator('.ic')).toHaveClass(/cold/);   // 8.50 min: blue
  await expect(rows.nth(0).locator('td').nth(2).locator('.ic')).toHaveClass(/ok/);     // 28.50 max: over 26 is cooling action, not outside (Temps A, 17 Nov 2026)
  await expect(rows.nth(0).locator('td').nth(2)).toContainText('over the limit: cooling action');
  await expect(rows.nth(1).locator('td').nth(1).locator('.ic')).toHaveClass(/ok/);     // 12-20: green
});

test('CD Hub: temperature limits come from the band rows; puppies use their own row; no row is unknown', async ({ page }) => {
  await page.goto('cdhub/');
  await signIn(page);
  await openTab(page, 'round');
  const r = await page.evaluate(() => {
    const out = {};
    out.adult26 = tempState('15', '26.0');
    out.adultHot = tempState('15', '26.1');
    out.adultCold = tempState('9.9', '20');
    CD._byId.tpup = { id: 'tpup', dob: '2026-01-01' };
    CD.dogs.push({ id: 'tpup', area_id: 'test-pup-room', dob: '2026-01-01' });
    const pup = roomBand('test-pup-room', '2026-01-10');
    // Temps A (17 Nov 2026): the room on the adult row; the bed spot (4th value) on the puppy row
    out.pupOk = tempState('18', '22', pup, '27.0', '2026-01-10');
    out.pupRoomWarm = tempState('20', '27.5', pup, '27.0', '2026-01-10');
    out.pupCold = tempState('22', '24', pup, '24.5', '2026-01-10');
    out.pupNoSpot = tempState('22', '24', pup, '', '2026-01-10');
    out.pupRoomCold = tempState('9', '14', pup, '27.0', '2026-01-10');
    CD.dogs.push({ id: 'tnodob', area_id: 'test-nodob-room', dob: '' });
    CD._byId.tnodob = { id: 'tnodob', dob: '' };
    out.noDob = tempState('15', '20', roomBand('test-nodob-room', '2026-01-10'));
    CD.tempBands = [];
    out.noRows = tempState('15', '20');
    return out;
  });
  expect(r).toEqual({ adult26: 'ok', adultHot: 'warm', adultCold: 'cold', pupOk: 'ok', pupRoomWarm: 'warm', pupCold: 'cold', pupNoSpot: 'nospot', pupRoomCold: 'cold', noDob: 'unknown', noRows: 'unknown' });
});

test.describe('CD Hub: no placeholder boxes or build notes on live tabs; dates are "2 Mar 2026"', () => {
  test('Dogs, Litters and Do carry no "Arrives with Bloodline" boxes; Litters says its title once', async ({ page }) => {
    await page.goto('cdhub/');
    await signIn(page);
    for (const tab of ['dogs', 'work', 'litters']) {
      await openTab(page, tab);
      await expect(page.locator('#main .arrives, #main [data-arrives]')).toHaveCount(0);
      await expect(page.locator('#main')).not.toContainText('BLD-WORK.csv');
    }
    await expect(page.locator('#main h3', { hasText: /^Litters/ })).toHaveCount(0);
    expect(await page.evaluate(() => [dmy('2026-11-12'), plural(1, 'row'), plural(2, 'row')])).toEqual(['12 Nov 2026', '1 row', '2 rows']);
  });
});

