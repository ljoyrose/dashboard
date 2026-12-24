// Bottom tabs (the owner's picks, 2 Nov 2026): at most 6 tabs, the other views sit in the More menu. A person opens More first to reach
// one of those, so the tests do the same.
const MORE = 'nav.house-tabs [data-house-more]';
const shutIn = (t) => t.evaluate((e) => { const m = e.closest('.house-more'); return !!m && m.hidden; });

/** Clicks a tab or a view under More (opening More first only when the view sits in its shut menu). */
async function tabClick(page, sel, opts) {
  const t = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await t.waitFor({ state: 'attached' });
  // The tab bar can be drawn again between the More check and the click (a late read redraws it and shuts More), which left
  // the click waiting on a hidden item until the test timed out. So check again and retry, a few short tries.
  for (let i = 0; i < 5; i++) {
    if (await shutIn(t)) await page.locator(MORE).click();
    try { await t.click({ ...(opts || {}), timeout: 3000 }); break; } catch (e) { if (i === 4) throw e; }
  }
  // Compliance is drawn with its sub-menu: wait for it, so a test never clicks before the tabs are there
  if (typeof sel === 'string' && /data-go="compliance"/.test(sel)) await page.locator('.ctabs').waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
}

/** Compliance: shows the section `id` the way a person does, by its sub-menu tab, then opens its fold if it is shut. */
async function compOpen(page, id) {
  const panel = page.locator('[data-ctab-panel]').filter({ has: page.locator('#' + id) });
  const k = await panel.getAttribute('data-ctab-panel');
  const t = page.locator('[data-ctab="' + k + '"]');
  if ((await t.getAttribute('aria-selected')) !== 'true') await t.click();
  const d = page.locator('#' + id + ' > details.compfold');
  if ((await d.count()) && !(await d.evaluate((e) => e.open))) await d.locator('> summary').click();
}

/** Presses Tab until `target` has the focus, the way a keyboard user gets there: a view under More is reached by tabbing to More,
 *  pressing Enter (the menu opens and takes the focus) and tabbing on inside the menu. Returns true when reached. */
async function tabTo(page, target, max = 150) {
  const t = typeof target === 'string' ? page.locator(target).first() : target;
  await t.waitFor({ state: 'attached' });
  const focused = (l) => l.evaluate((e) => e === document.activeElement);
  if (await shutIn(t)) {
    const more = page.locator(MORE);
    let got = false;
    for (let i = 0; i < max && !got; i++) { await page.keyboard.press('Tab'); got = await focused(more); }
    if (!got) return false;
    await page.keyboard.press('Enter');
    if (await focused(t)) return true;
  }
  for (let i = 0; i < max; i++) { if (await focused(t)) return true; await page.keyboard.press('Tab'); }
  return focused(t);
}
/** Opens a hub view: by its tab or More item when it has one, else by its direct link (#/id). the owner 13 Nov 2026: Table map and
 *  Assocs are off the More menu but still open by link. */
async function openView(page, id) {
  const { expect } = require('@playwright/test');
  const b = page.locator(`#nav [data-go="${id}"]`);
  if (await b.count()) {
    await tabClick(page, b.first());
    await expect(b.first()).toHaveAttribute('aria-current', 'page');
  } else {
    await page.evaluate((h) => { location.hash = h; }, '#/' + id);
    await expect(page).toHaveURL(new RegExp('#/' + id + '$'));
  }
}
module.exports = { tabClick, tabTo, openView, compOpen, MORE };
