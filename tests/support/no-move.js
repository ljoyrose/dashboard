// No-move check, as the user sees it: boxes are measured on the screen (the viewport), so a page the browser keeps still
// while something off screen changes counts as still. Marks the control and every visible, on-screen element above or
// beside it inside a scope; after an action, lists every marked element still shown whose box changed. Elements the action
// hides or removes are skipped. Fixed and sticky elements (the house toast, the tab bar, a sticky header) are not marked.
// Text may change its own width; its neighbours are still checked.
async function markAbove(page, control, scope) {
  await control.evaluate((e) => e.scrollIntoView({ block: 'center' }));   // clear of fixed bars, so the click itself scrolls nothing
  // the page first stops moving by itself: the scope's height and the control's place unchanged over 400 ms
  let last = '', same = 0;
  for (let i = 0; i < 40 && same < 2; i++) {
    const now = JSON.stringify([await control.boundingBox(), await page.locator(scope || '#main').first().evaluate((e) => e.getBoundingClientRect().height)]);
    same = now === last ? same + 1 : 0; last = now; await page.waitForTimeout(200);
  }
  const handle = await control.elementHandle();
  return page.evaluate(([ctl, sc]) => {
    const root = document.querySelector(sc) || document.body;
    const c = ctl.getBoundingClientRect(), vh = window.innerHeight;
    const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= vh) return null; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.position === 'sticky' || cs.visibility === 'hidden') return null; } return r; };
    const box = (r) => [Math.round(r.left * 2) / 2, Math.round(r.top * 2) / 2, Math.round(r.width * 2) / 2, Math.round(r.height * 2) / 2];
    let n = 0;
    document.querySelectorAll('[data-nm]').forEach((el) => el.removeAttribute('data-nm'));
    [...root.querySelectorAll('*')].forEach((el) => {
      const r = shown(el); if (!r) return;
      if (el !== ctl && !el.contains(ctl) && r.top >= c.bottom - 1) return;
      if (el.contains(ctl) && el !== ctl) return;   // a container grows with what is added below; the control itself is checked
      el.setAttribute('data-nm', JSON.stringify(box(r)));
      n++;
    });
    return n;
  }, [handle, scope || '#main']);
}
async function movedSince(page) {
  return page.evaluate(() => {
    const out = [];
    const name = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    document.querySelectorAll('[data-nm]').forEach((el) => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      const was = JSON.parse(el.getAttribute('data-nm'));
      const now = [Math.round(r.left * 2) / 2, Math.round(r.top * 2) / 2, Math.round(r.width * 2) / 2, Math.round(r.height * 2) / 2];
      const ctl = /^(input|button|select|textarea|a)$/i.test(el.tagName);   // text may change its own width; a control may not
      if (now.some((v, i) => (ctl || i !== 2) && Math.abs(v - was[i]) > 0.5)) out.push({ el: name(el), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 30), was, now });
    });
    return out.slice(0, 12);
  });
}
module.exports = { markAbove, movedSince };
