// ONLY SHOW IF PROBLEM (4 Dec 2026, the owner: "Only show if problem, apply to all"). On a list of checks a failing check
// shows in full; the passing ones are one line, "All N checks OK", with Details to open them. Invented checks only.
const { test, expect } = require('../support/test');
test.use({ viewport: { width: 390, height: 844 } });

test('Data checks show only the problems: all pass is one line with the right count, one fail shows in full beside All N-1 others OK, and Details opens @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof checksCard === 'function' && typeof LOAD !== 'undefined' && LOAD.state === 'ok');
  const draw = (fail) => page.evaluate((f) => {
    const list = ['dob', 'chip', 'cabin', 'litters', 'tables'].map((k) => ({ k, ok: k !== f, msg: k === f ? 'needs a look' : 'fine' }));
    window.checks = () => list;
    let host = document.getElementById('zz-ck'); if (!host) { host = document.createElement('div'); host.id = 'zz-ck'; document.body.prepend(host); }   // outside #main: the hub redraws #main after loading
    host.innerHTML = checksCard();
  }, fail);
  await draw('');
  const card = page.locator('#zz-ck #checksCard');
  await expect(card.locator('[data-ck-ok]')).toHaveText('✓All 5 checks OK');
  await expect(card.locator('.ckrow.bad')).toHaveCount(0);
  await expect(card.locator('details.ck-more .ckrow')).toHaveCount(5);
  await expect(card.locator('details.ck-more .ckrow').first()).toBeHidden();   // folded
  await draw('chip');
  await expect(card.locator(':scope > .ckrow.bad')).toHaveCount(1);   // the problem in full, outside the fold
  await expect(card.locator(':scope > .ckrow.bad')).toContainText('needs a look');
  await expect(card.locator('[data-ck-ok]')).toHaveText('✓All 4 others OK');
  await card.locator('details.ck-more > summary').click();
  await expect(card.locator('details.ck-more .ckrow')).toHaveCount(4);
  await expect(card.locator('details.ck-more .ckrow').first()).toBeVisible();
});
