/*!
 * BLDOutboxAgain - "Send again" on a Not saved row (14 Dec 2026), loaded the first time it is selected.
 *   BLDOutboxAgain.pick(refused, ids) -> {send: [bodies for the outbox], keep: [the refused list without them]}
 * Only an entry refused for its date alone (over a week back) is sent again, as meant (confirm_unusual = yes). The same
 * round day in another row goes too. One round day is one row: same-day entries go as one send with every dog, the
 * newest mark winning, and the newest request id. No names in here.
 *   BLDOutboxAgain.list(kind, items) -> <li> lines for the outbox bar's folds (17 Dec 2026, the owner rule of 14 Dec: a
 *   count names its items). kind 'aside': each kept-aside entry by place, thermometer, half day and day, then what Undo
 *   does. kind 'photo': each waiting photo's place, a link to The round on that day, room and half day.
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
  /* a photo for anything but a Round reading (a dose, a prescription …) is named by what it is for, never as a morning reading */
  function photoName(j) {
    return (j.fromTable || 'area_reading') === 'area_reading' && j.area ? place(j.area, j.th, j.slot === 'pm' ? 'evening' : 'morning', j.date)
      : [String((j.file && j.file.source) || G.tableWord(j.fromTable) + ' photo'), j.date ? G.dmyShort(j.date) : ''].filter(Boolean).join(', ');
  }
  function list(kind, items) {
    var e = G.esc;
    var ph = (G.PQ || []).filter(function (j) { return j.aside; });
    items = items || (kind === 'photo' ? (G.PQ || []).filter(function (j) { return !j.hold; }) : G.hubAsideList());
    if (kind === 'photo') return (items || []).map(function (j) {
      var round = (j.fromTable || 'area_reading') === 'area_reading' && j.area, p = e(photoName(j));
      if (j.aside) return '<li data-pq-aside>' + p + ': removed, kept on this device, not sent <button type="button" class="btn quiet" data-pq-undo="' + e(j.id) + '">Undo</button></li>';
      return '<li>' + (j.fromId || !round ? p
        : '<a class="cb" href="#/round" data-round-focus="' + e(j.area) + '" data-round-what="temp" data-round-day="' + e(j.date) + '" data-round-slot="' + e(j.slot) + '" data-round-th="' + e(j.th || '') + '">' + p + '</a>')
          + ' <button type="button" class="btn quiet" data-pq-rm="' + e(j.id) + '">Remove</button></li>';   /* every waiting photo (17 Dec) */
    }).join('');
    var refused = (items || []).some(function (x) { return x.asideFrom === 'refused'; });
    return (items || []).map(function (x) { return '<li>' + e(name(x.body || x)) + '</li>'; }).join('')
      + list('photo', ph)
      + '<li class="mut" data-ob-undo-says>Undo puts these back. Not sent ones go to send: any over 5 hours old wait for Send. For temperatures and daily checks, Send checks the records first, so those are not saved twice.'
      + (refused ? ' Not saved ones go back to Not saved.' : '') + '</li>';
  }
  /* Remove / Undo a waiting Round photo (the owner 17 Dec 2026: an H6 picture was waiting under H5 pm). Removed means kept
     aside on this device (hold + aside): never sent, never deleted; Undo puts it back to wait and send as before. */
  function photo(ev) {
    var b = ev && ev.target && ev.target.closest ? ev.target.closest('[data-pq-rm],[data-pq-undo]') : null; if (!b) return;
    var rm = b.getAttribute('data-pq-rm'), id = rm || b.getAttribute('data-pq-undo');
    var j = (G.PQ || []).filter(function (x) { return x.id === id; })[0]; if (!j) return;
    if (rm && j.sending) { G.alert('This photo is being sent now, so it can\u2019t be removed. Wait for it to finish.'); return; }
    if (rm && !G.confirm('Remove this photo from ' + photoName(j) + '? It will not be sent. It stays on this device; Undo puts it back.')) return;
    j.hold = j.aside = !!rm; j.asideAt = rm ? new Date().toISOString() : '';   // asideAt: a removal after Close shows the line again
    G.pqPut(j).then(function () { G.pqRedraw(j); if (!rm) G.pqRun(); });
  }
  /* The removed row's buttons. Undo: every removed save and photo goes back. Clear (the owner 17 Dec 2026: "still no clear";
     all live data is test data): what is removed leaves this device; "Cleared N" offers Undo for 10 s, then it is gone.
     The photos' stored copies, and the saves (marked clearedAt meanwhile), go only when the 10 s end, so closing the page
     sooner loses nothing: they come back as removed. */
  var CLR_MS = 10000;
  function aside(t) {
    var PQ = G.PQ || [];
    if (t.hasAttribute('data-outbox-undo')) {   // the saves are back already (the page's hubUndoAside); now the photos
      PQ.forEach(function (j) { if (j.aside) { j.hold = j.aside = false; G.pqPut(j); } });
      G.pqRun(); G.hubBoxDraw(); return;
    }
    if (t.hasAttribute('data-outbox-aside-clear')) {
      if (G.HUB_CLR) end();
      var a = G.hubAsideList(), ph = PQ.filter(function (j) { return j.aside; });
      for (var i = PQ.length - 1; i >= 0; i--) if (PQ[i].aside) PQ.splice(i, 1);
      G.HUB_CLR = { aside: a, photos: ph, n: a.length + ph.length, t: setTimeout(end, CLR_MS) };
      G.HUB_EXTRA = cleared;
      mark(a, new Date().toISOString());
      return;
    }
    var c = G.HUB_CLR; if (!c) return;   // Undo on "Cleared N"
    clearTimeout(c.t); G.HUB_CLR = null;
    c.photos.forEach(function (j) { PQ.push(j); });
    mark(c.aside, '');
  }
  /* clearedAt on the kept-aside saves in a (at: a time) or off them (''); hubAsideList hides them while Cleared N shows */
  function mark(a, at) {
    G.hubPut(G.HUB_ASIDE, G.hubList(G.HUB_ASIDE).map(function (x) {
      if (!a.some(function (y) { return y.id === x.id && y.asideAt === x.asideAt; })) return x;
      var y = Object.assign({}, x); if (at) y.clearedAt = at; else delete y.clearedAt; return y;
    }));
  }
  /** The "Cleared N" row the page draws while Undo is offered (the page calls HUB_EXTRA; the words live here, lazily). */
  function cleared() {
    var c = G.HUB_CLR; if (!c) return '';
    return '<div class="hob-row"><span data-outbox-cleared>Cleared ' + c.n + '.</span><button type="button" class="btn quiet" data-outbox-cleared-undo data-ob-lazy>Undo</button></div>';
  }
  function end() {
    var c = G.HUB_CLR; if (!c) return;
    clearTimeout(c.t); G.HUB_CLR = null;
    c.photos.forEach(function (j) { j.gone = true; G.pqDel(j.id); });   // gone: a send still finishing never stores it again
    G.hubPut(G.HUB_ASIDE, G.hubList(G.HUB_ASIDE).filter(function (x) { return !x.clearedAt; }));
    G.hubBoxDraw();
  }
  return { pick: pick, merge: merge, list: list, name: name, photo: photo, aside: aside, CLR_MS: CLR_MS };
}));
