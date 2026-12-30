// JOB 35 regression guard (30 Oct 2026) for the first half of the pages: home (root index.html), cdhub, factory, food.
// The second half (marketplace, privacy, money, studio) is job35b-a11y-budget.spec.js.
// Fails if any view gains an axe problem (WCAG 2.2 AA tags, 1280px and 390px), or if a page's own load (its files from
// this site, signed in with pretend Google, Drive and Sheets) grows more than 10% over the size measured on 30 Oct 2026.
// Every-view-access uses axe's default rules; this adds the WCAG 2.2 tags and phone width.
// When a page is made smaller, or a KNOWN item is fixed, lower its number here so it can never creep back.
const { test, expect } = require('../support/test');
const fs = require('fs');
const path = require('path');
const AxeBuilder = require('@axe-core/playwright').default;
const { HUBS, go } = require('../support/hubs');
const { withGrowth, ownLoad, watchLoad } = require('../support/budgets');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Body bytes of the page's own files on first load, measured 30 Oct 2026 (JOB 35.2 audit). Allowed: +10%.
// From 3 Nov 2026 a PR that adds weight adds a file in tests/budget-growth/ (see tests/support/budgets.js) instead of editing this line.
const BYTES = withGrowth({ home: 353000, cdhub: 123700, factory: 245800, food: 154200 });
const LATE = withGrowth({ 'cdhub-late': 156600 })['cdhub-late'];
// cdhub 176400 > 123700 (-52700) on 4 Dec 2026: job-calendar.js (about 58 KB) loads only when Dogs, Compliance or the yearly print
// opens. Measured 1466253 with every growth file; limit about 1.47 MB.
// cdhub 240000 > 176400 (-63600) on 4 Dec 2026: items-view.js (about 74 KB) loads only when Items or Compliance opens. Measured 1523759
// with every growth file; the limit is now about 1.53 MB, just above that, so the saving is a guard and not room to grow.
// cdhub 239700 > 240000, factory 245400 > 245800, food 153800 > 154200 (+300 to +400 each) on 3 Nov 2026: config.js grew 336 bytes (TidyUp stage 9, #142), and every page loads it.
// Measured 263882, 270262 and 169407.
// home 348100 > 352000 on 3 Nov 2026 (TidyUp stage 9, #142): look-only Dropbox, iCloud and Mac pages under Drives add 3100 bytes; measured 386766.
// home 352000 > 353000 (+1000) on 3 Nov 2026: the Do page's Standing approvals card is its own file (estate/donq.js, fetched only on the Do page);
// index.html keeps only the hooks that fetch and call it.
// home 337600 > 348100 (+10500), cdhub 238300 > 239700 (+1400), factory 233800 > 245400 (+11600) and food 140600 > 153800 (+13200)
// on 2 Nov 2026: Hub Mains (the owner's house style: every hub's Main is Next, Needs you and 3 numbers) add DashKit.hubMain to toolkit.js
// and its rules to house.css, which every hub loads, and the moved sections keep their code in their new tabs.
// Measured 382818, 263546, 269890 and 169071.
// home 337000 > 337600 and factory 232000 > 233800 on 2 Nov 2026: phone tab counts become dots and every tab one size (the owner's pick b)
// add the tab names and the one-size measure to the shared toolkit.js (about 1.8 KB, comments trimmed to one line); measured 371133
// and 256983 bytes.
// home 329000 > 337000 on 2 Nov 2026 (TidyUp stage 7, #141): the Bin page Log reads RUN-LOG.csv (7-day run list, UK times, Lessons); measured 369795 bytes.
// home 325000 > 329000 (+4000) and factory 229700 > 232000 (+2300) on 2 Nov 2026: every number and row opens what it counts and
// the icon-font fallback (the owner's clickable picks) add to the shared toolkit.js and house.css; measured 360921 and 254207 bytes.
// home 311500 > 325000 (+13500) on 2 Nov 2026: Dashboard Main (the owner's hub tiles with 3 linked numbers each, Decide and Do, the inline hub
// reader, clickable Needs you pills) measured 357051 bytes, over 311500 + 10%.
// home 277000 > 311500, cdhub 211500 > 238300 and food 126600 > 140600 on 2 Nov 2026: the shared bottom tab bar (the owner's tab picks) adds
// the tab rules to house.css (about 7 KB), the tab colours to tokens.css (about 1.5 KB) and the tab icons and More menu to toolkit.js
// (about 5 KB), which every hub loads, on top of their own growth since 30 Oct-1 Nov. Measured 311435, 238249 and 140530. Factory still fits.
// factory 205000 > 229700 and food 113000 > 126600 on 2 Nov 2026: the shared top bar (the owner's pick A) adds the Look menu and the one
// icon set to toolkit.js, which every hub loads (about 7 KB); food also had its own growth since 1 Nov. Measured 229608 and 126575.
// food raised 102000 > 113000 on 1 Nov 2026 (JOB 34.3): real growth from the Food stages (orders, growth numbers, fish treats, postage; PRs #199-#210). Measured 113019.
// Known axe problems kept on purpose: { 'page:view@width': { ruleId: places } }, each with its reason.
const KNOWN = {
  // FIX-REQUEST to the Factory owner (JOB 32): the health column header needs visible text; an attribute does not satisfy axe.
  'factory:all@1280': { 'empty-table-header': 1 },
  'factory:all@390': { 'empty-table-header': 1 },
};
const PAGES = [
  { key: 'home', hub: HUBS.home },
  { key: 'cdhub', hub: HUBS.cdhub },
  { key: 'factory', hub: HUBS.factory },
  { key: 'food', hub: HUBS.food },
];

