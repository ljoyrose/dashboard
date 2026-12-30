/*!
 * Room temperatures (staff page module). The round: scan the room's QR, read the wall min/max thermometer with
 * the LIVE camera, check the two numbers, save, press CLR. Twice a day: before 12:00 is the morning reading, after
 * is the afternoon one, saved with the same period_start as the CD Hub round, into the same BLD-area_reading list.
 *
 * NO PICTURE IS EVER KEPT. The camera is read live (getUserMedia). Each frame is copied into memory, turned into
 * grey numbers, read by reader.js on the phone, and dropped; the next frame overwrites it. Nothing is saved to the
 * phone, its camera roll, the page's storage or anywhere online; only the two numbers are sent. No AI, no outside
 * service. If the camera cannot read the screen, the person types the numbers (the fallback that always works).
 *
 * Room limits are ROWS (BLD-temperature_band: band by the youngest dog's age, optionally per room), never coded here.
 * A reading outside the limit asks what was done about it.
 *
 * Also here: the year report per room (every reading, highs and lows, each breach and what was done) and the
 * sensor (Govee) CSV import, kept as back-up rows beside the thermometer readings, never instead of them.
 *
 * Guest (inspector) page: BLDTemperature.rooms(host, {save, areas, guest:true}) uses this same entry; guest
 * readings go to their own list (guest_reading), so they never count as, or overwrite, a staff reading.
 */
