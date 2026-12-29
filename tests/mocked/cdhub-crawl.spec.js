// CD Hub click-crawl: every button, link and tap on the hub, the Temperatures page and the staff page, on the invented
// 27-animal set (tests/fixtures/cdhub-27). Desktop and a 360px phone. It must find no LOOP, DEAD, ERROR, ESCAPE or
// WORDING, and must have tapped at least 95% of the controls it could reach. It prints the number.
//
//   npx playwright test --project=mocked cdhub-crawl     run it (it writes test-results/cdhub-crawl/*.json)
//   node tools/cdhub-click-map/make.js                   turn those results into docs/cdhub/CLICK-MAP.md
//
// Nothing here signs in to Google or reads a real Drive. Saves go to a pretend save script.
const fs = require('fs');
const path = require('path');
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { inPage, crawl, summary, findingLines } = require('../support/click-crawl');
const { BASE } = require('../support/site');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

// the owner hid these (PR 472 unwires them). Until that lands they still open; after it they open Main. Either is accepted,
// and they are never walked, so this test gives the same answer before and after.
const HIDDEN = ['buyers', 'shape', 'litters', 'vet'];
const SLOTS = 16;   // the most start screens the hub may offer (today it offers fewer; the spare slots skip)
const MONTH_SLOTS = 3;   // the most Dogs medicine months the Map may link to (two on the invented set: February and March)
// The order the slots are written in sets which CI shard runs them (Playwright splits the tests in file order). Measured on
// 2 Dec 2026 (publish run af109555, minutes per slot): 1 8.6, 6 7.1, 7 6.4, 3 3.6, 2 2.6, 12 2.1, 5 0.9, 13 0.7, 11 0.6,
// the rest under 0.3. In number order one crawl shard got slots 1-10 (about 29 min of walking, 20 min long) and another
// under 7. This order puts about 18 min in each of the four shards. Every slot is still walked; only the order changes.
// 20 Dec 2026 (run 50606775272, seconds per walk, desktop/phone): month 1 404/467, month 2 362/412, slot 3 308/366,
// 2 192/252, 6 109/141, 13 102/111, 1 94/129, 5 56/61, 14 42/52, 12 31/35, 10 24/30, 8 21/25, 11 14/15, the rest under 8.
// The months were written after every slot, so both long month walks and slot 3 sat in the same shard of each view
// (crawl shards 309 / 370 / 799 / 891 s). Each view is 22 tests in two shards of 11, and the last 3 tests (switched-off
// screen, Temperatures page, staff page: about 160 s) always end the second; this order puts about 970 s of walking in
// each shard, the two longest first so the shard's two workers start one each. Every walk still runs; only the order changes.
// Entries: a number is that start-screen slot; 'm1'..'m3' is that medicine month from the Map.
// 20 Dec 2026 (PR #1542 run 50633233174): phone shards 948 / 1225 s, slots 3, 2 and 6 together in the second; slot 6 swapped
// with slot 4, so about 1080 / 1095 s phone and 1057 / 957 s desktop.
const WALK_ORDER = ['m1', 'm2', 13, 5, 14, 7, 6, 9, 15, 16, 'm3', 3, 2, 4, 1, 12, 10, 8, 11];
if (SLOTS + MONTH_SLOTS > 24) throw new Error('the click map (tools/cdhub-click-map/make.js) adds up parts 0-24 only');
{
  const want = [...Array.from({ length: SLOTS }, (_, i) => String(i + 1)), ...Array.from({ length: MONTH_SLOTS }, (_, i) => 'm' + (i + 1))].sort();
  if (JSON.stringify(WALK_ORDER.map(String).sort()) !== JSON.stringify(want)) throw new Error('WALK_ORDER must hold slots 1..SLOTS and m1..mMONTH_SLOTS once each');
}
const OUT = path.join(__dirname, '..', '..', 'test-results', 'cdhub-crawl');
const VIEWS = [
  { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  { name: 'phone', use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
];
const ours = (url) => {
  let u; try { u = new URL(url); } catch (e) { return ''; }
  if (!/^(127\.0\.0\.1|localhost)$/.test(u.hostname) || !u.pathname.startsWith(BASE)) return '';
  const p = u.pathname.slice(BASE.length).replace(/index\.html$/, '');
  if (p === '') return 'Dashboard (home)';
  if (p === 'cdhub/') return 'CD Hub';
  if (p === 'cdhub/history.html') return 'Temperatures page';
  if (p === 'cdhub/history-archive.html') return 'Temperatures archive page';
  if (p === 'cdhub/meds-print.html') return 'Medicines register print page';
  if (p === 'cdhub/staff/') return 'Staff page';
  if (p === 'cdhub/checks/') return 'Checks page';
  if (/^cdhub\/staff\/(print|inspect|guest)\/$/.test(p)) return 'Staff ' + p.split('/')[2] + ' page';
  if (/^breed-better\//.test(p)) return 'Breed Better page';
  if (/^(money|food|estate|studio|factory|marketplace|enquiries)\/$/.test(p)) return p.replace('/', '') + ' hub';
  return '';
};
const save = (name, r) => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(r, null, 1)); };
const report = (r) => {
  console.log('CRAWL ' + summary(r));
  if (r.missed.length) console.log('  not reached: ' + r.missed.slice(0, 12).map((m) => m.screen + ' › ' + m.label).join(' ; '));
  findingLines(r).forEach((l) => console.log('  ' + l));
};
const judge = (r) => {
  expect(findingLines(r), 'Every tap must do something, stay on our pages and read in plain words').toEqual([]);
  expect(r.tapped / Math.max(1, r.reachable), `${r.tapped} of ${r.reachable} reachable controls were tapped`).toBeGreaterThanOrEqual(0.95);
};

for (const view of VIEWS) {
  test.describe('CD Hub click-crawl, ' + view.name, () => {
    test.use(view.use);
    test.beforeEach(async ({ page, context }) => {
      await context.addInitScript(inPage);
      await page.clock.setFixedTime(c27.NOW);
      // Folds are remembered between visits: start each crawl with nothing folded.
      // The dog card's Grouped / One by one choice is remembered on the device too (2 Dec 2026): every load starts Grouped.
      await page.addInitScript(() => { try { localStorage.removeItem('dash-fold'); localStorage.removeItem('dash-look'); Object.keys(localStorage).filter((k) => k.indexOf('cdhub.dogjobs.view.') === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* private mode */ } });
      // The Temperatures page reads one published sheet as CSV: answered here with invented rows.
      await page.route(/https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export/, (route) =>
        route.fulfill({ status: 200, contentType: 'text/csv', body: 'on_date,reading_kind,max_temp,min_temp\n2026-03-09,observed,11.0,3.0\n2026-03-10,observed,12.0,4.0\n' }));
    });

    // The hub is walked one start screen at a time, so the walks can run side by side and one bad screen fails alone.
    // Start screens come from the page itself (the bottom bar and the More list): nothing is listed here by hand.
    // SLOTS is only how many there may be; slot n walks the n-th start screen, and a slot past the end is skipped.
    const signIn = async (page) => {
      await page.goto('cdhub/');
      await expect(page.locator('#signinbtn')).toBeEnabled();
      await page.locator('#signinbtn').click();
    };
    const ready = async (page) => { await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 }); };
    // the first tables and the later ones are in: only then is the More list complete
    const loaded = (page) => page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait' && !document.getElementById('cdWait'), null, { timeout: 20000 }).catch(() => {});
    const startScreens = async (page) => {
      const ids = await page.evaluate(() => Array.from(document.querySelectorAll('#nav [data-go]')).map((b) => b.dataset.go));
      return [...new Set(ids)].filter((id) => !HIDDEN.includes(id));
    };
    // A Dogs medicine month (#/dogs/feb) is the whole dog list again with that month's medicines: about 280 controls, about
    // 6-8 minutes to walk. The Map's to-do list links to each month with a medicine to check, so the Map walk used to walk
    // them all inside its own 15 minutes (2 Dec 2026: 13.2 min on desktop, 14.5 on a phone; 10 of them on two months).
    // Each month the Map links to is now its own walk (MONTH_SLOTS below), so they run side by side; every other walk
    // leaves a month screen to it. The Map still taps every link to a month.
    const MONTH_RE = /^#\/dogs\/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|med)$/;
    const monthScreens = (page) => page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('#main a[href^="#/dogs/"], #main [data-go^="dogs/"]'))
      .map((a) => (a.getAttribute('href') || '#/' + a.dataset.go).slice(2)))].filter((id) => /^dogs\/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|med)$/.test(id)));
    const walk = (page, guard, root, all, noChrome) => {
        const hiddenState = (st) => HIDDEN.includes((st.hash || '').replace(/^#\//, '').split('/')[0]);
        return crawl({
          name: 'hub ' + view.name + ' ' + root, page, guard, roots: [root], maxDepth: 2, maxStates: 8, noChrome,
          open: async (id) => { await page.goto('about:blank'); await page.goto('cdhub/#/' + id); await ready(page); },
          redraw: async (id) => page.evaluate((i) => {
            if (typeof go !== 'function' || typeof LOAD === 'undefined' || LOAD.state !== 'ok') return false;
            // folds are remembered: each tap starts with none (the page listens for this event and forgets them)
            try { localStorage.removeItem('dash-fold'); window.dispatchEvent(new StorageEvent('storage', { key: 'dash-fold' })); } catch (e) { /* private mode */ }
            document.querySelectorAll('dialog[open]').forEach((d) => d.close());
            if (window.DashKit && DashKit.tabs && DashKit.tabs.shut) DashKit.tabs.shut();
            history.replaceState(null, '', '#/' + i); go(i, false); window.scrollTo(0, 0);
            return true;
          }, id),
          // still reading: the first tables, or the later ones a screen waits for ("Getting these records ready")
          busy: () => page.evaluate(() => typeof LOAD !== 'undefined' && (LOAD.state === 'loading' || (LOAD.state === 'ok' && LOAD.later === 'wait') || !!document.getElementById('cdWait'))),
          inSite: ours,
          hidden: hiddenState,
          // a screen one tap in that has its own address (#/dogs/mar, #/today/adults) is opened by that address
          addr: (st) => (/^#\/[\w./%-]+$/.test(st.hash || '') ? st.hash.slice(2) : ''),
          // another start screen, or a Dogs medicine month: each has its own walk
          elsewhere: (st) => st.hash !== '#/' + root && (all.some((id) => st.hash === '#/' + id) || MONTH_RE.test(st.hash || '')),
          skip: (c) => (/sign\s?out/i.test(c.label + ' ' + c.sig) ? 'signing out ends the walk (it has its own check)' : ''),
          // Refresh reads the tables again and draws the same screen: with nothing new to read, nothing new shows.
          // A button for the list that is already showing has nothing more to show.
          deadOk: (c, aft) => { const m = /(?:^|&)(?:list|golist)=([\w-]+)/.exec(c.sig.split('|')[3] || ''); return /reload=/.test(c.sig) ? 'reads the tables again' : m && aft.st.hash.endsWith('/' + m[1]) ? 'already showing this list' : ''; },
          // The Look menu changes how the whole page looks and remembers it: the next tap starts from a fresh load.
          // The dog card's Grouped / One by one switch is remembered the same way: after it, a fresh load (2 Dec 2026).
          dirty: (c) => /^<(button|input)[^>]*(data-look|name="look|data-house-look|data-dj-view)/.test(c.tag) || /look/i.test(c.sig.split('|')[3] || ''),
        });
    };
    const slotWalk = (slot) => {
      test(`the hub, start screen ${slot}: every control on it and one and two taps in`, async ({ page, guard }) => {
        test.setTimeout(900_000);
        await signIn(page); await ready(page); await loaded(page);
        const all = await startScreens(page);
        expect(all.length, 'the bottom bar and More list offer screens').toBeGreaterThanOrEqual(5);
        expect(all.length, 'more start screens than this walk has slots for: raise SLOTS in this file').toBeLessThanOrEqual(SLOTS);
        test.skip(slot > all.length, 'the hub has ' + all.length + ' start screens today');
        const r = await walk(page, guard, all[slot - 1], all, slot !== 1);
        save('hub-' + view.name + '-' + slot, r); report(r); judge(r);
      });
    };
    // The Dogs medicine months the Map links to, one walk each (found on the Map page, never listed here by hand).
    const monthWalk = (m) => {
      test(`the hub, medicine month ${m} from the Map: every control on it and one and two taps in`, async ({ page, guard }) => {
        test.setTimeout(900_000);
        await signIn(page); await ready(page); await loaded(page);
        const all = await startScreens(page);
        await page.goto('cdhub/#/map'); await ready(page);
        const months = await monthScreens(page);
        expect(months.length, 'more medicine months on the Map than this walk has slots for: raise MONTH_SLOTS in this file').toBeLessThanOrEqual(MONTH_SLOTS);
        test.skip(m > months.length, 'the Map links to ' + months.length + ' medicine months today');
        const r = await walk(page, guard, months[m - 1], all, true);
        save('hub-' + view.name + '-' + (SLOTS + m), r); report(r); judge(r);   // parts 17-19: the click map adds up parts 0-24
      });
    };
    for (const w of WALK_ORDER) { if (typeof w === 'string') monthWalk(Number(w.slice(1))); else slotWalk(w); }

    test('the hub: a switched-off screen\'s old address opens Main, and Sign out signs out', async ({ page }) => {
      test.setTimeout(120_000);
      await signIn(page); await ready(page); await loaded(page);
      const rows = [];
      // Old addresses of the hidden screens: Main, or (while one is still wired) the old screen. Never an error, never a blank page.
      for (const id of HIDDEN) {
        await page.goto('about:blank'); await page.goto('cdhub/#/' + id); await ready(page);
        const h = (await page.locator('#main h2').first().textContent()).trim();
        const wired = await page.evaluate((i) => typeof PAGES !== 'undefined' && !!PAGES[i] && (typeof viewOn !== 'function' || viewOn(i)), id);
        if (!wired) expect(h, '#/' + id + ' is switched off, so it opens Main').toBe('Main');
        rows.push({ screen: '#/' + id + ' (old address)', control: '(typed address)', kind: '', target: wired ? 'still wired' : 'Main', result: wired ? 'switched off for now: not walked' : 'opens Main' });
      }
      // Sign out: back to the sign-in card, nothing left on screen.
      await page.goto('cdhub/#/map'); await ready(page);
      await page.getByRole('button', { name: 'This device' }).click();
      await expect(page.locator('#devicePanel #cdSignout')).toBeVisible();
      if (await page.locator('#cdSignout').isVisible()) await page.locator('#cdSignout').click();
      else { await page.locator('[data-house-look] button').first().click(); await page.getByRole('button', { name: 'Sign out' }).click(); }   // a phone keeps Sign out inside the Look menu
      await expect(page.locator('#signinbtn')).toBeVisible();
      await expect(page.locator('#nav')).toBeEmpty();
      rows.push({ screen: '#/map · Main', control: 'Sign out', kind: 'button', target: 'Sign in to see the tables', result: 'signs out' });
      save('hub-' + view.name + '-0', { name: 'hub ' + view.name + ' addresses and sign out', rows, findings: [], reachable: 0, tapped: 0, states: 0, screens: [] });
    });

    test('the Temperatures page: every control', async ({ page, guard }) => {
      test.setTimeout(300_000);
      await page.goto('cdhub/');
      await expect(page.locator('#signinbtn')).toBeEnabled();
      await page.locator('#signinbtn').click();
      await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 15000 });
      const ready = async () => { await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15000 }); await expect(page.locator('#main :is(h2, h3)').first()).toBeVisible({ timeout: 15000 }); };
      const open = async (file) => { await page.goto('about:blank'); await page.goto('cdhub/' + file); await ready(); };
      await open('history.html');
      const r = await crawl({
        name: 'temperatures ' + view.name, page, guard, roots: ['history.html'], maxDepth: 2, maxStates: 12, open, inSite: ours,
        // A year calendar is hundreds of day buttons of a few kinds (inside the limit, outside, missed...): each kind is sampled.
        sample: (c) => { const m = /^<(?:button|div)[^>]*class="((?:d|sd) [^"]*)"/.exec(c.tag); return m ? m[1].replace(/\s*\btoday\b/, '') : ''; },
        skip: (c) => (/sign\s?out/i.test(c.label + ' ' + c.sig) ? 'signing out ends the walk (checked on the hub)' : ''),
      });
      save('temperatures-' + view.name, r); report(r); judge(r);
    });

    test('the staff page: every control, with the save script pretend', async ({ page, guard, allowedConsole }) => {
      test.setTimeout(600_000);
      allowedConsole.push(/404/);   // the page asks for optional helper files that are not all published
      const script = await c27.staffScript(page);
      const ready = async () => { await expect(page.locator('#screen')).not.toBeEmpty({ timeout: 15000 }); await expect(page.locator('#screen')).not.toHaveText(/^(Loading|Checking)\.\.\.$/, { timeout: 15000 }); };
      const open = async (route) => { await page.goto('about:blank'); await page.goto('cdhub/staff/#' + route); await ready(); };
      await open('home');
      const r = await crawl({
        name: 'staff ' + view.name, page, guard, roots: ['home', 'm/temperature', 'm/moves', 'm/where', 'm/jobs', 'm/report', 'scan', 'device'], maxDepth: 2, maxStates: 12, open, inSite: ours,
        allowConsole: [/404/],
        busy: () => page.evaluate(() => /^(Loading|Checking)\.\.\.$/.test((document.getElementById('screen') || {}).textContent || '')),
        // Removing the code un-sets the phone, and Print opens the printer box: each has its own test.
        skip: (c) => (/Remove my code/.test(c.label) ? 'it un-sets the phone (it has its own test)' : /^Print/.test(c.label) ? 'it opens the printer box' : ''),
        // MAX and MIN are the two words printed on the thermometer's own screen: staff copy them, they are not raw codes.
        wordingOk: (w) => /^bare code "(MAX|MIN)" as a label$/.test(w.type),
        typeText: '18.5',
        // MAX and MIN are the two words printed on a max-min thermometer: the boxes carry the same words (parked for the owner, slip decision 3)
        wordingOk: (w) => /^bare code "(MAX|MIN)" as a label$/.test(w.type),
      });
      r.saves = script.sent.length;
      save('staff-' + view.name, r); report(r); judge(r);
    });
  });
}
