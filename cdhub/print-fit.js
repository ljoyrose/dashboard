/*!
 * BLDPrintFit - names stay on one line on paper, never cut to "…" (the owner's print rules, #1368). Shared by the prints
 * made inside the page (checks register, due list), loaded only when one of them prints.
 *   BLDPrintFit.fit(box, mm): box is the print section, mm the page's printable width. Measured off screen at that width:
 *   1. a table wider than the page is shrunk as a whole until it fits (zoom);
 *   2. a one-line cell (class "one") still wider than its column gets a smaller font until its text fits.
 * Run just before print(); it changes only zoom and font size, never the words.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDPrintFit = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function fit(box, mm) {
    var keep = box.style.cssText, ts = box.querySelectorAll('table'), cs = box.querySelectorAll('.one'), i;
    box.style.cssText = 'display:block;position:absolute;left:-9999px;top:0;width:' + mm + 'mm';   // the page's width, off screen
    for (i = 0; i < cs.length; i++) cs[i].style.fontSize = '';
    for (i = 0; i < ts.length; i++) {
      ts[i].style.zoom = '';
      var w = box.clientWidth, s = ts[i].scrollWidth;
      if (s > w) ts[i].style.zoom = String(Math.floor((w - 2) / s * 1000) / 1000);   // 2 px spare for rounding at the borders
    }
    for (i = 0; i < cs.length; i++) {
      for (var k = 0; k < 3 && cs[i].scrollWidth > cs[i].clientWidth; k++) {
        var st = getComputedStyle(cs[i]), pad = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
        cs[i].style.fontSize = (Math.floor(parseFloat(st.fontSize) * (cs[i].clientWidth - pad) / (cs[i].scrollWidth - pad) * 10) / 10) + 'px';
      }
    }
    box.style.cssText = keep;
  }
  return { fit: fit };
}));
