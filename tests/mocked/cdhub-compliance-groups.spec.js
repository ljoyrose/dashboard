// Compliance sub-menu: one tab shows at a time, each tab counts its sections, and only the Needs you sections start open.
// Phone width; invented rows only.
const { tabClick } = require('../support/tabs');
const { partsFor } = require('../support/lazy');
const { test, expect, HUBS } = require('../fixtures/job34/load');
test.use({ viewport: { width: 390, height: 844 } });

const TABS = ['Needs you', 'Jobs', 'Records', 'Registers', 'Rules', 'Visits & access'];

test('Compliance sub-menu: six tabs, Needs you shown and open, the rest shut; Visits & access shows Who has access; each tab counts its sections @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  const tabs = page.locator('.ctabs [role="tab"]');
  await expect(tabs).toHaveCount(6);
  expect(await tabs.evaluateAll((t) => t.map((x) => x.firstChild.textContent.trim()))).toEqual(TABS);
  await expect(page.locator('[data-ctab="need"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-ctab-panel]:not([hidden])')).toHaveCount(1);
  // Needs you: its folds start open; every fold on the other tabs starts shut
  const open = await page.evaluate(() => [...document.querySelectorAll('[data-ctab-panel] > section > details.compfold')].map((d) => [d.closest('[data-ctab-panel]').getAttribute('data-ctab-panel'), d.dataset.fold, d.open]));
  expect(open.filter((x) => x[0] === 'need').every((x) => x[2])).toBe(true);
  expect(open.filter((x) => x[0] !== 'need').some((x) => x[2])).toBe(false);
  // each tab's count is the sum of the count pills of the sections under it, never blank (0 when nothing)
  const sums = await page.evaluate(() => [...document.querySelectorAll('[data-ctab]')].map((b) => {
    let t = 0; document.getElementById(b.getAttribute('aria-controls')).querySelectorAll('.cnt').forEach((c) => { t += +c.textContent || 0; });
    return [b.getAttribute('data-ctab'), +b.querySelector('.cnt').textContent, t, b.querySelector('.cnt').textContent];
  }));
  for (const [k, shown, sum, text] of sums) { if (k !== 'rec') expect(shown, k).toBe(sum); expect(text).not.toBe(''); }
  await page.locator('[data-ctab="access"]').click();
  await expect(page.locator('[data-ctab="access"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#ctp-need')).toBeHidden();
  const access = page.locator('#compAccess');
  await expect(access).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('ctp-access').firstElementChild.id)).toBe('compAccess');
  await expect(access).toContainText('Who has access');
});

test('Compliance sub-menu: the arrow keys move between tabs, Home and End go to the first and last @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.locator('[data-ctab="need"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-ctab="jobs"]')).toBeFocused();
  await expect(page.locator('[data-ctab="jobs"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#ctp-jobs')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-ctab="access"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('[data-ctab="need"]')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.locator('[data-ctab="access"]')).toHaveAttribute('aria-selected', 'true');
  expect(await page.locator('[data-ctab][tabindex="0"]').count()).toBe(1);   // one tab stop for the row
});

test('Compliance sub-menu: a link to a section shows its tab and opens it; the tab stays when Compliance draws again @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('compliance/compMeds'));
  await expect(page.locator('[data-ctab="regs"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#compMeds > details.compfold')).toHaveAttribute('open', '');
  await page.evaluate(() => go('compliance', false));
  await expect(page.locator('[data-ctab="regs"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#compMeds > details.compfold')).toHaveAttribute('open', '');
});

test('Compliance sub-menu: a jump to a section on another tab shows that tab first', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  await page.evaluate(() => jumpTo('#compRules'));
  await expect(page.locator('[data-ctab="rules"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#compRules > details.compfold')).toHaveAttribute('open', '');
});

test('CD Hub lazy files: two loads of the same file at once share one script and one promise @regression', async ({ page, guard }) => {
  let n = 0;
  await page.route('**/section-menu.js', async (r) => { n++; await new Promise((ok) => setTimeout(ok, 500)); await r.continue(); });
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(async () => {
    delete window.SectionMenu;
    const a = gapsLoad('../section-menu.js', 'SectionMenu'), b = gapsLoad('../section-menu.js', 'SectionMenu');
    const same = a === b, tags = document.querySelectorAll('script[src$="section-menu.js"]').length;
    const [x, y] = await Promise.all([a, b]);
    return { same, tags, both: !!x && x === y };
  });
  expect(r).toEqual({ same: true, tags: 1, both: true });
  expect(n).toBe(1);
});

test('Compliance sub-menu: a tab count of 100 or more is a wide chip and is not clipped @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'compliance');
  const r = await page.evaluate(() => {
    const d = document.createElement('div'); d.innerHTML = compTabs([['zz1', 'Big', '<p>x</p>', 1234], ['zz2', 'Small', '<p>y</p>', 7]]); document.getElementById('main').appendChild(d);
    return [...d.querySelectorAll('[data-ctab] .cnt')].map((c) => [c.textContent, c.classList.contains('wide'), c.scrollWidth <= c.clientWidth + 1]);
  });
  expect(r).toEqual([['1234', true, true], ['7', false, true]]);
});

test('Compliance sub-menu: switching tabs never builds Compliance again @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { window.__builds = 0; const f = PAGES.compliance; PAGES.compliance = function () { window.__builds++; return f.apply(this, arguments); }; });
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('.ctabs')).toBeVisible();
  for (const k of ['jobs', 'rec', 'regs', 'rules', 'access', 'need']) await page.locator('[data-ctab="' + k + '"]').click();
  expect(await page.evaluate(() => window.__builds)).toBe(1);
});
