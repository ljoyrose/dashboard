/*!
 * BLDEvidencePhoto - one helper for "add a photo to what was just saved", used by Temps, staff Jobs and the CD Hub.
 *
 * Used after a Done save (staff Jobs, CD Hub Done today) and by the Temps keep-photo setting.
 *
 * The record is ALWAYS saved first. The photo is optional: Take photo (the live camera, one still), Choose photo or PDF (a
 * picture or a PDF already on the phone, e.g. a certificate) or Skip. Take photo is offered for an earlier record too
 * (the owner 29 Nov 2026: "take image as well as upload" everywhere proof is needed; a photo of the paper page is proof). It goes through the save script only, in two steps:
 *   file_add  (kind photo, image/jpeg; or kind upload, application/pdf, sent as it is) -> the private Shared Drive folder, one BLD-files row
 *   link_add  <from_table>/<record id> -> files/<file id>, role evidence   (one link per record, e.g. per dog)
 * Nothing is written to the phone's camera roll or the page's storage. The picture is shrunk to at most 1600 px.
 * If the photo cannot be kept, the person is told why ("Photo not kept: <reason>") and the record still stands.
 *
 * Owner switches (dated rule rows in BLD-breeding_rule; the row in force that day with the latest effective_from wins):
 *   job.done_photo              yes / no   offer a photo after a Done (no row = offer it)
 *   job.done_photo.<type_key>   yes / no   the same for one job; beats job.done_photo
 *   job.temps_keep_photo        yes        Temps readings (no row = off)
 *
 * What the save script needs (otherwise it refuses and the reason is shown; the record stays saved):
 *   Script Properties FILES_FOLDER_ID, TABLE_ON_files = true, TABLE_ON_links = true;
 *   rule rows file.types (image/jpeg, and application/pdf for PDFs), file.who_may, link_kind.evidence, link_kind.evidence.who_may,
 *   link_kind.evidence.from_tables (must include each from_table used: area_reading, check_log), or no row = any.
 *
 * API (window.BLDEvidencePhoto; module.exports in Node):
 *   evidenceMode(type)                'required' / 'optional' / '' from a check_type row's evidence column
 *   pickHtml(id, photos, mode, esc)   the "+ Photo" control for one job's Done (several photos, removable); readPhotos(files, o)
 *   ruleOn(rules, key, day, dflt)     the switch `key` on `day`; dflt when no row is in force
 *   doneOn(rules, typeKey, day)       offer a photo after this job's Done?
 *   staffSender(save)                 a sender from a BLDSave instance (save.act)
 *   offer(host, o) -> stop()          draws the offer into host. o: send (a sender: {fileAdd(fields), linkAdd(fields)},
 *       each resolving {ok, id, message}), fromTable, fromIds (array of record ids), day (YYYY-MM-DD), past (an earlier
 *       record: kept for the words only; Take photo still shows), name (file name), source, role (the link's role, default evidence; also used by Breed Better certificates),
 *       linkSource (the link row's source, e.g. doc_type:<code> for a dog document),
 *       types (allowed file types, from file.types) and maxBytes (from file.max_bytes), when the page has them, and optional words: title, hint, kept, notKept(reason), cls.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDEvidencePhoto = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_SIDE = 1600, QUALITY = 0.75, DONE_KEY = 'job.done_photo', PDF_MAX_B64 = 1800000;
  /* file name endings for the kinds the owner may allow in file.types (a phone sometimes gives no type for Office files) */
  var MIME_EXT = { 'application/pdf': 'pdf', 'image/heic': 'heic', 'image/heif': 'heif', 'image/png': 'png', 'image/webp': 'webp',
    'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
  var EXT_MIME = {}; Object.keys(MIME_EXT).forEach(function (m) { EXT_MIME[MIME_EXT[m]] = m; });   // about 1.3 MB of PDF, as on Items

  function ymd(v) { var s = String(v == null ? '' : v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

  /** The row for `key` in force on `day` (latest effective_from), or null. */
  function inForce(rules, key, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (!r || String(r.rule_key || '').trim() !== key) return;
      var f = ymd(r.effective_from), t = ymd(r.to_date);
      if (!f || f > day || (t && t < day)) return;
      if (!best || f >= ymd(best.effective_from)) best = r;
    });
    return best;
  }
  function ruleOn(rules, key, day, dflt) {
    var r = inForce(rules, key, day);
    return r ? String(r.value || '').trim().toLowerCase() === 'yes' : !!dflt;
  }
  function doneOn(rules, typeKey, day) {
    if (typeKey && inForce(rules, DONE_KEY + '.' + typeKey, day)) return ruleOn(rules, DONE_KEY + '.' + typeKey, day, true);
    return ruleOn(rules, DONE_KEY, day, true);
  }

  /** A sender from a BLDSave instance: act() already resolves {ok, id, message}. */
  function staffSender(save) {
    return {
      fileAdd: function (fields, rid) { return save.act('file_add', fields, rid || save.newRequestId()); },
      linkAdd: function (fields, rid) { return save.linkAdd(fields, rid || save.newRequestId()); }
    };
  }

  /* ------------------------------------------------------------------ browser only below */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function setMsg(el, text, kind) { el.className = 'msg ' + (kind || ''); el.textContent = text || ''; }

  /** Draw a video frame or image onto a canvas no bigger than `side`, return {b64, w, h} (JPEG, no data: prefix). */
  function jpegAt(src, w, hgt, side, quality) {
    var s = Math.min(1, side / Math.max(w, hgt)), c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(hgt * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    var url = c.toDataURL('image/jpeg', quality), out = { b64: url.slice(url.indexOf(',') + 1), w: c.width, h: c.height };
    c.width = 0; c.height = 0;
    return out;
  }
  /** Draw a video frame or image onto a canvas no bigger than MAX_SIDE, return base64 JPEG (no data: prefix). */
  function toJpeg(src, w, hgt) { return jpegAt(src, w, hgt, MAX_SIDE, QUALITY).b64; }

  /* Several pictures as ONE PDF (one page each), built here with no library: each page is a JPEG kept as it is. */
  function ascii(str) { var u = new Uint8Array(str.length), i; for (i = 0; i < str.length; i++) u[i] = str.charCodeAt(i) & 255; return u; }
  function fromB64(b64) { var bin = atob(b64), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function toB64(u) { var out = '', i, CH = 0x8000; for (i = 0; i < u.length; i += CH) out += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(out); }
  /** pages: [{b64, w, h}] (JPEG pictures) -> Uint8Array of a PDF with one page per picture. */
  function jpegsToPdf(pages) {
    var parts = [], len = 0, offs = [];
    function add(x) { var u = typeof x === 'string' ? ascii(x) : x; parts.push(u); len += u.length; }
    function obj(n, fn) { offs[n] = len; add(n + ' 0 obj\n'); fn(); add('\nendobj\n'); }
    var kids = pages.map(function (_, i) { return (3 + 3 * i) + ' 0 R'; }).join(' ');
    add('%PDF-1.4\n');
    obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { add('<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>'); });
    pages.forEach(function (pg, i) {
      var W = Math.round(pg.w * 0.5), H = Math.round(pg.h * 0.5), jpg = fromB64(pg.b64), n = 3 + 3 * i, body = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
      obj(n, function () { add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>'); });
      obj(n + 1, function () { add('<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream'); });
      obj(n + 2, function () {
        add('<< /Type /XObject /Subtype /Image /Width ' + pg.w + ' /Height ' + pg.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n');
        add(jpg); add('\nendstream');
      });
    });
    var count = 3 + 3 * pages.length, xref = len, line = 'xref\n0 ' + count + '\n0000000000 65535 f \n', k;
    for (k = 1; k < count; k++) line += ('0000000000' + offs[k]).slice(-10) + ' 00000 n \n';
    add(line + 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(len), at = 0;
    parts.forEach(function (u) { out.set(u, at); at += u.length; });
    return out;
  }
  /* From larger pictures to smaller ones until the whole PDF fits `limit` bytes. */
  var PAGE_STEPS = [[1600, 0.75], [1400, 0.65], [1200, 0.55], [1000, 0.5], [800, 0.45]];
  /** imgs: [{src, w, h}] -> {b64, bytes, pages} for the first step that fits, or {tooBig: true}. */
  function pagesToPdf(imgs, limit) {
    var i, pages, u;
    for (i = 0; i < PAGE_STEPS.length; i++) {
      pages = imgs.map(function (m) { return jpegAt(m.src, m.w, m.h, PAGE_STEPS[i][0], PAGE_STEPS[i][1]); });
      u = jpegsToPdf(pages);
      if (!limit || u.length <= limit) return { b64: toB64(u), bytes: u.length, pages: pages.length };
    }
    return { tooBig: true };
  }

  var CSS = '.ev-row{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}' +
    '.ev-pick{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:6px 0}.ev-pick .ev-add{position:relative}' +
    '.ev-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}' +
    '.ev-th{display:inline-flex;align-items:center;gap:4px}.ev-th img{width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid var(--line)}' +
    '.ev-pick .ev-rm{min-width:var(--house-btn,44px);justify-content:center}' +
    '.ev-cam{position:relative;width:100%;aspect-ratio:3/4;max-height:60vh;background:var(--ljr-ink,#2C2C2A);border-radius:18px;overflow:hidden;margin:8px 0}' +
    '.ev-cam video{width:100%;height:100%;object-fit:cover;display:block}';
  function style() {
    if (document.getElementById('ev-photo-css')) return;
    var st = document.createElement('style'); st.id = 'ev-photo-css'; st.textContent = CSS; document.head.appendChild(st);
  }

  /* The owner's file rules for the whole page (29 Nov 2026: "Settings rows, never code"). A page sets them once with
     useRules(fn), fn() -> {types, maxBytes}; every offer on that page then uses them, unless the caller passes its own. */
  var pageRules = null;
  function useRules(fn) { pageRules = typeof fn === 'function' ? fn : null; }
  /** The same from a page's breeding_rule rows; today() gives the day the rules are read for. */
  function useRows(rows, today) { useRules(function () { return fileRules(rows || [], typeof today === 'function' ? today() : String(today || '')); }); }
  /** file.types (pipes of MIME types) and file.max_bytes from rule rows, in force on `day`. No row: null / 0. */
  function fileRules(rules, day) {
    var ty = inForce(rules, 'file.types', day), mb = inForce(rules, 'file.max_bytes', day);
    var list = ty ? String(ty.value || '').split('|').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean) : [];
    var n = mb ? parseInt(String(mb.value || ''), 10) : 0;
    return { types: list.length ? list : null, maxBytes: n > 0 ? n : 0 };
  }

  /* ---- JOB EVIDENCE (the owner 4 Dec 2026: "a group of items with frequency and evidence as normal, nothing specific") ----
     A job's check_type row in force says evidence = optional or required (any other value, or none: no photo step here).
     Its Done offers "+ Photo": as many photos as wanted, no labels. Required: Done waits for at least one. The pictures are
     read here (a JPEG at most 1600 px, plus a small preview); the page keeps them and, after the save, sends them through
     its photo outbox (file_add, then a link from each saved row, role evidence), so a lost signal never loses one. */
  function evidenceMode(type) {
    var v = String(type && type.evidence != null ? type.evidence : '').trim().toLowerCase();
    if (v === 'required' || v === 'optional') return v;
    /* Socialisation is stored as evidence none, and enrichment may be too. Offer an optional photo
       without rewriting the check row. Any other job stays as its row says. */
    var key = String(type && type.type_key || '');
    return key === 'socialisation' || key === 'enrichment' ? 'optional' : '';
  }
  function thumbOf(src, w, hgt) {
    var s = Math.min(1, 96 / Math.max(w, hgt)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(hgt * s));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    var url = c.toDataURL('image/jpeg', 0.6); c.width = 0; c.height = 0; return url;
  }
  /** One picture file -> {fields (a file_add row: kind photo, image/jpeg), thumb (a small data: URL)}. */
  function readPhoto(file, o) {
    o = o || {};
    return new Promise(function (ok, no) {
      var rd = new FileReader(), img = new Image();   // read in memory, as offer() does: nothing is written to the phone
      rd.onload = function () {
        img.onload = function () {
          img.onload = img.onerror = null;
          try {
            var w = img.naturalWidth, hh = img.naturalHeight, b64 = toJpeg(img, w, hh), th = thumbOf(img, w, hh);
            ok({ thumb: th, fields: { kind: 'photo', mime: 'image/jpeg', data_base64: b64, name: o.name || 'photo.jpg', taken_on: o.day || '', source: o.source || 'Job done' } });
          } catch (e) { no(e); }
          img.src = '';
        };
        img.onerror = function () { img.onload = img.onerror = null; no(new Error('unreadable')); };
        img.src = rd.result;
      };
      rd.onerror = function () { no(new Error('unreadable')); };
      rd.readAsDataURL(file);
    });
  }
  /** Several files, one after another -> {photos: [...], failed: n}. */
  function readPhotos(files, o) {
    var out = [], failed = 0;
    return Array.prototype.slice.call(files || []).reduce(function (p, f) {
      return p.then(function () { return readPhoto(f, o).then(function (x) { out.push(x); }, function () { failed++; }); });
    }, Promise.resolve()).then(function () { return { photos: out, failed: failed }; });
  }
  /** The "+ Photo" control for one job, as markup (the page redraws it from its own list). esc: the page's escaper. */
  function pickHtml(id, photos, mode, esc) {
    style();
    esc = esc || function (x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
    var n = (photos || []).length, words = n ? n + ' photo' + (n === 1 ? '' : 's') : (mode === 'required' ? 'A photo is needed for Done' : 'Photo optional');
    return '<div class="ev-pick" data-ev-pick="' + esc(id) + '" data-ev-mode="' + esc(mode) + '">'
      + '<label class="btn ev-add">+ Photo<input type="file" accept="image/*" multiple class="ev-sr" data-ev-file="' + esc(id) + '" aria-label="Add a photo"></label>'
      + (photos || []).map(function (p, i) {
        return '<span class="ev-th"><img src="' + esc(p.thumb) + '" alt="Photo ' + (i + 1) + '" width="44" height="44">'
          + '<button type="button" class="btn ev-rm" data-ev-rm="' + esc(id) + '" data-ev-i="' + i + '" aria-label="Remove photo ' + (i + 1) + '">×</button></span>';
      }).join('')
      + '<span class="mut ev-say" data-ev-say role="status">' + esc(words) + '</span></div>';
  }

  function offer(host, o) {
    style();
    if (pageRules && o.types === undefined && o.maxBytes === undefined) {
      var pr = {}; try { pr = pageRules() || {}; } catch (e) { pr = {}; }
      o = Object.assign({}, o, { types: pr.types || null, maxBytes: pr.maxBytes || 0 });
    }
    var stream = null, busy = false, fileId = '', linked = {};
    var ids = (o.fromIds || []).filter(Boolean);
    var notKept = o.notKept || function (why) { return 'Photo not kept: ' + (why || 'something went wrong.') + ' The record is saved. Try again or skip.'; };
    var msg = h('p', { class: 'msg', role: 'status' });
    var camBox = h('div');
    /* a picture already made (the frame the camera read, or the photo it was read from) is offered with Keep photo:
       the person decides each time; nothing is kept unless they tap it (the owner 29 Nov 2026: spot checks, not every
       reading, to save storage) */
    var keepBtn = o.photo ? h('button', { class: 'btn', type: 'button', text: 'Keep photo', 'data-ev-keep': '', onclick: function () { send(o.photo); } }) : null;
    var takeBtn = h('button', { class: o.photo ? 'btn quiet' : 'btn', type: 'button', text: 'Take photo', onclick: startCam });
    var types = o.types && o.types.length ? o.types.map(function (x) { return String(x).toLowerCase(); }) : null;
    // the allowed types plus their file endings (some phones only match HEIC or Office files by ending)
    var accept = types ? types.concat(types.map(function (x) { return MIME_EXT[x] ? '.' + MIME_EXT[x] : ''; }).filter(Boolean)).join(',') : 'image/*,application/pdf';
    var pdfOk = !types || types.indexOf('application/pdf') >= 0;
    var file = h('input', { type: 'file', accept: accept, hidden: true });   // no capture: the phone offers its gallery and files
    if (pdfOk) file.multiple = true;   // several pictures are joined into one PDF
    var chooseBtn = h('button', { class: 'btn quiet', type: 'button', text: types && types.some(function (x) { return !/^image\/|^application\/pdf$/.test(x); }) ? 'Choose photo or file' : 'Choose photo or PDF', onclick: function () { file.click(); } });
    var skipBtn = h('button', { class: 'btn quiet', type: 'button', text: 'Skip', onclick: function () { stop(); box.remove(); } });
    var box = h('div', { class: 'card ev-photo ' + (o.cls || ''), 'data-ev-photo': '1', 'data-evidence': o.fromTable || '' }, [
      h('div', { class: 'nm', text: o.title || 'Add photo' }),
      o.hint ? h('p', { class: 'sub', text: o.hint }) : null,
      h('div', { class: 'tg-row ev-row' }, [keepBtn, takeBtn, chooseBtn, skipBtn]),
      file, camBox, msg
    ]);
    host.appendChild(box);

    function stop() {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null; camBox.textContent = '';
    }
    function startCam() {
      if (busy) return;
      stop();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setMsg(msg, 'This device cannot use the camera here. Use Choose photo or PDF.', 'warn'); return; }
      var video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera view for the photo' });
      video.muted = true;
      var snap = h('button', { class: 'btn', type: 'button', text: 'Keep this photo', onclick: function () {
        if (!video.videoWidth) return;
        var b64 = toJpeg(video, video.videoWidth, video.videoHeight);
        stop(); send(b64);
      } });
      camBox.appendChild(h('div', { class: 'tg-cam ev-cam' }, [video])); camBox.appendChild(snap);
      navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
        .then(function (s) { stream = s; video.srcObject = s; var p = video.play(); if (p && p.catch) p.catch(function () {}); setMsg(msg, o.camHint || ''); })
        .catch(function () { stop(); setMsg(msg, 'Camera not allowed. Use Choose photo or PDF.', 'warn'); });
    }
    /* What may be chosen comes from the owner's settings when the page passes them (o.types from file.types,
       o.maxBytes from file.max_bytes, 29 Nov 2026); the save script checks the same rows. A photo is shrunk to a JPEG;
       a PDF, or an iPhone HEIC this browser cannot draw, is kept as it is (Drive shows HEIC). */
    function allowed(mime) { return !types || types.indexOf(String(mime || '').toLowerCase()) >= 0; }
    function tooBig(f, b64) { return o.maxBytes ? f.size > o.maxBytes : b64.length > PDF_MAX_B64; }
    function fitBytes() { return Math.min(o.maxBytes || Infinity, Math.floor(PDF_MAX_B64 * 3 / 4)); }   // the save script's own request cap applies as well
    function mb(n) { return (Math.round(n / 1e5) / 10).toString(); }
    function pictureOf(f) {
      return new Promise(function (ok, no) {
        var rd = new FileReader(), im = new Image();
        rd.onload = function () { im.onload = function () { im.onload = im.onerror = null; ok({ src: im, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { im.onload = im.onerror = null; no(new Error('unreadable')); }; im.src = rd.result; };
        rd.onerror = function () { no(new Error('unreadable')); };
        rd.readAsDataURL(f);
      });
    }
    /* several chosen at once: pictures only, joined in the order chosen into one PDF that fits the size limit */
    function joinPages(list) {
      var okType = list.every(function (f) { return /^image\/(jpeg|png|webp|gif)$/i.test(f.type || ''); });
      if (!okType) { setMsg(msg, 'Choose one file, or several photos to join into one PDF.', 'bad'); return; }
      if (list.length > 12) { setMsg(msg, 'Up to 12 pages in one PDF. Choose fewer.', 'bad'); return; }
      busy = true; setMsg(msg, 'Joining ' + list.length + ' photos into one PDF...');
      Promise.all(list.map(pictureOf)).then(function (imgs) {
        var r = pagesToPdf(imgs, fitBytes());
        busy = false;
        if (r.tooBig) { setMsg(msg, 'Those ' + list.length + ' photos are too big for one file even when shrunk. Choose fewer pages.', 'bad'); return; }
        send(r.b64, 'application/pdf');
      }, function () { busy = false; setMsg(msg, 'One of those pictures could not be read.', 'bad'); });
    }
    function asIs(f, mime, what) {
      if (!allowed(mime)) { setMsg(msg, 'That kind of file is not allowed (Settings: file types).', 'bad'); return; }
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result).split(',')[1] || '';
        if (tooBig(f, b64)) { setMsg(msg, 'That ' + what + ' is too large (' + mb(f.size) + ' MB, up to ' + mb(fitBytes()) + ' MB).' + (pdfOk ? ' Choose its pages as photos instead (several at once are joined into one PDF), or take photos.' : ' Use a smaller one, or take a photo of it.'), 'bad'); return; }
        send(b64, mime);
      };
      rd.onerror = function () { setMsg(msg, 'That ' + what + ' could not be read.', 'bad'); };
      rd.readAsDataURL(f);
    }
    file.addEventListener('change', function () {
      var list = Array.prototype.slice.call(file.files || []), f = list[0]; file.value = '';
      if (!f || busy) return;
      if (list.length > 1) { joinPages(list); return; }
      var heic = /^image\/hei[cf]$/i.test(f.type) || /\.hei[cf]$/i.test(f.name || '');
      var mime = String(f.type || EXT_MIME[String((f.name || '').split('.').pop()).toLowerCase()] || '').toLowerCase();
      if (mime === 'application/pdf') { asIs(f, mime, 'PDF'); return; }   // a certificate, a scanned sheet
      // any other allowed document (Word, Excel ... from file.types) is kept as it is; only pictures are shrunk
      if (!heic && mime && !/^image\//.test(mime)) { asIs(f, mime, 'file'); return; }
      var rd = new FileReader(), img = new Image();
      rd.onload = function () {
        img.onload = function () { img.onload = img.onerror = null; send(toJpeg(img, img.naturalWidth, img.naturalHeight)); img.src = ''; };   // clearing src can fire onerror: detach first
        img.onerror = function () {
          img.onload = img.onerror = null;
          if (heic) asIs(f, 'image/heic', 'photo'); else setMsg(msg, 'That picture could not be read.', 'bad');
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    });

    /* NO ANSWER IS NOT "NOT KEPT" (4 Dec 2026: a certificate PDF's file_add took 15 s and its link 10 s; the file and the
       link were both saved, yet the phone said "Photo not kept"). With no answer in time, the SAME request (same request id)
       is sent again after a pause: the script stores a file's bytes once (same sha256: the stored row's id comes back) and
       answers a link already there with DUPLICATE and its id, so a resend finds what landed and never makes a second
       row or Drive file. Until then the words say it is still sending. */
    var waits = o.retryWaits || [5000, 15000, 30000];
    var NO_ANSWER = { NETWORK: 1, TIMEOUT: 1, BAD_ANSWER: 1, BUSY: 1, UNREACHABLE: 1, GOOGLE_UNREACHABLE: 1, FOLDER_UNREACHABLE: 1, CHANGED_DURING_WRITE: 1, LOG_FAILED: 1 };
    function rid() { return 'ev' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
    function patient(fn, fields, pending) {
      var id = rid(), n = 0;
      function go() {
        return fn(fields, id).then(function (r) {
          if (r && r.ok) return r;
          if (r && r.code === 'DUPLICATE') return { ok: true, id: r.duplicate_of || '' };   // a link already there
          if (r && !r.signIn && (r.kept || NO_ANSWER[r.code]) && n < waits.length) {
            pending();
            return new Promise(function (res) { setTimeout(res, waits[n++]); }).then(go);
          }
          throw r;
        });
      }
      return go();
    }
    /* one file, then one link per record; a retry re-uses the kept file and links only what is still missing */
    function send(b64, mime) {
      var pdf = mime === 'application/pdf', raw = !!mime && mime !== 'image/jpeg', pic = !mime || /^image\//.test(mime);
      var sendingWords = 'Sending the ' + (pic ? 'photo' : 'file') + '. It can take up to a minute.';
      function pending() { if (busy) setMsg(msg, sendingWords); }
      busy = true; setMsg(msg, 'Keeping ' + (pic ? 'photo' : 'file') + '...');
      var slow = setTimeout(pending, o.slowMs != null ? o.slowMs : 4000);
      [keepBtn, takeBtn, chooseBtn, skipBtn].filter(Boolean).forEach(function (b) { b.disabled = true; });
      var first = fileId ? Promise.resolve({ ok: true, id: fileId })
        : patient(o.send.fileAdd, { kind: pic ? 'photo' : 'upload', mime: raw ? mime : 'image/jpeg', data_base64: b64,
          name: raw ? String(o.name || 'photo.jpg').replace(/\.[a-z0-9]+$/i, '') + '.' + (MIME_EXT[mime] || (pdf ? 'pdf' : 'bin')) : (o.name || 'photo.jpg'), taken_on: o.day, source: o.source || 'Done' }, pending);
      // taken_on is the day the file is added (when a picture was taken or a document chosen); the record's own day goes on
      // the link (from_date), so a dose dated 25 Nov with proof added on 2 Dec has file taken_on 2 Dec and link from 25 Nov.
      first.then(function (r) {
        if (!r || !r.ok) throw r;
        fileId = r.id;
        return ids.reduce(function (p, id) {
          return p.then(function () {
            if (linked[id]) return null;
            return patient(o.send.linkAdd, { from_table: o.fromTable, from_id: id, role: o.role || 'evidence', to_table: 'files', to_id: fileId, from_date: o.day, source: o.linkSource || undefined }, pending).then(function (x) {
              if (!x || !x.ok) throw x;
              linked[id] = true;
            });
          });
        }, Promise.resolve());
      }).then(function () {
        clearTimeout(slow); busy = false; [keepBtn, takeBtn, chooseBtn, skipBtn].filter(Boolean).forEach(function (b) { b.hidden = true; });
        setMsg(msg, o.kept || (pic ? '✓ Photo kept with the record.' : '✓ File kept with the record.'), 'good');   // 2 Dec 2026: a PDF or other document is a file, not a photo
        if (o.onKept) o.onKept(fileId);
      }).catch(function (r) {
        clearTimeout(slow); busy = false; [keepBtn, takeBtn, chooseBtn, skipBtn].filter(Boolean).forEach(function (b) { b.disabled = false; });
        /* no answer (the save outbox keeps it): the photo is not joined to the record yet, so say so and let the person send it again */
        if (r && (r.kept || NO_ANSWER[r.code])) { setMsg(msg, (pic ? 'Photo' : 'File') + ' not joined to the record yet: no answer. The record is saved. Try again when there is signal, or skip.', 'warn'); return; }
        setMsg(msg, notKept((r && r.message) || ''), 'bad');
      });
    }
    return stop;
  }

  return { DONE_KEY: DONE_KEY, ruleOn: ruleOn, doneOn: doneOn, staffSender: staffSender, offer: offer, useRules: useRules, useRows: useRows, fileRules: fileRules, toJpeg: toJpeg, pagesToPdf: pagesToPdf, jpegsToPdf: jpegsToPdf,
    evidenceMode: evidenceMode, readPhoto: readPhoto, readPhotos: readPhotos, pickHtml: pickHtml };
}));
