// SectionMenu: a long page shown in groups (the owner, 17 Dec 2026: "yes these layouts work - apply throughout anywhere
// there are long pages needing sub menu or organisation").
// It builds HTML: a "Show [a group…]" select that jumps to one group, a heading per group with its count, and a Back to
// menu button (type=button, safe inside a form) at the end of each group. The select goes back to "a group…" after each
// jump, so the same group can be chosen again. ONE delegated document listener, added when this file loads, does the
// jumping: the page only inserts the HTML, and re-rendering is safe. No styles of its own beyond the select's 44px / 16px
// (phone rules): it uses the page's .frow, .cnt and .btn classes. No page assumptions.
// Load it lazily; until it loads, show each group's HTML one after another.
//
// API (frozen; an addition needs the overseer's OK):
//   SectionMenu.html(groups, opts) -> string
//     groups  [[title, html, count?, cls?], ...]
//             count: a number; left out = the sum of the numbers in the .cnt counts inside html
//             cls:   extra class for the count, e.g. ' need' (rose LATE ring, DashKit.countCls); left out = plain count
//             (3+ digits get the house .wide chip on their own, never clipped)
//     opts    { id: 'sm' (id prefix: select <id>Sel, headings <id>1..<id>N), label: 'Show', pick: 'a group…',
//               back: 'Back to menu', head: 'h3' }
//   SectionMenu.count(html) -> number   the sum of the numbers in the .cnt counts inside html
//   SectionMenu.jump(items, opts) -> string   a select only, for a page whose parts are already drawn (a list of cards,
//     folds): items [[label, cssSelector], ...]; choosing one scrolls to the first match, opening it if it is a <details>,
//     then the select resets. opts { id: 'smj' (select id), label: 'Show', pick: 'a group…' }
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SectionMenu = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function count(html) {
    var t = 0;
    String(html || '').replace(/class="cnt[^"]*"[^>]*>(\d+)</g, function (m, d) { t += +d; return m; });
    return t;
  }
  function html(groups, opts) {
    var o = opts || {}, id = o.id || 'sm', head = o.head || 'h3', sel = id + 'Sel';
    return '<div class="frow" data-section-menu><label for="' + sel + '">' + esc(o.label || 'Show') + '</label> '
      + '<select id="' + sel + '" data-sm="' + esc(id) + '" style="min-height:44px;font-size:16px">'
      + '<option value="">' + esc(o.pick || 'a group\u2026') + '</option>'
      + groups.map(function (g, i) { return '<option value="' + (i + 1) + '">' + esc(g[0]) + '</option>'; }).join('') + '</select></div>'
      + groups.map(function (g, i) {
        var n = g[2] != null ? g[2] : count(g[1]);
        return '<' + head + ' class="cg" id="' + id + (i + 1) + '">' + esc(g[0]) + ' <span class="cnt' + (String(n).length > 2 ? ' wide' : '') + (g[3] ? ' ' + String(g[3]).trim() : '') + '">' + n + '</span></' + head + '>' + g[1]
          + '<button type="button" class="btn quiet" data-sm-back="' + esc(id) + '">' + esc(o.back || 'Back to menu') + '</button>';
      }).join('');
  }
  function jump(items, opts) {
    var o = opts || {}, id = o.id || 'smj';
    return '<div class="frow" data-section-menu><label for="' + esc(id) + '">' + esc(o.label || 'Show') + '</label> '
      + '<select id="' + esc(id) + '" data-smj style="min-height:44px;font-size:16px"><option value="">' + esc(o.pick || 'a group\u2026') + '</option>'
      + items.map(function (x) { return '<option value="' + esc(x[1]) + '">' + esc(x[0]) + '</option>'; }).join('') + '</select></div>';
  }
  // The bottom of the sticky or fixed bars stacked at the top of the screen (a header, a row of chips under it), so a jump
  // never leaves its heading under them (Bugbot via the overseer, 17 Dec 2026: 0px under a 56px bar at 390px).
  function under(t) {
    var y = 0, i, j, els, e, p, hit;
    for (i = 0; i < 4; i++) {
      hit = 0; els = document.elementsFromPoint ? document.elementsFromPoint(innerWidth / 2, y + 1) : [];
      for (j = 0; j < els.length && !hit; j++) {
        for (e = els[j]; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
          if (e.contains(t)) break;
          p = getComputedStyle(e).position;
          if (p === 'fixed' || p === 'sticky') { var b = e.getBoundingClientRect().bottom; if (b > y + 1 && b < innerHeight / 2) { y = b; hit = 1; } break; }
        }
      }
      if (!hit) break;
    }
    return y;
  }
  function go(t) {
    t.scrollIntoView();
    var top = t.getBoundingClientRect().top, y = under(t);
    if (y && top < y + 4) window.scrollBy(0, top - y - 4);
  }
  // One set of listeners however many times this file runs (a page that loads it twice must not jump twice).
  if (typeof document !== 'undefined' && document.addEventListener && !document.__sectionMenuOn) {
    document.__sectionMenuOn = 1;
    document.addEventListener('change', function (e) {
      var s = e.target, id = s && s.getAttribute && s.getAttribute('data-sm'), t = null;
      if (!s || !s.value || !(id || s.hasAttribute('data-smj'))) return;
      try { t = id ? document.getElementById(id + s.value) : document.querySelector(s.value); } catch (err) { t = null; }
      if (t && t.tagName === 'DETAILS') t.open = true;
      if (t) go(t);
      s.value = '';
    });
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('[data-sm-back]');
      var s = b && document.getElementById(b.getAttribute('data-sm-back') + 'Sel');
      if (!s) return;
      // Always visible, even when the menu is already on screen: scroll to it, focus it and ring it for a moment.
      go(s); s.focus({ preventScroll: true });
      s.style.outline = '3px solid currentColor';
      setTimeout(function () { s.style.outline = ''; }, 1200);
    });
  }
  return { html: html, count: count, jump: jump };
}));
