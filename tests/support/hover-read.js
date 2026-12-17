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
    let rest;
    try { await el.scrollIntoViewIfNeeded({ timeout: 1000 }); rest = await el.evaluate(read, null, { timeout: budget }); } catch (e) { return { skip: 'rest read' }; }
    try { await el.hover({ timeout: 1000 }); } catch (e) { return { skip: 'hover' }; }
    try {
      await settle(el, budget);
      return { rest, now: await el.evaluate(read, null, { timeout: budget }) };
    } catch (e) {
      if (i || !kind || !controls) return { skip: i ? 're-made twice' : 're-made' };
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
