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
  function list(kind, items) {
    var e = G.esc;
    items = items || (kind === 'photo' ? G.pqLive() : G.hubAsideList());
    if (kind === 'photo') return (items || []).map(function (j) {
      // a photo for anything but a Round reading (a dose, a prescription …) is named by what it is for, never as a morning reading
      var round = (j.fromTable || 'area_reading') === 'area_reading' && j.area;
      var p = e(round ? place(j.area, j.th, j.slot === 'pm' ? 'evening' : 'morning', j.date)
        : [String((j.file && j.file.source) || G.tableWord(j.fromTable) + ' photo'), j.date ? G.dmyShort(j.date) : ''].filter(Boolean).join(', '));
      return '<li>' + (j.fromId || !round ? p
        : '<a class="cb" href="#/round" data-round-focus="' + e(j.area) + '" data-round-what="temp" data-round-day="' + e(j.date) + '" data-round-slot="' + e(j.slot) + '" data-round-th="' + e(j.th || '') + '">' + p + '</a>') + '</li>';
    }).join('');
    var refused = (items || []).some(function (x) { return x.asideFrom === 'refused'; });
    return (items || []).map(function (x) { return '<li>' + e(name(x.body || x)) + '</li>'; }).join('')
      + '<li class="mut" data-ob-undo-says>Undo puts these back. Not sent ones go to send: any over 5 hours old wait for Send. For temperatures and daily checks, Send checks the records first, so those are not saved twice.'
      + (refused ? ' Not saved ones go back to Not saved.' : '') + '</li>';
  }
  return { pick: pick, merge: merge, list: list, name: name };
}));
