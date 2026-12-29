// Socialisation loads when it is needed (16 Dec 2026). soc-plan.js (about 93 KB) and soc-page.js used to load with every
// CD Hub open and every staff page open. Now: Home asks for them after the read only when a litter is current, the
// Socialisation page and a job box wait for them, and the staff job list fetches soc-plan.js the first time a
// socialisation or enrichment job is on it. Invented rows only.
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { openView } = require('../support/tabs');
const test = base;

const SOC = /\/cdhub\/soc-(plan|page)\.js(\?|$)/;
const signIn = async (page) => {
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
function watch(page) {
  const asked = [];
  page.on('request', (r) => { if (SOC.test(r.url())) asked.push(new URL(r.url()).pathname.split('/').pop()); });
  return asked;
}

base.describe('no litter on site', () => {
  const test = base.extend({ world: async ({}, use) => {
    const d = buildWorld({ bld: { skip: ['BLD-litter.csv'] } });
    d.file('bld-litter-none', 'BLD-litter.csv', 'id,dam_subject_id,sire_subject_id,born_on,notes\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
    return use(d);
  } });

  test('CD Hub opens without soc-plan.js when no litter is current; the Socialisation page fetches it @regression', async ({ page }) => {
    const asked = watch(page);
    await page.goto('cdhub/');
    await signIn(page);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    await page.waitForTimeout(2600);   // socSoon would ask 2 s after the page load
    expect(await page.evaluate(() => currentLitters().length)).toBe(0);
    expect(asked, 'nothing of the socialisation page is fetched on open').toEqual([]);
    expect(await page.evaluate(() => typeof BLDSocPlan)).toBe('undefined');
    await openView(page, 'soc');
    await expect(page.locator('.soc-page')).toBeVisible();
    expect(asked).toEqual(['soc-plan.js', 'soc-page.js']);
  });
});

base('with a litter on site, Home fetches soc-plan.js after the read and lists the overdue goals', async ({ page }) => {
  const asked = watch(page);
  await page.goto('cdhub/');
  await signIn(page);
  await expect.poll(() => asked.length).toBe(2);
  await expect.poll(() => page.evaluate(() => needsToday().some((x) => /socialisation goal/.test(x.title)))).toBe(true);
  await expect(page.locator('[data-hm="needs"] .hm-head .cnt')).toHaveText('7');   // the count on Main includes it once loaded
});

base('a tab redraw keeps an unchanged tab and redraws one whose late mark alone changed @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await signIn(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  const r = await page.evaluate(() => {
    navPatch();
    const tabs = () => Array.prototype.slice.call(document.querySelectorAll('#nav > *'));
    const before = tabs(), list = needsToday();
    const anyLate = list.some((x) => x.tone === 'late');
    CD._needs.list = list.map((x) => Object.assign({}, x, { tone: anyLate ? 'due' : 'late' }));   // same count, late mark flips
    navPatch();
    const after = tabs(), fresh = document.createElement('div');
    fresh.innerHTML = navHtml();
    const strip = (e) => { const c = e.cloneNode(true); c.removeAttribute('aria-current'); c.removeAttribute('aria-label'); return c.outerHTML; };   // both are set on the live tab after drawing
    const main = after.findIndex((e) => e.dataset.go === 'map' || e.dataset.section === 'main' || e.querySelector('[data-go="map"]'));
    return { n: list.length, kept: after.filter((e, i) => e === before[i]).length, total: after.length,
      same: after.every((e, i) => strip(e) === strip(fresh.children[i])), mainNew: main >= 0 && after[main] !== before[main] };
  });
  expect(r.n, 'the world has something waiting').toBeGreaterThan(0);
  expect(r.same, 'every tab matches a fresh draw').toBe(true);
  expect(r.mainNew, 'the tab whose late mark changed is redrawn').toBe(true);
  expect(r.kept, 'the other tabs are left as they are').toBe(r.total - 1);
});

test('the Socialisation litter pick shows the litter name, picks a sole litter and shows its gap @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await signIn(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  const want = await page.evaluate(() => currentLitters().map((l) => ({ id: l.id, name: litName(l) })));
  expect(want.length).toBe(1);
  await openView(page, 'soc');
  const pick = page.locator('[data-soc-litter]');
  await expect(pick).toHaveValue(want[0].id);
  await expect(pick.locator('option:checked')).toHaveText(want[0].name);
  await expect(page.locator('[data-soc-act-litter]')).toHaveValue(want[0].id);
  await expect(page.locator('[data-soc-out] p').first()).toBeVisible();
  await pick.selectOption('');
  await expect(page.locator('[data-soc-out]')).toBeEmpty();
  await pick.selectOption(want[0].id);
  await expect(page.locator('[data-soc-out] p').first()).toBeVisible();
});
