(function (r) {
  var s = r.document && r.document.currentScript, m = s && /[?&]v=([0-9a-f]{12})(?:[&#]|$)/.exec(s.src || ''), V = m ? m[1] : '';
  r.BLDVer = { v: V, src: function (p, l, u) {
    p = p == null ? '' : '' + p; l = r.location;
    try { u = new URL(p, l.href); } catch (e) { return p; }
    return !V || !p || /[?&]v=/.test(p) || u.origin !== l.origin || !/^https?:$/.test(u.protocol) ? p : p + (/\?/.test(p) ? '&' : '?') + 'v=' + V;
  } };
})(typeof self !== 'undefined' ? self : this);
