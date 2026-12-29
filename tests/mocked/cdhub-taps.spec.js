// CD Hub: small controls that used to do nothing when tapped (found by the click-crawl, 13 Nov 2026).
// Invented sample rows only. Nothing is saved anywhere.
const { test, expect } = require('../support/test');
const { tabClick, compOpen } = require('../support/tabs');
const { openDevice } = require('../support/fold-open');

const signIn = async (page) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
const open = async (page, id) => {
  await tabClick(page, `#nav button[data-go="${id}"]`);
  await expect(page.locator(`#nav button[data-go="${id}"]`)).toHaveAttribute('aria-current', 'page');
};

test.describe('CD Hub: every small control answers a tap', () => {
  test('an (i) says its words when tapped or pressed, and puts them away on the second tap', async ({ page }) => {
    await signIn(page);
    await open(page, 'dogs');
    await page.locator('[data-fpanel="fp-dogs"]').click();
    const i = page.locator('#fp-dogs .info');
    await expect(i).toHaveAttribute('role', 'button');
    await expect(i).toHaveAttribute('aria-expanded', 'false');
    await i.click();
    const note = page.locator('#fp-dogs .infonote');
    await expect(note).toBeVisible();
    await expect(note).toHaveText('Select a status to filter, All to clear. Collected and deceased are hidden until you select them.');
    await expect(i).toHaveAttribute('aria-expanded', 'true');
    await i.click();
    await expect(note).toHaveCount(0);
    await i.focus();
    await page.keyboard.press('Enter');
    await expect(note).toBeVisible();
    await page.keyboard.press(' ');
    await expect(note).toHaveCount(0);

    // the (i) the page makes from a help list answers the same way, and the tap stays on this screen
    await page.evaluate(() => { document.getElementById('main').insertAdjacentHTML('afterbegin', '<div data-open-row id="tapRow"><a class="house-open" href="#/work">Sample row</a><ul class="notes"><li>Sample help words.</li></ul></div>'); });
    const made = page.locator('#tapRow .info');
    await expect(made).toHaveAttribute('role', 'button');
    await made.click();
    await expect(page.locator('#tapRow .infonote')).toHaveText('Sample help words.');
    await expect(page).toHaveURL(/#\/dogs$/);   // the row's own link was not pressed
  });

  test('Clear filters is off until there is something to clear, on Dogs and on SOPs', async ({ page }) => {
    await signIn(page);
    await open(page, 'dogs');
    await page.locator('[data-fpanel="fp-dogs"]').click();
    const clear = page.locator('#clr');
    await expect(clear).toBeDisabled();
    await page.locator('#fs').selectOption('Female');
    await expect(clear).toBeEnabled();
    await clear.click();
    await expect(page.locator('#fs')).toHaveValue('');
    await expect(clear).toBeDisabled();
    await page.locator('#q').fill('Test');
    await expect(clear).toBeEnabled();
    await clear.click();
    await expect(page.locator('#q')).toHaveValue('');
    await expect(clear).toBeDisabled();
    await page.locator('.sfb[data-code="CL"]').click();   // a status chip counts as a filter
    await expect(clear).toBeEnabled();
    await clear.click();
    await expect(clear).toBeDisabled();

    await open(page, 'sops');
    await page.locator('[data-fpanel="fp-sops"]').click();
    const sopClear = page.locator('#sopclr');
    await expect(sopClear).toBeDisabled();
    await page.locator('#sopq').fill('clean');
    await expect(sopClear).toBeEnabled();
    await sopClear.click();
    await expect(page.locator('#sopq')).toHaveValue('');
    await expect(sopClear).toBeDisabled();
  });

  test('a screen that is switched off is not offered: no button, link or Next leads to it', async ({ page }) => {
    await signIn(page);
    await open(page, 'today');
    // Switch Litters off the way a hide does it (the page function stays; the id leaves the wired list).
    const wired = await page.evaluate(() => !!PAGES.litters);
    await page.evaluate(() => { delete PAGES.litters; go('today', false); });
    await expect(page.locator('#main [data-go="litters"]')).toHaveCount(0);
    await page.evaluate(() => go('dogs', false));
    await expect(page.locator('#chips [data-go="litters"]')).toHaveCount(0);
    const line = page.locator('.dc[data-dog="sub-test-dog-1"] .litc');
    await expect(line).toContainText('1 litter');
    await expect(line.locator('a')).toHaveCount(0);
    await expect(page.locator('#chips .hchip')).not.toHaveCount(0);
    for (const b of await page.locator('#chips [data-go]').all()) expect(await page.evaluate((id) => !!PAGES[id], await b.getAttribute('data-go'))).toBe(true);
    test.info().annotations.push({ type: 'note', description: wired ? 'Litters is still wired on this branch (PR 472 not merged): the test switched it off itself' : 'Litters is already switched off' });
  });

  test('after Skip to content, a section heading still folds when tapped', async ({ page }) => {
    await signIn(page);
    await open(page, 'work');
    await page.locator('a.skip').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    const card = page.locator('#needsCard'), chevron = card.locator('.house-fold').first();
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#main h2').first().click();   // the focus leaves the page body, as it does on any tap
    await card.locator('[data-fold-row]').click({ position: { x: 150, y: 10 } });
    await expect(chevron).toHaveAttribute('aria-expanded', 'false');
    await card.locator('[data-fold-row]').click({ position: { x: 150, y: 10 } });
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
  });

  test('a 360px phone: Compliance and The round do not scroll sideways', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page);
    for (const id of ['compliance', 'round']) {
      await open(page, id);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, id + ' is ' + over + 'px wider than the screen').toBeLessThanOrEqual(0);
    }
  });

  test('a rule with no start date says so in plain words (no column name on screen)', async ({ page }) => {
    await signIn(page);
    await page.evaluate(() => { T['BLD-declaration.csv'] = [{ id: 'd1', declaration_key: 'sample.rule', version: '1', effective_from: '', effective_to: '' }]; CD._built = (CD._built || 0) + 1; CD._needs = null; go('compliance', false); });
    await expect(page.locator('#main')).toContainText('Sample rule: a version has no start date');   // 4 Dec 2026: the rule in plain words, no key
    await expect(page.locator('#main')).not.toContainText('effective_from');
  });
});

