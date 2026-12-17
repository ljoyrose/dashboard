/*!
 * BLDPhotoView - one full-screen photo viewer for every kept photo (the owner, 17 Dec 2026: "is the image for proof not
 * giving display option with enlarge when clicked so its readable and checkable?").
 *
 * Loaded on the first select of anything marked data-pv (one delegated click handler in the page); nothing eager.
 *   open({ load, say, alt, from })
 *     load: () => Promise of an image URL ('' or a rejection = it could not be loaded). The full picture, never the thumb.
 *     say:  what the photo proves, one fact per line (area, thermometer, half day, date, the saved numbers), shown under it
 *           so the digits can be checked against the record.
 *     from: the element that opened it (focus goes back there on Close).
 * "Loading…" shows until the picture arrives; if it fails, a line says so (never a silent blank).
 * Zoom: pinch, the wheel, double-select, or the + and - buttons; drag to move (the same sums as the hub's crop step).
 * Close: the Close button, Esc, or the device's Back.
 * Browser: window.BLDPhotoView.
 */
(function () {
  'use strict';
  var CSS = '.pv{position:fixed;inset:0;z-index:9999;background:#111;color:#fff;display:flex;flex-direction:column}'
    + '.pv .pvbar{display:flex;gap:8px;padding:8px 16px;align-items:center}.pv .pvbar .btn{min-height:44px}'
    + '.pv .pvview{position:relative;flex:1;overflow:hidden;touch-action:none;cursor:grab}'
    + '.pv .pvview img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;user-select:none;-webkit-user-drag:none}'
    + '.pv .pvmsg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:16px;text-align:center;margin:0}'
    + '.pv .pvmsg.bad{color:#ffb4ab;font-weight:600}'
    + '.pv .pvsay{margin:0;padding:8px 16px 16px;white-space:pre-line;font-size:16px;line-height:1.4}';
  var open1 = null;

  function style() {
    if (document.getElementById('pv-css')) return;
    var s = document.createElement('style'); s.id = 'pv-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  function open(o) {
    o = o || {};
    if (open1) open1(true);
    style();
    var box = document.createElement('div');
    box.className = 'pv'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Photo');
    box.innerHTML = '<div class="pvbar"><button type="button" class="btn" data-pv-close>Close</button>'
      + '<button type="button" class="btn" data-pv-out aria-label="Zoom out">\u2212</button><button type="button" class="btn" data-pv-in aria-label="Zoom in">+</button></div>'
      + '<div class="pvview" data-pv-view><img data-pv-img alt="" hidden><p class="pvmsg" data-pv-msg role="status">Loading\u2026</p></div>'
      + '<p class="pvsay" data-pv-say></p>';
    box.querySelector('[data-pv-say]').textContent = String(o.say || '');
    document.body.appendChild(box);
    var view = box.querySelector('[data-pv-view]'), img = box.querySelector('[data-pv-img]'), msg = box.querySelector('[data-pv-msg]');
    img.alt = o.alt || 'Kept photo';
    var W = 0, H = 0, VW = 0, VH = 0, z = 1, ox = 0, oy = 0, pts = {}, last = null, pinch = null, ready = false, pushed = false, gone = false;

    function base() { return Math.min(VW / W, VH / H); }
    function clamp() {
      var s = base() * z, w = W * s, h = H * s;
      ox = w <= VW ? (VW - w) / 2 : Math.min(0, Math.max(VW - w, ox));
      oy = h <= VH ? (VH - h) / 2 : Math.min(0, Math.max(VH - h, oy));
    }
    function draw() { var s = base() * z; img.style.transform = 'translate(' + ox + 'px,' + oy + 'px) scale(' + s + ')'; box.setAttribute('data-pv-zoom', String(Math.round(z * 100) / 100)); }
    function fit() { if (!ready) return; VW = view.clientWidth || 300; VH = view.clientHeight || 300; z = 1; clamp(); draw(); }
    function zoomAt(nz, cx, cy) {
      if (!ready) return;
      nz = Math.max(1, Math.min(6, nz)); var s0 = base() * z, s1 = base() * nz;
      ox = cx - (cx - ox) * s1 / s0; oy = cy - (cy - oy) * s1 / s0; z = nz; clamp(); draw();
    }
    function at(e) { var r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function fail() {
      ready = false; img.hidden = true; msg.hidden = false; msg.className = 'pvmsg bad';
      msg.textContent = 'The photo could not be loaded. Check the connection and that you are signed in, then close and try again.';
    }

    view.addEventListener('pointerdown', function (e) {
      try { view.setPointerCapture(e.pointerId); } catch (x) { /* older browsers */ }
      pts[e.pointerId] = at(e); last = at(e); var k = Object.keys(pts);
      if (k.length === 2) { var a = pts[k[0]], b = pts[k[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: z }; }
      e.preventDefault();
    });
    view.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return; var p = at(e); pts[e.pointerId] = p; var k = Object.keys(pts);
      if (k.length >= 2 && pinch) { var a = pts[k[0]], b = pts[k[1]]; zoomAt(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2); }
      else if (last && ready) { ox += p.x - last.x; oy += p.y - last.y; clamp(); draw(); }
      last = p; e.preventDefault();
    });
    function up(e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null; var k = Object.keys(pts); last = k.length ? pts[k[0]] : null; }
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', function (e) { e.preventDefault(); var p = at(e); zoomAt(z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), p.x, p.y); }, { passive: false });
    view.addEventListener('dblclick', function (e) { var p = at(e); zoomAt(z > 1 ? 1 : 2.5, p.x, p.y); });
    box.querySelector('[data-pv-in]').addEventListener('click', function () { zoomAt(z * 1.5, VW / 2, VH / 2); });
    box.querySelector('[data-pv-out]').addEventListener('click', function () { zoomAt(z / 1.5, VW / 2, VH / 2); });

    function close(quiet) {
      if (gone) return; gone = true; open1 = null;
      document.removeEventListener('keydown', key, true); window.removeEventListener('resize', fit); window.removeEventListener('popstate', back, true);
      box.remove();
      if (pushed && !quiet) {
        pushed = false;
        /* take back the step this viewer added; the page's own Back handler skips it (api.held) and redraws nothing */
        api.held = 1;
        var eat = function () { window.removeEventListener('popstate', eat, true); setTimeout(function () { api.held = 0; }); };
        window.addEventListener('popstate', eat, true);
        try { history.back(); } catch (x) { eat(); }
      }
      if (o.from && o.from.focus) try { o.from.focus({ preventScroll: true }); } catch (x) { /* gone from the page */ }
    }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    /* Back closes the viewer and goes no further: the page under it is not redrawn */
    function back() { if (gone) return; pushed = false; close(true); setTimeout(function () { api.held = 0; }); }
    box.querySelector('[data-pv-close]').addEventListener('click', function () { close(); });
    document.addEventListener('keydown', key, true); window.addEventListener('resize', fit);
    try { history.pushState(Object.assign({}, history.state || {}, { pv: 1 }), ''); pushed = true; api.held = 1; window.addEventListener('popstate', back, true); } catch (x) { /* no history: Close and Esc still work */ }
    open1 = close;
    box.querySelector('[data-pv-close]').focus();

    img.onload = function () {
      if (gone) return;
      W = img.naturalWidth; H = img.naturalHeight; if (!W || !H) { fail(); return; }
      img.style.width = W + 'px'; img.style.height = H + 'px';
      ready = true; img.hidden = false; msg.hidden = true; fit();
    };
    img.onerror = function () { if (!gone) fail(); };
    Promise.resolve().then(function () { return o.load ? o.load() : ''; }).then(function (url) {
      if (gone) return; if (!url) { fail(); return; } img.src = url;
    }, function () { if (!gone) fail(); });
    return close;
  }

  /** The page's opener: el.dataset.pv is the Drive file id (the hub's photoFull: the photo cache first, else Drive); data-pv-say the proof. */
  function from(el) { return open({ load: function () { return window.photoFull ? window.photoFull(el.dataset.pv) : ''; }, say: el.dataset.pvSay || reviewSay(el), from: el }); }
  /** A photo in the temperature photo review list: its reading's room, when, and numbers, from the reading row itself. */
  function reviewSay(el) {
    var li = el.closest && el.closest('[data-pr-item]'), G = window; if (!li || !G.T) return '';
    var id = li.getAttribute('data-pr-item').split('|')[0], r = (G.T['BLD-area_reading.csv'] || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return '';
    var area = G.prOpts ? G.prOpts().areaName(r.area_id) : r.area_id, when = G.prWhen ? G.prWhen(r.taken_at) : r.taken_at;
    return [area, when, 'Min ' + (r.min_c || '\u2013') + ' \u00b7 Max ' + (r.max_c || '\u2013') + (r.spot_c ? ' \u00b7 Bed spot ' + r.spot_c : '') + ' \u00b0C'].join('\n');
  }
  /* held: a Back step is the viewer's own, so the page's Back handler (it calls followHash) must not redraw for it.
     While held, followHash does nothing; it is put back once that Back has passed. */
  var api = { open: open, from: from }, held = 0, keep = null;
  Object.defineProperty(api, 'held', { get: function () { return held; }, set: function (v) {
    v = v ? 1 : 0; if (v === held) return; held = v;
    if (v) { keep = window.followHash; if (typeof keep === 'function') window.followHash = function () {}; }
    else if (keep) { window.followHash = keep; keep = null; }
  } });   /* held: a Back step is the viewer's own (the page's popstate handler skips it) */
  window.BLDPhotoView = api;
}());
