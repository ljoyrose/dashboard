// The bottom tab bar (the owner's picks, 2 Nov 2026): the SAME bar on all 8 pages, at 1280 and at 390.
// One row, 70px high, at most 6 tabs, Main first, Decide second where a hub has it, More always last (the other views sit in its
// menu). Each tab is an icon above one word (or two capitalised words), a real link or button with a name. At rest: grey icon,
// no ring, no fill, a short grey line. Hover and selected: the icon takes the tab's colour and the line widens; the 1px ring round
// the icon shows only on hover, focus and press. Counts: top-right corner, ring only, no fill (on a phone: a rose or grey dot by
// the icon, the owner's pick b). Nothing scrolls sideways.
// Pretend Google, Drive and Sheets; every row is invented.
const { test, expect } = require('../support/test');
const { HUBS, setLook } = require('../support/hubs');

const ALL = {
  ...HUBS,
  estate: {
    url: 'estate/',
    async open(page) {
      await page.goto('estate/#/home');
      await page.locator('#view [data-action="signin"]').click();
      await expect(page.locator('header #signin')).toHaveAttribute('aria-label', 'Sign out');
    },
  },
};
// What each hub's bar shows, in order, and what sits under More (the owner's picks; the first is Main, More is always last).
const PLAN = {
  home: { tabs: ['Main', 'Decide', 'Do', 'More'], more: ['Drives', 'Bin', 'Money', 'Actions minutes', 'Tech', 'Changes'], out: ['MOVE'] }, // Decide + Do: Dashboard Main (2 Nov); Money + Actions minutes moved off Main; Tech (TECH-HUB-1); MOVE is a link out (new tab)
  money: { tabs: ['Main', 'Money', 'Do', 'Dates', 'Accountant', 'More'], phone: ['Main', 'Money', 'Do', 'Dates', 'Acct', 'More'], more: ['Control'] },
  marketplace: { tabs: ['Main', 'Decide', 'Do', 'Reply', 'New Stock', 'More'], phone: ['Main', 'Decide', 'Do', 'Reply', 'Stock', 'More'], more: ['Insights'] },
  studio: { tabs: ['Main', 'Decide', 'Do', 'Line', 'More'], more: ['Kits'] },
  factory: { tabs: ['Main', 'Decide', 'Do', 'Rooms', 'More'], more: ['Today', 'Docs', 'Mine'] }, // Mine: the old Main list (#/me/all) after Main became the hub Main (the owner, 2 Nov)
  cdhub: { tabs: ['Main', 'Compliance', 'Records', 'People', 'More'], more: ['Today', 'Do', 'Decide', 'Socialisation', 'Items', 'Yearly print', 'Litters', 'Areas', 'The round', 'SOPs', 'Temps', 'Rota', 'Enquiries'] }, // menu option A (the owner 14 Nov 2026); Socialisation is the programme log
  food: { tabs: ['Main', 'Invoices', 'Orders', 'Products', 'More'], more: ['Do', 'Review', 'Brands', 'GA'] }, // Do + Review: the cards and growth moved off Main (2 Nov)
  estate: { tabs: ['Main', 'Do', 'Shops', 'More'], more: ['All', 'Unchecked', 'DNS & Email', 'Access'] }, // All: the old Home list after Main became the hub Main (2 Nov); DNS & Email: JOB 6.3 (12 Nov)
};
// phone: the words a phone shows where the owner chose a short one (2 Nov 2026: Accountant = Acct, New Stock = Stock); the name keeps the full word.
// Each tab's colour (the owner's LJR7 slots): Main 1, Decide 2 (red), Do 4 (yellow), More 0 (grey).
const SLOT = { Main: '1', Decide: '2', Do: '4', More: '0', Orders: '4', SOPs: '6' };
const TRANSPARENT = /^(transparent|rgba\(0, 0, 0, 0\))$/;

