// Owner 8 Dec 2026 (screenshot of staff "Where is everyone?"): it looked unlike every other staff screen: green note
// text, big bright red Moved buttons that turned solid after a select, cards three house gaps apart, and the "All the rest"
// bar covering the last card. It now wears the house look. Pretend rooms and dogs; fake code and save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404/] });

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const dogs = ['a', 'b', 'c', 'd', 'e', 'f'];
const T = {
  area: [{ id: 'area-1', code: 'R1' }, { id: 'area-2', code: 'R2' }],
  subject: dogs.map((x) => ({ id: 'dog-' + x, name: 'Dog ' + x.toUpperCase() })),
  occupancy: dogs.map((x, i) => ({ subject_id: 'dog-' + x, area_id: 'area-' + (1 + (i % 2)), moved_in: '2025-01-01' })),
  subject_status: [], litter: [], check_type: [], check_log: [], qr_tag: []
};

test('staff Where at 412px: house cards 12 apart and 12 inside, Moved 12 above and below, house buttons, no solid after a select, the All the rest bar is solid and clips no card at the end @regression @live', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'occupancy', on: true, mode: 'direct' }], version: 'test' } });
    const b = JSON.parse(route.request().postData());
    return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  await page.goto('cdhub/staff/#m/where');
  const cards = page.locator('.bs-card.bs-dog');
  await expect(cards).toHaveCount(6);
  const g = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement), tok = (n) => parseFloat(root.getPropertyValue(n));
    const cs = [...document.querySelectorAll('.bs-card.bs-dog')];
    const gaps = cs.slice(1).map((c, i) => Math.round(c.getBoundingClientRect().top - cs[i].getBoundingClientRect().bottom));
    const c0 = cs[0], s0 = getComputedStyle(c0), yn = c0.querySelector('.bs-yn'), was = c0.querySelector('.bs-dog-was');
    const above = Math.round(yn.getBoundingClientRect().top - was.getBoundingClientRect().bottom);
    const below = Math.round(c0.getBoundingClientRect().bottom - parseFloat(s0.borderBottomWidth) - yn.getBoundingClientRect().bottom);
    const btn = getComputedStyle(c0.querySelector('.bs-no'));
    const note = getComputedStyle(document.querySelector('.bs-banner'));
    const rest = document.querySelector('.bs-rest'), last = cs[cs.length - 1];
    return { gap: tok('--house-gap'), pad: tok('--house-pad'), gaps, padTop: parseFloat(s0.paddingTop), above, below,
      btnH: Math.round(c0.querySelector('.bs-no').getBoundingClientRect().height), btnBorder: btn.borderTopWidth, btnFont: btn.fontSize, small: root.getPropertyValue('--fs-small').trim(),
      btnBg: btn.backgroundColor, card: getComputedStyle(c0).backgroundColor, noteInk: note.color, ink: getComputedStyle(document.body).color,
      restPos: getComputedStyle(rest.parentElement).position, barBg: getComputedStyle(rest.parentElement).backgroundColor, paper: getComputedStyle(document.body).backgroundColor,
      barLine: getComputedStyle(rest.parentElement).borderTopWidth };
  });
  expect(g.gaps.every((x) => x === g.gap), JSON.stringify(g.gaps)).toBe(true);
  expect(g.padTop).toBe(g.pad);
  expect([g.above, g.below]).toEqual([g.pad, g.pad]);
  expect(g.btnH).toBe(44);
  expect(g.btnBorder).toBe('1px');
  expect(g.btnBg).toBe(g.card);                                   // a line, never a fill
  expect(g.noteInk).toBe(g.ink);                                  // the note is house ink, not green
  // "All the rest" stays at the bottom of the screen (the owner's earlier choice) on a solid house paper bar with a top line
  expect(g.restPos).toBe('sticky');
  expect(g.barBg).toBe(g.paper);
  expect(g.barLine).toBe('1px');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const end = await page.evaluate(() => { const cs = [...document.querySelectorAll('.bs-card.bs-dog')], bar = document.querySelector('.bs-sticky');
    return Math.round(bar.getBoundingClientRect().top - cs[cs.length - 1].getBoundingClientRect().bottom); });
  expect(end, 'at the end of the list the bar sits under the last card, not over it').toBeGreaterThanOrEqual(g.gap);
  // a select leaves no solid fill behind (touch screens keep :hover after a press)
  const moved = cards.first().locator('.bs-no');
  await moved.click();
  await page.mouse.move(0, 0);
  const after = await cards.first().evaluate((c) => [getComputedStyle(c.querySelector('.bs-no')).backgroundColor, getComputedStyle(c).backgroundColor]);
  expect(after[0]).toBe(after[1]);
});
