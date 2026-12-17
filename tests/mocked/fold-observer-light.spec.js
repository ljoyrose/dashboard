// The fold runs once per frame, not once per change (17 Dec 2026). A profile of Compliance on invented live-sized rows on an
// emulated slow device spent about 7 s folding: every temperature photo that arrived ran the whole fold again (every card,
// with a forced layout). Now a change that cannot move a fold (pictures or words inside a card's parts) runs nothing, and
// the rest run the fold once before the next frame; a tap or key still meets a folded page. Invented rows only.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

// Opens Money Main and adds an invented card; counts whole-page fold runs (each one asks for every card and section).
async function setUp(page, guard) {
  await HUBS.money.open(page, guard);
  await page.goto('money/#/now');
  await expect(page.locator('[data-hm="needs"] button.house-fold')).toBeVisible();
  await page.evaluate(() => {
    const s = document.createElement('section'); s.className = 'card'; s.id = 'foldLight';
    s.innerHTML = '<h3>Invented card</h3><div class="fl-body"><p>Invented words</p></div>';
    document.querySelector('[data-hub-main]').appendChild(s);
    window.__foldRuns = 0;
    const qsa = Document.prototype.querySelectorAll;
    document.querySelectorAll = function (sel) { if (sel === '.card, section') window.__foldRuns++; return qsa.call(this, sel); };
  });
  await expect(page.locator('#foldLight button.house-fold')).toHaveAttribute('aria-expanded', 'true');
}
// adds 100 nodes into the card's body, each in its own task (as photos arriving from Drive do), then waits for the frames;
// returns how many frames were drawn meanwhile
const addOneByOne = (page, kind) => page.evaluate((k) => new Promise((done) => {
  const body = document.querySelector('#foldLight .fl-body'), ch = new MessageChannel(); let i = 0, frames = 0, on = true;
  (function count() { if (on) { frames++; requestAnimationFrame(count); } })();
  ch.port1.onmessage = function next() {
    if (i++ >= 100) { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { on = false; done(frames); }, 300))); return; }
    const e = document.createElement(k); if (k === 'img') { e.alt = ''; e.width = 4; e.height = 4; } else e.textContent = 'Row ' + i;
    body.appendChild(e); ch.port2.postMessage(0);
  };
  ch.port2.postMessage(0);
}), kind);

test.describe('Fold runs once per frame, not once per change', () => {
  test('100 photos added one by one to a card run the fold at most twice, not 100 times @regression', async ({ page, guard }) => {
    await setUp(page, guard);
    await page.evaluate(() => { window.__foldRuns = 0; });
    await addOneByOne(page, 'img');
    const runs = await page.evaluate(() => window.__foldRuns);
    expect(runs, 'fold runs for 100 photos').toBeLessThanOrEqual(2);
    await expect(page.locator('#foldLight button.house-fold')).toHaveAttribute('aria-expanded', 'true');
  });

  test('100 lines added one by one run the fold at most once a frame, well under 100 @regression', async ({ page, guard }) => {
    await setUp(page, guard);
    await page.evaluate(() => { window.__foldRuns = 0; });
    const frames = await addOneByOne(page, 'div');
    const runs = await page.evaluate(() => window.__foldRuns);
    expect(runs, 'fold runs for 100 lines, in ' + frames + ' frames').toBeLessThanOrEqual(Math.min(frames + 1, 50));
    expect(runs, 'the fold still ran').toBeGreaterThan(0);
  });

  test('a redraw adding new cards is folded within one frame, and a click straight after it folds @regression', async ({ page, guard }) => {
    await setUp(page, guard);
    // new cards are folded by the next frame
    const within = await page.evaluate(() => new Promise((done) => {
      const host = document.querySelector('[data-hub-main]');
      host.insertAdjacentHTML('beforeend', '<section class="card" id="foldNew1"><h3>Invented new A</h3><p>Invented</p></section>'
        + '<div class="card" id="foldNew2"><div class="row"><h3>Invented new B</h3></div><ul><li>One</li><li>Two</li></ul></div>');
      // checked once the next frame's callbacks have run (this one was asked for first, so it runs first: the check waits a task)
      requestAnimationFrame(() => setTimeout(() => done(['foldNew1', 'foldNew2'].map((id) => { const c = document.getElementById(id), b = c.querySelector('.house-fold');
        return !!c.getAttribute('data-fold-box') && !!b && b.getAttribute('aria-expanded') === 'true' && (b.getAttribute('aria-controls') || '').split(' ').length === 1; })), 0));
    }));
    expect(within).toEqual([true, true]);
    // a redraw, then at once a tap on its heading row (before any frame): the fold waiting runs first, so the tap folds
    const folded = await page.evaluate(async () => {
      const s = document.getElementById('foldNew1');
      s.innerHTML = '<h3>Invented new A again</h3><p>Invented</p><p>More</p>';
      await Promise.resolve();
      s.querySelector('h3').click();
      const b = s.querySelector('.house-fold');
      return { box: s.hasAttribute('data-house-folded'), exp: b && b.getAttribute('aria-expanded'), parts: (b && b.getAttribute('aria-controls') || '').split(' ').length };
    });
    expect(folded).toEqual({ box: true, exp: 'false', parts: 2 });
    await expect(page.locator('#foldNew1 p').first()).toBeHidden();
    // and the chevron, clicked by a person straight after another redraw, opens it again
    await page.evaluate(() => { document.getElementById('foldNew1').insertAdjacentHTML('beforeend', '<p>Even more</p>'); });
    await page.locator('#foldNew1 button.house-fold').click();
    await expect(page.locator('#foldNew1 button.house-fold')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#foldNew1 p')).toHaveCount(3);
    await expect(page.locator('#foldNew1 p').last()).toBeVisible();
  });

  test('with no frames drawn (a hidden tab), a redraw is still folded @regression', async ({ page, guard }) => {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    await setUp(page, guard);
    await page.evaluate(() => document.querySelector('[data-hub-main]').insertAdjacentHTML('beforeend', '<section class="card" id="foldHid"><h3>Invented hidden</h3><p>Invented</p></section>'));
    await expect(page.locator('#foldHid')).toHaveAttribute('data-fold-box', /\S/, { timeout: 2000 });
  });
});
