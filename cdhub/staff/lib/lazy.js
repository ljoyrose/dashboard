/*!
 * BLDLazy - load a page's heavier parts the first time they are needed, not on first open (OV11 / the owner, 15 Nov 2026).
 *   BLDLazy.load(['a.js','b.js'])  -> Promise; the scripts run in the order given, each fetched once per page.
 *   BLDLazy.loaded('a.js')         -> true once that script has run.
 * A failed script rejects the promise and may be tried again (it is forgotten, so the next call fetches it anew).
 * All the files asked for are fetched at once (a preload each, 17 Dec 2026: one after another cost about a second on 4G
 * for Compliance's four parts); each still runs only after the one before it has run, as before.
 */
(function (root) {
  'use strict';
  var seen = {};   /* src -> Promise */
  var done = {};
  var pre = {};    /* src -> preloaded already */
  var V = Date.parse(document.lastModified);   /* build id; none sent reads as now: then none */
  if (!(Date.now() - V > 5e3)) V = 0;
  function url(src) { return V ? src + '?v=' + V.toString(36) : src; }
  function preload(src) {
    if (seen[src] || pre[src]) return;
    pre[src] = true;
    var l = document.createElement('link');
    l.rel = 'preload'; l.as = 'script'; l.href = url(src);
    document.head.appendChild(l);
  }
  function one(src) {
    if (seen[src]) return seen[src];
    seen[src] = new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = url(src);
      s.async = false;
      s.onload = function () { done[src] = true; ok(src); };
      s.onerror = function () { delete seen[src]; delete pre[src]; if (s.parentNode) s.parentNode.removeChild(s); no(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
    return seen[src];
  }
  function load(srcs) {
    (srcs || []).forEach(preload);
    return (srcs || []).reduce(function (p, src) { return p.then(function () { return one(src); }); }, Promise.resolve());
  }
  function loaded(src) { return !!done[src]; }
  root.BLDLazy = { load: load, loaded: loaded };
})(typeof window !== 'undefined' ? window : this);
