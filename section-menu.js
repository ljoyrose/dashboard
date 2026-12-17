// SectionMenu: a long page shown in groups (the owner, 17 Dec 2026: "yes these layouts work - apply throughout anywhere
// there are long pages needing sub menu or organisation").
// It builds HTML only: a "Show [a group…]" select that jumps to one group, a heading per group with its count, and a
// Back to menu button at the end of each group. The select goes back to "a group…" after each jump, so the same group
// can be chosen again. No styles of its own: it uses the page's .frow, .cnt and .btn classes. No page assumptions.
// Load it lazily (a <script> added when the page first needs it); until it loads, show the groups' HTML one after another.
//
//   SectionMenu.html(groups, opts) -> string
//     groups  [[title, html, count?], ...]   count: a number; left out = the sum of the numbers in the .cnt counts inside html
//     opts    { id: 'sm' (id prefix: select <id>Sel, headings <id>1..<id>N), label: 'Show', pick: 'a group…',
//               back: 'Back to menu', head: 'h3' }
//   SectionMenu.count(html) -> number   the sum of the numbers in the .cnt counts inside html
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
    var go = "if(this.value){document.getElementById('" + id + "'+this.value).scrollIntoView();this.value=''}";
    var back = "document.getElementById('" + sel + "').scrollIntoView()";
    return '<div class="frow" data-section-menu><label for="' + sel + '">' + esc(o.label || 'Show') + '</label> <select id="' + sel + '" onchange="' + go + '">'
      + '<option value="">' + esc(o.pick || 'a group\u2026') + '</option>'
      + groups.map(function (g, i) { return '<option value="' + (i + 1) + '">' + esc(g[0]) + '</option>'; }).join('') + '</select></div>'
      + groups.map(function (g, i) {
        var n = g[2] != null ? g[2] : count(g[1]);
        return '<' + head + ' class="cg" id="' + id + (i + 1) + '">' + esc(g[0]) + ' <span class="cnt">' + n + '</span></' + head + '>' + g[1]
          + '<button type="button" class="btn quiet" onclick="' + back + '">' + esc(o.back || 'Back to menu') + '</button>';
      }).join('');
  }
  return { html: html, count: count };
}));
