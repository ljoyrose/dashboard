// Room card temperature rows on The round stay put at every width (the owner 2 Dec 2026, a folding phone): closed (about
// 412px) the pm max box ran off the card and "Add photo" sat before "pm"; open (about 860px) am and pm started at
// different places. Each slot is label, min, max, status, photo, every cell in its own column. Invented 27-animal set,
// pretend Google and Drive; one saved "empty" reading and the keep-photo rule on, so every cell is drawn.
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');
const { unfold } = require('../support/fold-open');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;

async function openRound(page, world, width) {
  const add = (name, lines) => { const f = world.files.find((x) => x.name === name && !x.trashed); f.content = f.content.replace(/\n?$/, '\n') + lines.join('\n') + '\n'; f.size = String(f.content.length); };
  add('BLD-breeding_rule.csv', ['br-photo,ten-sample,job.temps_keep_photo,yes,2026-01-01,invented,,,,']);
  add('BLD-area_reading.csv', ['rdg-x1,ten-sample,ar-1,thm-1a,temperature,,,2026-03-10T00:00:00+00:00,2026-03-10T08:00:00Z,sample staff,yes,,typed,']);
  await page.setViewportSize({ width, height: 800 });
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible({ timeout: 20000 });
  await page.goto('cdhub/#/round');
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  await unfold(page.locator('.tmp .tphoto').first());
  await expect(page.locator('.tmp .tphoto').first()).toBeVisible();
}
const rows = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.tmp')).map((g) => {
  const at = (sel) => Array.from(g.querySelectorAll(sel)).map((e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; });
  const c = g.closest('article, section') || g.parentElement;
  return { sl: at('.sl'), min: at('input.tmin'), max: at('input.tmax'), msg: at('.tmsg'), ph: at('.tphoto'), right: Math.round(c.getBoundingClientRect().right), text: g.innerText };
}));
const each = async (page) => { const n = await page.locator('.tmp').count(); const out = []; for (let i = 0; i < n; i++) { await unfold(page.locator('.tmp').nth(i)); await expect(page.locator('.tmp').nth(i)).toBeVisible(); out.push((await rows(page))[i]); } return out; };

for (const width of [360, 412, 860, 1440]) {
  test(`room card temperature rows at ${width}px: am and pm in the same columns, nothing past the card @regression`, async ({ page, world }) => {
    await openRound(page, world, width);
    const all = await each(page);
    expect(all.length).toBeGreaterThan(3);
    for (const g of all) {
      if (width >= 720) for (const k of ['min', 'max', 'msg']) expect(g[k][1].l, `${k}: am and pm start at the same place`).toBe(g[k][0].l);
      else for (const k of ['sl', 'min', 'max', 'msg']) { expect(g[k][1].t, `${k}: am and pm on the same row`).toBe(g[k][0].t); expect(g[k][1].l, `${k}: pm right of am`).toBeGreaterThan(g[k][0].r); }
      if (g.ph.length === 2 && width >= 720) expect(g.ph[1].l, 'photo: am and pm start at the same place').toBe(g.ph[0].l);
      if (g.ph.length === 2 && width < 720) expect(g.ph[1].t, 'photo: am and pm on the same row').toBe(g.ph[0].t);
      const right = Math.max(...g.min.concat(g.max, g.msg, g.ph).map((x) => x.r));
      expect(right, 'nothing runs off the card').toBeLessThanOrEqual(g.right);
      if (g.ph.length) expect(g.ph[0].l, 'the photo button is never before the min box').toBeGreaterThanOrEqual(g.min[0].l);
      if (width >= 720) expect(g.sl[1].t, 'pm comes below the whole am row').toBeGreaterThanOrEqual(Math.max(g.min[0].b, g.max[0].b, g.msg[0].b, g.ph.length ? g.ph[0].b : 0));
      else expect(g.sl[1].l, 'pm starts right of the whole am column').toBeGreaterThanOrEqual(Math.max(g.min[0].r, g.max[0].r, g.msg[0].r, g.ph.length ? g.ph[0].r : 0));
      if (width < 720) {
        expect(g.min[0].t, 'narrow: the label is on its own line').toBeGreaterThanOrEqual(g.sl[0].b);
        expect(g.max[0].t, 'narrow: min and max side by side').toBe(g.min[0].t);
      } else {
        expect(g.min[0].t, 'wide: one line per slot').toBeLessThan(g.sl[0].b);
      }
    }
    // the boxes never move when the status or the photo button changes (a long status, a status gone, no photo button)
    const boxes = () => page.evaluate(() => Array.from(document.querySelectorAll('.tmp input.tmin, .tmp input.tmax')).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }));
    const before = await boxes();
    await page.evaluate(() => { document.querySelectorAll('.tmp .tmsg').forEach((m, i) => { m.textContent = i % 2 ? '' : 'Saved 16:00 · max lower than min, tell the owner'; }); document.querySelectorAll('.tmp .tphoto').forEach((p, i) => { if (i % 2) p.remove(); else p.innerHTML = '<span class="mut">Photo waiting to send</span>'; }); });
    expect(await boxes(), 'min and max keep their place and width when the status or photo changes').toEqual(before);
    const photo = [];
    for (let i = 0; i < await page.locator('.tmp .tphoto').count(); i++) { await unfold(page.locator('.tmp .tphoto').nth(i)); await expect(page.locator('.tmp .tphoto').nth(i)).toBeVisible(); photo.push(await page.locator('.tmp .tphoto').nth(i).evaluate((e) => Math.round(e.getBoundingClientRect().left))); }
    if (width >= 720) expect(new Set(photo).size, 'the photo column is in the same place on every card').toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
