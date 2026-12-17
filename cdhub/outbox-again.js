/*!
 * BLDOutboxAgain - "Send again" on a Not saved row (14 Dec 2026), loaded the first time it is selected.
 *   BLDOutboxAgain.pick(refused, ids) -> {send: [bodies for the outbox], keep: [the refused list without them]}
 * Only an entry refused for its date alone (over a week back) is sent again, as meant (confirm_unusual = yes). The same
 * round day in another row goes too. One round day is one row: same-day entries go as one send with every dog, the
 * newest mark winning, and the newest request id. No names in here.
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
  /* 17 Dec 2026 (the owner: nothing lost silently): every photo that waited on a refused entry (kept aside, or still holding
     its request id, with or without other rows) goes with its day's send. photos(refused, picked, jobs) -> the jobs changed */
  function photos(refused, picked, jobs) {
    var aside = function (ids) { return (jobs || []).filter(function (j) { return (j.lost || []).concat(j.rids || []).some(function (r) { return ids.indexOf(r) >= 0; }); }); };
    var out = [];
    (refused || []).filter(function (x) { return picked.keep.indexOf(x) < 0; }).forEach(function (x) {
      var b = picked.send.filter(function (y) { return dayKey({ fields: y.fields }) === dayKey(x); })[0];
      if (b) aside([x.id]).forEach(function (j) {   // marked aside (lost) or not yet (still holding the refused id)
        j.lost = (j.lost || []).filter(function (r) { return r !== x.id; });
        j.rids = (j.rids || []).filter(function (r) { return r !== x.id && r !== b.request_id; }).concat([b.request_id]);
        j.refused = 0; j.err = '';   // it waits for the save sent again; another refused id stays in lost
        if (out.indexOf(j) < 0) out.push(j);
      });
    });
    return out;
  }
  /* 17 Dec 2026 (Bugbot on #1434): the press itself, on the page's outbox. The saves are stored first, so a device that
     cannot store them (full) changes nothing else; if a photo cannot be stored, only the photos this press changed go
     back, and a save a photo still points at is kept. The page lets one press run at a time (AGAIN_ON). */
  function run(key) {
    var w = self, say = function (m) { w.BLDOutboxAgain0(key, m); };
    w.PQ_HOLD = 1;
    return Promise.resolve(w.PQ_BUSY).then(function () {
      var rfa = w.hubList(w.HUB_REFUSED), r = pick(rfa, key.split('|')), go = rfa.filter(function (x) { return r.keep.indexOf(x) < 0; }).map(function (x) { return x.id; });
      var ok = r.send.filter(function (b) { return w.hubKeep(b); });
      if (ok.length < r.send.length) { ok.forEach(function (b) { w.hubDrop(b.request_id); }); say('Not stored on this device: try again'); return; }
      var was = {}; w.PQ.forEach(function (j) { was[j.id] = JSON.stringify(j); });
      var js = photos(rfa, r, w.PQ);
      return Promise.all(js.map(function (j) { return w.pqPut(j); })).then(function () {
        if (js.some(function (j) { return j.mem; })) {
          var back = js.map(function (j) { var o = JSON.parse(was[j.id]), n = w.PQ.indexOf(j); if (n >= 0) w.PQ[n] = o; return o; });
          return Promise.all(back.map(function (j) { return w.pqPut(j); })).then(function () {
            if (!back.some(function (j) { return j.mem; })) ok.forEach(function (b) { w.hubDrop(b.request_id); });
            say('Photo not stored: try again');
          });
        }
        w.AGAIN_ON = 0; w.PQ_HOLD = 0;
        w.hubPut(w.HUB_REFUSED, w.hubList(w.HUB_REFUSED).filter(function (x) { return go.indexOf(x.id) < 0; }));
        w.hubStop = false; w.hubFlush(); w.pqRun();
      });
    }, function () { say('Photo not stored: try again'); });
  }
  return { pick: pick, merge: merge, photos: photos, run: run };
}));
