// Usability guard (2 Dec 2026, the owner: many screens are hard to use, not only ones that spill). Runs in the page and
// lists what a thumb or an eye would trip on, by rule:
//   box   an input or select narrower than 72px or lower than the house height (44px for a finger, 36px for a mouse); a
//         date/time picker wrapped in a label is a tap instead (the label the house height across and down)
//   tap   a button, link button, fold line or tick smaller than the house height across or down
//   over  two controls on top of each other, or text drawn over a control
//   label a label more than a short reach from its own control, or below or to the right of it
//   col   the same control at different places across repeated rows of one list (lined up on its left or its right edge)
//   touch two buttons side by side with under 4px between them (4 Dec 2026, the owner: "Grouped / One by one ... not in
//         style for spacing"); one joined control (buttons with no side lines of their own) is fine
//   wide  a control, label, picture or table that runs past its card or the screen (3 Dec 2026, the owner: "some are cut off
//         as too wide"); one inside a box that scrolls sideways is fine, and a fixed bar is measured against the screen
//   subject a detail, edit or record view (its own Back, a "Back to X" in a detail header, or marked data-detail) must show its subject's name in its largest
//         heading, marked data-subject (staff/lib/detail-head.js), at least as big and bold (600) as any other heading in
//         the view; a header marked data-expect-photo (the subject has a main photo) must show it (4 Dec 2026, the owner:
//         "name of dog is tiny", "Cooper page doesn't even have his photo"). On where asked ({subject: true})
//   dead  a status chip with a count or a flag (3 late, 1 due, missing, not yet, 2 of 5) that is not a button or link and
//         sits in none: it must open the place to fix it (4 Dec 2026). On where asked ({dead: true}): CD Hub
//   help  at most one help line (.help, [data-help]) shown under each heading, 20 words or fewer; no shown sentence names a file, table,
//         column or script (4 Dec 2026, the owner: "many sentences are not needed, others nonsense"). On where asked ({help: true})
//   meta  a side note marked data-meta (as-of time, version, source, record checks) sits after the view's first main
//         content (list, table, form, card) (4 Dec 2026, the owner: "a side note, not top of page"). On where asked ({meta: true})
// Screen-reader-only text, hidden things and anything scrolled out of view inside a scroll box are skipped. Inline links in a
// sentence are not tap targets here (they wrap with the text).
function usabilityInPage(rootSel, opts) {
  const root = document.querySelector(rootSel || '#main') || document.body;
  const vw = document.documentElement.clientWidth, touch = matchMedia('(pointer: coarse), (any-pointer: coarse)').matches;
  const H = touch || vw <= 767 ? 44 : 36, out = [];   // a finger 44px at any width; a mouse 36px (the house rule, 2 Dec 2026)
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const text = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 36);
  const shown = (el) => {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || e.hidden) return null;
      if (/(^|\s)(sr|sr-only|visually-hidden)(\s|$)/.test(String(e.className)) || (cs.position === 'absolute' && (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)'))) return null;
    }
    if (el.closest('dialog:not([open]), details:not([open]) > :not(summary)')) return null;
    // a box that scrolls (or clips) shows only what is inside its own edges: a row scrolled out of view is not drawn over the
    // next card (2 Dec 2026: Home's bin lists in a 280px scroll box read as text on the fold line below). Sizes are the whole
    // control's; overlap uses the part that can be seen.
    let c = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const b = e.getBoundingClientRect();
      c = { left: Math.max(c.left, b.left), top: Math.max(c.top, b.top), right: Math.min(c.right, b.right), bottom: Math.min(c.bottom, b.bottom) };
      if (c.right - c.left < 1 || c.bottom - c.top < 1) return null;
    }
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, seen: c };
  };
  const add = (rule, el, got) => out.push({ rule, el: name(el), text: text(el), got });
  const inline = (el) => el.tagName === 'A' && getComputedStyle(el).display === 'inline' && !/\bbtn\b/.test(el.className);
  // a bar that stays put while the page scrolls (fixed or sticky) floats over content on purpose
  const floats = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const TAP = 'button, a[href], summary, label.btn, [role="button"], input[type="checkbox"], input[type="radio"]';
  const BOX = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]):not([type="range"]), select, textarea';
  const taps = [], boxes = [];
  root.querySelectorAll(TAP).forEach((el) => { if (inline(el) || el.matches('.skip')) return; if (el.matches('input') && el.closest('label')) return; const r = shown(el); if (r) taps.push([el, r]); });
  root.querySelectorAll(BOX).forEach((el) => { const r = shown(el); if (r) boxes.push([el, r]); });
  // box
  boxes.forEach(([el, r0]) => {
    // a box drawn by the label that wraps it (a search box: icon, then a borderless input) is that label: a tap anywhere on it types
    const wrap = el.closest('label'), r = wrap && wrap.contains(el) ? wrap.getBoundingClientRect() : r0;
    // a date/time picker wrapped in a button-style label is pressed, not typed in (3 Dec 2026): the label is a tap target,
    // the house height across and down (44px on touch); it is not held to the 72px of a typing box
    if (wrap && el.matches('input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"], input[type="week"], input[type="color"]')) {
      if (r.width < H - 0.6 || r.height < H - 0.6) add('tap', el, Math.round(r.width) + '×' + Math.round(r.height));
      return;
    }
    const narrow = r.width < 72 - 0.5, low = r.height < H - 0.6;
    if (narrow || low) add('box', el, Math.round(r.width) + '×' + Math.round(r.height));
  });
  // tap (a checkbox inside a label counts as its label)
  taps.forEach(([el, r]) => {
    let w = r.width, h = r.height;
    // a row whose one .house-open control opens it is pressed anywhere (toolkit.js): the row is the tap target
    const row = el.matches('.house-open') && el.closest('[data-open-row]');
    if (row) { const rr = row.getBoundingClientRect(); w = Math.max(w, rr.width); h = Math.max(h, rr.height); }
    if (el.matches('input[type="checkbox"], input[type="radio"]') && el.labels && el.labels[0]) { const lr = el.labels[0].getBoundingClientRect(); w = Math.max(w, lr.width); h = Math.max(h, lr.height); }
    if (w < H - 0.6 || h < H - 0.6) add('tap', el, Math.round(w) + '×' + Math.round(h));
  });
  // over: controls on controls (not one inside the other)
  const ctl = taps.concat(boxes);
  const cut = (a, b) => { a = a.seen || a; b = b.seen || b; return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; };
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) {
    const [a, ra] = ctl[i], [b, rb] = ctl[j];
    if (a.contains(b) || b.contains(a) || (a.labels && [...a.labels].includes(b)) || (b.labels && [...b.labels].includes(a))) continue;
    if (floats(a) !== floats(b)) continue;
    if (cut(ra, rb)) add('over', a, 'on ' + name(b) + ' "' + text(b) + '"');
  }
  // over: text leaves drawn on a control they are not part of
  root.querySelectorAll('span, b, strong, em, small, p, div, li, h1, h2, h3, h4, label').forEach((el) => {
    if (el.children.length || !el.textContent.trim()) return;
    const r = shown(el); if (!r) return;
    ctl.forEach(([c, rc]) => {
      if (c.contains(el) || el.contains(c) || (c.labels && [...c.labels].some((l) => l.contains(el)))) return;
      if (floats(c) !== floats(el)) return;
      if (c.matches('.house-fold-abs') && el.matches('.house-fold-pad') && c.parentElement === el.parentElement) return;   // the fold button IS its heading's tap area
      if (cut(r, rc)) add('over', el, 'text on ' + name(c) + ' "' + text(c) + '"'); });
  });
  // label: its text beside (left, same row) or above its control, within a short reach
  root.querySelectorAll('label').forEach((l) => {
    const c = l.control; if (!c || l.contains(c) || /^(checkbox|radio|file|hidden)$/.test(c.type)) return;
    const rl = shown(l), rc = shown(c); if (!rl || !rc) return;
    const above = rl.bottom <= rc.top + 4 && rc.top - rl.bottom < 24 && rl.left < rc.right && rl.right > rc.left - 8;
    const beside = rl.right <= rc.left + 4 && rc.left - rl.right < 48 && rl.top < rc.bottom && rl.bottom > rc.top;
    if (!above && !beside) add('label', l, 'from ' + name(c));
  });
  // col: repeated rows (siblings with the same class), the same control class at the same x inside each row
  const rows = new Map();
  root.querySelectorAll('[class]').forEach((el) => {
    const p = el.parentElement; if (!p || !shown(el)) return;
    const k = el.tagName + '.' + String(el.className).trim().split(/\s+/)[0];
    const sib = Array.from(p.children).filter((x) => x.tagName + '.' + String(x.className).trim().split(/\s+/)[0] === k);
    if (sib.length < 2 || sib[0] !== el) return;
    rows.set(el, sib);
  });
  rows.forEach((sib) => {
    if (sib.some((s) => s.querySelector('[class]') === null)) return;
    const xs = new Map();
    sib.forEach((s) => {
      const sr = s.getBoundingClientRect();
      s.querySelectorAll(':scope > button, :scope > input, :scope > select, :scope > .btn, :scope > * > button, :scope > * > input, :scope > * > select').forEach((c) => {
        const r = shown(c); if (!r) return;
        // the same control = the same kind and the same words (numbers aside): Amend down a list, not Dogs beside Litters
        const k = c.tagName + '.' + String(c.className).trim().split(/\s+/)[0] + '|' + (c.getAttribute('aria-label') || c.textContent || c.value || '').replace(/\d+/g, '#').replace(/:.*$/, '').trim().slice(0, 24);
        (xs.get(k) || xs.set(k, []).get(k)).push({ x: Math.round(r.left - sr.left), xr: Math.round(sr.right - r.right), c });
      });
    });
    xs.forEach((v, k) => {
      if (v.length < 2) return;
      // several of one kind in a row (whatever their words): chips that flow, not a column
      const kind = k.split('|')[0], per = new Map();
      xs.forEach((w, kk) => { if (kk.split('|')[0] !== kind) return; w.forEach((o) => { const row = sib.find((s) => s.contains(o.c)); per.set(row, (per.get(row) || 0) + 1); }); });
      if ([...per.values()].some((n) => n > 1)) return;
      const lo = Math.min(...v.map((o) => o.x)), hi = Math.max(...v.map((o) => o.x));
      const rlo = Math.min(...v.map((o) => o.xr)), rhi = Math.max(...v.map((o) => o.xr));   // right-aligned at the row's end is a column too
      if (hi - lo > 2 && rhi - rlo > 2) add('col', v.find((o) => o.x === hi).c, k + ' at ' + lo + '…' + hi + 'px across ' + v.length + ' rows');
    });
  });
  // touch: house buttons side by side want the 8px gap
  const tapsT = [...root.querySelectorAll('button, a.btn, a.cb, label.btn, [role="button"]')].filter((e) => shown(e));
  const sideLine = (e) => { const cs = getComputedStyle(e); return parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0; };
  // Covered where they face each other (a fixed bar over a row that scrolls under it, 17 Dec 2026): not two buttons a finger
  // can reach side by side, so the pair is not "touching". Looked at on the two facing edges, every 4px at the same heights, not the
  // centres: a bar over both centres or a clip can leave the facing edges in reach (Bugbot on #1521, 19 Dec 2026). A point
  // off the screen cannot be told, so it counts as shown.
  const hit = (e, x, y) => { if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return true;
    const t = document.elementFromPoint(x, y); return !!t && (e.contains(t) || !!(e.labels && [...e.labels].some((l) => l.contains(t)))); };
  const reach = (a, ra, b, rb) => { const ax = rb.left >= ra.left ? ra.right - 2 : ra.left + 2, bx = rb.left >= ra.left ? rb.left + 2 : rb.right - 2;
    const top = Math.max(ra.top, rb.top), h = Math.min(ra.bottom, rb.bottom) - top;
    for (let y = top + 1; y < top + h; y += 4) if (hit(a, ax, y) && hit(b, bx, y)) return true; // every 4px: a clip can show a thin strip
    return false; };
  for (let i = 0; i < tapsT.length; i++) {
    const a = tapsT[i], ra = a.getBoundingClientRect();
    for (let k = i + 1; k < tapsT.length; k++) {
      const b = tapsT[k]; if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect(), overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (overlapY < 0.6 * Math.min(ra.height, rb.height)) continue;
      const gap = rb.left >= ra.left ? rb.left - ra.right : ra.left - rb.right;
      if (gap < -1 || gap >= 4) continue;
      if (!sideLine(a) && !sideLine(b)) continue;   // one joined control, drawn as one
      if (!reach(a, ra, b, rb)) continue;
      add('touch', b, Math.round(gap * 10) / 10 + 'px from ' + name(a) + ' "' + text(a) + '"');
    }
  }
  // wide: past the nearest card or clipping box, or past the screen
  const cardish = (e) => getComputedStyle(e).overflowX !== 'visible' || /(^|\s)(card|dc|mcard)(\s|$)/.test(typeof e.className === 'string' ? e.className : '') || e.tagName === 'SECTION';
  root.querySelectorAll('button, a, input:not([type=checkbox]):not([type=radio]), select, textarea, label, img, table').forEach((e) => {
    if (!shown(e)) return;
    const r = e.getBoundingClientRect();
    if (r.right <= 0 || r.left >= vw) return;   // wholly off the screen on purpose (a skip link until it has focus): not cut off
    let fixed = false; for (let x = e; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).position === 'fixed') { fixed = true; break; }
    let p = fixed ? null : e.parentElement; while (p && p !== document.body && p !== root.parentElement && !cardish(p)) p = p.parentElement;
    if (p === document.body || p === root.parentElement) p = null;
    const ov = p ? getComputedStyle(p).overflowX : 'visible';
    if (ov === 'auto' || ov === 'scroll') return;   // a sideways scroll box shows the rest on a swipe
    const pr = p ? p.getBoundingClientRect() : { left: 0, right: vw };
    const right = Math.min(pr.right, vw), left = Math.max(pr.left, 0), past = Math.round(Math.max(r.right - right, left - r.left));
    if (past > 1) add('wide', e, past + 'px past ' + (p ? name(p) : 'the screen'));
  });
  // dead (4 Dec 2026, the owner: "it says missing but can't click through"): a status chip that counts or flags something
  // (late, due, missing, not yet, N of M ...) must open the place to fix it, so it is a button or link, or sits inside one.
  const CHIP = '.pill, .chip, .badge, .tag, .cnt, .count, [data-count], [class*="pill"], [class*="badge"]';
  const STATUS = /(\b\d+\s*(late|due|missing|overdue|to do|left|not (yet|done|recorded))\b)|(\b\d+\s+of\s+\d+\b)|(\b(missing|overdue|not yet)\b)/i;
  if (opts && opts.dead) root.querySelectorAll(CHIP).forEach((el) => {
    if (el.closest(TAP + ', label, [data-go], [onclick]') || el.querySelector(TAP)) return;
    // a chip that is only a number ("3", then "missing" after it) is read with the line it starts; nought opens nothing to fix
    let t = (el.innerText || '').trim(); if (!t || /^0\b/.test(t)) return;
    if (/^\d+$/.test(t)) t = (el.parentElement ? el.parentElement.innerText : t).trim().split('\n')[0];
    if (!STATUS.test(t)) return;
    if (!shown(el)) return;
    add('dead', el, 'a status chip that opens nothing');
  });
  if (opts && opts.help) {
    // one help line per heading: a view with folds (Compliance) has one under each fold's heading
    const per = new Map(); let head = null;
    root.querySelectorAll('h1, h2, h3, h4, summary, .help, [data-help]').forEach((e) => {
      if (!e.matches('.help, [data-help]')) { head = e; return; }
      if (!shown(e) || !(e.innerText || '').trim()) return;
      const n = (per.get(head) || 0) + 1; per.set(head, n);
      if (n === 2) add('help', e, '2 help lines under one heading');
    });
    const helps = Array.from(root.querySelectorAll('.help, [data-help]')).filter((e) => shown(e) && (e.innerText || '').trim());
    helps.forEach((e) => { const n = (e.innerText || '').trim().split(/\s+/).length; if (n > 20) add('help', e, n + ' words'); });
    const INTERNAL = /\bBLD-|\.csv\b|\bsave script\b|\bcolumns?\b|\b[a-z]+_[a-z_]+\b|\b[a-z]+\.[a-z_]+\.[a-z_<>]+\b/;
    root.querySelectorAll('p, li, small, .mut, [role="status"]').forEach((e) => {
      if (!shown(e) || e.closest('table, select, input, textarea, code')) return;
      const t = (e.innerText || '').trim(); const m = INTERNAL.exec(t);
      if (m) add('help', e, 'internal word "' + m[0] + '"');
    });
  }
  if (opts && opts.meta) {
    const MAIN = 'ul, ol, table, form, article, .card, .mcard, details:not([data-meta])';
    const main = Array.from(root.querySelectorAll(MAIN)).find((e) => shown(e) && !e.closest('[data-meta]') && e.getBoundingClientRect().height > 40);
    if (main) root.querySelectorAll('[data-meta]').forEach((m) => {
      if (!shown(m) && !m.matches('details')) return;
      if (main.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_PRECEDING) add('meta', m, 'above ' + name(main));
    });
  }
  // subject (4 Dec 2026): a view with its own Back (a button or link reading just "Back") shows its subject as its largest heading
  if (opts && opts.subject) {
    // a detail view: a plain "Back", a "Back to X" inside a detail header, or a part marked data-detail (a list page's own
    // "Back to the list" is not one)
    const word = (b) => (b.innerText || '').replace(/[\u2190<‹]/g, '').trim();
    const backs = Array.from(root.querySelectorAll('button, a[href], [role="button"]')).filter((b) => shown(b) && (/^back$/i.test(word(b)) || (/^back to \S/i.test(word(b)) && b.closest('[data-subject-head]'))));
    const details = Array.from(root.querySelectorAll('[data-detail]')).filter(shown);
    if (backs.length || details.length) {
      const subj = Array.from(root.querySelectorAll('[data-subject]')).filter((e) => shown(e) && (e.innerText || '').trim());
      const heads = Array.from(root.querySelectorAll('h1, h2, h3, h4')).filter((h) => shown(h) && !h.matches('[data-subject]'));
      const px = (e) => parseFloat(getComputedStyle(e).fontSize) || 0, wt = (e) => parseInt(getComputedStyle(e).fontWeight, 10) || 400;
      if (!subj.length) add('subject', backs[0] || details[0], 'a view with Back and no subject heading');
      else {
        const s0 = subj[0], big = heads.filter((h) => px(h) > px(s0));
        if (big.length) add('subject', s0, 'smaller than ' + name(big[0]) + ' "' + text(big[0]) + '"');
        if (wt(s0) < 600) add('subject', s0, 'weight ' + wt(s0));
      }
    }
    root.querySelectorAll('[data-subject-head][data-expect-photo]').forEach((h) => {
      if (shown(h) && !Array.from(h.querySelectorAll('img')).some((i) => shown(i) || i.classList.contains('off'))) add('subject', h, 'its main photo is not shown');
    });
  }
  // one line per thing (an element can trip several rules: keep the first per rule)
  const seen = new Set();
  return out.filter((o) => { const k = o.rule + '|' + o.el + '|' + o.text + '|' + o.got; if (seen.has(k)) return false; seen.add(k); return true; });
}
module.exports = { usabilityInPage };
