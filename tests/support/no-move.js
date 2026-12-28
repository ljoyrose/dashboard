async function markAbove(page, control, scope) {
  await control.evaluate((e) => e.scrollIntoView({ block: 'center' }));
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
      if (el.contains(ctl) && el !== ctl) return;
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
      const ctl = /^(input|button|select|textarea|a)$/i.test(el.tagName);
      if (now.some((v, i) => (ctl || i !== 2) && Math.abs(v - was[i]) > 0.5)) out.push({ el: name(el), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 30), was, now });
    });
    return out.slice(0, 12);
  });
}
module.exports = { markAbove, movedSince };