// Found by the hover test on 20 Nov 2026 (JOB CDH-HT.1): the "choose a rule" list on Compliance was the one list on the
// hub with no hover fill. House rule: hover shows the pale grey fill plus a thin quiet grey line.
test('Compliance: the "choose a rule" list shows the pale grey fill and the thin grey line on hover', async ({ page }) => {
  await signIn(page);
  await open(page, 'compliance');
  await compOpen(page, 'compAdd');
  const list = page.locator('#brKey');
  await expect(list).toBeVisible({ timeout: 15000 });
  const grey = await page.evaluate(() => { const p = document.createElement('i'); p.style.cssText = 'position:absolute;left:-99px;background:var(--hov);color:var(--hov-line)'; document.getElementById('main').appendChild(p); const c = [getComputedStyle(p).backgroundColor, getComputedStyle(p).color]; p.remove(); return c; });
  await list.scrollIntoViewIfNeeded();
  await list.hover();
  await expect(list).toHaveCSS('background-color', grey[0]);
  await expect(list).toHaveCSS('outline-style', 'solid');
  await expect(list).toHaveCSS('outline-width', '1px');
  await expect(list).toHaveCSS('outline-color', grey[1]);
});

// Found by the click-crawl on 20 Nov 2026 (JOB CDH-HT.1): Sign out pressed while the hub was still reading left an error
// card ("Sign in again") or a blank page where the sign-in card should be, because the unfinished read carried on.
test('Sign out while the hub is still reading: the sign-in card stays and nothing is read back in @regression', async ({ page }) => {
  await signIn(page);
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  // hold every file read until the test lets go
  let letGo; const gate = new Promise((r) => { letGo = r; });
  await page.route(/googleapis\.com\/drive\/v3\/files\/[\w-]+\?alt=media/, async (route) => { await gate; await route.fallback(); });
  await page.locator('#cdRefresh').click();          // Refresh reads again behind what is on screen
  await page.waitForTimeout(300);                    // the read has started and is held
  await openDevice(page);
  await page.locator('#cdSignout').click();
  await expect(page.locator('#signinbtn')).toBeVisible();
  letGo();
  await page.waitForTimeout(1200);                   // the held reads come back (answered or refused)
  await expect(page.locator('#signinbtn')).toBeVisible();
  await expect(page.locator('#nav')).toBeEmpty();
  expect(await page.evaluate(() => ({ state: LOAD.state, tables: Object.keys(T).length }))).toEqual({ state: 'signin', tables: 0 });
});
