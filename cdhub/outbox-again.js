/*!
 * BLDOutboxAgain - "Send again" on a Not saved row (14 Dec 2026), loaded the first time it is selected.
 *   BLDOutboxAgain.pick(refused, ids) -> {send: [bodies for the outbox], keep: [the refused list without them]}
 *   BLDOutboxAgain.again(button, ids) -> the page's Send again, with the photos kept aside for those saves
 * Only an entry refused for its date alone (over a week back) is sent again, as meant (confirm_unusual = yes). The same
 * round day in another row goes too. One round day is one row: same-day entries go as one send with every dog, the
 * newest mark winning, and the newest request id. No names in here.
 *   BLDOutboxAgain.list(kind, items) -> <li> lines for the outbox bar's folds (17 Dec 2026, the owner rule of 14 Dec: a
 *   count names its items). kind 'aside': each kept-aside entry by place, thermometer, half day and day, then what Undo
 *   does. Waiting photos have their own rows (outbox-photos.js, #1484).
 *   Reads the page's own helpers (hubRoomCode, hubWhatOf, dmyShort, esc) and its thermometer rows (T).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDOutboxAgain = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function dayKey(x) { var f = x.fields || {}; return f.check_type_id + '|' + String(f.happened_at || '').slice(0, 10); }
  function dateOnly(x) { return /^(confirm_unusual,)?happened_at$/.test(Object.keys(x.errors || {}).sort().join()); }
  function merge(xs) {
    var by = {}, out = [];
    xs.slice().sort(function (a, b) { return String(a.at) < String(b.at) ? -1 : 1; }).forEach(function (x) {
      var f = x.fields || {}, k = dayKey(x), m = by[k], ex = {};
      if (!m) { m = by[k] = { dogs: [], ex: {} }; out.push(m); }
      m.x = x;
      String(f.exceptions || '').split('|').forEach(function (e) { if (e) ex[e.split(':')[0]] = e; });
      String(f.dog_ids || '').split('|').forEach(function (d) {
        if (!d) return;
        if (m.dogs.indexOf(d) < 0) m.dogs.push(d);
        if (ex[d]) m.ex[d] = ex[d]; else delete m.ex[d];
      });
    });
    return out.map(function (m) {
      return { v: 1, table: m.x.table, action: m.x.action || 'add_session', request_id: m.x.id,
        fields: Object.assign({}, m.x.fields, { confirm_unusual: 'yes', dog_ids: m.dogs.join('|'),
          exceptions: m.dogs.filter(function (d) { return m.ex[d]; }).map(function (d) { return m.ex[d]; }).join('|') }) };
    });
  }
  function pick(refused, ids) {
    var rf = refused || [], keys = rf.filter(function (x) { return ids.indexOf(x.id) >= 0; }).map(dayKey);
    var go = rf.filter(function (x) { return keys.indexOf(dayKey(x)) >= 0 && dateOnly(x); });
    return { send: merge(go), keep: rf.filter(function (x) { return go.indexOf(x) < 0; }) };
  }
  var G = typeof self !== 'undefined' ? self : {};
  function half(ps) { var h = /T(\d\d)/.exec(String(ps || '')); return h ? (+h[1] < 12 ? 'morning' : 'evening') : ''; }
  function thName(id) { var t = ((G.T || {})['BLD-thermometer.csv'] || []).filter(function (r) { return r.id === id; })[0]; return t ? t.name || id : id; }
  function place(area, th, hf, day) { return [G.hubRoomCode(area) + (th ? ' \u00b7 ' + thName(th) : ''), hf, day ? G.dmyShort(day) : ''].filter(Boolean).join(', '); }
  /** One entry in words: a reading by its place, thermometer, half day and day; anything else by its kind and day. */
  function name(b) {
    var f = (b && b.fields) || {}, at = String(f.period_start || f.happened_at || '');
    // a correction says so (Bugbot on #1429: it read the same as the reading it corrects)
    var fix = b.action === 'correct' || f.corrects_id || b.corrects_id ? 'Correction: ' : '';
    if (b.table === 'area_reading' && f.area_id) return fix + place(f.area_id, f.thermometer_id, half(f.period_start), at.slice(0, 10));
    return G.hubWhatOf(b) + (at ? ', ' + G.dmyShort(at.slice(0, 10)) : '');
  }
  /* The fold lists what its count counts (Bugbot on #1429): only what Close has not hidden, and the kept-aside photos by
     name too. The Undo line says the records are checked first only for what Send really checks (a new temperature or
     daily check), never for a correction, which is sent as it is. */
  var WHY = { replaced: 'replaced by a newer photo', 'no row': 'not joined to a record', 'not sent': 'waiting for a record that was not saved' };
  function list(kind, items) {
    var e = G.esc, saves = items || G.hubAsideShown(), photos = items ? [] : G.hubAsideShown(1);
    var bodies = saves.map(function (x) { return x.body || x; });
    var refused = saves.some(function (x) { return x.asideFrom === 'refused'; });
    var checked = bodies.some(function (b) { return G.hubOldCheckable(b); });
    var fixes = bodies.some(function (b) { return (b.table === 'area_reading' || b.table === 'check_log') && !G.hubOldCheckable(b); });
    return bodies.map(function (b) { return '<li>' + e(name(b)) + '</li>'; }).join('')
      + photos.map(function (j) { return '<li>' + e('Photo: ' + place(j.area, j.th, j.slot === 'pm' ? 'evening' : j.slot === 'am' ? 'morning' : '', j.date) + (WHY[j.why] ? ' (' + WHY[j.why] + ')' : '')) + '</li>'; }).join('')
      + '<li class="mut" data-ob-undo-says>Undo puts these back. Not sent ones go to send: any over 5 hours old wait for Send.'
      + (checked ? ' New temperatures and daily checks are checked against the records first, so they are not saved twice.' : '')
      + (fixes ? ' A correction is sent as it is.' : '')
      + (refused ? ' Not saved ones go back to Not saved.' : '') + '</li>';
  }
  /* PHOTOS GO WITH THE SAVE (18 Dec 2026; the owner 17 Dec: nothing lost silently). photos(refused, picked, jobs) ->
     [[job, its new copy]]: each request id sent again is carried over to the id of its day's send (a same-day entry goes
     under the newest id), so the photo still joins the row it makes; a photo kept aside as not sent is no longer aside.
     Never a photo the person removed, nor one replaced. */
  function photos(refused, picked, jobs) {
    var to = {}, out = [];
    (refused || []).forEach(function (x) {
      var b = picked.keep.indexOf(x) < 0 && picked.send.filter(function (y) { return dayKey(y) === dayKey(x); })[0];
      if (b) to[x.id] = b.request_id;
    });
    var map = function (a) { var o = []; (a || []).forEach(function (r) { r = to[r] || r; if (o.indexOf(r) < 0) o.push(r); }); return o; };
    (jobs || []).forEach(function (j) {
      var hit = (j.lost || []).concat(j.rids || []).filter(function (r) { return to[r]; }), go = hit.length && j.aside && j.why === 'not sent';
      if (!hit.some(function (r) { return to[r] !== r; }) && !go) return;
      var c = JSON.parse(JSON.stringify(j));
      c.lost = map(j.lost); if (j.rids) c.rids = map(j.rids);
      if (go) { delete c.aside; delete c.why; }
      out.push([j, c]);
    });
    return out;
  }
  /* The page's Send again (uses its hub, pq and outbox helpers). The photos are stored first, then the saves, then the
     refusals leave the list: read again at that moment, so one that came in meanwhile stays. A photo or save that cannot
     be stored on this device leaves the refusal and the photos as they were, and the button says so. It reads the photos
     on this device first and waits for a photo run already going; photos it cannot read change nothing. A second press
     while it runs does nothing (Bugbot, PR 1507). */
  var busy = false, said = {}, seen = null;
  function btn(k) { return document.querySelector('#hub-outbox [data-outbox-again="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]'); }
  function show() { Object.keys(said).forEach(function (k) { var b = btn(k); if (b && b.textContent !== said[k]) b.textContent = said[k]; }); }
  function say(t, k, w) {   /* kept on the button each time the outbox is drawn again, until a Send again of it goes */
    said[k] = w; t.textContent = w; show();
    var box = document.getElementById('hub-outbox');
    if (!seen && box && window.MutationObserver) { seen = new MutationObserver(show); seen.observe(box, { childList: true, subtree: true }); }
  }
  function read() {   /* the photos on this device, merged by id as the page does when it opens; rejects if not read */
    if (!window.indexedDB) return Promise.resolve();
    return pqTx('readonly', function (st) { return st.getAll(); }).then(function (all) {
      if (!Array.isArray(all)) throw new Error('not read');
      var n = 0; all.forEach(function (j) { if (!PQ.some(function (x) { return x.id === j.id; })) { PQ.push(j); pqRedraw(j); n++; } });
      if (n && typeof evBack === 'function') evBack();   /* a held job photo goes back on its job, as on opening */
    });
  }
  function again(t, aid) {
    if (busy) return Promise.resolve();
    busy = true;
    var k = aid.join('|'), done = function () { busy = false; if (PQ.length) Promise.resolve(PQ_BUSY).then(pqRun); };   /* photos read here never sit idle */
    return read().then(function () { return Promise.resolve(PQ_BUSY); }).then(function () {
      var rf = hubList(HUB_REFUSED), r = pick(rf, aid), js = photos(rf, r, PQ);
      var back = function (w) { say(t, k, w); return Promise.all(js.map(function (p) { return pqPut(p[0]); })); };
      return Promise.all(js.map(function (p) { return pqPut(p[1]); })).then(function () {
        if (js.some(function (p) { return p[1].mem; })) return back('Photo not stored: try again');
        var ok = r.send.filter(hubKeep);
        if (ok.length < r.send.length) { ok.forEach(function (b) { hubDrop(b.request_id); }); return back('Not stored on this device: try again'); }
        delete said[k];
        var go = rf.filter(function (x) { return r.keep.indexOf(x) < 0; }).map(function (x) { return x.id; });
        js.forEach(function (p) {   /* a photo removed or replaced keeps its reason: only its ids move */
          var j = p[0]; if (!p[1].aside) { delete j.aside; delete j.why; } j.lost = p[1].lost; if (p[1].rids) j.rids = p[1].rids; pqRedraw(j);
        });
        hubPut(HUB_REFUSED, hubList(HUB_REFUSED).filter(function (x) { return go.indexOf(x.id) < 0; }));
        hubStop = false; hubFlush(); Promise.resolve(PQ_BUSY).then(pqRun);
      });
    }, function () { say(t, k, 'Photos not read: try again'); }).then(done, function (e) { done(); throw e; });
  }
  return { pick: pick, merge: merge, photos: photos, again: again, list: list, name: name };
}));