for (const p of PAGES) {
  for (const width of [1280, 390]) {
    test(`${p.key} ${width}px: no new accessibility problems, load within 10%`, async ({ page, guard }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: width > 400 ? 900 : 844 });
      const size = ownLoad(page);
      await p.hub.open(page, guard);
      const bytes = await size();
      expect(bytes, `${p.key} loads ${bytes} bytes of its own files; budget ${BYTES[p.key]} + 10%`).toBeLessThanOrEqual(Math.round(BYTES[p.key] * 1.1));
      const worse = [];
      for (const v of p.hub.views) {
        if (v) await go(page, v);
        const res = await new AxeBuilder({ page }).withTags(TAGS).options({ preload: false }).analyze();
        const known = KNOWN[`${p.key}:${v}@${width}`] || {};
        res.violations.filter((x) => (known[x.id] || 0) < x.nodes.length)
          .forEach((x) => worse.push(`${p.key}:${v || '(page)'} @${width}px ${x.id} (${x.impact}): ${x.nodes.length} place(s). ${x.help}. First: ${x.nodes[0].target.join(' ')}`));
      }
      expect(worse, 'Accessibility got worse').toEqual([]);
    });
  }
}

test('cdhub: files that load after the page has opened never change its page size', async ({ page, guard }) => {
  const size = ownLoad(page);
  await HUBS.cdhub.open(page, guard);
  const first = await size();
  await page.waitForFunction(() => LAZY.pr.ready(), null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  expect(first).toBeGreaterThan(0);
  expect(await size()).toBe(first);
});

const settled = async (page) => {
  await page.waitForFunction(() => LAZY.pr.ready() && LAZY.walk.ready(), null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
};

test('cdhub: the files that load by themselves after the page has opened stay within 10% of their measured size', async ({ page, guard }) => {
  const load = watchLoad(page);
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  const bytes = await load.late();
  expect(bytes, `cdhub loads ${bytes} bytes after opening (${load.lateNames().join(', ')}); budget ${LATE} + 10%`).toBeLessThanOrEqual(Math.round(LATE * 1.1));
  expect(bytes, `cdhub loads only ${bytes} bytes after opening; lower the ${LATE} budget`).toBeGreaterThan(LATE * 0.8);
});

test('cdhub: a late file that grows is counted as late', async ({ page, guard }) => {
  const load = watchLoad(page);
  const real = fs.statSync(path.join(__dirname, '..', '..', 'cdhub', 'soc-page.js')).size;
  let extra = 0;
  await page.route('**/cdhub/soc-page.js', async (route) => {
    const body = await (await route.fetch()).text() + ' '.repeat(5000);
    extra = Buffer.byteLength(body) - real;
    await route.fulfill({ status: 200, contentType: 'text/javascript', body });
  });
  await HUBS.cdhub.open(page, guard);
  await settled(page);
  const names = load.lateNames(), others = names.filter((n) => n !== 'cdhub/soc-page.js');
  const known = others.reduce((t, n) => t + fs.statSync(path.join(__dirname, '..', '..', n)).size, 0);
  expect(names).toContain('cdhub/soc-page.js');
  expect(extra).toBe(5000);
  const over = await load.late() - known - real;
  expect(over).toBeGreaterThanOrEqual(5000);
  expect(over).toBeLessThan(5300);
});
