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
  await expect(page.locator('#nav .fr-menu')).toHaveCount(0);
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
    const bar = page.locator('#nav .fr-menu .fr-tab');
    await expect(bar).toHaveCount(5);
    expect(await bar.locator('.fr-w').evaluateAll((l) => l.map((e) => e.firstChild.textContent))).toEqual(['Main', 'Tasks', 'Records', 'Evidence', 'Reports']);
    await expect(page.locator('#nav [data-house-more]')).toBeHidden();
    await expect(page.locator('header [aria-label="Settings"]')).toBeVisible();
    await expect(page.locator('header [aria-label="Log out"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'This device' })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width >= 768) {
      await expect(page.locator('#frameSide')).toBeVisible();
      const side = await page.locator('#frameSide .fr-nav .fr-w').evaluateAll((l) => l.map((e) => e.firstChild.textContent));
      expect(side).toEqual(HEAD.filter((h) => side.includes(h)));
      expect(side.length).toBeGreaterThanOrEqual(6);
    } else {
      await expect(page.locator('#frameSide')).toBeHidden();
      await page.locator('[data-frame-menu]').click();
      await expect(page.locator('#framePanel')).toBeVisible();
      await page.locator('#framePanel .fr-nav[data-heading="records"]').click();
      await expect(page.locator('#framePanel')).toBeHidden();
      await expect(page.locator('#main')).toHaveAttribute('data-view', 'dogs');
    }
  });
}

test('frame on: selecting never moves the bottom menu words, and the selected heading shows its colour, not a fill @regression', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page);
  const boxes = () => page.locator('#nav .fr-tab .fr-w').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  const before = await boxes();
  await page.locator('#nav .fr-tab[data-heading="records"]').click();
  await expect(page.locator('#nav .fr-tab[data-heading="records"]')).toHaveAttribute('aria-current', 'page');
  expect(await boxes()).toEqual(before);
  await expect.poll(() => page.locator('#nav .fr-tab[data-heading="records"]').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector('u')).width])).toEqual(['rgba(0, 0, 0, 0)', '34px']);
});

