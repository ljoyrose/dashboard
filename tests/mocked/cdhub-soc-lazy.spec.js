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

async function noSideways(page, width, text) {
  if (text) await page.addInitScript((t) => localStorage.setItem('dash-look', JSON.stringify({ text: t })), text);
  await page.setViewportSize({ width, height: 900 });
  await page.goto('cdhub/');
  await signIn(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => {
    const long = 'Gentle handling and brushing in the kitchen with the radio on, then a short crate time next to the back door https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefghij/view?usp=drivesdk';
    const dog = (CD.dogs || []).filter((d) => d.area_id && !d.off)[0];
    dog.name = 'Example dog with a very long made up name that runs on well past the edge of a small screen';
    if (CD._byId) CD._byId[dog.id] = dog;
    (T['BLD-check_type.csv'] = T['BLD-check_type.csv'] || []).push({ id: 'cty-enr-w', type_key: 'enrichment', label: 'Enrichment', active: 'true', effective_from: '2020-01-01' });
    (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: 'clg-w', check_type_id: 'cty-enr-w', subject_id: dog.id, note: 'SG1 EG1 | ' + long, happened_at: new Date().toISOString(), outcome: 'ok' });
    window.__socWideDog = dog.id;
    (T['BLD-files.csv'] = T['BLD-files.csv'] || []).push({ id: 'fil-w', kind: 'photo', name: long.replace(/ /g, '_') + '.jpg', mime: 'image/jpeg' });
  });
  await openView(page, 'soc');
  await expect(page.locator('[data-soc-act-goals] [data-soc-goal]').first()).toBeVisible();
  await page.locator('[data-soc-home-pup]').selectOption(await page.evaluate(() => window.__socWideDog));
  await page.locator('[data-soc-act="home"]').click();
  await expect(page.locator('[data-soc-home] .soc-pack')).toBeVisible();
  await expect(page.locator('[data-soc-home] .soc-pack')).toContainText('drive.google.com');
  if (text) expect(await page.evaluate(() => document.documentElement.classList.contains('text-' + 'xl'))).toBe(true);
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const wide = Array.prototype.slice.call(document.querySelectorAll('.soc-page *'))
      .filter((e) => e.getBoundingClientRect().right > vw + 1)
      .map((e) => e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ').join('.') : '') + ' ' + Math.round(e.getBoundingClientRect().right));
    return { sw: document.documentElement.scrollWidth, vw, wide: wide.slice(0, 5) };
  });
  expect(r.wide, 'nothing on the page reaches past the screen edge').toEqual([]);
  expect(r.sw).toBeLessThanOrEqual(r.vw);
}
test('the Socialisation page does not scroll sideways at 412px, with a very long name in a list @regression', ({ page }) => noSideways(page, 412, ''));
test('the Socialisation page does not scroll sideways at 412px with extra large text, with a very long name in a list @regression', ({ page }) => noSideways(page, 412, 'xl'));
test('the Socialisation page does not scroll sideways at 860px, with a very long name in a list @regression', ({ page }) => noSideways(page, 860, ''));
test('the Socialisation page does not scroll sideways at 860px with extra large text, with a very long name in a list @regression', ({ page }) => noSideways(page, 860, 'xl'));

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

test('the Socialisation goal chips show goal names, puppy goals for a litter and adult goals for an adult @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await signIn(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await openView(page, 'soc');
  const box = page.locator('[data-soc-act-goals]');
  await expect(box.locator('[data-soc-goal]:visible')).toHaveCount(8);
  await expect(box.locator('[data-soc-goal="SG6"]')).toHaveText('Physical skills');
  await expect(box.locator('[data-soc-kind="adult"]:visible')).toHaveCount(0);
  await expect(page.locator('[data-soc-adult-goals] [data-soc-goal="EG2"]')).toHaveText('Exercise');
  await box.locator('[data-soc-goal="SG6"]').click();
  await expect(box.locator('[data-soc-goal="SG6"]')).toHaveAttribute('aria-pressed', 'true');
  const adult = await page.evaluate(() => (socView().dogs || []).filter((d) => !d.puppy && !d.litter_id).map((d) => d.id)[0] || '');
  expect(adult).not.toBe('');
  await page.locator('[data-soc-act-litter]').selectOption('');
  await page.locator('[data-soc-pup]').selectOption(adult);
  await expect(box.locator('[data-soc-goal]:visible')).toHaveCount(8);
  await expect(box.locator('[data-soc-kind="puppy"]:visible')).toHaveCount(0);
  await expect(box.locator('[data-soc-goal="SG6"]')).toHaveAttribute('aria-pressed', 'false');
});
