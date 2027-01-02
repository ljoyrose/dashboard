const { test, expect } = require('../support/test');
const { IDS } = require('../support/world');

const RULE = 'BLD-breeding_rule.csv';
const frameOn = (world) => {
  const f = world.files.find((x) => x.name === RULE), add = 'fr1,t,nav.frame,1,2026-01-01,Pretend setting,,,\n';
  if (f) { f.content = f.content.replace(/\n?$/, '\n') + add; f.size = String(f.content.length); }
  else world.file('bld-frame-rule', RULE, 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n' + add, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const withFrame = test.extend({ world: async ({ world }, use) => { frameOn(world); await use(world); } });
const open = async (page) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING, null, { timeout: 60000 });
};
const HEAD = ['Goals', 'Rules', 'SOPs', 'Tasks', 'Records', 'Evidence', 'Reports'];

test('no nav.frame row: the frame stays off and the old bar is unchanged @regression', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).not.toHaveClass(/\bframe-on\b/);
  await expect(page.locator('#nav .fbar')).toHaveCount(0);
  await expect(page.locator('#nav [data-house-more]')).toHaveCount(1);
  await expect(page.locator('#frameSide')).toBeHidden();
});

for (const width of [390, 1400]) {
  withFrame(`frame on at ${width}px: white top bar, the bottom menu is Main plus four, nothing scrolls sideways @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expect(page.locator('html')).toHaveClass(/\bframe-on\b/);
    const bg = await page.locator('header.top').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(document.body).getPropertyValue('--card')]);
    expect(bg[0]).toBe('rgb(255, 255, 255)');
    const bar = page.locator('#nav .fbar .fbt');
    await expect(bar).toHaveCount(5);
    expect(await bar.locator('.fw').evaluateAll((l) => l.map((e) => e.firstChild.textContent))).toEqual(['Main', 'Tasks', 'Records', 'Evidence', 'Reports']);
    await expect(page.locator('#nav [data-house-more]')).toBeHidden();
    await expect(page.locator('header [aria-label="Settings"]')).toBeVisible();
    await expect(page.locator('header [aria-label="Log out"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'This device' })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width >= 768) {
      await expect(page.locator('#frameSide')).toBeVisible();
      const side = await page.locator('#frameSide .fnav .fw').evaluateAll((l) => l.map((e) => e.firstChild.textContent));
      expect(side).toEqual(HEAD.filter((h) => side.includes(h)));
      expect(side.length).toBeGreaterThanOrEqual(6);
    } else {
      await expect(page.locator('#frameSide')).toBeHidden();
      await page.locator('[data-frame-menu]').click();
      await expect(page.locator('#framePanel')).toBeVisible();
      await page.locator('#framePanel .fnav[data-heading="records"]').click();
      await expect(page.locator('#framePanel')).toBeHidden();
      await expect(page.locator('#main')).toHaveAttribute('data-view', 'dogs');
    }
  });
}

withFrame('frame on: selecting never moves the bottom menu words, and the selected heading shows its colour, not a fill @regression', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  const boxes = () => page.locator('#nav .fbt .fw').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  const before = await boxes();
  await page.locator('#nav .fbt[data-heading="records"]').click();
  await expect(page.locator('#nav .fbt[data-heading="records"]')).toHaveAttribute('aria-current', 'page');
  expect(await boxes()).toEqual(before);
  await expect.poll(() => page.locator('#nav .fbt[data-heading="records"]').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector('u')).width])).toEqual(['rgba(0, 0, 0, 0)', '34px']);
});

withFrame('frame on: every view of the old menu is still reachable from a heading @regression', async ({ page }) => {
  await open(page);
  const lost = await page.evaluate(() => {
    const out = [];
    HubNav.SECTIONS.forEach((s) => s.views.forEach((v) => { if (navHas(v) && !FrameView.headingOf(v)) out.push(v); }));
    return out;
  });
  expect(lost).toEqual([]);
});