function measureBar() {
  const nav = [...document.querySelectorAll('nav.house-tabs')].find((n) => n.getBoundingClientRect().height > 0);
  if (!nav) return null;
  const nr = nav.getBoundingClientRect();
  const cs = (e) => getComputedStyle(e);
  const tabs = [...nav.querySelectorAll(':scope > .ht, :scope > .ht-more > .ht')];
  return {
    navs: document.querySelectorAll('nav.house-tabs').length,
    height: nr.height, bottom: nr.bottom, win: innerHeight, winW: innerWidth,
    pageW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth, navScroll: nav.scrollWidth - nav.clientWidth,
    card: cs(document.body).getPropertyValue('--card').trim(),
    tabs: tabs.map((t) => {
      const r = t.getBoundingClientRect(), hic = t.querySelector(':scope > .hic'), label = t.querySelector(':scope > .htl'), bar = t.querySelector(':scope > .bar'), n = t.querySelector(':scope > .n, :scope > .cnt');
      const lr = label.getBoundingClientRect(), ir = hic.getBoundingClientRect();
      return {
        tag: t.tagName, word: label.innerText.trim(), full: (label.querySelector(':scope > .htl-long') || label).textContent.trim(), slot: t.getAttribute('data-slot'), name: t.getAttribute('aria-label') || t.textContent.trim(),
        more: t.hasAttribute('data-house-more'), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height,
        iconAbove: ir.bottom <= lr.top + 1, ringGap: ir.top - r.top, labelFits: label.scrollWidth <= label.clientWidth + 1, labelLines: Math.round(lr.height / parseFloat(cs(label).lineHeight)),
        bg: cs(t).backgroundColor, hicBg: cs(hic).backgroundColor, ring: cs(hic).borderTopColor, ringW: cs(hic).borderTopWidth,
        icon: cs(hic).color, barW: bar.getBoundingClientRect().width, barBg: cs(bar).backgroundImage !== 'none' ? 'gradient' : cs(bar).backgroundColor,
        selected: t.getAttribute('aria-current') === 'page' || !!(t.closest('.ht-more') && t.closest('.ht-more').querySelector('.house-more [aria-current="page"]')),
        count: n && n.textContent.trim() ? { bg: cs(n).backgroundColor, ring: cs(n).borderTopColor, ringW: cs(n).borderTopWidth, need: n.classList.contains('need'), broken: n.classList.contains('broken'), ink: cs(n).color, right: r.right - n.getBoundingClientRect().right, top: n.getBoundingClientRect().top - r.top,
          w: n.getBoundingClientRect().width, left: n.getBoundingClientRect().left - r.left, iconRight: ir.right - r.left, overLabel: (() => { const b = n.getBoundingClientRect(); return !(b.right <= lr.left || b.left >= lr.right || b.bottom <= lr.top || b.top >= lr.bottom); })() } : null,
      };
    }),
  };
}

