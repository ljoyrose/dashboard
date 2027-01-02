const { test: base, expect } = require('../support/test');
const { IDS } = require('../support/world');

const RULE = 'BLD-breeding_rule.csv';
const frameOn = (world) => {
  const f = world.files.find((x) => x.name === RULE), add = 'fr1,t,nav.frame,1,2026-01-01,Pretend setting,,,\n';
  if (f) { f.content = f.content.replace(/\n?$/, '\n') + add; f.size = String(f.content.length); }
  else world.file('bld-frame-rule', RULE, 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n' + add, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const withFrame = base.extend({ world: async ({ world }, use) => { frameOn(world); await use(world); } });
const asOwnerFrame = base.extend({ world: async ({ world }, use) => {
  frameOn(world);
  world.file('fr-fv', 'BLD-field_visibility.csv', 'id,tenant_id,table_name,field_name,audience_id,visible,condition,redaction,set_by,set_on,reason\nfv-t1,ten-x,area,*,aud-staff,yes,,,test,2026-10-16,every row\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  world.file('fr-aud', 'BLD-audience.csv', 'id,code,name,description,is_signed_in,rank,notes\naud-staff,staff,Staff,works here,yes,60,\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  await use(world);
} });
const open = async (page) => {
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING, null, { timeout: 60000 });
};
const HEAD = ['Goals', 'Rules', 'SOPs', 'Tasks', 'Records', 'Evidence', 'Reports'];

base.describe('frame off', () => {
  const test = base;
  test('no nav.frame row: the frame stays off and the old bar is unchanged @regression', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).not.toHaveClass(/\bframe-on\b/);
  await expect(page.locator('#nav .fbar')).toHaveCount(0);
  await expect(page.locator('#nav [data-house-more]')).toHaveCount(1);
  await expect(page.locator('#frameSide')).toBeHidden();
});

});

base.describe('frame on', () => {
  const test = withFrame;
for (const width of [390, 1400]) {
  test(`frame on at ${width}px: white top bar, the bottom menu is Main plus four, nothing scrolls sideways @regression`, async ({ page }) => {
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

test('frame on: selecting never moves the bottom menu words, and the selected heading shows its colour, not a fill @regression', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  const boxes = () => page.locator('#nav .fbt .fw').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  const before = await boxes();
  await page.locator('#nav .fbt[data-heading="records"]').click();
  await expect(page.locator('#nav .fbt[data-heading="records"]')).toHaveAttribute('aria-current', 'page');
  expect(await boxes()).toEqual(before);
  await expect.poll(() => page.locator('#nav .fbt[data-heading="records"]').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector('u')).width])).toEqual(['rgba(0, 0, 0, 0)', '34px']);
});

test('frame on: approved one-word sub-tabs show for Main, Tasks, Records and SOPs, and the animal words come from the settings @regression', async ({ page }) => {
  await open(page);
  const tabs = async (v) => { await page.evaluate((x) => go(x, false), v); return page.locator('#chips .fsub .fw').evaluateAll((l) => l.map((e) => e.firstChild.textContent)); };
  expect(await tabs('map')).toEqual(['Home', 'Decide']);
  expect(await tabs('work')).toEqual(['Due', 'Lists', 'Rota']);
  const rec = await tabs('dogs');
  const animals = await page.evaluate(() => spMany());
  expect(rec.slice(0, 3)).toEqual([animals, 'Site', 'People']);
  for (const t of rec) expect(t.trim().split(/\s+/).length, t).toBe(1);
  await expect(page.locator('#chips .fpages .fpage .fw').first()).toHaveText(new RegExp('^' + animals + '[0-9]*$'));
  await page.evaluate(() => go('areas', false));
  expect(await page.locator('#chips .fpages .fpage .fw').evaluateAll((l) => l.map((e) => e.firstChild.textContent))).toEqual(['Areas', 'Temperatures', 'Archive']);
});

test('frame on: every view of the old menu is still reachable from a heading @regression', async ({ page }) => {
  await open(page);
  const lost = await page.evaluate(() => {
    const out = [];
    HubNav.SECTIONS.forEach((s) => s.views.forEach((v) => { if (navHas(v) && !FrameView.headingOf(v)) out.push(v); }));
    return out;
  });
  expect(lost).toEqual([]);
});

});

base.describe('frame on, owner', () => {
  const test = asOwnerFrame;
test('frame on: an approved Settings name opens its card on the Settings page, open and in view @regression', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await page.locator('header [aria-label="Settings"]').click();
    await expect(page.locator('#main')).toHaveAttribute('data-view', 'admin');
    await page.locator('#chips .fsub', { hasText: 'Devices' }).click();
    await page.locator('#chips .fpage', { hasText: 'This device' }).click();
    const card = page.locator('#adm-saving');
    await expect(card).toBeVisible();
    await expect(card).toBeInViewport();
    await expect(page.locator('#chips .fpage[aria-current]')).toHaveText('This device');
    await expect(page.locator('#chips .fsub[aria-current]')).toHaveText('Devices');
  });

test('frame on: the dot panel is gone, Look opens from the top bar, and the saving card opens in Settings > This device @regression', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  await expect(page.getByRole('button', { name: 'This device' })).toBeHidden();
  await page.locator('header #houseLookBtn').click();
  await expect(page.locator('header [role="dialog"][aria-label="Look"]')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => { const o = frameState(); o.on = false; frameDraw(o); const back = !!document.querySelector('#devicePanel .lookwrap'); o.on = true; frameDraw(o); return back && !!document.querySelector('header .lookwrap'); })).toBe(true);
  await page.locator('header [aria-label="Settings"]').click();
  await page.locator('[data-adm-open="saving"]').click();
  await expect(page.locator('#main [data-frame-sink] #sinkcard h4')).toHaveText(/^Saving on this device: (on|off)$/);
  await expect(page.locator('#main [data-frame-sink]').getByRole('button', { name: 'Switch off here' })).toBeVisible();
});

});

base.describe('frame on, saving', () => {
  const test = withFrame;
test('frame on: a save shows Saved and its time in one place on the top bar, and a refused save does not @regression', async ({ page }) => {
  await open(page);
  await expect(page.locator('header [data-frame-saved]')).toHaveText('');
  await page.evaluate(async () => { sinkSendOne = async () => ({ ok: false, code: 'NO_CODE' }); await sinkSend({ table: 'x', action: 'add', fields: {} }); });
  await expect(page.locator('header [data-frame-saved]')).toHaveText('');
  await page.evaluate(async () => { sinkSendOne = async () => ({ ok: true, result: { status: 'saved', id: 'r1' } }); await sinkSend({ table: 'x', action: 'add', fields: {} }); });
  await expect(page.locator('header [data-frame-saved]')).toHaveText(/^Saved \d/);
  await page.evaluate(() => navPatch());
  await expect(page.locator('header [data-frame-saved]')).toHaveText(/^Saved \d/);
});
});
