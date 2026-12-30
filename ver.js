(function (root) {
  'use strict';
  var me = root.document && root.document.currentScript, m = me && /[?&]v=([0-9a-f]{12})(?:[&#]|$)/.exec(me.src || '');
  var V = m ? m[1] : '';
  function src(p) {
    p = String(p == null ? '' : p);
    if (!V || !p || /[?&]v=/.test(p)) return p;
    var at = root.location, u;
    try { u = new URL(p, at && at.href); } catch (e) { return p; }
    if (!at || u.origin !== at.origin || !/^https?:$/.test(u.protocol)) return p;
    return p + (p.indexOf('?') < 0 ? '?' : '&') + 'v=' + V;
  }
  root.BLDVer = { v: V, src: src };
})(typeof self !== 'undefined' ? self : this);
