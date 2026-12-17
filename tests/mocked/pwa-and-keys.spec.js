// Phone install (manifest, icon, service worker) and keyboard keys.
// The service worker may keep ONLY the site's own page files: never Drive data, never the sign-in token.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');
const { tabClick } = require('../support/tabs');
const { BASE, esc, at } = require('../support/site');

const ROOT = path.resolve(__dirname, '..', '..');
const signIn = async (page) => {
  await expect(page.locator('#signInBtn')).toBeEnabled();
  await page.locator('#signInBtn').click();
  await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
};

test.describe('Install on your phone', () => {
  test('every page links the manifest and a real icon, and the manifest is valid', async ({ page }) => {
    for (const [url, pre] of [['./', ''], ['money/', '../'], ['cdhub/', '../']]) {
      await page.goto(url);
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', pre + 'manifest.webmanifest');
      // Behind Cloudflare Access the manifest must be fetched with the sign-in cookie, or Android only makes a shortcut (15 Nov 2026).
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('crossorigin', 'use-credentials');
      await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', pre + 'icons/icon.svg');
    }
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('./');
    for (const i of m.icons) expect(fs.existsSync(path.join(ROOT, i.src)), i.src).toBe(true);
    expect(m.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(m.icons.some((i) => i.sizes === '512x512')).toBe(true);
  });

  test('the service worker code never keeps Drive data, Google addresses or anything with a sign-in token', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    expect(sw).not.toMatch(/googleapis|accounts\.google|localStorage|sessionStorage|access_token/);
    expect(sw).toMatch(/url\.origin !== self\.location\.origin/);
    expect(sw).toMatch(/headers\.get\('Authorization'\)\) return/);
  });

  test.describe('with the service worker running', () => {
    test.use({ serviceWorkers: 'allow' });
    test('after signing in and reading, the kept copy holds only the page files @regression', async ({ page }) => {
      await page.goto('./');
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      await signIn(page);
      await page.goto('money/'); // already signed in: the sign-in is shared between the pages
      await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
      const kept = await page.evaluate(async () => {
        const out = [];
        for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
        return out.sort();
      });
      expect(kept.length).toBeGreaterThan(5);
      // only files on the service worker's own list (17 Dec 2026: the list now names every CD Hub script; read it, not a copy)
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      const list = swList(sw, 'SHELL').concat(swList(sw, 'LATER')).map((x) => x.replace(/^\.\//, '')).concat(['sw.js']);
      for (const p of kept) expect(p.startsWith(BASE) && list.includes(p.slice(BASE.length)), 'kept: ' + p).toBe(true);
    });
  });
});

test.describe('Keyboard keys', () => {
  test('? shows the list, g then b opens the Bin, g then m goes back to the Map', async ({ page }) => {
    await page.goto('./');
    await signIn(page);
    await page.keyboard.press('?');
    const dlg = page.locator('#dashKeys');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Bin');
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await expect(page).toHaveURL(/#\/bin$/);
    await page.keyboard.press('g');
    await page.keyboard.press('m');
    await expect(page).toHaveURL(/#\/map$/);
  });

  test('r reads again, and keys do nothing while typing in a box', async ({ page, guard }) => {
    await page.goto('./#/drives/shared/drv-alpha1');
    await signIn(page);
    const before = guard.world.calls.filter((c) => c.path === '/drives').length;
    await page.keyboard.press('r');
    await expect.poll(() => guard.world.calls.filter((c) => c.path === '/drives').length).toBeGreaterThan(before);
    await expect(page.locator('#readStamp')).toContainText(/^Read \d/);
    await page.goto('cdhub/'); // already signed in: the sign-in is shared between the pages
    await tabClick(page, '#nav button[data-go="dogs"]');
    const box = page.locator('#main .srch input').first();
    await box.click();
    await page.keyboard.type('gb?');
    await expect(page).toHaveURL(/cdhub\//);
    await expect(page.locator('#dashKeys')).toHaveCount(0);
  });

  test('g then f opens Money Hub from CD Hub', async ({ page }) => {
    await page.goto('cdhub/');
    await page.keyboard.press('g');
    await page.keyboard.press('f');
    await expect(page).toHaveURL(at('money/'));
  });
});

// JOB 35 (30 Oct 2026) @regression: Factory, Food and Marketplace were left out of the phone's kept copy, so they did
// not open offline while Money, CD Hub and Studio did. Every hub page the site publishes must be on the list.
test('@regression every published hub page is on the service worker list', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const hub of ['money', 'cdhub', 'studio', 'factory', 'food', 'marketplace']) {
    expect(sw, hub).toContain(`'${hub}/', '${hub}/index.html'`);
  }
});

// 17 Dec 2026 @regression: offline, the CD Hub page loaded but its scripts (and the ones it loads on first use, which save
// and queue) were not in the kept copy, so it stopped at "Could not load". The rule: every file the page reaches (its own
// script tags and every quoted .js / .json name, followed through the files they name in turn) is kept; a file that saves or
// queues, and every file it reaches, at install (SHELL); the rest on first use (LATER); every listed file exists (one missing
// file fails the whole install). Bugbot on #1467: a file loaded by a lazy file (health-check.js, meds-import.js, visits.js,
// import-specs.json ...) was missed when only the page itself was read.
const swList = (sw, name) => { const a = sw.indexOf('var ' + name + ' = ['), b = sw.indexOf('];', a); return a < 0 ? [] : (sw.slice(a, b).match(/'[^']+'/g) || []).map((x) => x.slice(1, -1)); };
function cdhubReach() {
  const named = (p) => { if (/^(https?:|\/)/.test(p)) return null; const r = path.posix.normalize(path.posix.join('cdhub', p));
    return r.startsWith('..') || r.startsWith('cdhub-write/') || r === 'sw.js' || !fs.existsSync(path.join(ROOT, r)) || !fs.statSync(path.join(ROOT, r)).isFile() ? null : r; };
  const refs = {}, todo = ['cdhub/index.html'];
  while (todo.length) {
    const f = todo.pop(); if (refs[f]) continue; refs[f] = new Set();
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/(require\(\s*)?['"]([A-Za-z0-9_./-]+\.(?:js|json))['"]/g)) {
      const r = !m[1] && named(m[2]); if (!r) continue; refs[f].add(r); if (r.endsWith('.js') && !refs[r]) todo.push(r);
    }
  }
  return refs;
}
test('@regression every file the CD Hub page reaches is kept: saving ones and what they load at install, the rest on first use; every listed file exists', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), shell = swList(sw, 'SHELL'), later = swList(sw, 'LATER');
  const refs = cdhubReach(), want = new Set([].concat(...Object.values(refs).map((x) => [...x])));
  expect(want.size).toBeGreaterThan(60);
  const saves = (p) => p.endsWith('.js') && /sinkSend|sinkAct|sinkPost|pqAdd|hubKeep|\.send\(|saveCheck|link_add|file_add|link_end|medSend/.test(fs.readFileSync(path.join(ROOT, p), 'utf8'));
  const atInstall = new Set([...want].filter(saves)), stack = [...atInstall];
  while (stack.length) for (const r of refs[stack.pop()] || []) if (!atInstall.has(r)) { atInstall.add(r); stack.push(r); }
  expect([...want].filter((p) => !shell.includes(p) && !later.includes(p)), 'reached by the page but not kept').toEqual([]);
  expect([...atInstall].filter((p) => !shell.includes(p)), 'saves or queues (or is loaded by one that does) but not kept at install').toEqual([]);
  // LATER is never fetched at install, so a file still on its way in another pull request may be listed early: name it here
  const coming = ['section-menu.js'];   // the shared section menu, in its own pull request; drop it here once it is on main
  expect(shell.filter((p) => !p.endsWith('/') && !fs.existsSync(path.join(ROOT, p))), 'kept at install but not in the repository').toEqual([]);
  expect(later.filter((p) => !fs.existsSync(path.join(ROOT, p)) && !coming.includes(p)), 'listed but not in the repository').toEqual([]);
  expect(later).toContain('section-menu.js');
});

// Bugbot on #1467 @regression: offline, a script not kept yet was answered with the home page (status 200), so its loader
// took it as loaded and the view stayed broken. Only a page falls back to the home page; a script or data file fails.
test('@regression offline, a script not kept yet fails instead of coming back as the home page', async () => {
  const vm = require('vm');
  const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  let onFetch = null;
  const home = { home: true };
  const box = {
    self: { location: new URL('https://example.test/dashboard/sw.js'), addEventListener: (k, f) => { if (k === 'fetch') onFetch = f; } },
    URL, Promise,
    Response: { error: () => ({ error: true }) },
    caches: { match: async (p) => (String(p).endsWith('/dashboard/index.html') ? home : undefined), open: async () => ({ put: async () => {} }) },
    fetch: async () => { throw new TypeError('offline'); }
  };
  vm.createContext(box); vm.runInContext(src, box);
  const ask = async (p, mode) => { let out; onFetch({ request: { method: 'GET', url: 'https://example.test/dashboard/' + p, mode, headers: { get: () => null } }, respondWith: (pr) => { out = pr; } }); return out; };
  expect(await ask('cdhub/meds-export.js', 'no-cors')).toEqual({ error: true });
  expect(await ask('cdhub/', 'navigate')).toBe(home);
});

// 17 Dec 2026 @regression: a new kept-copy version fetched every file again. A file the old copy already holds is asked for
// with its ETag; unchanged (304), the old copy is reused and nothing is downloaded again; changed, the new one is kept.
test('@regression a new version reuses an unchanged kept file (ETag 304) and keeps a changed one', async () => {
  const vm = require('vm');
  const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const oldRes = { tag: 'old', headers: { get: (h) => (h === 'ETag' ? '"v1"' : null) } };
  const put = [], asked = [];
  const box = {
    self: { location: 'https://example.test/dashboard/sw.js', addEventListener() {} },
    URL, Promise,
    caches: { match: async (u) => (u.endsWith('/same.js') || u.endsWith('/changed.js') ? oldRes : undefined) },
    fetch: async (u, o) => { asked.push([u, o && o.headers && o.headers['If-None-Match']]); return u.endsWith('/same.js') ? { status: 304 } : { status: 200, ok: true, tag: 'new' }; }
  };
  vm.createContext(box); vm.runInContext(src, box);
  const c = { put: async (u, r) => { put.push([u.replace('https://example.test/dashboard/', ''), r.tag]); } };
  await box.keep(c, 'same.js'); await box.keep(c, 'changed.js'); await box.keep(c, 'fresh.js');
  expect(put).toEqual([['same.js', 'old'], ['changed.js', 'new'], ['fresh.js', 'new']]);
  expect(asked.map((a) => a[1])).toEqual(['"v1"', '"v1"', undefined]);   // only files already kept are asked with their ETag
});