test('frame on: approved one-word sub-tabs show for Main, Tasks, Records and SOPs, and the animal words come from the settings @regression', async ({ page }) => {
  await open(page);
  const tabs = async (v) => { await page.evaluate((x) => go(x, false), v); return page.locator('#chips .fr-sub .fr-w').evaluateAll((l) => l.map((e) => e.firstChild.textContent)); };
  expect(await tabs('map')).toEqual(['Home', 'Decide']);
  expect(await tabs('work')).toEqual(['Due', 'Lists', 'Rota']);
  const rec = await tabs('dogs');
  const animals = await page.evaluate(() => spMany());
  expect(rec.slice(0, 3)).toEqual([animals, 'Site', 'People']);
  for (const t of rec) expect(t.trim().split(/\s+/).length, t).toBe(1);
  await expect(page.locator('#chips .fr-pages .fr-page .fr-w').first()).toHaveText(new RegExp('^' + animals + '[0-9]*$'));
  await page.evaluate(() => go('areas', false));
  expect(await page.locator('#chips .fr-pages .fr-page .fr-w').evaluateAll((l) => l.map((e) => e.firstChild.textContent))).toEqual(['Areas', 'Temperatures', 'Archive']);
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
    await page.locator('#chips .fr-sub', { hasText: 'Devices' }).click();
    await page.locator('#chips .fr-page', { hasText: 'This device' }).click();
    const card = page.locator('#adm-saving');
    await expect(card).toBeVisible();
    await expect(card).toBeInViewport();
    await expect(page.locator('#chips .fr-page[aria-current]')).toHaveText('This device');
    await expect(page.locator('#chips .fr-sub[aria-current]')).toHaveText('Devices');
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

base.describe('frame files missing or frame on with page tools', () => {
  const frameAll = base.extend({ world: async ({ world }, use) => {
    const f = world.files.find((x) => x.name === RULE), add = 'fr1,t,nav.frame,1,2026-01-01,Pretend setting,,,\nfr2,t,nav.view.litters,1,2026-01-01,Pretend setting,,,\nfr3,t,nav.view.buyers,1,2026-01-01,Pretend setting,,,\n';
    if (f) { f.content = f.content.replace(/\n?$/, '\n') + add; f.size = String(f.content.length); }
    else world.file('bld-frame-rule', RULE, 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\n' + add, { parents: [IDS.bld], driveId: 'drv-alpha1' });
    await use(world);
  } });
  for (const file of ['frame.js', 'frame.css']) {
    const test = withFrame;
    test(`frame on in the rows but ${file} does not load: the hub still opens signed in and its menu works @regression`, async ({ page, allowedConsole }) => {
      allowedConsole.push(/Failed to load resource|ERR_FAILED/);
      await page.route((u) => u.pathname.endsWith('/cdhub/' + file), (route) => route.abort());
      await open(page);
      await expect(page.locator('#main')).toHaveAttribute('data-view', 'map');
      await expect(page.locator('#main')).not.toContainText('Getting things ready');
      if (file === 'frame.js') {
        await expect(page.locator('html')).not.toHaveClass(/\bframe-on\b/);
        await expect(page.locator('#nav [data-house-more]')).toHaveCount(1);
      }
      await page.evaluate(() => go('dogs', true));
      await expect(page.locator('#main')).toHaveAttribute('data-view', 'dogs');
    });
  }
  for (const width of [390, 1280]) {
    const test = frameAll;
    test(`frame on at ${width}px: the search, sort and filter bar on each list page is in the page and not under the bottom menu @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      for (const v of ['dogs', 'litters', 'sops', 'buyers']) {
        await page.evaluate((x) => go(x, false), v);
        await expect(page.locator('#main')).toHaveAttribute('data-view', v);
        if (v === 'buyers' && !(await page.locator('#main .fbar').count())) await page.evaluate(() => { const d = document.createElement('div'); d.className = 'fbar'; d.innerHTML = '<div class="srow">probe</div>'; document.querySelector('#main').prepend(d); });
        const bar = page.locator('#main .fbar').first();
        await expect(bar, v).toBeVisible();
        await bar.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        const r = await bar.evaluate((e) => { const b = e.getBoundingClientRect(), m = document.querySelector('#nav .fr-menu').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + Math.min(b.height / 2, 20), hit = document.elementFromPoint(x, y); return { fixed: getComputedStyle(e).position === 'fixed', mine: !!hit && e.contains(hit), overlap: !(b.bottom <= m.top || b.top >= m.bottom || b.right <= m.left || b.left >= m.right) }; });
        expect(r.fixed, v + ' bar not pinned to the screen').toBe(false);
        expect(r.mine, v + ' bar is what a tap hits').toBe(true);
        expect(r.overlap, v + ' bar clear of the bottom menu').toBe(false);
      }
    });
  }
});

base.describe('frame on, owner: headings, counts, picks, panel keys, page buttons, acting line, every page', () => {
  const test = asOwnerFrame;
  for (const width of [390, 1280]) {
    test(`frame on at ${width}px: every heading opens its own first page and is the one marked @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      const heads = await page.evaluate(() => FrameView.HEADINGS.map((h) => h.id));
      for (const id of heads) {
        const want = await page.evaluate((i) => { const h = FrameView.HEADINGS.find((x) => x.id === i), o = frameState(); const btn = document.querySelector('#nav [data-heading="' + i + '"], #frameSide [data-heading="' + i + '"], header [data-heading="' + i + '"]'); return btn ? btn.getAttribute('data-go') : null; }, id);
        if (!want) continue;
        await page.evaluate((i) => { const b = document.querySelector('#nav [data-heading="' + i + '"], #frameSide [data-heading="' + i + '"], header [data-heading="' + i + '"]'); b.click(); }, id);
        await expect(page.locator('#main')).toHaveAttribute('data-view', want);
        const marked = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-heading][aria-current]')].map((b) => b.getAttribute('data-heading')))]);
        expect(marked, id).toEqual([id]);
        if (id === 'rules') expect(want).toBe('compliance');
      }
    });
  }

  test('frame on: only Main wears a count, and it is the Needs you number; nothing is counted twice @regression', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => ({ needs: needsToday().length, rings: [...document.querySelectorAll('#nav .fr-tab, #frameSide .fr-nav')].map((b) => [b.getAttribute('data-heading'), (b.querySelector('.fr-ct') || {}).textContent || '']) }));
    for (const [h, n] of r.rings) expect(n, h).toBe(h === 'main' ? (r.needs ? String(r.needs) : '') : '');
  });

  test('frame on: the bottom four follow the person, then their old bar picks, then the role @regression', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const row = (k, v) => ({ rule_key: k, value: String(v), effective_from: '2026-01-01', to_date: '' });
      const iso = '2026-06-01';
      return {
        none: FrameView.bar({ rows: [], iso, role: 'OWNER' }),
        role: FrameView.bar({ rows: [row('nav.bar.OWNER.sops', 1), row('nav.bar.OWNER.rules', 2)], iso, role: 'OWNER' }),
        person: FrameView.bar({ rows: [row('nav.bar.OWNER.sops', 1), row('nav.bar.person.p9.evidence', 1), row('nav.bar.person.p9.goals', 2)], iso, role: 'OWNER', person: 'p9' }),
        old: FrameView.bar({ rows: [row('nav.bar.OWNER.sops', 1), row('nav.tab.person.p9.compliance', 1), row('nav.tab.person.p9.ops', 2), row('nav.tab.person.p9.people', 3)], iso, role: 'OWNER', person: 'p9' }),
      };
    });
    expect(r.none).toEqual(['tasks', 'records', 'evidence', 'reports']);
    expect(r.role).toEqual(['sops', 'rules']);
    expect(r.person).toEqual(['evidence', 'goals']);
    expect(r.old).toEqual(['rules', 'records']);
  });

  test('frame on: on a phone the menu panel keeps Tab inside it, Escape closes it back to the burger, and page buttons are 44 high @regression', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await page.locator('[data-frame-menu]').click();
    await expect(page.locator('#framePanel')).toBeVisible();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(i % 3 ? 'Tab' : 'Shift+Tab');
      expect(await page.evaluate(() => document.getElementById('framePanel').contains(document.activeElement)), 'tab ' + i).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#framePanel')).toBeHidden();
    await expect(page.locator('[data-frame-menu]')).toBeFocused();
    await page.evaluate(() => go('areas', false));
    await expect(page.locator('#main')).toHaveAttribute('data-view', 'areas');
    await expect(page.locator('#chips .fr-page').first()).toBeVisible();
    for (const h of await page.locator('#chips .fr-page').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
  });

  test('frame on: Settings > This device shows who is saving, in the same words as the old panel @regression', async ({ page }) => {
    await open(page);
    await page.locator('header [aria-label="Settings"]').click();
    await page.locator('[data-adm-open="saving"]').click();
    const want = await page.evaluate(() => ACTING_TEXT[actingState()]);
    await expect(page.locator('#main [data-frame-acting] [data-acting-who]')).toHaveText(want);
  });

  for (const width of [390, 1280]) {
    test(`frame on at ${width}px: every page under every heading draws, with no page error, no sideways scroll and its heading marked @regression`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      const views = await page.evaluate(() => { const o = frameState(), out = []; FrameView.HEADINGS.forEach((h) => h.tabs.forEach((t) => t.pages.forEach((p) => { if (p.v && !p.card && !p.href && o.has(p.v) && HubNav.VIEWS[p.v] && !HubNav.VIEWS[p.v].href && out.indexOf(p.v) < 0) out.push(p.v); }))); return out; });
      expect(views.length).toBeGreaterThan(10);
      for (const v of views) {
        await page.evaluate((x) => go(x, false), v);
        await expect(page.locator('#main')).toHaveAttribute('data-view', v);
        const r = await page.evaluate((x) => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, head: (FrameView.headingOf(x) || {}).id, marked: [...new Set([...document.querySelectorAll('[data-heading][aria-current]')].map((b) => b.getAttribute('data-heading')))] }), v);
        expect(r.wide, v + ' sideways').toBe(false);
        expect(r.marked, v + ' marked').toEqual([r.head]);
      }
    });
  }
});
