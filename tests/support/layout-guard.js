// Layout guard (2 Dec 2026, the owner: "each element keeps a fixed, predictable place inside its card"). Runs in the page:
// lists every visible element that ends past the screen, or past the card or panel it sits in, unless it is inside
// something that scrolls sideways on purpose (a wide table in its own scroll box). Screen-reader-only text is ignored.
function overflowsInPage() {
  const vw = document.documentElement.clientWidth, out = [];
  const CARD = 'article, .card, details, .dcs, .tmp, dialog, section';
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const scrolls = (el, stop) => { for (let e = el.parentElement; e && e !== stop; e = e.parentElement) { const x = getComputedStyle(e).overflowX; if ((x === 'auto' || x === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; } return false; };
  const srOnly = (el) => { for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (/^(sr|visually-hidden|sr-only)$/.test(String(e.className)) || (cs.position === 'absolute' && (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)'))) return true; } return false; };
  document.querySelectorAll('#main *').forEach((el) => {
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.position === 'fixed' || el.closest('[hidden], dialog:not([open])')) return;
    if (srOnly(el) || scrolls(el, null)) return;
    if (r.right > vw + 1 || r.left < -1) { out.push({ el: name(el), where: 'screen', by: Math.round(Math.max(r.right - vw, -r.left)), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 40) }); return; }
    const card = el.parentElement && el.parentElement.closest(CARD);
    if (!card) return;
    const c = card.getBoundingClientRect();
    if (r.right > c.right + 1 && !scrolls(el, card)) out.push({ el: name(el), where: name(card), by: Math.round(r.right - c.right), text: (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 40) });
  });
  // the outermost offender of each nest only
  return out.filter((o, i, a) => !a.slice(0, i).some((p) => p.text && o.text && p.text.includes(o.text) && p.where === o.where)).slice(0, 12);
}
module.exports = { overflowsInPage };
