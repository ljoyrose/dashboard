// The dog name on a computer with three, four and five cards a row (2 Dec 2026): five a row left the name 18px beside
// Amend and broke it mid-word ("Do / g A"). Now words wrap whole and Amend stays at the right of the name row under 1024px (3 Dec 2026);
// a single word longer than the line ends in an ellipsis with the whole name as its title. Invented dogs only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const TWO = 'Applewood Featherstone', ONE = 'Supercalifragilisticexpialidocious';
// The layout before (main, 2 Dec 2026), put back for one measurement so the growth can be compared.
const BEFORE = '.dc .nmrow{flex-wrap:nowrap!important}.dc .nmrow>.nm{flex:1 1 0%!important;overflow-wrap:anywhere!important}'
  + '.dc .nm .nmw{display:inline!important;white-space:normal!important;overflow:visible!important}';

test('dog names on a computer at 3, 4 and 5 cards a row never break inside a word, show whole or end in an ellipsis with a title @regression', async ({ page, guard }) => {
  const w = guard.world;
  const dogs = [TWO, ONE, 'Dog C', 'Dog D', 'Dog E', 'Dog F'];
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', dogs.map((n, i) => `sub-x${i + 1},t,${n},${i ? 'Male' : 'Female'},2020-01-01,Stud,entire`)));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', dogs.map((n, i) => `s${i + 1},t,sub-x${i + 1},Active`)));
  await page.setViewportSize({ width: 1024, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc')).toHaveCount(6);
  for (const [width, cols] of [[1024, 3], [1440, 4], [1600, 5]]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#rows article.dc')];
      const one = (c) => {
        const nm = c.querySelector('.nm'), full = nm.textContent.trim().replace(/\s+/g, ' '), split = [], cut = [];
        const walk = document.createTreeWalker(nm, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const re = /\S+/g; let x;
          while ((x = re.exec(t.data))) {
            const r = document.createRange(); r.setStart(t, x.index); r.setEnd(t, x.index + x[0].length);
            const lines = new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top)));
            if (lines.size > 1) split.push(x[0]);
            const box = t.parentElement;
            if (box.scrollWidth > box.clientWidth + 1 && !(getComputedStyle(box).textOverflow === 'ellipsis' && nm.title === full)) cut.push(x[0]);
          }
        }
        return { full, split, cut, clamped: nm.scrollHeight > nm.clientHeight + 1, h: c.querySelector('.dc-top').getBoundingClientRect().height };
      };
      const now = cards.map(one);
      const st = document.createElement('style'); st.textContent = window.__before; document.head.appendChild(st);
      const was = cards.map((c) => c.querySelector('.dc-top').getBoundingClientRect().height);
      st.remove();
      return { cols: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size, now, was };
    });
    expect(m.cols, width + 'px').toBe(cols);
    m.now.forEach((d, i) => {
      expect(d.split, `${width}px ${d.full}: no word split across lines`).toEqual([]);
      expect(d.cut, `${width}px ${d.full}: whole, or an ellipsis with the name as title`).toEqual([]);
      expect(d.clamped, `${width}px ${d.full}: not cut off below`).toBe(false);
      expect(d.h - m.was[i], `${width}px ${d.full}: grows by one line (Amend under the name) at most`).toBeLessThanOrEqual(44);
    });
  }
  // at five a row the single long word is cut with an ellipsis, and the whole name is its title
  const long = page.locator('#rows article.dc[data-dog="sub-x2"] .nm');
  await expect(long).toHaveAttribute('title', ONE);
  expect(await long.evaluate((nm) => { const b = nm.querySelector('.nmw') || nm; return getComputedStyle(b).textOverflow === 'ellipsis' && b.scrollWidth > b.clientWidth; })).toBe(true);
});

test.beforeEach(async ({ page }) => { await page.addInitScript((css) => { window.__before = css; }, BEFORE); });
