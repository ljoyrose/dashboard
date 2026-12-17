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
  return { pick: pick, merge: merge, photos: photos };
}));
