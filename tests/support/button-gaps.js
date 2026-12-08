// Same space above and below a button row (the owner, 8 Dec 2026: "the space of a button above it is not the same as below").
// Runs in the page. A button row is a button, or a row made only of controls, on a line of its own inside a card. Above is the
// space to the nearest visible thing over it in the same card (or the card's inner edge); below the same downwards. A row that
// draws its own line (.mfoot, .mrow) is measured from that line. Rows straight on the page sit between cards (the card gap rule);
// a button beside text in one line is centred on it. Returns every row whose above and below differ by more than 1px.
function buttonGaps(rootSel, every) {
  const root = document.querySelector(rootSel) || document.body;
  const px = parseFloat;
  const shut = (e) => { const d = e.closest('details:not([open])'); return !!d && !(d.querySelector(':scope > summary') || d).contains(e); };   // a closed fold keeps boxes for what it hides
  const vis = (e) => { if (!e.getClientRects().length || shut(e)) return false; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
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
      && (isBox(e) || lined(getComputedStyle(e), 'Top') || lined(getComputedStyle(e), 'Bottom') || [...e.children].every((k) => !vis(k)) || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())))   // a divider line counts as a neighbour
      .map((e) => e.getBoundingClientRect()).filter((k) => Math.min(k.right, r.right) - Math.max(k.left, r.left) > 0);
    if (near.some((k) => k.bottom > r.top + 1 && k.top < r.bottom - 1)) continue;
    const up = near.filter((k) => k.bottom <= r.top + 1), dn = near.filter((k) => k.top >= r.bottom - 1);
    const top = up.length ? Math.max(...up.map((k) => k.bottom)) : br.top + px(bs.borderTopWidth);
    const bot = dn.length ? Math.min(...dn.map((k) => k.top)) : br.bottom - px(bs.borderBottomWidth);
    const above = Math.round(lined(rs, 'Top') ? px(rs.paddingTop) : r.top - top), below = Math.round(lined(rs, 'Bottom') ? px(rs.paddingBottom) : bot - r.bottom);
    if (every || Math.abs(above - below) > 1) out.push({ what: nm(row) + ' in ' + nm(B) + ' "' + row.textContent.replace(/\s+/g, ' ').trim().slice(0, 24) + '"', above, below });
  }
  return out;
}
module.exports = { buttonGaps };

// The owner, 8 Dec 2026: "buttons touching then overlapping then being far apart". Runs in the page. Returns problems:
// touch    two buttons side by side or in wrapped rows of one row closer than 4px;
// uneven   in one row the gap beside a button is not the gap between its wrapped lines;
// overlap  a button's box crosses another thing on the page (fixed and sticky bars, which move over the page by design, aside);
// far      a button row more than --house-gap + --house-pad from the thing above or below it in its card.
function buttonClash(rootSel) {
  const root = document.querySelector(rootSel) || document.body;
  const shut = (e) => { const d = e.closest('details:not([open])'); return !!d && !(d.querySelector(':scope > summary') || d).contains(e); };
  const vis = (e) => { if (!e.getClientRects().length || shut(e)) return false; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const moving = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const nm = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 2).map((c) => '.' + c).join('') + ' "' + (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18) + '"';
  const btns = [...root.querySelectorAll('button, a.btn, select')].filter((b) => vis(b) && !b.closest('nav, header, table, .house-tabs') && !moving(b));
  const out = [];
  // touch and uneven: buttons that share a parent
  const byParent = new Map();
  for (const b of btns) { const p = b.parentElement; if (!byParent.has(p)) byParent.set(p, []); byParent.get(p).push(b); }
  for (const [p, bs] of byParent) {
    if (bs.length < 2) continue;
    const rs = bs.map((b) => b.getBoundingClientRect());
    const side = [], down = [];
    for (let i = 0; i < rs.length; i++) for (let j = 0; j < rs.length; j++) {
      if (i === j) continue;
      const a = rs[i], b = rs[j];
      const vo = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), ho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (vo > 4 && b.left >= a.right - 1) { const g = b.left - a.right; if (!rs.some((c, k) => k !== i && k !== j && c.left >= a.right - 1 && c.right <= b.left + 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4)) side.push([i, j, g]); }
      if (ho > 4 && b.top >= a.bottom - 1) { const g = b.top - a.bottom; if (!rs.some((c, k) => k !== i && k !== j && c.top >= a.bottom - 1 && c.bottom <= b.top + 1 && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 4)) down.push([i, j, g]); }
    }
    for (const [i, j, g] of [...side, ...down]) if (g < 4) out.push({ rule: 'touch', what: nm(bs[i]) + ' / ' + nm(bs[j]), got: Math.round(g) + 'px' });
    if (side.length && down.length && !/space|stretch/.test(getComputedStyle(p).justifyContent)) {   // a row spread across its width on purpose (.mfoot) is not uneven
      const sg = Math.round(Math.min(...side.map((x) => x[2]))), dg = Math.round(Math.min(...down.map((x) => x[2])));
      if (Math.abs(sg - dg) > 1) out.push({ rule: 'uneven', what: nm(p), got: sg + 'px beside, ' + dg + 'px between lines' });
    }
  }
  // touch between groups: any two buttons on the page closer than 4px, side by side or one over the other
  const all = btns.map((b) => [b, b.getBoundingClientRect()]);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const [p, a] = all[i], [q, b] = all[j];
    if (p.parentElement === q.parentElement) continue;
    const vo = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), ho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const g = vo > 4 ? Math.max(b.left - a.right, a.left - b.right) : ho > 4 ? Math.max(b.top - a.bottom, a.top - b.bottom) : null;
    if (g !== null && g >= 0 && g < 4) out.push({ rule: 'touch', what: nm(p) + ' / ' + nm(q), got: Math.round(g) + 'px' });
  }
  // overlap: any visible, non-moving thing whose box crosses a button (not its own parts, not what holds it)
  const things = [...root.querySelectorAll('*')].filter((e) => vis(e) && !moving(e) && !e.closest('svg, nav, header') && ([...e.children].every((k) => !vis(k)) || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())));
  for (const b of btns) {
    const r = b.getBoundingClientRect();
    for (const e of things) {
      if (b.contains(e) || e.contains(b) || e.closest('button, a.btn, select, label') === b.closest('label')) continue;
      const k = e.getBoundingClientRect();
      const x = Math.min(r.right, k.right) - Math.max(r.left, k.left), y = Math.min(r.bottom, k.bottom) - Math.max(r.top, k.top);
      if (x > 1 && y > 1) { out.push({ rule: 'overlap', what: nm(b) + ' x ' + nm(e), got: Math.round(x) + 'x' + Math.round(y) + 'px' }); break; }
    }
  }
  // far: the space above and below each button row (buttonGaps rows) is at most --house-gap + --house-pad
  const cs = getComputedStyle(document.documentElement), max = (parseFloat(cs.getPropertyValue('--house-gap')) || 12) + (parseFloat(cs.getPropertyValue('--house-pad')) || 12);
  for (const g of buttonGaps(rootSel, true)) if (g.above > max + 1 || g.below > max + 1) out.push({ rule: 'far', what: g.what, got: g.above + 'px above, ' + g.below + 'px below (most ' + max + ')' });
  return out;
}
module.exports.buttonClash = buttonClash;