(function () {
  'use strict';
  function hn(t, o) { return typeof BLDShowNote !== 'undefined' ? BLDShowNote.human(t, o) : String(t == null ? '' : t); }   // what a person typed (staff/lib/show-note.js)
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  var ROOM_KEY = 'bld.move.room', THERMO_KEY = 'bld.temp.thermometer', ROOM_MINUTES = 30, READ_MS = 250, GIVE_UP_MS = 20000;
  var readerP = null;

  function loadReader() {
    if (window.BLDTempReader) return Promise.resolve(window.BLDTempReader);
    if (!readerP) readerP = new Promise(function (ok) {
      var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src(BASE + 'reader.js') : BASE + 'reader.js');
      s.onload = function () { ok(window.BLDTempReader || null); }; s.onerror = function () { readerP = null; ok(null); };
      document.head.appendChild(s);
    });
    return readerP;
  }
  // Keep-photo setting: evidence.js is loaded only when the owner's job.temps_keep_photo row exists.
  var evidenceP = null;
  function loadEvidence() {
    if (window.BLDTempEvidence) return Promise.resolve(window.BLDTempEvidence);
    if (!evidenceP) evidenceP = new Promise(function (ok) {
      var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src(BASE + 'evidence.js') : BASE + 'evidence.js');
      s.onload = function () { ok(window.BLDTempEvidence || null); }; s.onerror = function () { evidenceP = null; ok(null); };
      document.head.appendChild(s);
    });
    return evidenceP;
  }
  // Readings import: readings-import.js is loaded only when the owner opens it.
  var importP = null;
  function loadImport() {
    if (window.BLDTempImport) return Promise.resolve(window.BLDTempImport);
    if (!importP) importP = new Promise(function (ok) {
      var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src(BASE + 'readings-import.js') : BASE + 'readings-import.js');
      s.onload = function () { ok(window.BLDTempImport || null); }; s.onerror = function () { importP = null; ok(null); };
      document.head.appendChild(s);
    });
    return importP;
  }
  function keepRule(rules) {
    return (rules || []).some(function (r) { return r && String(r.rule_key || '').trim() === 'job.temps_keep_photo'; });
  }

  /* ------------------------------------------------------------------ small helpers */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;   // only the fixed ICON strings below, never data
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function say(text, kind) { return h('p', { class: 'msg ' + (kind || ''), role: 'status', text: text || '' }); }
  function setMsg(el, text, kind) { el.className = 'msg ' + (kind || ''); el.textContent = text || ''; }
  function num(v) { if (v === '' || v == null) return null; var n = parseFloat(v); return isNaN(n) ? null : n; }
  function oneDp(v) {
    v = String(v == null ? '' : v).trim().replace(',', '.');   // "25,3" = 25.3
    if (!/^-?\d{1,2}(\.\d)?$/.test(v)) return null;
    return parseFloat(v).toFixed(1);   // an unusual value is the save script's warning ("Save anyway?", STAFF PR 458), never a stop here
  }
  function londonParts(d) {
    var p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d || new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, hour: parseInt(p.hour, 10) % 24 };
  }
  function dayShift(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayBefore(iso) { return dayShift(iso, -1); }
  function dayAfter(iso) { return dayShift(iso, 1); }
  /** London offset at that wall time, as +00:00 / +01:00. */
  function londonIso(dateIso, hh) {
    var guess = new Date(dateIso + 'T' + hh + ':00:00Z'), lp = londonParts(guess);
    var off = (lp.hour - parseInt(hh, 10) + 24) % 24; if (off > 12) off -= 24;
    return dateIso + 'T' + hh + ':00:00' + (off < 0 ? '-' : '+') + ('0' + Math.abs(off)).slice(-2) + ':00';
  }
  /** The round slot now: morning before 12:00, afternoon after (same rule and period_start as the CD Hub round). */
  function slotNow() {
    var p = londonParts();
    var am = p.hour < 12;
    return { key: am ? 'am' : 'pm', label: am ? 'AM' : 'PM', date: p.date, periodStart: londonIso(p.date, am ? '00' : '12') };
  }
  /** A given day's morning or afternoon slot, for an earlier reading entered later. */
  function slotFor(dateIso, key) {
    var am = key === 'am';
    return { key: am ? 'am' : 'pm', label: am ? 'AM' : 'PM', date: dateIso, periodStart: londonIso(dateIso, am ? '00' : '12'), past: true };
  }
  /* Button icons (the owner C, 14 Nov 2026): icon plus word, Tabler outline, grey at rest (.ic). */
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICON = {
    plus: SVG + '<path d="M12 5v14M5 12h14"/></svg>',
    page: SVG + '<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><path d="M9 9h1M9 13h6M9 17h6"/></svg>',
    upload: SVG + '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M7 9l5-5 5 5"/><path d="M12 4v12"/></svg>'
  };
  /* can(c, key): may this code use the feature named by key? One helper, so the rule can move to permission rows. Today:
     owner codes only, from the role the save script reported (save.role()); anything else is no. The script decides reads. */
  function can(c, key) {
    return !!(c && c.save && typeof c.save.role === 'function' && c.save.role() === 'OWNER');
  }
  /* Dates: one format everywhere, "2 Mar 2026"; never DD/MM/YY. Stored dates stay ISO. */
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayWords(iso) { iso = String(iso || ''); if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso; return parseInt(iso.slice(8, 10), 10) + ' ' + MON[parseInt(iso.slice(5, 7), 10) - 1] + ' ' + iso.slice(0, 4); }
  function monthWords(ym) { return /^\d{4}-\d{2}/.test(ym) ? MON[parseInt(ym.slice(5, 7), 10) - 1] + ' ' + ym.slice(0, 4) : ym; }
  function remembered(key) {
    try { var r = JSON.parse(localStorage.getItem(key) || 'null'); if (r && Date.now() - r.at < ROOM_MINUTES * 60000) return r; } catch (e) { /* none */ }
    return null;
  }
  // A thermometer QR (set by the staff page's scan) wins over a room scan; it names the place it hangs in.
  function rememberedRoom(areas) {
    var t = remembered(THERMO_KEY);
    if (t) { var a = (areas || []).filter(function (x) { return x.thermometerId && x.thermometerId === t.thermometerId; })[0]; if (a) return { areaId: a.id, key: a.thermometerId, at: t.at }; }
    var r = remembered(ROOM_KEY);
    return r ? { areaId: r.areaId, at: r.at } : null;
  }
  /* One round item per thermometer (H5/6 is one room with 2 named thermometers). An item's key is its
     thermometer id, or the room id when there are no thermometer rows. */
  function itemKey(a) { return a.thermometerId || a.id; }
  /* Which item a saved reading covers: its thermometer_id; with none (older rows), the room's only thermometer. */
  function readingKey(r, items) {
    if (r.thermometer_id) return String(r.thermometer_id);
    var mine = (items || []).filter(function (a) { return a.id === r.area_id; });
    return mine.length === 1 ? itemKey(mine[0]) : String(r.area_id);
  }
  /* The slot a period_start names, as London day + hour. The page sends "2026-11-17T12:00:00+00:00"; the save script
     reads the cell back as shown, "2026-11-17 12:00" (since readings are saved as real dates the two never
     matched as text, so every saved reading still showed Due). Both start with the same London day and hour. */
  function slotId(s) { s = String(s || ''); return /^\d{4}-\d{2}-\d{2}[T ]\d{2}/.test(s) ? s.slice(0, 10) + ' ' + s.slice(11, 13) : s; }
  function doneFor(rows, items, periodStart) {
    var done = {}, want = slotId(periodStart);
    (rows || []).forEach(function (r) { if (slotId(r.period_start) === want) done[readingKey(r, items)] = r; });   // the row itself: the card shows its numbers
    return done;
  }
  /* The round is the thermometer rows (BLD-thermometer: name, area_id), never a coded list: a room with no
     thermometer (a field) is not on it, a corridor is its own place, and a place with two thermometers lists both,
     each by name ("H5/6 · H5"), each with its own reading (thermometer_id). When something is
     needed comes only from BLD-requirement rows through the shared lib ("A standard"):
     BLDOccupancy.inUse (room.in_use) and BLDThermometer.neededOn (reading.temperature), both via BLDNeeds.coversDay.
     With no thermometer rows yet, every room in use that day is listed. */
  function roomInUse(a, day, req) {
    var O = window.BLDOccupancy;
    return O && O.inUse ? O.inUse({ id: a.id }, day, req) : !a.endDay || day <= a.endDay;
  }
  function roundAreas(areas, thermos, day, req) {
    var T = window.BLDThermometer;
    var rooms = (areas || []).filter(function (a) { return roomInUse(a, day, req); });
    var all = (thermos || []).filter(function (t) { return t.area_id; });
    if (!all.length || !T) return rooms;
    var live = T.neededList(all, day, req);
    var out = [];
    rooms.forEach(function (a) {
      live.filter(function (t) { return t.area_id === a.id; }).forEach(function (t) {
        var nm = String(t.name || '').trim();
        out.push({ id: a.id, code: a.code, label: nm && nm !== a.code ? a.label + ' · ' + nm : a.label, thermometerId: t.id });
      });
    });
    return out;
  }
  /* "3A.1 (retired 11 Nov '26)": a room whose room.in_use rows all ended before today (BLDNeeds.endDay). */
  function areaRows(raw, req, today) {
    var N = window.BLDNeeds;
    return (raw || []).map(function (a) {
      var code = String(a.code || a.id), end = N && N.endDay ? N.endDay(req, 'room.in_use', 'area', a.id) : '';
      var gone = !!end && end < today;
      return { id: a.id, code: code, endDay: end, retired: gone, label: gone ? code + ' (retired ' + dayWords(end) + ')' : code, sort: parseFloat(a.group_sort) };
    }).sort(function (a, b) {
      if (a.retired !== b.retired) return a.retired ? 1 : -1;
      var x = isNaN(a.sort) ? Infinity : a.sort, y = isNaN(b.sort) ? Infinity : b.sort;
      return x !== y ? (x < y ? -1 : 1) : a.code.localeCompare(b.code, 'en', { numeric: true });
    });
  }

  /* ------------------------------------------------------------------ limits (rows, never coded) */
  function ageDays(dob, onIso) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(dob || '')) return null;
    return Math.floor((Date.parse(onIso.slice(0, 10) + 'T00:00:00Z') - Date.parse(dob.slice(0, 10) + 'T00:00:00Z')) / 86400000);
  }
  /**
   * The limit for one room: BLD-temperature_band rows (band, age_from_days, age_to_days, min_temp, max_temp, and an
   * optional area_id for a room of its own). The youngest dog in the room picks the band; a row for this room beats
   * a row for every room. {min, max, label} or {reason}.
   */
  /** every limit is a dated row. A row is in force on a day when from_date is blank or on/before it
   *  and to_date is blank or on/after it (YYYY-MM-DD, both ends count; a missing column is blank). The same reading
   *  as BLDCapacity.inForce and Sink.gs rowsInForce_. A past reading is judged by the rows in force on its own day. */
  function bandsOn(bands, day) { return window.BLDCapacity.inForce(bands || [], day); }   // the shared rule (capacity.js)
  function bandInForce(b, day) { return bandsOn([b], day).length === 1; }
  function limitFor(areaId, bands, dogsInRoom, onIso) {
    if (!bands || !bands.length) return { reason: 'No room limits loaded.' };
    bands = bandsOn(bands, onIso);
    if (!bands.length) return { reason: 'No room limit row in force on ' + dayWords(String(onIso || '').slice(0, 10)) + '.' };
    var young = null;
    (dogsInRoom || []).forEach(function (d) { var a = ageDays(d.dob, onIso); if (a !== null && a >= 0 && (young === null || a < young)) young = a; });
    var fits = bands.filter(function (b) {
      if (b.area_id && b.area_id !== areaId) return false;
      var from = num(b.age_from_days), to = num(b.age_to_days), lo = num(b.min_temp), hi = num(b.max_temp);
      if (lo === null || hi === null) return false;
      if (from === null && to === null) return true;             // a room-wide row with no age
      if (young === null) return to === null;                   // no dogs or no dates of birth: the open-ended (adult) band
      return young >= (from || 0) && (to === null || young <= to);
    });
    if (!fits.length) return { reason: young === null ? 'No dates of birth for this room, so no limit.' : 'No limit row covers ' + young + ' days old.' };
    // this room's row first, then the narrowest age, then the later from_date (two rows in force: the newer wins)
    fits.sort(function (a, b) { return (b.area_id ? 1 : 0) - (a.area_id ? 1 : 0) || (num(b.age_from_days) || 0) - (num(a.age_from_days) || 0) || String(b.from_date || '').localeCompare(String(a.from_date || '')); });
    var f = fits[0];
    // Temps A: the room itself is judged on the open-ended (adult) row; a puppy row (with an upper
    // age) is for the bed spot. Shared rule: staff/lib/temp-judge.js.
    var adult = bands.filter(function (b) { return (!b.area_id || b.area_id === areaId) && num(b.age_to_days) === null && num(b.min_temp) !== null && num(b.max_temp) !== null; })
      .sort(function (a, b) { return (b.area_id ? 1 : 0) - (a.area_id ? 1 : 0) || String(b.from_date || '').localeCompare(String(a.from_date || '')); })[0];
    var puppy = num(f.age_to_days) !== null && !!adult && adult !== f;
    return { min: num(f.min_temp), max: num(f.max_temp), label: f.band || '', id: f.id || '', puppy: puppy,
      adult: adult ? { min: num(adult.min_temp), max: num(adult.max_temp) } : null };
  }
  /* '' | 'low' (below the limit) | 'warm' (over the limit: cooling action) | 'spotlow' | 'spothigh' (bed spot outside the
     puppy row). Every one asks "What was done?"; only low, spotlow and spothigh are outside the limit. */
  function breach(lim, mn, mx, sp) {
    if (!lim || lim.min == null) return '';
    var J = window.BLDTempJudge;
    if (J) {
      var k = J.judge({ min: mn, max: mx, spot: sp }, { min: lim.min, max: lim.max }, lim.adult, lim.puppy);
      return k === 'cold' ? 'low' : k === 'warm' ? 'warm' : k === 'spotcold' ? 'spotlow' : k === 'spothot' ? 'spothigh' : '';
    }
    if (mn !== null && mn < lim.min) return 'low';
    if (mx !== null && mx > lim.max) return 'warm';
    return '';
  }
  function breachWords(b) {
    return b === 'low' ? 'Below the limit.' : b === 'warm' ? 'Over the limit: what cooling was done?' : b === 'spotlow' ? 'Bed spot below the puppy limit.' : b === 'spothigh' ? 'Bed spot above the puppy limit.' : '';
  }

  /* ------------------------------------------------------------------ live camera reader */
  /**
   * Opens the back camera in a <video>. Every READ_MS one frame is copied (only the part inside the guide frame)
   * into an in-memory canvas, read, and dropped. Calls done({max, min}) when 3 frames in a row agree, or fail(msg).
   * Returns stop(): turns the camera off and blanks the canvas.
   */
  function cameraRead(box, R, done, fail, status, keep) {
    var video = h('video', { playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera view of the thermometer' });
    video.muted = true;
    var guide = h('div', { class: 'tg-guide', 'aria-hidden': 'true' }, [h('span', { class: 'tg-max', text: 'MAX' }), h('span', { class: 'tg-min', text: 'MIN' })]);
    var wrap = h('div', { class: 'tg-cam' }, [video, guide]);
    box.appendChild(wrap);
    var canvas = document.createElement('canvas'), cx = canvas.getContext('2d', { willReadFrequently: true });
    var stream = null, timer = null, started = Date.now(), steady = R.Steady(3), stopped = false;

    function stop() {
      stopped = true;
      if (timer) clearInterval(timer); timer = null;
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null;
      video.srcObject = null;
      canvas.width = 0; canvas.height = 0;                       // nothing of the last frame is left in memory
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
    var WORDS = {
      'too dark or too flat': 'Too dark. Move closer or out of shadow.', 'no digits seen': 'Fit the screen in the frame.',
      'digits too small: move closer': 'Move closer.', 'number runs off the box: move back a little': 'Move back a little.',
      'small tenths digit not seen': 'Hold still, square on.', 'a digit could not be read': 'Hold still, square on. Avoid glare.',
      'MIN is above MAX': 'Hold still.', 'read at one angle only': 'Hold still, square on.', 'two different readings': 'Hold still, square on. Avoid glare.'
    };
    function frame() {
      if (stopped || video.readyState < 2 || !video.videoWidth) return;
      // the guide frame's place in the video, allowing for the video being cropped to fill its box
      var vw = video.videoWidth, vh = video.videoHeight, bw = wrap.clientWidth, bh = wrap.clientHeight;
      var sc = Math.max(bw / vw, bh / vh), offX = (vw * sc - bw) / 2, offY = (vh * sc - bh) / 2;
      var g = guide.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      var sx = (g.left - wr.left + offX) / sc, sy = (g.top - wr.top + offY) / sc, sw = g.width / sc, sh = g.height / sc;
      var W = 480, H = Math.max(40, Math.round(W * sh / sw));
      canvas.width = W; canvas.height = H;
      cx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
      var px = cx.getImageData(0, 0, W, H);
      var gray = R.toGray(px.data, W, H), r = R.readFrame ? R.readFrame(gray, W, H) : R.readDisplay(gray, W, H);   // known layouts, two tilts must agree
      px = null; cx.clearRect(0, 0, W, H);                       // the frame is gone; only numbers remain
      var got = steady.feed(r);
      if (got) { if (keep) keep(video); stop(); done(got); return; }   // keep: evidence.js takes this frame as the record's photo (setting on only)
      status(r.ok ? 'Reading...' : (WORDS[r.reason] || 'Hold still, square on.'));
      if (Date.now() - started > GIVE_UP_MS) { stop(); fail('The camera could not read it. Type the numbers.'); }
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { stop(); fail('This device cannot use the camera here. Type the numbers.'); return stop; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(function (s) {
        if (stopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; video.srcObject = s;
        var p = video.play(); if (p && p.catch) p.catch(function () { /* autoplay: muted video plays on tap */ });
        status('Fit the thermometer screen in the frame.');
        timer = setInterval(frame, READ_MS);
      })
      .catch(function () { stop(); fail('Camera not allowed. Type the numbers.'); });
    return stop;
  }

  /* ------------------------------------------------------------------ one room: read, check, save */
  /**
   * o: save, table ('area_reading' | 'guest_reading'), area {id,label}, limit {min,max,label}|{reason}, guest, onDone,
   *    dogsHere (dogs recorded in the room, for the Room empty warning)
   * Room empty: a flag on the slot's reading, meaning no dog present. A reading is optional with it;
   * a reading outside the limit in an empty room is flagged "Room empty" and never counted as non-compliant, so no
   * "What was done" is asked. Staff only (area_reading), never guests.
   */
  /* who saved it and when, from the save reply */
  function whoWhen(r) {
    var at = r && r.at ? new Date(r.at) : null, t = '';
    if (at && !isNaN(at.getTime())) t = at.toLocaleTimeString('en-US', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true });
    return (r && r.who ? ' · ' + r.who : '') + (t ? ' · ' + t : '');
  }
  function capWord(save, d) {
    var one = save && save.w ? String(save.w('n', 'dog')).toLowerCase() : '', p = one ? String(save.w('p', one + 's')).toLowerCase() : d;
    return p.charAt(0).toUpperCase() + p.slice(1);
  }
  function entry(host, o) {
    var stopCam = null, cam = null, stopEv = null;   // cam = {max, min} as the camera read them; stopEv = the keep-photo camera
    var ev = null, held = '', fromPhoto = false;   // ev = evidence.js while the keep-photo setting is on; held = the picture the numbers came from
    var slot = o.slot || slotNow(), past = !!slot.past, table = o.table || 'area_reading', lim = o.limit || {};
    host.textContent = '';
    host.appendChild(h('h2', { text: o.area.label }));
    host.appendChild(h('p', { class: 'sub', text: (past ? 'Earlier reading · ' + dayWords(slot.date) + ' ' + slot.label : slot.label + ' reading') + (lim.min != null ? ' · Limit ' + lim.min.toFixed(1) + ' to ' + lim.max.toFixed(1) + ' \u00b0C' + (lim.label ? ' (' + lim.label + ')' : '') : '') }));
    var banner = o.save.banner(table);
    var bannerEl = say(banner.canSave ? '' : banner.text, banner.canSave ? '' : 'warn');
    host.appendChild(bannerEl);

    var camBox = h('div'), camMsg = say('');
    var camBtn = h('button', { class: 'btn', type: 'button', text: 'Read with camera', onclick: startCam });
    var typeBtn = h('button', { class: 'btn quiet', type: 'button', text: 'Type it', onclick: function () { stopNow(); form.hidden = false; minIn.focus(); } });
    // An earlier reading comes from paper, a photo or an app (e.g. Govee): the thermometer no longer shows that day's numbers.
    // the MAX and MIN boxes are open at once, so a reading is one
    // entry and one Save; the camera stays as a choice, and "Type it" is no longer needed.
    var camRow = h('div', { class: 'tg-row' }, past ? [] : [camBtn]);
    host.appendChild(camRow);
    /* Read and keep: while job.temps_keep_photo is on, the frame the camera read is kept with the
       reading, and Choose photo reads a photo from the phone and keeps it too. evidence.js does the picture; this file never does. */
    if (table === 'area_reading' && keepRule(o.rules)) {
      loadEvidence().then(function (E) {
        if (!E || !E.on(o.rules, slot.date) || !E.chooser) return;
        ev = E;
        loadReader().then(function (R) {
          var pick = E.chooser(R, function (res) {
            if (res.error) { setMsg(camMsg, res.error + ' Type the numbers.', 'warn'); form.hidden = false; return; }
            stopNow(); held = res.photo; fromPhoto = true; form.hidden = false;
            if (res.read && (maxIn.value || minIn.value)) { check(); return; }   // numbers typed while it was read stay as typed
            if (res.read) {
              cam = res.read; maxIn.value = res.read.max; minIn.value = res.read.min;
              setMsg(camMsg, 'Photo read MAX ' + res.read.max + ', MIN ' + res.read.min + '. Check them against the photo. The photo is kept with the reading.', 'good');
            } else {
              cam = null;
              setMsg(camMsg, 'The photo could not be read. Type the numbers. The photo is kept with the reading.', 'warn'); minIn.focus();
            }
            check();
          }, function (photo) { stopNow(); held = photo; fromPhoto = true; form.hidden = false; });   // kept before the read, so a Save meanwhile keeps it
          camRow.appendChild(pick.button); camRow.appendChild(pick.input);
        });
      });
    }
    var emptyIn = h('input', { type: 'checkbox', 'aria-label': 'Room empty' }), emptyMsg = say('');
    if (table === 'area_reading') {
      host.appendChild(h('label', { class: 'tg-empty' }, [emptyIn, h('span', { text: 'Room empty' })]));
      host.appendChild(emptyMsg);
      emptyIn.addEventListener('change', function () {
        if (emptyIn.checked) { form.hidden = false; setMsg(emptyMsg, o.dogsHere ? capWord(o.save, 'dogs') + ' are recorded in this room.' : '', o.dogsHere ? 'warn' : ''); }
        else setMsg(emptyMsg, '');
        check();
      });
    }
    host.appendChild(camBox); host.appendChild(camMsg);

    function field(label, ph) { return h('input', { class: 'inp', inputmode: 'decimal', autocomplete: 'off', placeholder: ph || '00.0', 'aria-label': label }); }
    var maxIn = field('MAX'), minIn = field('MIN'), spotIn = field('Bed spot', 'optional');
    var noteIn = h('input', { class: 'inp', type: 'text', maxlength: '500', 'aria-label': 'What was done', placeholder: 'What was done?' });
    var noteRow = h('label', { class: 'tg-f', hidden: true }, [h('span', { text: 'What was done?' }), noteIn]);
    var checkMsg = say(''), msg = say('');
    var saveBtn = h('button', { class: 'btn', type: 'button', text: 'Save', onclick: send });
    var form = h('div', { hidden: true }, [
      // MIN on the left, MAX on the right, as on The round (min always left, max always right)
      h('div', { class: 'tg-pair' }, [h('label', { class: 'tg-f' }, [h('span', { text: 'MIN' }), minIn]), h('label', { class: 'tg-f' }, [h('span', { text: 'MAX' }), maxIn])]),
      // Temps A: with puppies under four weeks the bed spot is what the puppy limit is about, so it is open and asked for
      h('details', { class: 'tg-spot', open: !!lim.puppy }, [h('summary', { text: lim.puppy ? 'Bed spot reading (puppies under 4 weeks: ' + lim.min.toFixed(1) + '–' + lim.max.toFixed(1) + ' C)' : 'Bed spot reading (optional)' }), spotIn]),
      checkMsg, noteRow, saveBtn, msg
    ]);
    host.appendChild(form);
    form.hidden = false;
    [maxIn, minIn, spotIn].forEach(function (i) { i.addEventListener('input', check); });
    var requestId = null, anyway = null, none = false;   // none: Room empty with no temperatures (set by send)

    function stopNow() { if (stopCam) { stopCam(); stopCam = null; } if (stopEv) { stopEv(); stopEv = null; } }
    function startCam() {
      stopNow(); setMsg(camMsg, 'Starting camera...');
      loadReader().then(function (R) {
        if (!R) { setMsg(camMsg, 'Camera reading is not available. Type the numbers.', 'warn'); form.hidden = false; return; }
        stopCam = cameraRead(camBox, R, function (got) {
          stopCam = null; cam = got; fromPhoto = false;
          maxIn.value = got.max; minIn.value = got.min; form.hidden = false;
          setMsg(camMsg, 'Camera read MAX ' + got.max + ', MIN ' + got.min + '. Check them against the screen.' + (held ? ' The photo is kept with the reading.' : ''), 'good');
          check();
        }, function (why) {
          stopCam = null; setMsg(camMsg, why, 'warn'); form.hidden = false;
          // move to MIN only when nothing is being typed yet: the camera can fail while staff already type in a box
          if (!form.contains(document.activeElement) && !maxIn.value && !minIn.value) minIn.focus();
        },
        function (s) { setMsg(camMsg, s); }, ev ? function (video) { held = ev.grab(video); } : null);
      });
    }
    function check() {
      requestId = null;
      var mx = oneDp(maxIn.value), mn = oneDp(minIn.value), b = emptyIn.checked ? null : breach(lim, num(mn), num(mx), num(oneDp(spotIn.value)));
      var pe = (window.BLDTempPair && mx && mn) ? window.BLDTempPair.error(mn, mx) : '';
      noteRow.hidden = !b;
      [minIn, maxIn].forEach(function (i) { i.classList.toggle('swap', !!pe); });
      if ((maxIn.value && !mx) || (minIn.value && !mn)) setMsg(checkMsg, 'One decimal place, e.g. 18.5', 'bad');
      else if (pe) setMsg(checkMsg, pe, 'bad');
      else if (b) setMsg(checkMsg, breachWords(b), b === 'warm' ? 'warn' : 'bad');
      else setMsg(checkMsg, '');
    }
    function send() {
      var mx = oneDp(maxIn.value), mn = oneDp(minIn.value), sp = spotIn.value.trim() ? oneDp(spotIn.value) : '';
      var empty = emptyIn.checked; none = empty && !maxIn.value.trim() && !minIn.value.trim();
      if (!none && (!mx || !mn)) { setMsg(msg, empty ? 'Type MAX and MIN, or leave both blank.' : 'Type MAX and MIN, one decimal place.', 'bad'); return; }
      if (sp === null) { setMsg(msg, 'Bed spot: one decimal place, or leave it empty.', 'bad'); return; }
      if (!none && window.BLDTempPair && window.BLDTempPair.swapped(mn, mx)) { setMsg(msg, window.BLDTempPair.message, 'bad'); return; }
      var b = empty ? null : breach(lim, num(mn), num(mx), sp ? num(sp) : null);
      // Outside the limit: "What was done?" stays open as a prompt, never a block (the owner 17 Dec 2026: "all reasons are
      // optional and the save does not fail if not entered"). The save script treats the note as optional too.
      var f = { area_id: o.area.id, period_start: slot.periodStart };
      if (o.area.thermometerId && table === 'area_reading') f.thermometer_id = o.area.thermometerId;
      // An earlier reading is typed from a photo: saved as 'photo', never shown.
      if (!none) { f.max_c = mx; f.min_c = mn; f.read_method = fromPhoto || (!cam && past) ? 'photo' : cam ? 'camera' : 'typed'; }
      if (empty) f.room_empty = 'yes';
      if (cam && !none) f.camera_value_changed = (cam.max !== mx || cam.min !== mn) ? 'true' : 'false';
      if (sp) f.spot_c = sp;
      if (noteIn.value.trim()) f.mitigation_note = noteIn.value.trim();
      requestId = requestId || o.save.newRequestId();
      go(f);
    }
    /* A reading kept on this phone (no signal) or waiting for the owner's approval has no record yet: its photo goes into the
       page's photo outbox (lib/photo-outbox.js) with the save's request id (how.rids) or the row it will be (how.awaits),
       and is sent and joined once that row is in the records. Never said as kept in the records before then. */
    function keepLater(how) {
      if (table !== 'area_reading' || none || !keepRule(o.rules) || !window.BLDStaffPhotoBox) return;
      var evBox = h('div'); host.appendChild(evBox);
      Promise.all([loadEvidence(), BLDStaffPhotoBox()]).then(function (v) {
        var E = v[0], PO = v[1];   // the photo outbox loads now, the first time a reading needs it
        if (!E || !PO || !E.on(o.rules, slot.date)) return;
        stopEv = E.offer(evBox, { save: o.save, fromIds: ['waiting'], day: slot.date, areaLabel: o.area.label, past: past, photo: held,
          keptText: 'Photo waiting to send (kept on this device)',
          send: { fileAdd: function (f) { return PO.add({ fromTable: 'area_reading', rids: how.rids, awaits: how.awaits, match: how.match, date: slot.date, file: f,
            label: o.area.label + ' \u00b7 ' + slot.label }).then(function (j) { return { ok: true, id: j.fileId || 'waiting' }; }); },
            linkAdd: function () { return Promise.resolve({ ok: true }); } } });
        held = '';
      });
    }
    /* AUTO-KEEP (the owner 17 Dec 2026: a photo taken for a reading is ALWAYS kept; one kept only on a tap was lost). The photo
       the numbers came from goes into the photo outbox as soon as the reading is saved, queued or kept on this device: no Keep
       tap. The line says what is true: saving, waiting to send, or saved only once its link_add answered saved. The reading's
       own "Saved" never covers the photo. Remove sets it aside on this device (never deleted); Undo sends it on. */
    function autoKeep(how) {
      var pic = held, PO = null, jid = 'po' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), retry = false, first = true; held = '';
      var line = say('Photo saving\u2026'), rm = h('button', { class: 'btn quiet', type: 'button', text: 'Remove' });
      line.setAttribute('data-photo-status', '');
      host.appendChild(h('div', { class: 'tg-evidence' }, [line, rm]));
      function job() { return PO ? PO.jobs().filter(function (x) { return x.id === jid; })[0] : null; }
      var last = null;
      function show() {
        var j = job() || last;
        if (!j) return;
        last = j;
        // sent before a Remove could stop it: it is in the records, so say so
        if (!job() && j.linked.length) { rm.remove(); setMsg(line, j.aside ? '\u2713 Photo saved: it was already sent before Remove.' : '\u2713 Photo saved', 'good'); return; }
        if (j.aside) { setMsg(line, 'Photo removed. It stays on this device for 8 days.'); rm.textContent = 'Undo'; return; }
        rm.textContent = 'Remove';
        if (job()) { if (first) setMsg(line, 'Photo saving\u2026'); else setMsg(line, 'Photo waiting to send (kept on this device)', 'warn'); return; }
        rm.remove();   // hidden does not hide a .btn
        setMsg(line, 'Photo not saved: the reading was not saved.', 'bad');
      }
      rm.addEventListener('click', function () {
        if (retry) { start(); return; }
        var j = job();   // set aside at once, even while its first send is under way (Bugbot, PR 1499)
        if (!j) return;
        if (j.aside) PO.undoAside(jid).then(show); else PO.aside(jid);
        show();
      });
      /* the picture stays in this screen until the outbox holds it: if its code cannot load, Try again (Bugbot, PR 1499) */
      function start() {
        retry = false; rm.textContent = 'Remove'; setMsg(line, 'Photo saving\u2026');
        BLDStaffPhotoBox().then(function (box) {
          PO = box;
          if (!PO) { retry = true; setMsg(line, 'Photo not sent yet: it is still on this screen. Select Try again.', 'bad'); rm.textContent = 'Try again'; return; }
          PO.listen(show);
          var p = PO.add({ id: jid, fromTable: 'area_reading', ids: how.ids, rids: how.rids, awaits: how.awaits, match: how.match, date: slot.date, label: o.area.label + ' \u00b7 ' + slot.label,
            file: { kind: 'photo', mime: 'image/jpeg', data_base64: pic, name: 'thermometer.jpg', taken_on: slot.date, source: 'Temperature reading, ' + o.area.label } });
          show();
          return p.then(function () { first = false; show(); });
        });
      }
      start();
    }
    function keepOrOffer(how) { if (held && table === 'area_reading' && !none && window.BLDStaffPhotoBox) autoKeep(how); else keepLater(how); }
    // One save. The script may answer an unusual value (a temperature outside its range, a day long ago) with
    // fields.confirm_unusual = 'Save anyway?' and the reason in another field: show both and a "Save anyway" button,
    // which sends the same entry again with confirm_unusual: 'yes' (never stored; STAFF PR 458, 12 Nov 2026).
    function go(f) {
      var mt = { area_id: f.area_id, period_start: f.period_start };   // the row's fields, for a photo whose save leaves with no row id
      if (f.thermometer_id) mt.thermometer_id = f.thermometer_id;
      if (anyway) { anyway.remove(); anyway = null; }
      saveBtn.disabled = true; setMsg(msg, 'Saving...');
      // (OV12, STAFF PR 731): while saves queue on this device the line says "Waiting, 2 ahead", then "Saving...".
      var onTurn = function (n) { var D = window.BLDDone; setMsg(msg, D && D.turn ? D.turn(n) : 'Saving...'); };
      o.save.submit(table, f, { requestId: requestId, onTurn: onTurn }).then(function (r) {
        saveBtn.disabled = false;
        if (!r.ok && r.fields && r.fields.confirm_unusual && f.confirm_unusual !== 'yes') {
          var why = Object.keys(r.fields).filter(function (k) { return k !== 'confirm_unusual'; }).map(function (k) { return r.fields[k]; }).join(' ');
          setMsg(msg, (why ? why + ' ' : '') + r.fields.confirm_unusual, 'warn');
          anyway = h('button', { class: 'btn', type: 'button', text: 'Save anyway', onclick: function () {
            var g = {}; Object.keys(f).forEach(function (k) { g[k] = f[k]; }); g.confirm_unusual = 'yes';
            requestId = o.save.newRequestId(); go(g);
          } });
          msg.parentNode.insertBefore(anyway, msg.nextSibling);
          return;
        }
        if (!r.ok && r.code === 'DUPLICATE') { if (o.onSaved) o.onSaved(f); setMsg(msg, 'Already saved for this ' + slot.label + ' reading, so not saved twice.', 'good'); return; }
        if (!r.ok) {
          var extra = r.fields ? ' ' + Object.keys(r.fields).map(function (k) { return r.fields[k]; }).join(' ') : '';
          setMsg(msg, r.message + extra, r.kept ? 'warn' : 'bad');
          if (r.kept && r.requestId) keepOrOffer({ rids: [r.requestId], match: mt });   // kept on this phone: the photo waits with it
          return;
        }
        form.hidden = true; camBox.textContent = ''; camMsg.textContent = '';
        // the item shows its tick as soon as the save reply is OK, even if CLR pressed / Done is never tapped
        if (o.onSaved) o.onSaved(f);
        var clrHint = past || none ? null : h('p', { text: 'Now press CLR on the thermometer.' });
        host.appendChild(h('div', { class: 'card tg-clr', role: 'alert' }, [
          h('div', { class: 'nm', text: '✓ ' + (r.status === 'queued' ? 'Sent' : 'Saved') + whoWhen(r) }), clrHint
        ]));
        // Keep a photo with the reading only while the owner's dated setting is on (evidence.js). A reading waiting for
        // the owner's approval: its photo waits on this phone for that row (17 Dec 2026, M16; it was dropped before).
        if (r.status === 'queued' && r.id) { keepOrOffer({ awaits: [{ table: 'area_reading', id: r.id, day: slot.date }], match: mt }); }
        var auto = !!held && table === 'area_reading' && !none && r.id && r.status !== 'queued' && !!window.BLDStaffPhotoBox;
        if (auto) autoKeep({ ids: [r.id], match: mt });
        var evBox = h('div'); host.appendChild(evBox);
        if (!auto && table === 'area_reading' && !none && r.id && r.status !== 'queued' && keepRule(o.rules)) {
          loadEvidence().then(function (E) {
            if (!E || !E.on(o.rules, slot.date)) return;
            if (clrHint) clrHint.textContent = 'Take the photo first, then press CLR on the thermometer.';
            stopEv = E.offer(evBox, { save: o.save, readingId: r.id, day: slot.date, areaLabel: o.area.label, past: past, photo: held });
            held = '';
          });
        }
        host.appendChild(h('button', { class: 'btn', type: 'button', text: past || none ? 'Done' : 'CLR pressed', onclick: function () { if (o.onDone) o.onDone(f); } }));
      });
    }
    return stopNow;
  }

  /** Readings plus a copy for each room an old room became (BLD-area_link via BLDAreaLink); none when either is missing. */
  function linked(rows, links) {
    var L = window.BLDAreaLink;
    return L && links && links.length ? L.expand(rows || [], links) : (rows || []).slice();
  }
  /* ------------------------------------------------------------------ add earlier reading (a past day) */
  /* the owner, 11 Nov 2026: entry is never closed. An earlier reading can be typed later for any past slot, for every
     thermometer needed that day (BLDThermometer.neededList), retired ones included. The round itself only shows
     today's. Saved with that slot's period_start, so History and the year report put it on the right day. */
  function backfill(host, o) {
    var today = slotNow();
    var day = h('input', { class: 'inp', type: 'date', max: today.date, 'aria-label': 'Day' });
    var half = h('select', { class: 'inp', 'aria-label': 'AM or PM' }, [h('option', { value: 'am', text: 'AM' }), h('option', { value: 'pm', text: 'PM' })]);
    var list = h('div'), msg = say('');
    host.textContent = '';
    host.appendChild(h('h2', { text: 'Earlier reading' }));
    host.appendChild(h('div', { class: 'tg-row' }, [day, half]));
    host.appendChild(msg); host.appendChild(list);
    day.addEventListener('change', show); half.addEventListener('change', show);
    function show() {
      list.textContent = '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day.value)) { setMsg(msg, ''); return; }
      var slot = slotFor(day.value, half.value);
      if (!(day.value < today.date || (day.value === today.date && half.value === 'am' && today.key === 'pm'))) { setMsg(msg, 'That is now or later: use the round.', 'bad'); return; }
      if (o.readFrom && !(o.loadedFrom && o.loadedFrom <= day.value)) {
        var want = day.value; setMsg(msg, 'Loading...');
        o.readFrom(want).then(function (rows) {
          if (day.value !== want) return;
          if (!rows) { setMsg(msg, 'The readings for that day did not load, so it cannot show what is already saved. Try again.', 'bad'); return; }
          o.readings = rows.concat((o.readings || []).filter(function (r) { return r._local; })); o.loadedFrom = want; show(); });
        return;
      }
      setMsg(msg, '');
      var places = roundAreas(o.areas, o.thermos, slot.date, o.req), done = doneFor(o.readings, places, slot.periodStart);
      if (!places.length) { list.appendChild(say('No thermometer was needed that day.')); return; }
      var cards = h('div', { class: 'cards' });
      places.forEach(function (a) {
        var k = itemKey(a);
        cards.appendChild(h('button', { class: 'card go' + (done[k] ? ' tg-done' : ''), type: 'button', onclick: function () {
          var box = h('div'); list.textContent = ''; list.appendChild(box);
          o.setStop(entry(box, { save: o.save, table: 'area_reading', area: a, slot: slot, rules: o.rules,
            dogsHere: (o.dogs || []).filter(function (d) { return d.areaId === a.id && !d.away; }).length,
            limit: limitFor(a.id, o.bands, (o.dogs || []).filter(function (d) { return d.areaId === a.id && !d.away; }), slot.date),
            onSaved: function () { (o.readings = o.readings || []).push({ area_id: a.id, thermometer_id: a.thermometerId || '', period_start: slot.periodStart, _local: true }); },
            onDone: function () { show(); } }));
        } }, [h('div', { class: 'nm', text: (done[k] ? '✓ ' : '') + a.label }), done[k] ? h('div', { class: 'ds', text: 'Already has a reading' }) : null]));
      });
      list.appendChild(cards);
    }
  }

  /* ------------------------------------------------------------------ room list (staff and guest) */
  /**
   * o: save, areas [{id,label}], guest, dogs [{id, areaId, dob}], bands (limit rows), done {areaId:true} for this slot,
   *    readingsAllowed, owner tools (report/import) callbacks
   */
  function rooms(host, o) {
    var stop = null, slot = slotNow();
    function limit(areaId) {
      if (o.guest) return {};
      return limitFor(areaId, o.bands, (o.dogs || []).filter(function (d) { return d.areaId === areaId && !d.away; }), slot.date);
    }
    function open(a) {
      if (stop) stop();
      var box = h('div');
      host.textContent = '';
      host.appendChild(h('button', { class: 'back', type: 'button', text: '← Rooms', onclick: list }));
      host.appendChild(box);
      stop = entry(box, { save: o.save, table: o.guest ? 'guest_reading' : 'area_reading', area: a, limit: limit(a.id), guest: o.guest, rules: o.guest ? [] : o.rules,
        dogsHere: (o.dogs || []).filter(function (d) { return d.areaId === a.id && !d.away; }).length, onSaved: function (f) { if (!o.guest) { var g = {}; Object.keys(f || {}).forEach(function (k) { if (k !== 'confirm_unusual') g[k] = f[k]; }); g._saved_at = new Date().toISOString(); (o.done = o.done || {})[itemKey(a)] = g; } }, onDone: function () { list(); } });
    }
    /* Each card says Due, the reading ("12.0–15.0"), Outside, or Room empty. */
    function cardState(a, d) {
      if (!d) return { text: 'Due' };
      if (d === true) return { text: 'Done' };
      var mn = num(d.min_c), mx = num(d.max_c), empty = String(d.room_empty || '').toLowerCase() === 'yes';
      if (mn === null && mx === null) return { text: empty ? 'Room empty' : 'Done' };
      var range = (mn === null ? '–' : mn.toFixed(1)) + '–' + (mx === null ? '–' : mx.toFixed(1));
      var bk = breach(limit(a.id), mn, mx, num(d.spot_c)), out = !!bk && bk !== 'warm';
      return { text: (out ? 'Outside ' : '') + range + (empty ? ' · Room empty' : ''), out: out && !empty };
    }
    function list() {
      if (stop) { stop(); stop = null; }
      host.textContent = '';
      host.appendChild(h('h2', { text: o.guest ? 'Guest temperatures' : 'Room temperatures' }));
      host.appendChild(h('p', { class: 'sub', text: slot.label + ' · ' + dayWords(slot.date) + (o.guest ? ' · Your readings are kept apart from the staff record.' : '') }));
      if (!o.areas.length) { host.appendChild(say('No rooms loaded.', 'bad')); return; }
      var here = !o.guest && rememberedRoom(o.areas), cards = h('div', { class: 'cards' });
      var sorted = o.areas.slice();
      function isHere(a) { return !!here && (here.key ? itemKey(a) === here.key : a.id === here.areaId); }
      if (here) sorted.sort(function (a, b) { return isHere(b) - isHere(a); });
      sorted.forEach(function (a) {
        var done = o.done && o.done[itemKey(a)], scanned = isHere(a), st = o.guest ? null : cardState(a, done);
        var D = window.BLDDone, shared = !!(D && done);
        var card = h('button', { class: 'card go' + (done ? ' tg-done' : '') + (st && st.out ? ' tg-out' : ''), type: 'button', onclick: function () { open(a); } }, [
          h('div', { class: 'nm', text: (done && !shared ? '✓ ' : '') + a.label }),
          scanned || (st && !shared) ? h('div', { class: 'ds' + (st && st.out ? ' tg-warn' : ''), text: [scanned ? 'You scanned this' : '', st && !shared ? st.text : ''].filter(Boolean).join(' · ') }) : null
        ]);
        // every save shows the shared tick (BLDDone, staff/lib/done-state.js): "Done 09:14 · 12.0–15.0".
        // An outside reading is flagged (the shared "concern" look), never a plain green tick.
        if (shared) D.mark(card, { outcome: st && st.out ? 'concern' : 'ok', at: done.taken_at || done._saved_at || '', extra: st ? st.text : '' });
        cards.appendChild(card);
      });
      host.appendChild(cards);
      if (o.tools) host.appendChild(o.tools());
      // A thermometer QR opens that thermometer; a room QR opens the room only when it has one thermometer, else both
      // are listed first, by name, for staff to pick.
      var mine = here ? o.areas.filter(isHere) : [];
      if (o.autoOpen && mine.length === 1) { o.autoOpen = false; if (!(o.done && o.done[itemKey(mine[0])])) open(mine[0]); }
    }
    list();
    return function () { if (stop) stop(); };
  }

  /* ------------------------------------------------------------------ Govee CSV (back-up sensor) */
  /** Same room and day -> same reference, so pressing Save again never saves a day twice. */
  function hash(t) { var x = 5381; for (var i = 0; i < t.length; i++) x = ((x * 33) ^ t.charCodeAt(i)) >>> 0; return x.toString(36); }
  function splitCsvLine(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out.map(function (s) { return s.trim(); });
  }
  /**
   * A Govee export -> one row per London day: {day, min, max, samples}. Finds the time column and the temperature
   * column by name; Fahrenheit is turned into C. {ok, days, unit} or {ok:false, message}.
   */
  function parseGovee(text) { var g = goveeReader(); g.push(String(text || '')); return g.end(); }
  /**
   * The same reading, a piece at a time (a large file crashed Chrome). push(text) takes any piece
   * of the file; only one row per day is kept, never the lines. end() gives the result. A line with no quotes is split
   * plainly, so a year at one sample a minute is not hundreds of thousands of small lists.
   */
  function goveeReader() {
    var rest = '', head = null, ti = -1, ci = -1, fahr = false, days = {}, bad = 0, lines = 0, fail = null, first = true;
    function cells(l) { return l.indexOf('"') < 0 ? l.split(',') : splitCsvLine(l); }
    function line(l) {
      if (l.charAt(l.length - 1) === '\r') l = l.slice(0, -1);
      if (!l.trim() || fail) return;
      if (!head) {
        head = splitCsvLine(l).map(function (x) { return x.toLowerCase(); });
        ti = head.findIndex(function (x) { return /time|date/.test(x); }); ci = head.findIndex(function (x) { return /temp/.test(x); });
        if (ti < 0 || ci < 0) fail = 'Not a sensor export: no time or temperature column.';
        fahr = ci >= 0 && /°f|\(f\)|fahrenheit|_f\b/.test(head[ci]);
        return;
      }
      lines++;
      var c = cells(l), tm = String(c[ti] == null ? '' : c[ti]).trim(), v = parseFloat(c[ci]);
      var d = Date.parse(tm.replace(' ', 'T'));
      if (!tm || isNaN(v) || isNaN(d)) { bad++; return; }
      if (fahr) v = (v - 32) * 5 / 9;
      var day = /^\d{4}-\d{2}-\d{2}/.test(tm) ? tm.slice(0, 10) : londonParts(new Date(d)).date;
      var x = days[day] || (days[day] = { day: day, min: v, max: v, samples: 0 });
      if (v < x.min) x.min = v; if (v > x.max) x.max = v; x.samples++;
    }
    return {
      push: function (piece) {
        var t = rest + piece, pos = 0, e;
        if (first) { t = t.replace(/^\uFEFF/, ''); first = false; }
        while ((e = t.indexOf('\n', pos)) >= 0) { line(t.slice(pos, e)); pos = e + 1; }
        rest = t.slice(pos);
      },
      end: function () {
        if (rest) { line(rest); rest = ''; }
        if (fail) return { ok: false, message: fail };
        if (!head || !lines) return { ok: false, message: 'That file has no readings.' };
        var list = Object.keys(days).sort().map(function (k) { var x = days[k]; return { day: x.day, min: x.min.toFixed(1), max: x.max.toFixed(1), samples: x.samples }; });
        if (!list.length) return { ok: false, message: 'No readings could be read from that file.' };
        return { ok: true, days: list, unit: fahr ? 'F' : 'C', skipped: bad };
      }
    };
  }
  /** Read a chosen file a piece at a time when the browser can (File.stream), else as one text. */
  function readGoveeFile(f) {
    var g = goveeReader();
    if (!f.stream || typeof TextDecoder === 'undefined') return f.text().then(function (t) { g.push(t); return g.end(); });
    var rd = f.stream().getReader(), dec = new TextDecoder('utf-8');
    return (function pump() {
      return rd.read().then(function (r) {
        if (r.done) { g.push(dec.decode()); return g.end(); }
        g.push(dec.decode(r.value, { stream: true }));
        return pump();
      });
    }());
  }

  function importer(host, c, areas) {
    host.textContent = '';
    host.appendChild(h('h2', { text: 'Sensor back-up import' }));
    host.appendChild(h('p', { class: 'sub help', text: 'Sensor file: one row per day, lowest and highest.' }));
    // One choice per room (no thermometer list): a sensor row is saved against the room, so the value must be a room id.
    // (It named a thermometer list this function is not given, and the screen stopped at its title.)
    var room = h('select', { class: 'inp', 'aria-label': 'Room' }, [h('option', { value: '', text: 'Choose the room' })].concat(reportChoices(areas, []).map(function (x) { return h('option', { value: x.value, text: x.text }); })));
    var label = h('input', { class: 'inp', type: 'text', maxlength: '60', placeholder: 'Sensor name (optional)', 'aria-label': 'Sensor name' });
    // CSV text only: no picture can be chosen here
    var file = h('input', { class: 'inp', type: 'file', accept: '.csv,text/csv', 'aria-label': 'File to import' });
    var msg = say(''), out = h('div');
    host.appendChild(room); host.appendChild(label); host.appendChild(file); host.appendChild(msg); host.appendChild(out);
    var parsed = null;
    file.addEventListener('change', function () {
      out.textContent = ''; parsed = null;
      var f = file.files && file.files[0];
      if (!f) return;
      if (!/\.csv$/i.test(f.name) || (f.type && !/csv|text|excel/.test(f.type))) { setMsg(msg, 'Choose a .csv file.', 'bad'); file.value = ''; return; }
      if (f.size > 20 * 1024 * 1024) { setMsg(msg, 'That file is too big (20 MB at most).', 'bad'); return; }
      readGoveeFile(f).then(function (r) {
        if (!r.ok) { setMsg(msg, r.message, 'bad'); return; }
        parsed = r;
        setMsg(msg, r.days.length + ' days' + (r.unit === 'F' ? ' (changed from F to C)' : '') + (r.skipped ? ', ' + r.skipped + ' lines skipped' : '') + '.', 'good');
        var tb = h('tbody');
        r.days.slice(0, PREVIEW_ROWS).forEach(function (d) { tb.appendChild(h('tr', {}, [h('td', { text: dayWords(d.day) }), h('td', { text: d.min }), h('td', { text: d.max }), h('td', { text: String(d.samples) })])); });
        out.appendChild(h('table', { class: 'tg-tab' }, [h('thead', {}, [h('tr', {}, ['Day', 'Low', 'High', 'Samples'].map(function (x) { return h('th', { text: x }); }))]), tb]));
        if (r.days.length > PREVIEW_ROWS) out.appendChild(h('p', { class: 'sub', text: (r.days.length - PREVIEW_ROWS) + ' more days read and not shown.' }));
        out.appendChild(h('button', { class: 'btn', type: 'button', text: 'Save ' + r.days.length + ' days', onclick: function (e) { saveAll(e.target); } }));
      });
    });
    function saveAll(btn) {
      if (!room.value) { setMsg(msg, 'Choose the room.', 'bad'); return; }
      var b = c.save.banner('sensor_reading');
      if (!b.canSave) { setMsg(msg, b.text, 'warn'); return; }
      btn.disabled = true;
      var okN = 0, dup = 0, kept = 0, fails = [], done = 0, n = parsed.days.length;
      sendInBatches(c.save, 'sensor_reading', parsed.days, function (d) {
        return { fields: { area_id: room.value, day: d.day, min_c: d.min, max_c: d.max, samples: String(Math.min(d.samples, 999999)), source: 'govee', device_label: label.value.trim() }, requestId: 'govee-' + d.day + '-' + hash(room.value) };
      }, function (d, r) {
        done++;
        if (r && r.ok) okN++; else if (r && r.code === 'DUPLICATE') dup++; else if (r && r.kept) kept++; else fails.push(d.day + ' ' + ((r && r.message) || 'no answer'));
      }, function () { setMsg(msg, 'Sending ' + done + ' of ' + n + '...'); }).then(function () {
        setMsg(msg, okN + ' saved' + (dup ? ', ' + dup + ' already there' : '') + (kept ? ', ' + kept + ' kept on this device and sent again by itself' : '') + (fails.length ? ', ' + fails.length + ' not saved: ' + fails[0] : '') + '.', fails.length || kept ? 'warn' : 'good');
      });
    }
  }

  /* ------------------------------------------------------------------ readings import (owner) */
  /* paper or spreadsheet readings into the temperature list. Check every row, show it, save only on
     the press (readings-import.js has the rules).
     the owner 29 Nov 2026 ("the size of the file crashed Chrome"): the check drew one table row per line, so 60,000 lines
     were ~480,000 page elements. Now the screen shows the counts, the first PREVIEW_ROWS rows and up to PROBLEM_ROWS rows
     with a problem; every row is still checked. Which slots are already filled is read for the file's own days (in
     WINDOW_DAYS blocks, so no read is cut short at the script's row limit), not only the last two days. Ready rows go
     SEND_BATCH at a time as one list save, each kept on this device until the script answers. */
  var PREVIEW_ROWS = 50, PROBLEM_ROWS = 200, SEND_BATCH = 25, WINDOW_DAYS = 21;
  /** Every saved reading entered from `from` to `to` (London days, entry date), read in blocks. {ok, rows} or {ok:false}. */
  function filledSince(readWindow, from, to, onStep) {
    var blocks = [];
    for (var d = from; d <= to; d = dayShift(d, WINDOW_DAYS)) blocks.push([d, dayShift(d, WINDOW_DAYS - 1) < to ? dayShift(d, WINDOW_DAYS - 1) : to]);
    var rows = [], n = 0;
    function one(b) {
      return readWindow(b[0], b[1]).then(function (r) {
        if (!r || !r.ok) return false;
        if (r.truncated && b[0] < b[1]) {   // more rows than one read returns: the block in two halves
          var mid = dayShift(b[0], Math.floor((Date.parse(b[1]) - Date.parse(b[0])) / 864e5 / 2));
          return one([b[0], mid]).then(function (a) { return a && one([dayAfter(mid), b[1]]); });
        }
        rows = rows.concat(r.rows || []);
        return true;
      });
    }
    return blocks.reduce(function (p, b) {
      return p.then(function (ok) { if (!ok) return false; n++; if (onStep) onStep(n, blocks.length); return one(b); });
    }, Promise.resolve(true)).then(function (ok) { return ok ? { ok: true, rows: rows } : { ok: false }; });
  }
  function readingsImport(host, c, areas, thermos, readings, readWindow) {
    host.textContent = '';
    host.appendChild(h('h2', { text: 'Import readings' }));
    host.appendChild(h('p', { class: 'sub help', text: 'Columns: date, room, thermometer, slot, min, max, room empty, note.' }));
    var msg = say(''), out = h('div'), row = h('div', { class: 'tg-row' });
    host.appendChild(row); host.appendChild(msg); host.appendChild(out);
    loadImport().then(function (I) {
      if (!I) { setMsg(msg, 'The import could not load. Check the connection and try again.', 'bad'); return; }
      var p = londonParts(), base = { today: p.date, nowHour: p.hour, areas: areas, thermos: thermos, readings: readings, londonIso: londonIso };
      var inUse = areas.filter(function (a) { return !a.retired; });
      row.appendChild(h('a', { class: 'btn quiet', download: 'temperature-readings.csv', 'data-timp-template': '',
        href: 'data:text/csv;charset=utf-8,' + encodeURIComponent(I.template({ today: p.date, areas: inUse, thermos: thermos })), text: 'Download a starter file' }));
      var file = h('input', { class: 'inp', type: 'file', accept: '.csv,text/csv', 'aria-label': 'Readings file', 'data-timp-file': '' });
      row.appendChild(file);
      file.addEventListener('change', function () {
        out.textContent = ''; setMsg(msg, '');
        var f = file.files && file.files[0]; if (!f) return;
        if (f.size > 5 * 1024 * 1024) { setMsg(msg, 'That file is too big (5 MB at most).', 'bad'); return; }
        setMsg(msg, 'Reading the file...');
        f.text().then(function (t) {
          var first = I.parse(Object.assign({}, base, { readings: [] }), t), from = '';
          first.forEach(function (x) { if (x.ok && (!from || x.iso < from)) from = x.iso; });
          if (!from || !readWindow) { setMsg(msg, ''); show(I, I.parse(base, t)); return; }
          // a slot can only be entered on or after its own day: the readings entered since the file's first day cover it
          filledSince(readWindow, from, p.date, function (n, m) { setMsg(msg, 'Checking which slots are already recorded (' + n + ' of ' + m + ')...'); }).then(function (r) {
            if (!r.ok) { setMsg(msg, 'Could not check which slots are already recorded, so nothing can be imported yet. Try again in a moment.', 'bad'); return; }
            setMsg(msg, '');
            show(I, I.parse(Object.assign({}, base, { readings: readings.concat(r.rows) }), t));
          });
        });
      });
    });
    function show(I, rows) {
      out.textContent = '';
      if (!rows.length) { setMsg(msg, 'No rows found in that file.', 'warn'); return; }
      var ready = rows.filter(function (x) { return x.ok; }), bad = rows.filter(function (x) { return !x.ok; });
      out.appendChild(h('p', { 'data-timp-count': '', text: ready.length + ' of ' + rows.length + ' rows ready to import' + (ready.length < rows.length ? '; the others show the reason and will not be saved.' : '.') + ' Each is saved as typed; its entry time shows it was entered later.' }));
      if (bad.length) {
        var why = {}; bad.forEach(function (x) { why[x.why] = (why[x.why] || 0) + 1; });
        out.appendChild(h('p', { class: 'sub', 'data-timp-why': '', text: 'Not imported: ' + Object.keys(why).map(function (k) { return k + ' ' + why[k]; }).join(' · ') + '.' }));
      }
      // a bounded preview: the first rows, then the rows with a problem not already shown
      var shown = rows.slice(0, PREVIEW_ROWS), more = bad.filter(function (x) { return x.line > PREVIEW_ROWS; }).slice(0, PROBLEM_ROWS);
      shown = shown.concat(more);
      var tb = h('tbody');
      shown.forEach(function (x) {
        var status = x.ok ? (x.warn || (x.past ? 'ready (older than 7 days)' : 'ready')) : x.why;
        tb.appendChild(h('tr', { 'data-ok': x.ok ? '1' : '0', class: x.ok ? '' : 'tg-br' }, [x.line, x.iso ? dayWords(x.iso) : x.date, x.roomCode || x.room, x.thermoName || x.thermometer,
          x.hh ? (x.hh === '00' ? 'Overnight' : 'Day') : x.slot, x.empty && x.minC === '' ? 'Room empty' : (x.min + ' / ' + x.max), status].map(function (v) { return h('td', { text: String(v == null ? '' : v) }); })));
      });
      out.appendChild(h('table', { class: 'tg-tab' }, [h('thead', {}, [h('tr', {}, ['Row', 'Date', 'Room', 'Thermometer', 'Slot', 'Low / high', ''].map(function (x) { return h('th', { text: x }); }))]), tb]));
      if (shown.length < rows.length) out.appendChild(h('p', { class: 'sub', 'data-timp-more': '', text: (rows.length - shown.length) + ' more rows checked and not shown.' }));
      if (ready.length) out.appendChild(h('button', { class: 'btn', type: 'button', 'data-timp-go': '', text: 'Import ' + ready.length + ' row' + (ready.length === 1 ? '' : 's'), onclick: function (e) { saveAll(I, ready, e.target); } }));
    }
    function saveAll(I, ready, btn) {
      var b = c.save.banner('area_reading');
      if (!b.canSave) { setMsg(msg, b.text, 'warn'); return; }
      btn.disabled = true;
      var okN = 0, dup = 0, kept = 0, fails = [], done = 0;
      sendInBatches(c.save, 'area_reading', ready, function (x) { return { fields: I.fields(x), requestId: I.requestId(x) }; }, function (x, r) {
        done++;
        if (r && r.ok) { okN++; readings.push({ area_id: x.areaId, thermometer_id: x.thermoId, period_start: x.periodStart }); }
        else if (r && r.code === 'DUPLICATE') dup++;
        else if (r && r.kept) kept++;
        else fails.push('row ' + x.line + ' (' + ((r && r.message) || 'no answer') + ')');
      }, function () { setMsg(msg, 'Sending ' + done + ' of ' + ready.length + '...'); }).then(function () {
        setMsg(msg, 'Imported ' + okN + ' of ' + ready.length + '.' + (dup ? ' ' + dup + ' already there.' : '') + (kept ? ' ' + kept + ' kept on this device and sent again by itself.' : '') + (fails.length ? ' Not saved: ' + fails.slice(0, 20).join('; ') + (fails.length > 20 ? '; and ' + (fails.length - 20) + ' more' : '') + '.' : ''), fails.length || kept ? 'warn' : 'good');
        msg.setAttribute('data-timp-done', '');
      });
    }
  }
  /** Send rows SEND_BATCH at a time as one list save (one at a time when this page's save code has no list save).
      each(row, answer) is told every answer in order; step() before each batch. Resolves when all have answers. */
  function sendInBatches(save, table, rows, toItem, each, step) {
    var i = 0;
    function next() {
      if (i >= rows.length) return Promise.resolve();
      var part = rows.slice(i, i + SEND_BATCH); i += part.length;
      if (step) step();
      var items = part.map(toItem);
      var p = typeof save.submitMany === 'function' ? save.submitMany(table, items)
        : items.reduce(function (q, it) { return q.then(function (a) { return save.submit(table, it.fields, { requestId: it.requestId }).then(function (r) { return a.concat([r]); }); }); }, Promise.resolve([]));
      return p.then(function (answers) { part.forEach(function (x, k) { each(x, answers[k]); }); return next(); });
    }
    return next();
  }


  /* ------------------------------------------------------------------ year report (the inspector's annualised record) */
  /* Report choices: one per room; a room with two or more thermometers also gets one per thermometer, by name
     ("H5/6 · H5"), value "areaId|thermometerId". The room choice keeps every reading in the room. */
  function reportChoices(areas, thermos) {
    var out = [];
    areas.forEach(function (a) {
      var mine = (thermos || []).filter(function (t) { return t.area_id === a.id; })
        .sort(function (x, y) { return String(x.name || '').localeCompare(String(y.name || ''), 'en', { numeric: true }); });
      if (mine.length < 2) { out.push({ value: a.id, text: a.label }); return; }
      out.push({ value: a.id, text: a.label + ' (all)' });
      mine.forEach(function (t) { out.push({ value: a.id + '|' + t.id, text: a.label + ' · ' + (t.name || t.id) }); });
    });
    return out;
  }
  function report(host, c, areas, bands, thermos, links) {
    host.textContent = '';
    host.appendChild(h('h2', { text: 'Report' }));
    var room = h('select', { class: 'inp', 'aria-label': 'Room' }, [h('option', { value: '', text: 'Choose the room' })].concat(reportChoices(areas, thermos).map(function (o) { return h('option', { value: o.value, text: o.text }); })));
    var y = Number(londonParts().date.slice(0, 4)), year = h('select', { class: 'inp', 'aria-label': 'Year' }, [y, y - 1, y - 2].map(function (v) { return h('option', { value: String(v), text: String(v) }); }));
    var msg = say(''), out = h('div', { class: 'tg-report' });
    host.appendChild(room); host.appendChild(year);
    host.appendChild(h('button', { class: 'btn', type: 'button', text: 'Open report', onclick: run }));
    host.appendChild(msg); host.appendChild(out);

    function run() {
      out.textContent = '';
      if (!room.value) { setMsg(msg, 'Choose the room.', 'bad'); return; }
      setMsg(msg, 'Loading...');
      // One room, one year per read (the save script's filter), so a year of readings stays under the read limit.
      // An older script that refuses the filter gets the plain read; yearRows still picks the room and year.
      var pick = room.value.split('|'), areaId = pick[0], thermoId = pick[1] || '';
      var f = { area_id: areaId, from: year.value + '-01-01', to: (parseInt(year.value, 10) + 1) + '-12-31' };   // to: an earlier reading is saved (taken_at) after its day; yearRows keeps the year by period_start
      function readYear(key) {
        return c.save.read(key, f).then(function (r) { return r.ok || r.code !== 'BAD_FILTER' ? r : c.save.read(key); })
          .then(function (r) { return r.ok ? r : { ok: false, rows: [], code: r.code, message: r.message }; });
      }
      // A new room's year includes the old rooms linked into it (BLD-area_link): read each, keep the copies for this room.
      var L = window.BLDAreaLink, from = L && links && links.length ? L.sourcesOf(links, areaId) : [];
      function readArea(id) { var g = {}; Object.keys(f).forEach(function (k) { g[k] = f[k]; }); g.area_id = id;
        return c.save.read('area_reading', g).then(function (r) { return r.ok || r.code !== 'BAD_FILTER' ? r : c.save.read('area_reading'); })
          .then(function (r) { return r.ok ? r : { ok: false, rows: [], code: r.code, message: r.message }; }); }
      Promise.all([readYear('area_reading'), readYear('guest_reading'), readYear('sensor_reading')].concat(from.map(readArea))).then(function (v) {
        if (from.length) {
          var own = v[0].ok ? v[0].rows : [];
          var old = []; v.slice(3).forEach(function (x) { if (x.ok) old = old.concat(x.rows.filter(function (r) { return from.indexOf(r.area_id) >= 0; })); });
          v[0] = { ok: v[0].ok, truncated: v[0].truncated || v.slice(3).some(function (x) { return x.truncated; }), message: v[0].message,
            rows: own.concat(linked(old, links).filter(function (r) { return r.linked_from && r.area_id === areaId; })) };
        }
        if (!v[0].ok) { setMsg(msg, 'Readings cannot be read with this code: ' + (v[0].message || ''), 'bad'); return; }
        setMsg(msg, (v[0].truncated ? 'Only the first ' + v[0].rows.length + ' readings came back: the list is longer than one read allows. ' : '') + (v[1].ok ? '' : 'Guest readings not shown. ') + (v[2].ok ? '' : 'Sensor back-up not shown.'), v[0].truncated ? 'warn' : '');
        draw(yearRows(thermoId ? v[0].rows.filter(function (r) { return String(r.thermometer_id || '') === thermoId; }) : v[0].rows,
          thermoId ? [] : (v[1].ok ? v[1].rows : []), thermoId ? [] : (v[2].ok ? v[2].rows : []), areaId, year.value, function (id) { var a = (areas || []).filter(function (x) { return x.id === id; })[0]; return a ? a.code || a.label : id; }), areaId);
      });
    }
    function draw(rows, areaId) {
      var a = { label: room.options[room.selectedIndex].text };
      // the header describes the rows in force at the year's end (or today); each reading is judged by its own day's rows
      var endDay = String(year.value) + '-12-31', today = londonParts().date;
      if (endDay > today) endDay = today;
      var lim = limitFor(areaId, bands, [], endDay);
      // a room-only row (no age) is the fixed limit; otherwise the limit is set by the youngest dog on the day, so
      // the report marks a breach where the save script judged one on the day (in_range N), staff recorded one (a
      // "what was done" note, on older rows), or the reading broke the widest band in the rows.
      function widest(day) {
        var w = bandsOn(bands, day).filter(function (b) { return (!b.area_id || b.area_id === areaId) && num(b.min_temp) !== null; });
        return { lo: w.length ? Math.min.apply(null, w.map(function (b) { return num(b.min_temp); })) : null,
          hi: w.length ? Math.max.apply(null, w.map(function (b) { return num(b.max_temp); })) : null };
      }
      var wEnd = widest(endDay), lo = wEnd.lo, hi = wEnd.hi;
      out.appendChild(h('h3', { text: a.label + ' · ' + year.value }));
      out.appendChild(h('p', { class: 'sub', text: (lim.min != null && !(bands || []).some(function (b) { return num(b.age_from_days) !== null; }) ? 'Limit ' + lim.min.toFixed(1) + ' to ' + lim.max.toFixed(1) + ' \u00b0C. ' : (lo !== null ? 'Limits by age, ' + lo.toFixed(1) + ' to ' + hi.toFixed(1) + ' \u00b0C across the rows. ' : 'No limit rows. ')) + rows.length + ' rows.' }));
      if (!rows.length) { out.appendChild(say('No readings for this room in ' + year.value + '.')); return; }
      rows.forEach(function (r) { var w = widest(r.date); rowBreach(r, w.lo, w.hi); });
      // by month
      var months = {};
      rows.forEach(function (r) {
        var m = r.date.slice(0, 7), x = months[m] || (months[m] = { n: 0, lo: null, hi: null, br: 0 });
        if (r.kind !== 'staff' || (r.min === null && r.max === null)) return;
        x.n++;
        if (r.min !== null && (x.lo === null || r.min < x.lo)) x.lo = r.min;
        if (r.max !== null && (x.hi === null || r.max > x.hi)) x.hi = r.max;
        if (r.breach) x.br++;
      });
      var mb = h('tbody');
      Object.keys(months).sort().forEach(function (m) {
        var x = months[m];
        mb.appendChild(h('tr', {}, [h('td', { text: monthWords(m) }), h('td', { text: String(x.n) }), h('td', { text: x.lo === null ? '' : x.lo.toFixed(1) }), h('td', { text: x.hi === null ? '' : x.hi.toFixed(1) }), h('td', { text: String(x.br) })]));
      });
      out.appendChild(h('table', { class: 'tg-tab' }, [h('thead', {}, [h('tr', {}, ['Month', 'Readings', 'Lowest', 'Highest', 'Outside limit'].map(function (t) { return h('th', { text: t }); }))]), mb]));
      // every reading
      var tb = h('tbody');
      rows.forEach(function (r) {
        tb.appendChild(h('tr', { class: r.breach || r.flag ? 'tg-br' : '' }, [
          h('td', { text: dayWords(r.date) }), h('td', { text: r.slot }), h('td', { text: r.min === null ? '' : r.min.toFixed(1) }), h('td', { text: r.max === null ? '' : r.max.toFixed(1) }),
          h('td', { text: r.spot }), h('td', { text: hn(r.note) })   // neither how nor who/when is shown
        ]));
      });
      out.appendChild(h('h3', { text: 'Every reading' }));
      out.appendChild(h('table', { class: 'tg-tab' }, [h('thead', {}, [h('tr', {}, ['Date', 'Round', 'Min', 'Max', 'Spot', 'What was done'].map(function (t) { return h('th', { text: t }); }))]), tb]));
      out.appendChild(h('button', { class: 'btn quiet', type: 'button', text: 'Print', onclick: function () { window.print(); } }));
    }
    function rowBreach(r, lo, hi) {
      var swapped = r.min !== null && r.max !== null && r.min > r.max;
      var hadNote = !!r.note;
      if (swapped) { r.flag = true; r.note = [r.note, 'max lower than min'].filter(Boolean).join(' · '); }
      if (r.kind !== 'staff') return;
      var outside = (lo !== null && r.min !== null && r.min < lo) || (hi !== null && r.max !== null && r.max > hi);
      // Room empty: an outside reading is flagged with the caveat, never counted as outside the limit.
      if (r.empty) { r.flag = !!(r.flag || outside); r.breach = false; return; }
      r.breach = hadNote || outside || !!r.judged;
    }
  }
  /* A correction replaces the reading it corrects: the original is not shown, and a correction with no
     period_start of its own takes its original's slot. Rows are never changed; this only picks which one to show. */
  function inForce(rows) {
    var byId = {}, replaced = {};
    (rows || []).forEach(function (r) { if (r.id) byId[r.id] = r; if (r.corrects_id) replaced[r.corrects_id] = 1; });
    return (rows || []).filter(function (r) { return !replaced[r.id]; }).map(function (r) {
      if (!r.corrects_id || r.period_start) return r;
      var o = byId[r.corrects_id], n = 0;
      while (o && !o.period_start && o.corrects_id && n++ < 20) o = byId[o.corrects_id];
      if (!o || !(o.period_start || o.taken_at)) return r;
      var c = {}, k; for (k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k];
      c.period_start = o.period_start || o.taken_at;
      return c;
    });
  }
  /** Rows of one room and year from the three lists, oldest first. Guest and sensor rows are labelled, never merged. */
  function yearRows(staff, guest, sensor, areaId, year, codeOf) {
    codeOf = codeOf || function (id) { return id; };
    var out = [];
    function slotOf(iso) { var hr = parseInt(String(iso).slice(11, 13), 10); return isNaN(hr) ? '' : (hr < 12 ? 'AM' : 'PM'); }
    inForce(staff).forEach(function (r) {
      var at = String(r.period_start || r.taken_at || '');
      if (r.area_id !== areaId || at.slice(0, 4) !== year) return;
      // the owner, 11 Nov 2026: how a reading was taken (read_method, camera_value_changed) is saved only, never shown.
      var empty = String(r.room_empty || '').toLowerCase() === 'yes';
      // judged: the save script's own verdict on the day's limit (in_range / mitigation_required, Specs.gs tempJudgeRow_),
      // so a puppy bed spot or an age row breach counts without a note (notes are optional, the owner 17 Dec 2026)
      out.push({ kind: 'staff', kindLabel: 'Staff', date: at.slice(0, 10), slot: slotOf(at), sort: at, min: num(r.min_c), max: num(r.max_c), spot: r.spot_c || '', empty: empty,
        judged: r.in_range === 'N' || r.mitigation_required === 'Y',
        note: [empty ? 'Room empty' : '', r.linked_from ? 'From ' + codeOf(r.linked_from) : '', r.mitigation_note || ''].filter(Boolean).join(' · ') });
    });
    guest.forEach(function (r) {
      var at = String(r.period_start || r.taken_at || '');
      if (r.area_id !== areaId || at.slice(0, 4) !== year) return;
      out.push({ kind: 'guest', kindLabel: 'Guest', date: at.slice(0, 10), slot: slotOf(at), sort: at, min: num(r.min_c), max: num(r.max_c), spot: r.spot_c || '', note: r.mitigation_note || r.note || '' });
    });
    sensor.forEach(function (r) {
      var at = String(r.day || '');
      if (r.area_id !== areaId || at.slice(0, 4) !== year) return;
      out.push({ kind: 'sensor', kindLabel: 'Sensor back-up', date: at, slot: 'Day', sort: at + 'T23', min: num(r.min_c), max: num(r.max_c), spot: '', note: '' });
    });
    out.sort(function (a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0; });
    return out;
  }

  /* ------------------------------------------------------------------ styles (this module's own) */
  function css() {
    if (document.getElementById('tg-css')) return;
    var s = document.createElement('style'); s.id = 'tg-css';
    s.textContent = '.tg-row{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}' +
      '.tg-cam{position:relative;width:100%;aspect-ratio:3/4;max-height:60vh;background:var(--ljr-ink);border-radius:18px;overflow:hidden;margin:8px 0}' +
      '.tg-cam video{width:100%;height:100%;object-fit:cover;display:block}' +
      '.tg-guide{position:absolute;left:6%;right:6%;top:50%;transform:translateY(-50%);aspect-ratio:2.2/1;border:3px solid var(--accent);border-radius:10px;box-shadow:0 0 0 999px color-mix(in srgb,var(--ljr-ink) 35%,transparent)}' +
      '.tg-guide span{position:absolute;right:4px;font:700 11px var(--body);color:var(--ljr-paper);background:var(--accent);padding:0 4px;border-radius:4px}.tg-max{top:2px}.tg-min{bottom:2px}' +
      '.tg-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tg-f{display:grid;font-size:13px;font-weight:700;color:var(--mut)}.tg-f[hidden]{display:none}' +
      '.tg-pair .inp{font-size:24px;text-align:center}.tg-pair .inp.swap{outline:2px solid var(--ljr-3);background:var(--ljr-3-tint,var(--soft))}.tg-spot{margin:4px 0 8px;color:var(--mut)}' +
      '.tg-empty{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:700;margin:8px 0}.tg-empty input{width:24px;height:24px}' +
      '.tg-clr{border-left:3px solid var(--good);margin:12px 0}.tg-done{border-left-color:var(--good)}.tg-out{border-left-color:var(--ljr-3)}.tg-warn{color:var(--ljr-3-text);font-weight:700}' +
      '.tg-tab{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0 14px}.tg-tab th,.tg-tab td{border-bottom:1px solid var(--line);padding:5px 4px;text-align:left}' +
      '.tg-br td{color:var(--ljr-3-text);font-weight:600}' +
      '@media print{.tabs,.back,.btn,select,.msg{display:none!important}.tg-tab{font-size:11px}}';
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------------ staff page: register */
  function openStaff(host, c) {
    css();
    var h0 = c.h || h, stop = null;
    host.textContent = 'Loading...';
    /* the round and Earlier need only recent readings. Asking for the last 31 days lets the save script read
       just its newest rows instead of all ~31,000 (minutes on "Loading..."). Older days: the save still refuses a repeat. */
    function recentReadings() {
      var d = new Date(Date.parse(c.today() + 'T12:00:00Z') - 31 * 86400000).toISOString().slice(0, 10);
      return c.save.read('area_reading', { from: d }).then(function (r) { return r.ok || r.code !== 'BAD_FILTER' ? r : c.save.read('area_reading'); })
        .then(function (r) { return r.ok ? r : { ok: false, rows: [], code: r.code, message: r.message }; });
    }
    c.addTable('sensor_reading', { label: 'Sensor back-up', file: 'BLD-sensor_reading.csv', fields: {
      area_id: { type: 'ref', lookup: 'area', required: true, label: 'Room' }, day: { type: 'date', required: true, label: 'Day' },
      min_c: { type: 'temp', required: true, label: 'Lowest C' }, max_c: { type: 'temp', required: true, label: 'Highest C' },
      device_label: { type: 'text', label: 'Sensor' }
    } });
    // (Temps took 45-110 s on every open): the slow lists are read once a session and shared (the save
    // library keeps them in this page's memory); readings are read fresh, only from yesterday on (taken_at), which is
    // all the round needs. Earlier reads further back when a past day is picked. An older script that refuses the
    // filter gets the plain read. The whole wait gives up after 45 s with Try again.
    var recentFrom = dayBefore(slotNow().date);
    function readSince(from) {
      var f = { from: from, to: dayAfter(slotNow().date) };
      return c.readOptional('area_reading', f).then(function (r) { return r.ok || r.code !== 'BAD_FILTER' ? r : c.readOptional('area_reading'); });
    }
    var LISTS = ['area', 'subject', 'occupancy', 'subject_status', 'requirement', 'temperature_band', 'thermometer', 'area_link', 'breeding_rule'];
    (c.limit || function (p) { return p; })(Promise.all([c.data(), c.readOptional('temperature_band'), readSince(recentFrom), c.readOptional('thermometer'), c.readOptional('area_link'), c.readOptional('breeding_rule')]), host, function () { openStaff(host, c); }).then(function (v) {
      var d = v[0];
      var EP = window.BLDEvidencePhoto; if (EP && EP.useRows) EP.useRows((v[5] && v[5].rows) || [], c.today);   // proof spots follow file.types / file.max_bytes
      if (!d.ok) { host.textContent = ''; host.appendChild(say(d.message, 'bad')); return; }
      var dob = {}; (d.raw.subject || []).forEach(function (s) { dob[s.id] = s.dob || ''; });
      var dogs = (d.dogs || []).map(function (x) { return { id: x.id, areaId: x.areaId, away: x.away, dob: dob[x.id] || '' }; });
      // Every room row, retired ones too: a late reading for a day a room was in use still saves, and the year
      // report still opens for a retired room's past readings. Retired = room.in_use rows ended (BLD-requirement).
      var req = (d.raw && d.raw.requirement) || [];
      var areas = d.raw && d.raw.area && d.raw.area.length ? areaRows(d.raw.area, req, slotNow().date)
        : d.areas.map(function (a) { return { id: a.id, code: a.label, label: a.label, sort: a.sort }; });
      var bands = v[1].ok ? v[1].rows : [];
      var rules = v[5] && v[5].ok ? v[5].rows : [];   // owner rule rows staff may read (job.*): job.temps_keep_photo
      var links = v[4] && v[4].ok ? v[4].rows : [];   // BLD-area_link: an old room's readings also count for the room it became
      var round = roundAreas(areas, v[3].ok ? v[3].rows : [], slotNow().date, req);
      var slot = slotNow(), done = doneFor(v[2].ok ? v[2].rows : [], round, slot.periodStart);
      // Who may open Report or Import is an owner setting (permission keys temps.year_report,
      // temps.sensor_import), read through can(). Until BLD-permission is served, can() allows owner codes only.
      var mayReport = can(c, 'temps.year_report'), mayImport = can(c, 'temps.sensor_import'), mayReadings = can(c, 'temps.reading_import');
      function tools() {
        return h0('div', { class: 'tg-row', style: 'margin-top:16px' }, [
          h0('button', { class: 'btn quiet', type: 'button', onclick: function () { if (stop) stop(); stop = null; back();
            backfill(sub, { save: c.save, areas: areas, req: req, thermos: v[3].ok ? v[3].rows : [], bands: bands, dogs: dogs, readings: linked(v[2].ok ? v[2].rows : [], links), rules: rules, setStop: function (f) { stop = f; },
              loadedFrom: v[2].ok ? recentFrom : '', readFrom: function (from) { return readSince(from).then(function (r) { return r.ok ? linked(r.rows, links) : null; }); } }); } }, [h0('span', { class: 'ic', html: ICON.plus }), 'Earlier']),
          mayReport ? h0('button', { class: 'btn quiet', type: 'button', onclick: function () { if (stop) stop(); stop = null; back(); report(sub, c, areas, bands, v[3].ok ? v[3].rows : [], links); } }, [h0('span', { class: 'ic', html: ICON.page }), 'Report']) : null,
          mayImport ? h0('button', { class: 'btn quiet', type: 'button', onclick: function () { if (stop) stop(); stop = null; back(); importer(sub, c, areas.filter(function (a) { return roomInUse(a, slotNow().date, req); })); } }, [h0('span', { class: 'ic', html: ICON.upload }), 'Import']) : null,
          mayReadings ? h0('button', { class: 'btn quiet', type: 'button', onclick: function () { if (stop) stop(); stop = null; back(); readingsImport(sub, c, areas, v[3].ok ? v[3].rows : [], (v[2].ok ? v[2].rows : []).slice(), function (from, to) { return c.readOptional('area_reading', { from: from, to: to }); }); } }, [h0('span', { class: 'ic', html: ICON.upload }), 'Import readings']) : null
        ].filter(Boolean));
      }
      /* the rooms, dogs and limits are kept for the session: say when they were read, with Refresh (readings are always fresh) */
      function asOf() {
        var at = c.listsAt ? c.listsAt(LISTS) : 0;
        if (!at) return null;
        var t = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Europe/London' });
        return h0('p', { class: 'mut', 'data-lists-asof': '1', 'data-meta': '', style: 'margin:12px 0 0' }, ['Rooms and ' + capWord(c.save, 'dogs').toLowerCase() + ' as of ' + t + ' ',
          h0('button', { class: 'btn quiet', type: 'button', 'data-lists-refresh': '1', text: 'Refresh', onclick: function () { if (stop) stop(); stop = null; host.textContent = 'Loading...'; c.refresh().then(function () { openStaff(host, c); }); } })]);
      }
      var sub = h('div');
      function back() { host.textContent = ''; host.appendChild(h('button', { class: 'back', type: 'button', text: '← Rooms', onclick: start })); host.appendChild(sub); }
      function start() {
        host.textContent = ''; sub = h('div'); host.appendChild(sub);
        if (!v[1].ok) sub.appendChild(say('Room limits are not loaded, so no limit is checked: ' + (v[1].message || ''), 'warn'));
        var inner = h('div'); sub.appendChild(inner);
        stop = rooms(inner, { save: c.save, areas: round, dogs: dogs, bands: bands, done: done, tools: tools, autoOpen: true, rules: rules });
        var ao = asOf(); if (ao) sub.appendChild(ao);   /* a side note: after the rooms */
      }
      start();
    });
    return function () { if (stop) stop(); };
  }

  window.BLDTemperature = { rooms: function (host, o) { css(); return rooms(host, o); }, entry: entry, parseGovee: parseGovee, limitFor: limitFor, bandInForce: bandInForce, yearRows: yearRows, roundAreas: roundAreas, areaRows: areaRows, backfill: function (host, o) { css(); return backfill(host, o); }, slotFor: slotFor, slotNow: slotNow, londonIso: londonIso };
  if (window.StaffPage) {
    window.StaffPage.register({ id: 'temperature', title: 'Temps', icon: window.StaffPage.ctx.icons.temp, order: 20, open: openStaff });
  }
}());
