// The owner 17 Dec 2026: "that screen needs reorganising with sub menu ... difficult to locate who has access". Compliance is
// in five groups, each headed with its count; Show (under the page chips) jumps to one, and Who has access leads its group.
// Phone width; invented rows only.
const { tabClick } = require('../support/tabs');
const { partsFor } = require('../support/lazy');
const { test, expect, HUBS } = require('../fixtures/job34/load');
test.use({ viewport: { width: 390, height: 844 } });

test('Compliance groups: Show jumps to Visits & access, Who has access first and on screen; each group heading counts its sections @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  const show = page.locator('#cgSel');
  await expect(show).toBeVisible();
  const heads = page.locator('h3.cg');
  await expect(heads).toHaveCount(5);
  expect(await heads.evaluateAll((h) => h.map((x) => x.firstChild.textContent.trim()))).toEqual(['Needs you', 'Records', 'Registers', 'Rules', 'Visits & access']);
  // each heading's count is the sum of the count pills of the sections under it, never blank (0 when nothing)
  const sums = await page.evaluate(() => [...document.querySelectorAll('h3.cg')].map((h) => {
    let t = 0, n = h.nextElementSibling;
    while (n && !n.matches('h3.cg')) { n.querySelectorAll('.cnt').forEach((c) => { t += +c.textContent || 0; }); n = n.nextElementSibling; }
    return [+h.querySelector('.cnt').textContent, t, h.querySelector('.cnt').textContent];
  }));
  for (const [shown, sum, text] of sums) { expect(shown).toBe(sum); expect(text).not.toBe(''); }
  await show.selectOption({ label: 'Visits & access' });
  const access = page.locator('#compAccess');
  await expect(access).toBeInViewport();
  expect(await page.evaluate(() => document.getElementById('cg5').nextElementSibling.id)).toBe('compAccess');
  await expect(access).toContainText('Who has access');
  // Back to menu returns to Show
  await page.locator('#cg5 ~ button.btn.quiet').first().click();
  await expect(show).toBeInViewport();
  // never a dead click (every-click guard): it also focuses the menu, even when the menu is already on screen
  await expect(show).toBeFocused();
  // the select goes back to its placeholder after each jump, so the same group can be chosen again
  await expect(show).toHaveValue('');
  await show.selectOption({ label: 'Visits & access' });
  await expect(access).toBeInViewport();
});

// Overseer 17 Dec 2026 (Bugbot on the layout PRs): the menu file must load once however often the page draws before it
// arrives. Every lazy file shares one load: a second call while the first is on its way gets the same promise, not a
// second <script> (which ran the file twice and drew the page twice).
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

test('Compliance groups: a group count of 100 or more is a wide chip and is not clipped @regression', async ({ page, guard }) => {
  // Bugbot on #1492 via the overseer, 17 Dec 2026
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'compliance');
  const r = await page.evaluate(() => {
    const d = document.createElement('div'); d.innerHTML = compGroups([['Big', '<p>x</p>', 1234], ['Small', '<p>y</p>', 7]], 'zz'); document.getElementById('main').appendChild(d);
    return [...d.querySelectorAll('h3.cg .cnt')].map((c) => [c.textContent, c.classList.contains('wide'), c.scrollWidth <= c.clientWidth + 1]);
  });
  expect(r).toEqual([['1234', true, true], ['7', false, true]]);
});

// SPEED's Compliance profile via the overseer, 17 Dec 2026: the menu file arriving must never build Compliance a second
// time (on real data one build is about 10 s, 61–73 s at 4x CPU). One build per open; the Show select fills its own slot.
test('Compliance groups: one Compliance build per open, also after the menu file arrives @regression', async ({ page, guard }) => {
  await page.route('**/section-menu.js', async (r) => { await new Promise((ok) => setTimeout(ok, 600)); await r.continue(); });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { window.__builds = 0; const f = PAGES.compliance; PAGES.compliance = function () { window.__builds++; return f.apply(this, arguments); }; });
  await page.evaluate(() => go('compliance'));
  await expect(page.locator('#cgSel')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__builds)).toBe(1);
});

// Bugbot on #1478 (19 Dec 2026): a failed menu load left the Show menu empty and every Back to menu inert for the visit.
// Now the slot says so, and Back to menu goes there and loads it again (never a dead end).
test('Compliance groups: a failed menu load says so; Back to menu goes there and loads it again @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource.*503/);
  let n = 0;
  await page.route('**/section-menu.js', (r) => (++n === 1 ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('compliance'));
  const slot = page.locator('[data-sm-slot="cg"]');
  await expect(slot).toContainText('The menu did not load.');
  await page.locator('#cg5 ~ button[data-sm-back]').first().click();
  await expect(slot).toBeInViewport();
  await expect(page.locator('#cgSel')).toBeVisible();
  await expect(page.locator('#cgSel')).toBeFocused();   // Bugbot: the recovered menu has the focus, as a normal Back to menu gives it
  await page.locator('#cgSel').selectOption({ label: 'Rules' });
  await expect(page.locator('#cg4')).toBeInViewport();
  expect(n).toBe(2);
});
