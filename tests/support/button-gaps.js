// Same space above and below a button row (the owner, 8 Dec 2026: "the space of a button above it is not the same as below").
// Runs in the page. A button row is a button, or a row made only of controls, on a line of its own inside a card. Above is the
// space to the nearest visible thing over it in the same card (or the card's inner edge); below the same downwards. A row that
// draws its own line (.mfoot, .mrow) is measured from that line. Rows straight on the page sit between cards (the card gap rule);
// a button beside text in one line is centred on it. Returns every row whose above and below differ by more than 1px.
function buttonGaps(rootSel) {
  const root = document.querySelector(rootSel) || document.body;
  const px = parseFloat;
  const vis = (e) => { if (!e.getClientRects().length) return false; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const flow = (e) => !['absolute', 'fixed', 'sticky'].includes(getComputedStyle(e).position);
  const ctl = (e) => e.matches('button, a.btn, a.pill, select, input:not([type=hidden]), label, .cnt, .dpill, .datep');
  const lined = (s, side) => px(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none';
  const isBox = (e) => { const s = getComputedStyle(e); return e.matches('.card, .mcard, summary') || (lined(s, 'Top') && lined(s, 'Bottom')); };
  const boxOf = (e) => { for (let a = e.parentElement; a; a = a.parentElement) { if (a === root) return a; if (a.matches('.card, .mcard, dialog') || isBox(a)) return a; } return root; };
  const nm = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 3).map((c) => '.' + c).join('');
  const rows = new Set();
  for (const b of root.querySelectorAll('button, a.btn')) {
    if (!vis(b) || !flow(b) || b.closest('nav, header, table, summary, .house-tabs, .house-fold-row, [aria-hidden=true]')) continue;
    let row = b;
    for (;;) {
      const p = row.parentElement;
      if (!p || p === root || p.matches('.card, .mcard, details, section, main, form, li, dialog')) break;
      const kids = [...p.children].filter(vis);
      const tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let loose = false;
      for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.textContent.trim() && vis(n.parentElement) && !n.parentElement.closest('button, a, select, label, .cnt, option')) { loose = true; break; }
      if (!kids.length || loose || kids.some((k) => isBox(k) && !ctl(k) && !k.querySelector('button, a.btn'))) break;
      row = p;
    }
    rows.add(row);
  }
  const out = [];
  for (const row of rows) {
    const B = boxOf(row);
    if (B === root || row.matches('.house-fold, .tmsg') || row.closest('.dc-info')) continue;   // a message line and the dog card's name block are text lines, not button rows
    const bs = getComputedStyle(B), br = B.getBoundingClientRect(), r = row.getBoundingClientRect(), rs = getComputedStyle(row);
    const sib = [...row.parentElement.children].filter((k) => k !== row && vis(k) && flow(k)).map((k) => k.getBoundingClientRect());
    if (sib.some((k) => k.bottom > r.top + 1 && k.top < r.bottom - 1)) continue;
    const free = (e) => { for (let a = e; a && a !== B; a = a.parentElement) if (!flow(a)) return false; return true; };
    const near = [...B.querySelectorAll('*')].filter((e) => !row.contains(e) && !e.contains(row) && vis(e) && free(e) && boxOf(e) === B
      && (isBox(e) || [...e.children].every((k) => !vis(k)) || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())))
      .map((e) => e.getBoundingClientRect()).filter((k) => Math.min(k.right, r.right) - Math.max(k.left, r.left) > 0);
    if (near.some((k) => k.bottom > r.top + 1 && k.top < r.bottom - 1)) continue;
    const up = near.filter((k) => k.bottom <= r.top + 1), dn = near.filter((k) => k.top >= r.bottom - 1);
    const top = up.length ? Math.max(...up.map((k) => k.bottom)) : br.top + px(bs.borderTopWidth);
    const bot = dn.length ? Math.min(...dn.map((k) => k.top)) : br.bottom - px(bs.borderBottomWidth);
    const above = Math.round(lined(rs, 'Top') ? px(rs.paddingTop) : r.top - top), below = Math.round(lined(rs, 'Bottom') ? px(rs.paddingBottom) : bot - r.bottom);
    if (Math.abs(above - below) > 1) out.push({ what: nm(row) + ' in ' + nm(B) + ' "' + row.textContent.replace(/\s+/g, ' ').trim().slice(0, 24) + '"', above, below });
  }
  return out;
}
module.exports = { buttonGaps };