for (const [hub, H] of Object.entries(ALL)) {
  for (const W of [1280, 390]) {
    test(`${hub} at ${W}: one 70px row, at most 6 tabs, Main first, More last, no fills at rest, nothing sideways`, async ({ page, guard }) => {
      await page.setViewportSize({ width: W, height: W > 600 ? 800 : 844 });
      await H.open(page, guard);
      await page.mouse.move(W / 2, 200);   // the pointer away from the bar: everything at rest
      const m = await page.evaluate(measureBar);
      expect(m, 'a bottom tab bar shows').not.toBeNull();
      expect(m.navs, 'one bar on the page').toBe(1);
      expect(m.height, 'the bar is 70px high').toBeCloseTo(70, 0);
      expect(Math.abs(m.bottom - m.win), 'the bar sits on the bottom edge').toBeLessThan(1);
      const words = m.tabs.map((t) => t.word);
      expect(words, 'the tabs, in order').toEqual(W < 768 && PLAN[hub].phone || PLAN[hub].tabs);
      expect(m.tabs.length, 'at most 6 tabs').toBeLessThanOrEqual(6);
      expect(words[0], 'Main first').toBe('Main');
      expect(m.tabs[m.tabs.length - 1].more, 'More last, and it is the More button').toBe(true);
      if (words.includes('Decide')) expect(words.indexOf('Decide'), 'Decide second').toBe(1);
      for (const t of m.tabs) {
        expect(['A', 'BUTTON'], `${t.word} is a real link or button`).toContain(t.tag);
        expect(t.name, `${t.word} has a name`).toMatch(new RegExp('^(' + t.full + '|' + t.word + ' .*\\(' + t.full + '\\))'));   // a short phone word starts the name, the full word follows in brackets
        expect(t.word, `${t.word}: one word, or two words each capitalised`).toMatch(/^[A-Z][a-z]+( [A-Z][a-z]+)?$|^SOPs$/);
        expect(Math.abs(t.height - m.tabs[0].height), `${t.word} same height as the others`).toBeLessThan(1);
        expect(Math.abs(t.top - m.tabs[0].top), `${t.word} on the one row`).toBeLessThan(1);
        expect(t.iconAbove, `${t.word}: the icon sits above the word`).toBe(true);
        // the owner (2 Nov): the icon's ring needs clear space above it, at least 6px below the tab's top edge.
        expect(t.ringGap, `${t.word}: at least 6px between the tab's top and the icon ring`).toBeGreaterThanOrEqual(6);
        expect(t.labelFits, `${t.word}: the word is not cut short`).toBe(true);
        expect(t.labelLines, `${t.word}: the word stays on one line`).toBe(1);
        expect(t.left, `${t.word} inside the screen`).toBeGreaterThanOrEqual(0);
        expect(t.right, `${t.word} inside the screen`).toBeLessThanOrEqual(m.winW + 0.5);
        if (SLOT[t.word]) expect(t.slot, `${t.word} wears slot ${SLOT[t.word]}`).toBe(SLOT[t.word]);
        // No fills anywhere: the tab is the card colour (selected too), the icon's round place is empty.
        expect(t.bg, `${t.word}: the tab is the plain card colour`).toBe(m.tabs[0].bg);
        expect(t.hicBg, `${t.word}: no fill behind the icon`).toMatch(TRANSPARENT);
        expect(t.ring, `${t.word}: no ring round the icon at rest (selected or not)`).toMatch(TRANSPARENT);
        if (!t.selected) {
          expect(t.icon, `${t.word}: grey icon at rest`).toBe('rgb(107, 98, 87)');
          expect(t.barW, `${t.word}: short line at rest`).toBeCloseTo(18, 0);
        } else {
          expect(t.barW, `${t.word}: selected = the long line`).toBeCloseTo(40, 0);
        }
        if (t.count && W > 600) {
          // Broken (down, expired, stuck, failed: the owner, 3 Nov 2026) is the one filled count: the black badge with a white number.
          if (t.count.broken) expect([t.count.bg, t.count.ring, t.count.ink], `${t.word}: broken = the black badge`).toEqual(['rgb(30, 28, 26)', 'rgb(30, 28, 26)', 'rgb(255, 255, 255)']);
          else expect(t.count.bg, `${t.word}: the count has no fill`).toMatch(TRANSPARENT);
          expect(t.count.right, `${t.word}: the count sits in the top-right corner`).toBeLessThan(5);
          expect(t.count.top, `${t.word}: the count sits in the top-right corner`).toBeLessThan(5);
          expect(t.count.overLabel, `${t.word}: the count never covers the word`).toBe(false);
          if (!t.count.broken) expect(t.count.ring, `${t.word}: rose ring = late or due today, grey ring = waiting`).toBe(t.count.need ? 'rgb(180, 35, 24)' : 'rgb(107, 98, 87)');
        } else if (t.count) {
          // On a phone the count is a dot (the owner's pick b, 2 Nov): a rose or grey fill, no ring, beside the icon's top-right corner.
          expect(t.count.bg, `${t.word}: rose dot = late or due today, black dot = broken, grey dot = waiting`).toBe(t.count.need ? 'rgb(180, 35, 24)' : t.count.broken ? 'rgb(30, 28, 26)' : 'rgb(107, 98, 87)');
          expect(t.count.ringW, `${t.word}: a dot, no ring`).toBe('0px');
          expect(t.count.w, `${t.word}: an 8px dot`).toBe(8);
          expect(t.count.left, `${t.word}: the dot sits off the icon's right edge`).toBeGreaterThanOrEqual(t.count.iconRight);
          expect(t.count.top, `${t.word}: the dot sits level with the icon's top`).toBeLessThan(t.ringGap + 2);
          expect(t.count.overLabel, `${t.word}: the dot never covers the word`).toBe(false);
        }
      }
      expect(m.tabs.filter((t) => t.selected).length, 'exactly one tab shows where you are').toBe(1);
      const main = m.tabs[0];
      if (main.selected) expect(main.barBg, 'Main selected: every colour in its line').toBe('gradient');
      expect(m.pageW, 'no sideways page scroll').toBeLessThanOrEqual(W);
      expect(m.bodyW, 'no sideways page scroll').toBeLessThanOrEqual(W);
      expect(m.navScroll, 'the bar never scrolls sideways').toBeLessThanOrEqual(0);
    });
  }

  test(`${hub}: More opens its menu, every view in it opens, Esc shuts it`, async ({ page, guard }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await H.open(page, guard);
    const nav = page.locator('nav.house-tabs');
    const more = nav.locator('[data-house-more]');
    const menu = nav.locator('.house-more');
    await expect(more).toHaveAccessibleName('More');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(menu).toBeVisible();
    const items = menu.locator(':scope > a, :scope > button');
    // A view may carry its count after the word (e.g. "Kits1"): the word itself must match exactly.
    const lit = hub === 'cdhub' ? await page.evaluate(() => HubNav.VIEWS.litters.label) : 'Litters';   // cdhub: the species group word
    await expect(items).toHaveText(PLAN[hub].more.concat(PLAN[hub].out || []).map((w) => new RegExp('^' + (w === 'Litters' ? lit : w) + '\\s*\\d*$')));
    // A link out of the site (not a view) opens a new tab and so never shows "where you are".
    for (const w of PLAN[hub].out || []) await expect(menu.locator(':scope > a', { hasText: w })).toHaveAttribute('target', '_blank');
    // Each view in the menu takes its own colour in its icon on hover (grey only for slot 0).
    for (const it of await items.all()) {
      if ((await it.getAttribute('data-slot')) === '0') continue;
      await it.hover();
      await expect.poll(() => it.evaluate((e) => getComputedStyle(e.querySelector('svg, .ti, i')).color), { message: 'menu icon colour on hover' }).not.toBe('rgb(107, 98, 87)');
    }
    // The menu stays on screen.
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    // Each view under More opens from the menu, the menu shuts, and More then shows where you are.
    for (const word of PLAN[hub].more) {
      await more.click();
      const item = menu.locator(':scope > a, :scope > button', { hasText: word === 'Litters' ? lit : word });
      const href = await item.getAttribute('href');
      // A separate page (Temps) is a link, not a view on this screen. Leave it closed and stay here.
      if (href && !href.startsWith('#')) {
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        continue;
      }
      await item.click();
      await expect(menu).toBeHidden();
      await expect(menu.locator(':scope > [aria-current="page"]')).toHaveText(new RegExp('^' + (word === 'Litters' ? lit : word) + '\\s*\\d*$'));
      // The line grows with a short transition; wait for it to settle.
      await expect.poll(() => more.evaluate((b) => b.querySelector('.bar').getBoundingClientRect().width), { message: `More shows where you are (${word})` }).toBeCloseTo(40, 0);
    }
    // A click outside shuts it too.
    await more.click();
    await expect(menu).toBeVisible();
    // outside the menu, wherever it sits: a fixed point can fall inside the longer menu
    const mb = await menu.boundingBox();
    await page.mouse.click(mb.x > 60 ? mb.x - 40 : mb.x + mb.width + 40, mb.y + 20);
    await expect(menu).toBeHidden();
  });

  test(`${hub}: hover is one movement (colour + long line + a 1px ring), and the ring is never there at rest`, async ({ page, guard }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await H.open(page, guard);
    const tabs = page.locator('nav.house-tabs .ht');
    const n = await tabs.count();
    for (let i = 0; i < n; i++) {
      const t = tabs.nth(i);
      if (await t.getAttribute('aria-current') === 'page') continue;
      await t.hover();
      await page.waitForTimeout(250);
      const s = await t.evaluate((e) => { const h = getComputedStyle(e.querySelector('.hic')); return { ring: h.borderTopColor, w: h.borderTopWidth, icon: h.color, bar: e.querySelector('.bar').getBoundingClientRect().width, bg: getComputedStyle(e).backgroundColor, hicBg: h.backgroundColor }; });
      expect(s.w, 'a 1px ring on hover').toBe('1px');
      expect(s.ring, 'the ring is the icon colour').toBe(s.icon);
      expect(s.bar, 'the line widens on hover').toBeCloseTo(40, 0);
      expect(s.hicBg, 'still no fill on hover').toMatch(TRANSPARENT);
      await page.mouse.move(640, 200);
      await page.waitForTimeout(250);
      const r = await t.evaluate((e) => getComputedStyle(e.querySelector('.hic')).borderTopColor);
      expect(r, 'the ring goes again').toMatch(TRANSPARENT);
    }
  });
}

