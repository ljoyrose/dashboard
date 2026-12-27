/*!
 * The photo kept with a Round reading, beside its reading (the owner 17 Dec 2026: "ensure the display of it is easy and
 * logical"). Loaded on first use, from "✓ Photo saved" on the Round. Shows the photo with its room, slot, date and min–max.
 *   The picture: the one taken on this device this session if there is one, else the Drive copy (read with the hub's sign-in,
 *   cached), else "Open in Drive". Nothing is fetched until the photo is opened.
 *   Remove photo: ends the evidence link the day before it started, so it was never in force and no
 *   day shows it. Nothing is deleted. Undo for 10 s adds the link again; a DUPLICATE answer is a failure, never a success.
 *   Save copy to device: a web page cannot put a photo in the device's gallery by itself, so this is a button: the device's
 *   share sheet with the file (Save Image is there), or a download where sharing files is not offered. Nothing is automatic.
 */
(function () {
  'use strict';
  function e(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s); }
  function rows(n) { return (window.T && window.T['BLD-' + n + '.csv']) || []; }
  function today() { return window.todayISO ? window.todayISO() : new Date().toISOString().slice(0, 10); }
  /* the reading and every reading it corrects: a photo kept with the original stays with its correction */
  function chain(id) {
    var ids = [id], rs = rows('area_reading');
    for (var k = 0; k < 20; k++) {
      var r = rs.filter(function (x) { return x.id === ids[ids.length - 1]; })[0];
      if (!r || !r.corrects_id || ids.indexOf(r.corrects_id) >= 0) break;
      ids.push(r.corrects_id);
    }
    return ids;
  }
  function open(l, day) { return !l.to_date || String(l.to_date).slice(0, 10) > day; }
  /* the open evidence link for this reading (newest first), or null */
  function linkFor(id, day) {
    var ids = chain(id);
    return rows('links').filter(function (l) { return l.from_table === 'area_reading' && ids.indexOf(l.from_id) >= 0 && l.role === 'evidence' && open(l, day); })
      .sort(function (a, b) { return String(b.from_date || '').localeCompare(String(a.from_date || '')); })[0] || null;
  }
  function checked(rid, fid, day) {
    var l = rows('links').filter(function (x) { return x.from_table === 'area_reading' && chain(rid).indexOf(x.from_id) >= 0 && x.role === 'evidence_checked' && x.to_id === fid && open(x, day); })[0];
    return l ? 'Checked' + (l.set_by ? ' by ' + l.set_by : '') + (l.from_date ? ', ' + (window.dmy ? window.dmy(String(l.from_date).slice(0, 10)) : l.from_date) : '') : 'Not checked yet';
  }
  /* its own look, added on first use: nothing in the hub's first load */
  if (!document.getElementById('pe-css')) {
    var st = document.createElement('style'); st.id = 'pe-css';
    st.textContent = '.pe-ov{position:fixed;inset:0;z-index:60;background:color-mix(in srgb,var(--ink) 40%,transparent);display:flex;align-items:center;justify-content:center;padding:16px}'
      + '.pe-box{background:var(--card);color:var(--ink);border-radius:var(--radius);padding:16px;max-width:min(720px,100%);max-height:100%;overflow:auto}'
      + '.pe-pic img{display:block;max-width:100%;max-height:70vh;margin:8px auto;border-radius:6px}.pe-what{font-weight:600;margin:0}.pe-acts{display:flex;flex-wrap:wrap;gap:8px}';
    document.head.appendChild(st);
  }
  function close() { var o = document.getElementById('pe-ov'); if (o) o.remove(); }
  /* what changed, for the History page (this tab): until its own read agrees it shows "Photo removed" or "Photo moved" in
     place of the photo, never the old photo as current. what '' = the reading (and those it corrects) has the photo again. */
  function mark(rid, what, fid) {
    try {
      var m = JSON.parse(sessionStorage.getItem('pe.changed') || '{}'), f = rows('files').filter(function (x) { return x.id === fid; })[0] || {};
      if (what) m[rid] = { w: what, f: String(f.drive_file_id || ''), at: Date.now() }; else chain(rid).forEach(function (x) { delete m[x]; });
      sessionStorage.setItem('pe.changed', JSON.stringify(m));
    } catch (x) {}
  }
  /* opened from a link on the History page (#/round?photo=…&from=history): Close goes Back there, to the same place */
  var BACK = false;
  function shut() { close(); if (BACK) { BACK = false; history.back(); } }
  /* the newest reading that replaces this one: a link names the reading the photo was kept with */
  function current(id) { var rs = rows('area_reading'); for (var k = 0, n; k < 20 && (n = rs.filter(function (x) { return x.corrects_id === id; })[0]); k++) id = n.id; return id; }
  /* drawn at once while the hub loads, so a link from History never shows a blank page */
  function wait(back) {
    BACK = !!back; if (document.getElementById('pe-ov')) return;
    var o = document.createElement('div'); o.id = 'pe-ov'; o.className = 'pe-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Photo kept with the reading');
    o.innerHTML = '<div class="pe-box"><p class="mut" data-pe-wait>' + (navigator.onLine === false ? 'Offline: the photo can\u2019t load.' : 'Loading the photo\u2026') + '</p><p class="pe-acts"><button type="button" class="btn" data-pe-close>Close</button></p></div>';
    document.body.appendChild(o);
    o.addEventListener('click', function (ev) { if (ev.target === o || ev.target.closest('[data-pe-close]')) shut(); });
  }
  function say(o, t, cls) { var m = o.querySelector('[data-pe-msg]'); m.className = 'msg' + (cls ? ' ' + cls : ''); m.textContent = t; return m; }

  function show(id, date, area, slot, th, back) {
    close(); BACK = !!back;
    id = current(id);
    var at = String((rows('area_reading').filter(function (x) { return x.id === id; })[0] || {}).period_start || '');
    if (!slot) slot = { '00:00': 'am', '12:00': 'pm' }[at.slice(11, 16)] || '';
    var day = date || at.slice(0, 10) || today(), l = linkFor(id, day), fid = l ? l.to_id : '', f = rows('files').filter(function (x) { return x.id === fid; })[0] || {};
    var r = rows('area_reading').filter(function (x) { return x.id === id; })[0] || {};
    var room = ((window.CD && (CD.allAreas || CD.areas)) || []).filter(function (x) { return x.id === (area || r.area_id); })[0];
    var drive = String(f.drive_file_id || ''), view = drive ? 'https://drive.google.com/file/d/' + encodeURIComponent(drive) + '/view' : '';
    var what = [room ? room.cabin || room.code : '', slot === 'pm' ? 'PM' : slot === 'am' ? 'AM' : '', window.dmy ? window.dmy(day) : day,
      r.min_c !== undefined && r.min_c !== '' ? r.min_c + '–' + r.max_c + ' °C' : ''].filter(Boolean).join(' · ');
    var o = document.createElement('div');
    o.id = 'pe-ov'; o.className = 'pe-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Photo kept with the reading');
    o.innerHTML = '<div class="pe-box"><p class="pe-what" data-pe-what>' + e(what) + '</p>'
      + '<div class="pe-pic" data-pe-pic><span class="mut">Loading the photo…</span></div>'
      + '<p class="mut" data-pe-checked>' + e(l ? checked(id, fid, day) : '') + '</p>'
      + '<p class="pe-acts">' + (view ? '<a class="btn quiet" href="' + e(view) + '" target="_blank" rel="noopener">Open in Drive</a> ' : '')
      + '<button type="button" class="btn quiet" data-pe-copy>Save copy to device</button> '
      + (l && l.id ? '<button type="button" class="btn quiet" data-pe-remove>Remove photo</button> ' : '')
      + (l && l.id ? '<button type="button" class="btn quiet" data-pe-move>Move to…</button> ' : '')
      + '<button type="button" class="btn" data-pe-close>Close</button></p>'
      + '<p class="pe-acts" data-pe-moveto hidden></p>'
      + '<p class="msg" role="status" data-pe-msg></p></div>';
    document.body.appendChild(o);
    o.addEventListener('click', function (ev) { if (ev.target === o || ev.target.closest('[data-pe-close]')) shut(); });

    var pic = o.querySelector('[data-pe-pic]'), src = chain(id).map(function (x) { return (window.PQ_PIC || {})[x]; }).filter(Boolean)[0] || '';   // a corrected reading: the photo taken for the one it corrects
    function put(u) {
      if (!u) { pic.innerHTML = '<span class="mut">' + (navigator.onLine === false ? 'Offline: the photo can\u2019t load.' : 'Photo could not be shown.') + (view ? ' Open in Drive shows it.' : '') + '</span>'; return; }
      pic.innerHTML = '<img alt="Photo kept with the reading" data-pe-img>'; pic.firstChild.src = u;
    }
    if (src) put(src);
    else if (drive && window.photoFull) window.photoFull(drive).then(put, function () { put(''); });
    else put('');

    o.querySelector('[data-pe-copy]').addEventListener('click', function () {
      var img = o.querySelector('[data-pe-img]');
      if (!img) { say(o, 'No photo here to save. ' + (view ? 'Open in Drive, then save it from there.' : ''), 'warn'); return; }
      fetch(img.src).then(function (res) { return res.blob(); }).then(function (b) {
        var name = 'reading-' + (area || r.area_id || '') + '-' + (slot || '') + '-' + day + '.' + ((/\/(png|webp|gif|pdf|heic)$/.exec(b.type || '') || [0, 'jpg'])[1]), file = new File([b], name, { type: b.type || 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: what }).then(function () { say(o, 'Copy shared.', 'good'); }, function () {});
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
        say(o, 'Copy downloaded to this device.', 'good');
      }).catch(function () { say(o, 'The copy could not be made. ' + (view ? 'Open in Drive, then save it from there.' : ''), 'warn'); });
    });
    var rm = o.querySelector('[data-pe-remove]');
    if (rm) rm.addEventListener('click', function () {
      var end = window.dayMinus(String(l.from_date || day).slice(0, 10), 1), a = area || r.area_id;
      rm.disabled = true; say(o, 'Removing…');
      window.sinkSend({ action: 'link_end', fields: { id: l.id, to_date: end, reason: 'Photo removed from the reading' }, request_id: window.sinkRid() }).then(function (j) {
        if (!(j && j.ok)) { rm.disabled = false; say(o, 'Not removed: ' + ((j && j.message) || 'no answer. Try again.'), 'warn'); return; }
        l.to_date = end; mark(l.from_id, 'removed', l.to_id); redraw(a, slot, th, day);
        var m = say(o, 'Photo removed from the reading. ', 'good'), u = document.createElement('button');
        u.type = 'button'; u.className = 'btn quiet'; u.textContent = 'Undo'; m.appendChild(u);
        var gone = setTimeout(function () { u.remove(); }, 10000);
        u.addEventListener('click', function () {
          clearTimeout(gone); u.disabled = true;
          var lf = { from_table: 'area_reading', from_id: l.from_id, role: 'evidence', to_table: 'files', to_id: l.to_id, from_date: String(l.from_date || day).slice(0, 10) };
          window.sinkSend({ action: 'link_add', fields: lf, request_id: window.sinkRid() }).then(function (k) {
            if (!(k && k.ok)) { u.disabled = false; say(o, 'Not put back: ' + ((k && k.message) || 'no answer. Try again.'), 'warn').appendChild(u); return; }   // DUPLICATE included
            var nl = Object.assign({ id: (k.result && k.result.id) || '' }, lf); rows('links').push(nl); l = nl; mark(lf.from_id, '');
            rm.disabled = false; say(o, '\u2713 Photo put back.', 'good'); redraw(a, slot, th, day);
          });
        });
      });
    });
    /* Move to another reading (a photo on the wrong reading): same room, the same day's other slot or a
       day either side, readings that exist only. The new link is added first and the old one ended after, so the photo is never
       on no reading; if the second step fails it says so and offers to finish. Statuses come only from the save script. */
    var mv = o.querySelector('[data-pe-move]'), box = o.querySelector('[data-pe-moveto]');
    if (mv) mv.addEventListener('click', function () {
      var a = area || r.area_id, mine = chain(id), gone = {};
      rows('area_reading').forEach(function (x) { if (x.corrects_id) gone[x.corrects_id] = 1; });
      var near = [-1, 0, 1].map(function (k) { return window.dayMinus ? window.dayMinus(day, -k) : day; });
      var opts = rows('area_reading').filter(function (x) { var d = String(x.period_start || '').slice(0, 10);
        return x.id && x.area_id === a && !gone[x.id] && mine.indexOf(x.id) < 0 && near.indexOf(d) >= 0; })
        .sort(function (x, y) { return String(x.period_start).localeCompare(String(y.period_start)); });
      var ok = function (x) { return x.id && !gone[x.id] && mine.indexOf(x.id) < 0; }, rooms = (window.CD && (CD.allAreas || CD.areas)) || [];
      box.hidden = false;
      box.innerHTML = '<select data-pe-target aria-label="Move the photo to">' + opts.map(function (x) { return '<option value="' + e(x.id) + '">' + e(label(x)) + '</option>'; }).join('')
        + '<option value="">Another area or day…</option></select> <button type="button" class="btn" data-pe-movego>Move here</button>'
        + '<span data-pe-other hidden> <select data-pe-room aria-label="Area">' + rooms.map(function (x) { return '<option value="' + e(x.id) + '"' + (x.id === a ? ' selected' : '') + '>' + e(x.cabin || x.code) + '</option>'; }).join('')
        + '</select> <input type="date" data-pe-day aria-label="Day" value="' + e(day) + '"> <button type="button" class="btn quiet" data-pe-find>Show readings</button></span>';
      var sel = box.querySelector('[data-pe-target]'), other = box.querySelector('[data-pe-other]');
      if (!opts.length) sel.value = '';
      var pickOther = function () { other.hidden = sel.value !== ''; };
      sel.addEventListener('change', pickOther); pickOther();
      /* another area or day: that area's readings saved on that day, same rules */
      box.querySelector('[data-pe-find]').addEventListener('click', function () {
        var ra = box.querySelector('[data-pe-room]').value, d = box.querySelector('[data-pe-day]').value, rn = box.querySelector('[data-pe-room]').selectedOptions[0].textContent;
        var got = rows('area_reading').filter(function (x) { return ok(x) && x.area_id === ra && String(x.period_start || '').slice(0, 10) === d; });
        if (!got.length) { say(o, 'No reading for ' + rn + ' on ' + (window.dmy ? window.dmy(d) : d) + '. Nothing changed.', 'warn'); return; }
        opts = opts.concat(got.filter(function (x) { return opts.indexOf(x) < 0; }));
        got.forEach(function (x) { var op = document.createElement('option'); op.value = x.id; op.textContent = label(x); sel.insertBefore(op, sel.lastChild); });
        sel.value = got[0].id; pickOther(); say(o, '');
      });
      box.querySelector('[data-pe-movego]').addEventListener('click', function () {
        var to = box.querySelector('[data-pe-target]').value, tr = opts.filter(function (x) { return x.id === to; })[0];
        if (!tr) { say(o, 'Select a reading.', 'warn'); return; }
        box.hidden = true; mv.disabled = true; if (rm) rm.disabled = true;
        move(l, tr).then(function (res) {
          if (!res.ok) { mv.disabled = false; if (rm) rm.disabled = false; finish(res); return; }
          var old = l; l = res.link; redraw(a, slot, th, day);
          var m = say(o, 'Moved to ' + label(tr) + '. ', 'good'), u = document.createElement('button');
          u.type = 'button'; u.className = 'btn quiet'; u.textContent = 'Undo'; m.appendChild(u);
          var t = setTimeout(function () { u.remove(); }, 10000);
          u.addEventListener('click', function () {
            clearTimeout(t); u.disabled = true;
            move(l, r).then(function (back) { if (!back.ok) { u.disabled = false; finish(back, u); return; } l = back.link; redraw(a, slot, th, day); say(o, '\u2713 Back on ' + label(r) + '.', 'good'); });
          });
        });
      });
    });
    /* a refusal says why; a move left on both readings offers to end the old link only */
    function finish(res, keep) {
      if (!res.half) { var m0 = say(o, 'Not moved: ' + res.why, 'warn'); if (keep) m0.appendChild(keep); return; }
      var m = say(o, 'Not finished: photo on both readings. ', 'warn'), b = document.createElement('button');
      b.type = 'button'; b.className = 'btn quiet'; b.textContent = 'Finish'; m.appendChild(b);
      b.addEventListener('click', function () { b.disabled = true; endLink(res.old).then(function (j) { if (j && j.ok) { say(o, '\u2713 Moved.', 'good'); redraw(area || r.area_id, slot, th, day); } else { b.disabled = false; say(o, 'Not finished: ' + ((j && j.message) || 'no answer. Try again.'), 'warn').appendChild(b); } }); });
    }
  }
  /* "4.3 · AM · 19 Dec · 11.2–12.5 °C" for a reading row; any other time "Spot HH:MM" */
  function spotTime(at) { try { return new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(at)); } catch (e) { return at.slice(11, 16); } }   // "6:42 PM"
  function label(x) {
    var at = String(x.period_start || ''), room = ((window.CD && (CD.allAreas || CD.areas)) || []).filter(function (a) { return a.id === x.area_id; })[0];
    return [room ? room.cabin || room.code : '', { '00:00': 'AM', '12:00': 'PM' }[at.slice(11, 16)] || 'Spot ' + spotTime(at), window.dmy ? window.dmy(at.slice(0, 10)) : at.slice(0, 10),
      x.min_c !== undefined && x.min_c !== '' ? x.min_c + '–' + x.max_c + ' °C' : (x.room_empty ? 'Empty' : '')].filter(Boolean).join(' · ');
  }
  /* end a link so it was never in force: the day before it started */
  function endLink(l) { var end = window.dayMinus(String(l.from_date).slice(0, 10), 1);
    return window.sinkSend({ action: 'link_end', fields: { id: l.id, to_date: end, reason: 'Photo moved to another reading' }, request_id: window.sinkRid() })
      .then(function (j) { if (j && j.ok) { l.to_date = end; mark(l.from_id, 'moved', l.to_id); } return j; }); }
  /* MOVE: the one place the move is sent. Until the save script's link_move is live: add the new link, then end the old. */
  function move(l, to) {
    var lf = { from_table: 'area_reading', from_id: to.id, role: 'evidence', to_table: 'files', to_id: l.to_id, from_date: String(to.period_start || '').slice(0, 10) };
    return window.sinkSend({ action: 'link_add', fields: lf, request_id: window.sinkRid() }).then(function (k) {
      if (!(k && k.ok && k.result && k.result.status === 'saved')) return { ok: false, why: (k && k.message) || 'no answer. Try again.' };   // DUPLICATE included
      var nl = Object.assign({ id: k.result.id || '' }, lf); rows('links').push(nl); mark(to.id, '');
      return endLink(l).then(function (j) { return j && j.ok ? { ok: true, link: nl } : { ok: false, half: true, old: l, link: nl }; });
    });
  }
  function redraw(a, s, th, date) { try { window.roundPhotoCtlRedraw(a, s, th, date); } catch (x) {} }
  window.BLDPhotoEvidence = { open: show, wait: wait, close: close, linkFor: linkFor };
})();
