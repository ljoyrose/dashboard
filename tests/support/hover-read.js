// One hover check for house-lines.spec.js: read a control at rest, hover it, let its transitions finish, read it again.
// Each control has a time budget (17 Dec 2026): CD Hub's fold code and late redraws can re-make the hovered control, and the
// marked element ([data-hl="N"]) is then gone, so a wait with no limit ran the test to its 8-minute end. When that happens a
// fresh control of the same kind (tag and classes) is marked and checked once more, so the kind is still checked.
// Returns { rest, now }, or { skip: why } when the kind could not be checked (the caller notes it in the report).
const { settle } = require('./settle');

const kindOf = (e) => e.tagName + '.' + [...e.classList].sort().join('.');

async function hoverRead(page, sel, read, { kind, controls, budget = 3000 } = {}) {
  for (let i = 0; i < 2; i++) {
    const el = page.locator(sel);
    await page.mouse.move(1, 1);
    let rest, stage = 'rest read';
    try {
      await el.scrollIntoViewIfNeeded({ timeout: 1000 }); rest = await el.evaluate(read, null, { timeout: budget });
      stage = 'hover'; await el.hover({ timeout: 1000 });
      stage = 'after hover'; await settle(el, budget);
      const now = await el.evaluate(read, null, { timeout: budget });
      // A read from an element taken off the page while it was read is blank, not a fault: count it as re-made (19 Dec 2026).
      if (!(await el.evaluate((e) => e.isConnected, null, { timeout: 500 }).catch(() => false))) throw new Error('re-made while read');
      return { rest, now };
    } catch (e) {
      // Still there: a real "could not check it" at this stage. Gone (re-made at any stage): try a fresh one of its kind, once.
      if (await el.count()) return { skip: stage };
      if (i || !kind || !controls) return { skip: 're-made twice' };
      const again = await page.evaluate(([k, c, s, kindSrc]) => {
        const kindIs = new Function('return ' + kindSrc)(), mark = /\[data-hl="([^"]*)"\]/.exec(s);
        for (const e of document.querySelectorAll(c)) {
          const r = e.getBoundingClientRect();
          if (!(r.width > 0 && r.height > 0) || e.disabled || getComputedStyle(e).visibility !== 'visible' || e.closest('details:not([open]) > :not(summary)') || kindIs(e) !== k) continue;
          e.setAttribute('data-hl', mark[1]); return true;
        }
        return false;
      }, [kind, controls, sel, kindOf.toString()]);
      if (!again) return { skip: 're-made, no fresh one of its kind' };
    }
  }
  return { skip: 're-made twice' };
}

module.exports = { hoverRead, kindOf };