test('keyboard: every tab is reachable with Tab, shows a visible focus ring, and opens with Enter', async ({ page, guard }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await ALL.money.open(page, guard);
  const dates = page.locator('nav.house-tabs .ht[data-nav="dates"]');
  await dates.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(dates).toBeFocused();
  const f = await dates.evaluate((e) => ({ o: getComputedStyle(e).outlineStyle, w: getComputedStyle(e).outlineWidth, off: getComputedStyle(e).outlineOffset, ring: getComputedStyle(e.querySelector('.hic')).borderTopColor }));
  expect(f.o).toBe('solid');
  expect(f.w).toBe('1px');   // one 1px line inside (the owner, 3 Nov 2026)
  expect(f.off).toBe('-1px');
  expect(f.ring).not.toMatch(TRANSPARENT);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/dates$/);
  // The hash change focuses the page title after the address has already changed. Wait for that,
  // or it can take the focus back off the More menu (the keyboard check then sees Control unfocused).
  await expect(page.locator('#hereTitle')).toBeFocused();
  // More by keyboard: Enter opens, the first view takes the focus, Enter goes there.
  const more = page.locator('nav.house-tabs [data-house-more]');
  const control = page.locator('#houseMore a', { hasText: 'Control' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(control).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/control$/);
});

for (const look of [{ bg: 'warm', scheme: 'dark' }, { bg: 'cool', scheme: 'dark' }, { bg: 'cool', scheme: 'light' }]) {
  for (const [hub, H] of Object.entries(ALL)) {
    test(`${hub}, ${look.bg} ${look.scheme}: Main's ink icon follows the look (light in dark), no fills, colours from the slots`, async ({ page, guard }) => {
      await setLook(page, look);
      await page.setViewportSize({ width: 1280, height: 800 });
      await H.open(page, guard);
      await page.mouse.move(640, 200);
      const m = await page.evaluate(measureBar);
      const main = m.tabs[0];
      if (main.selected) expect(main.icon, `${hub}: Main's icon`).toBe(look.scheme === 'dark' ? 'rgb(239, 236, 230)' : 'rgb(57, 51, 45)');
      for (const t of m.tabs) {
        expect(t.hicBg, `${hub} ${t.word}: no fill behind the icon`).toMatch(TRANSPARENT);
        expect(t.ring, `${hub} ${t.word}: no ring at rest`).toMatch(TRANSPARENT);
        expect(t.bg, `${hub} ${t.word}: plain card colour`).toBe(main.bg);
        if (!t.selected) expect(t.icon, `${hub} ${t.word}: grey at rest`).toBe(look.scheme === 'dark' ? 'rgb(168, 159, 148)' : 'rgb(107, 98, 87)');
      }
    });
  }
}
