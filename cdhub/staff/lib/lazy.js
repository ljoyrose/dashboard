/*!
 * BLDLazy - load a page's heavier parts the first time they are needed, not on first open (OV11 / the owner, 15 Nov 2026).
 *   BLDLazy.load(['a.js','b.js'])  -> Promise; the scripts run in the order given, each fetched once per page.
 *   BLDLazy.loaded('a.js')         -> true once that script has run.
 * A failed script rejects the promise and may be tried again (it is forgotten, so the next call fetches it anew).
 */
(function (root) {
  'use strict';
  var seen = {};   /* src -> Promise */
  var done = {};
  var V = Date.parse(document.lastModified);   /* build id; none sent reads as now: then none */
  if (!(Date.now() - V > 5e3)) V = 0;
  function one(src) {
    if (seen[src]) return seen[src];
    seen[src] = new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = typeof BLDVer === 'object' && BLDVer && BLDVer.v ? BLDVer.src(src) : V ? src + '?v=' + V.toString(36) : src;
      s.async = false;
      s.onload = function () { done[src] = true; ok(src); };
      s.onerror = function () { delete seen[src]; if (s.parentNode) s.parentNode.removeChild(s); no(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
    return seen[src];
  }
  function load(srcs) {
    return (srcs || []).reduce(function (p, src) { return p.then(function () { return one(src); }); }, Promise.resolve());
  }
  function loaded(src) { return !!done[src]; }
  root.BLDLazy = { load: load, loaded: loaded };
})(typeof window !== 'undefined' ? window : this);
