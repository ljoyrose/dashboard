/*!
 * BLDTempEvidence - keeps a photo of the thermometer with a temperature reading, ONLY while the owner switches it on.
 *
 * the owner, 16 Nov 2026: photos are not kept by default (storage and privacy). The owner can switch keeping on, for
 * example for an inspection, with ONE dated rule row in BLD-breeding_rule:
 *
 *   rule_key  job.temps_keep_photo     (the job. prefix is what staff phones are allowed to read)
 *   value     yes                      (anything else, or no row = off)
 *   effective_from / to_date           the days it is on; blank to_date = until changed. Latest effective_from wins.
 *
 * With the setting off, this file is never loaded and nothing changes: module.js still keeps no picture.
 * With it on, after a reading is saved the person is offered "Take photo" (the live camera, one still) or
 * "Choose photo or PDF" (a picture or PDF already on the phone, e.g. for an earlier reading). Skipping is always allowed: the
 * reading is saved either way. The photo goes through the save script only:
 *   file_add  (kind photo, image/jpeg)  -> stored in the private Shared Drive folder FILES_FOLDER_ID, one BLD-files row
 *   link_add  area_reading/<reading id> -> files/<file id>, role evidence
 * Nothing is written to the phone's camera roll or the page's storage. The picture is shrunk to at most 1600 px on
 * its longest side before it is sent.
 *
 * What the owner must have in place (otherwise the save script refuses and the person is told; the reading stays saved):
 *   Script Properties: FILES_FOLDER_ID, TABLE_ON_files = true, TABLE_ON_links = true
 *   Rule rows: file.types includes image/jpeg; file.who_may includes STAFF (owner always may);
 *              link_kind.evidence (the word shown, e.g. Evidence); link_kind.evidence.who_may includes STAFF;
 *              link_kind.evidence.from_tables includes area_reading (or no row = any).
 *
 * Browser: window.BLDTempEvidence.  Node (tests): module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDTempEvidence = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var HERE = typeof document !== 'undefined' && document.currentScript && document.currentScript.src || '';

  var KEY = 'job.temps_keep_photo';

  function ymd(v) { var s = String(v == null ? '' : v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

  /** Is keeping photos on for `day` (YYYY-MM-DD)? The rule row in force that day (latest effective_from) must say yes. */
  function on(rules, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (!r || String(r.rule_key || '').trim() !== KEY) return;
      var f = ymd(r.effective_from), t = ymd(r.to_date);
      if (!f || f > day || (t && t < day)) return;
      if (!best || f >= ymd(best.effective_from)) best = r;
    });
    return !!best && String(best.value || '').trim().toLowerCase() === 'yes';
  }

  /** Any row for the setting at all (cheap check before loading this file in the page). */
  function mentioned(rules) {
    return (rules || []).some(function (r) { return r && String(r.rule_key || '').trim() === KEY; });
  }

  /* The camera, the picture and the two saves are the shared helper (cdhub/staff/lib/evidence-photo.js);
     this file keeps the Temps words, so what staff see is unchanged. */
  function helper() {
    if (typeof self !== 'undefined' && self.BLDEvidencePhoto) return self.BLDEvidencePhoto;
    return typeof require === 'function' ? require('../../lib/evidence-photo.js') : null;
  }

  /**
   * Offer to keep a photo for one saved reading.
   * o: save (BLDSave instance: act, linkAdd), readingId, day (YYYY-MM-DD), areaLabel, past (an earlier reading:
   *    no live thermometer: Take photo is for the paper it came from; Choose photo or PDF as well)
   * Returns stop(): turns the camera off if it is open.
   */
  function offer(host, o) {
    var P = helper(), what = o.what || 'the reading';
    /* o.fromTable / fromIds / title / sub / fileName / source / what: the diary-page photo for job records (PR 755) */
    return P.offer(host, {
      send: o.send || P.staffSender(o.save), fromTable: o.fromTable || 'area_reading', fromIds: o.fromIds || [o.readingId], day: o.day, past: o.past,
      name: o.fileName || 'thermometer.jpg', source: o.source || ('Temperature reading' + (o.areaLabel ? ', ' + o.areaLabel : '')), cls: 'tg-evidence',
      title: o.title || 'Photo for the records', photo: o.photo || '',
      hint: o.sub || (o.past ? 'Add the photo this reading came from.' : 'Photograph the thermometer screen before pressing CLR.'),
      camHint: 'Fit the whole thermometer in view.',
      kept: o.keptText || '\u2713 Photo kept with ' + what + '.',
      notKept: function (why) { return (what === 'the reading' ? 'The reading is' : 'The record is') + ' saved, but the photo was not kept: ' + (why || 'something went wrong') + ' Try again or skip.'; }
    });
  }

  /* ---------------------------------------------------------------- read and keep (the owner 29 Nov 2026)
     With the setting on, the picture the numbers were read from is the record's photo: the frame the camera read
     (grab, called by module.js at the moment the read is steady), or a photo chosen from the phone (chooser), which is
     read here and then kept. The picture is held in memory only until the reading is saved, then offer({photo}) sends it. */
  function grab(video) {
    var P = helper();
    return video && video.videoWidth ? P.toJpeg(video, video.videoWidth, video.videoHeight) : '';
  }
  /* The places tried on a still picture, in order and at most 12: the whole picture; up to four boxes round the parts of
     the picture densest in edges, for a display small in the frame (findDisplays); a centred crop; then windows of 60% of
     the picture at the centre and the four corners, for a display held off to one side. Each place is read at 480 px
     wide; the reader returns numbers only when both read cleanly at several small tilts. */
  var CROPS = [[0, 0, 1, 1], [0.1, 0.1, 0.8, 0.8], [0.2, 0.2, 0.6, 0.6], [0, 0, 0.6, 0.6], [0.4, 0, 0.6, 0.6],
    [0, 0.4, 0.6, 0.6], [0.4, 0.4, 0.6, 0.6]];
  var FIND_W = 200, MAX_TRIES = 12;
  /** Boxes [x, y, w, h] (fractions of the picture) round the densest edge areas of a grey picture, best first. */
  function findDisplays(g, W, H, max) {
    max = max || 4;
    var e = new Uint32Array((W + 1) * (H + 1)), x, y;
    for (y = 0; y < H; y++) {
      var row = 0;
      for (x = 0; x < W; x++) {
        var i = y * W + x, gx = x + 1 < W ? Math.abs(g[i + 1] - g[i]) : 0, gy = y + 1 < H ? Math.abs(g[i + W] - g[i]) : 0;
        row += gx + gy > 40 ? 1 : 0;
        e[(y + 1) * (W + 1) + x + 1] = e[y * (W + 1) + x + 1] + row;
      }
    }
    function sum(x0, y0, w, h) { return e[(y0 + h) * (W + 1) + x0 + w] - e[y0 * (W + 1) + x0 + w] - e[(y0 + h) * (W + 1) + x0] + e[y0 * (W + 1) + x0]; }
    var c = [];
    [0.12, 0.16, 0.2, 0.25, 0.3, 0.38, 0.46].forEach(function (s) {
      var w = Math.max(8, Math.round(W * s)), h = Math.round(w * 0.75), st = Math.max(1, Math.round(w / 8));
      if (h > H) return;
      for (var yy = 0; yy + h <= H; yy += st) for (var xx = 0; xx + w <= W; xx += st) {
        var inner = sum(xx, yy, w, h) / (w * h), rx = Math.round(xx - w / 4), ry = Math.round(yy - h / 4), rw = Math.round(w * 1.5), rh = Math.round(h * 1.5);
        var ring = rx >= 0 && ry >= 0 && rx + rw <= W && ry + rh <= H ? (sum(rx, ry, rw, rh) - sum(xx, yy, w, h)) / (rw * rh - w * h) : inner;
        c.push({ x: xx, y: yy, w: w, h: h, score: inner - 0.7 * ring });
      }
    });
    c.sort(function (a, b) { return b.score - a.score; });
    function iou(a, b) {
      var ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), n = ix * iy;
      return n / (a.w * a.h + b.w * b.h - n);
    }
    var out = [];
    for (var k = 0; k < c.length && out.length < max && c[k].score > 0; k++) if (!out.some(function (o) { return iou(o, c[k]) > 0.25; })) out.push(c[k]);
    return out.map(function (b) {
      var m = 0.15, x0 = Math.max(0, b.x - b.w * m), y0 = Math.max(0, b.y - b.h * m), x1 = Math.min(W, b.x + b.w * (1 + m)), y1 = Math.min(H, b.y + b.h * (1 + m));
      return [x0 / W, y0 / H, (x1 - x0) / W, (y1 - y0) / H];
    });
  }
  /** One place [x, y, w, h] of a picture read at 480 px wide: the reader's answer (or null). */
  function readPlace(img, R, b, c, g) {
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, sw = W0 * b[2], sh = H0 * b[3], W = 480, H = Math.max(40, Math.round(W * sh / sw));
    c.width = W; c.height = H;
    g.drawImage(img, W0 * b[0], H0 * b[1], sw, sh, 0, 0, W, H);
    var gray = R.toGray(g.getImageData(0, 0, W, H).data, W, H);
    g.clearRect(0, 0, W, H);
    return R.readThermoGray ? R.readThermoGray(gray, W, H) : null;
  }
  /** The places to try on a still picture, in order: the whole picture, the boxes findDisplays gives, then CROPS. */
  function places(img, R, c, g) {
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, found = [];
    try {
      var fh = Math.max(20, Math.round(FIND_W * H0 / W0));
      c.width = FIND_W; c.height = fh; g.drawImage(img, 0, 0, FIND_W, fh);
      found = findDisplays(R.toGray(g.getImageData(0, 0, FIND_W, fh).data, FIND_W, fh), FIND_W, fh, 4);
    } catch (e) { found = []; }
    return [CROPS[0]].concat(found, CROPS.slice(1)).slice(0, MAX_TRIES);
  }
  function tried(r, b, out) {
    if (r && r.max !== null) return { max: r.max, min: r.min };
    if (r) out.why.push('crop ' + b.map(function (v) { return +v.toFixed(3); }).join(',') + ': ' + (r.debug || r.reason));   // which step failed, for support
    return null;
  }
  /** Read MAX and MIN off a still picture, trying the places above in order. */
  function readStill(img, R, out) {
    out = out || {}; out.why = [];
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), got = null;
    places(img, R, c, g).some(function (b) { got = tried(readPlace(img, R, b, c, g), b, out); return !!got; });
    c.width = 0; c.height = 0;
    return got;
  }
  /* The reader in a Web Worker (read-worker.js, next to this file), so the page never stops while a picture is read.
     One worker for the page, started on first use; null where workers cannot run, and the page thread reads instead. */
  var WK = null, WK_OFF = false, WK_N = 0, WK_WAIT = {};
  function worker() {
    if (WK || WK_OFF) return WK;
    try {
      if (typeof Worker === 'undefined' || !HERE) throw new Error('no worker');
      WK = new Worker((typeof BLDVer === 'object' && BLDVer ? BLDVer.src(HERE.replace(/[^/]*$/, 'read-worker.js')) : HERE.replace(/[^/]*$/, 'read-worker.js')));
      WK.onmessage = function (e) { var d = e.data || {}, f = WK_WAIT[d.id]; delete WK_WAIT[d.id]; if (f) f(d.error ? null : d.r, !!d.error); };
      WK.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); offWorker(); };
    } catch (e) { WK = null; WK_OFF = true; }
    return WK;
  }
  function offWorker() {
    WK_OFF = true; if (WK) try { WK.terminate(); } catch (e) {} WK = null;
    var w = WK_WAIT; WK_WAIT = {}; Object.keys(w).forEach(function (k) { w[k](null, true); });
  }
  /** One place read by the worker, or on this thread when there is none: done(answer). */
  function readPlaceAsync(img, R, b, c, g, done) {
    var w = worker();
    if (!w) { done(readPlace(img, R, b, c, g)); return; }
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, sw = W0 * b[2], sh = H0 * b[3], W = 480, H = Math.max(40, Math.round(W * sh / sw));
    c.width = W; c.height = H;
    g.drawImage(img, W0 * b[0], H0 * b[1], sw, sh, 0, 0, W, H);
    var gray = R.toGray(g.getImageData(0, 0, W, H).data, W, H), id = ++WK_N;
    g.clearRect(0, 0, W, H);
    WK_WAIT[id] = function (r, failed) { if (failed) done(readPlace(img, R, b, c, g)); else done(r); };
    try { w.postMessage({ id: id, gray: gray, W: W, H: H }, [gray.buffer]); } catch (e) { delete WK_WAIT[id]; offWorker(); done(readPlace(img, R, b, c, g)); }
  }
  /** readStill place by place, each read in the worker (or one per task on this thread); done(read or null). */
  function readStillSteps(img, R, out, done) {
    out.why = [];
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), list = places(img, R, c, g), i = 0;
    (function next() {
      if (i >= list.length) { c.width = 0; c.height = 0; done(null); return; }
      var b = list[i++];
      readPlaceAsync(img, R, b, c, g, function (r) {
        var got = tried(r, b, out);
        if (got) { c.width = 0; c.height = 0; done(got); return; }
        setTimeout(next, 0);
      });
    }());
  }
  /** Read MAX and MIN inside one box [x, y, w, h] (fractions) of a picture: {max, min} or null. */
  function readBox(img, R, b) {
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    var r = readPlace(img, R, b, c, g);
    c.width = 0; c.height = 0;
    return r && r.max !== null ? { max: r.max, min: r.min } : null;
  }
  /* A picture not read: the person draws a box round the display on it, then Read reads that box only. Pointer events,
     so a finger, a pen or a mouse draws it. done({max, min}) once a box is read; a box not read says so and changes nothing. */
  function boxRead(host, photo, R, done) {
    var wrap = document.createElement('div');
    wrap.className = 'rread-box'; wrap.setAttribute('data-rread-box', '');
    wrap.innerHTML = '<p class="mut">Draw a box round the display.</p><div class="rread-pic" style="position:relative;display:inline-block;max-width:100%;touch-action:none;user-select:none">'
      + '<img alt="" draggable="false" style="display:block;max-width:100%;height:auto"><div class="rread-sel" hidden style="position:absolute;border:2px solid currentColor;pointer-events:none"></div></div>'
      + '<div><button type="button" class="btn" data-rread-boxread disabled>Read</button> <span class="msg" role="status" data-rread-boxmsg></span></div>';
    host.appendChild(wrap);
    var pic = wrap.querySelector('.rread-pic'), img = pic.querySelector('img'), sel = pic.querySelector('.rread-sel'), go = wrap.querySelector('[data-rread-boxread]'),
      bm = wrap.querySelector('[data-rread-boxmsg]'), a = null, r = null;
    img.src = 'data:image/jpeg;base64,' + photo;
    function at(ev) { var b = img.getBoundingClientRect(); return { x: Math.max(0, Math.min(b.width, ev.clientX - b.left)), y: Math.max(0, Math.min(b.height, ev.clientY - b.top)), w: b.width, h: b.height }; }
    function draw(p) {
      var x = Math.min(a.x, p.x), y = Math.min(a.y, p.y), w = Math.abs(p.x - a.x), h = Math.abs(p.y - a.y);
      r = { x: x / p.w, y: y / p.h, w: w / p.w, h: h / p.h };
      sel.hidden = false; sel.style.left = x + 'px'; sel.style.top = y + 'px'; sel.style.width = w + 'px'; sel.style.height = h + 'px';
      go.disabled = !(w >= 12 && h >= 8);
    }
    pic.addEventListener('pointerdown', function (ev) { ev.preventDefault(); a = at(ev); try { pic.setPointerCapture(ev.pointerId); } catch (e) {} draw(a); });
    pic.addEventListener('pointermove', function (ev) { if (a) draw(at(ev)); });
    pic.addEventListener('pointerup', function (ev) { if (a) draw(at(ev)); a = null; });
    pic.addEventListener('pointercancel', function () { a = null; });
    function notRead() { bm.textContent = 'Not read. Type min and max.'; go.disabled = false; }
    go.addEventListener('click', function () {
      if (!r) return;
      go.disabled = true;
      var im = new Image();
      im.onload = function () {
        var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
        readPlaceAsync(im, R, [r.x, r.y, r.w, r.h], c, g, function (a) {
          c.width = 0; c.height = 0; im.src = '';
          if (a && a.max !== null) { wrap.remove(); done({ max: a.max, min: a.min }); } else notRead();
        });
      };
      im.onerror = notRead;
      im.src = img.src;
    });
  }
  /** A "Select the display" button in host: it opens boxRead under box; done({max, min}) once a box is read. */
  function offerBox(host, box, photo, R, done) {
    if (box.querySelector('[data-rread-box]')) return;   // a box is being drawn already
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn quiet'; b.textContent = 'Select the display'; b.setAttribute('data-rread-select', '');
    b.addEventListener('click', function () { b.remove(); boxRead(box, photo, R, done); });
    host.appendChild(b);
  }
  /** A "Choose photo" button and its hidden picker. onStart(photo) before the read, then onPicked({photo, read}) or onPicked({error}). */
  function chooser(R, onPicked, onStart) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;   // the phone offers its gallery, not its camera app
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn quiet'; btn.textContent = 'Choose photo';
    btn.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0]; input.value = '';
      if (f) readFile(f, R, onPicked, onStart);
    });
    return { button: btn, input: input };
  }
  /** One picked picture: onStart(photo) once it is ready, then onPicked({photo, read}) (read = {max, min} or null), or onPicked({error}). */
  function readFile(f, R, onPicked, onStart) {
    var rd = new FileReader(), img = new Image();
    rd.onerror = function () { onPicked({ error: 'That picture could not be read.' }); };
    rd.onload = function () {
      img.onload = function () {
        img.onload = img.onerror = null;
        var out = {}, iw = img.naturalWidth, ih = img.naturalHeight, photo = helper().toJpeg(img, iw, ih);
        function answer(read) { img.src = ''; onPicked({ photo: photo, read: read, why: read ? '' : 'photo ' + iw + 'x' + ih + ' || ' + (out.why || []).join(' || ') }); }
        if (R && onStart) onStart(photo);
        if (R) readStillSteps(img, R, out, answer); else answer(null);
      };
      img.onerror = function () { onPicked({ error: 'That picture could not be read.' }); };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  }

  return { KEY: KEY, on: on, mentioned: mentioned, offer: offer, grab: grab, chooser: chooser, readFile: readFile, readStill: readStill, readBox: readBox, boxRead: boxRead, offerBox: offerBox, findDisplays: findDisplays, CROPS: CROPS };
}));
