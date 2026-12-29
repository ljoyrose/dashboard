/*!
 * BLDPhotoReview - kept temperature photos and the two gates before an inspector may see one (the owner, 30 Nov 2026:
 * "it should be confirmed as read correctly before it is shown ... and then expressly confirmed by owner as viewable").
 *
 * A kept photo is a BLD-links row, role evidence, from area_reading (the reading id) to files (the photo's files row).
 * The two gates are more link rows between the same reading and photo, so each says who (set_by) and when (from_date):
 *   evidence_checked  the reading matches the photo           (who may: rule row link_kind.evidence_checked.who_may)
 *   inspector_view    the owner lets an inspector see it        (owner only: no who_may row)
 * Withdraw = link_end on the inspector_view row (to_date); a gate whose to_date is today or earlier is off at once.
 * Nothing is ever deleted.
 * A reading amended after its photo was kept (a row whose corrects_id is the reading) is not "checked" by the old row:
 * the amendment gets its own evidence link and is checked again.
 * Shown to an inspector = evidence open AND evidence_checked open AND inspector_view open, all for the same reading and
 * photo, and the reading not replaced by an amendment. Anything less is never shown. Pure: no page, no network.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDPhotoReview = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ROLES = { kept: 'evidence', checked: 'evidence_checked', shown: 'inspector_view' };
  function t(x) { return String(x == null ? '' : x).trim(); }
  function tbl(x) { return t(x).replace(/s$/, ''); }
  function open(l, day) { return !t(l.to_date) || t(l.to_date) >= day; }
  function started(l, day) { return !t(l.from_date) || t(l.from_date) <= day; }

  /** Are the two gate kinds set up (owner rule rows link_kind.<role> in force)? Without them the script refuses the saves. */
  function setUp(rules, day) {
    var have = {};
    (rules || []).forEach(function (r) {
      var k = t(r.rule_key), from = t(r.effective_from), to = t(r.to_date);
      if (!from || from > day || (to && to < day) || !t(r.value)) return;
      if (k === 'link_kind.' + ROLES.checked) have.checked = true;
      if (k === 'link_kind.' + ROLES.shown) have.shown = true;
    });
    return { checked: !!have.checked, shown: !!have.shown, ready: !!(have.checked && have.shown) };
  }

  /**
   * One line per kept photo: {reading, file, drive, link, area, at, min, max, by, amended, checked, shown, state, via}.
   * via: the removed reading it was kept with.
   * checked / shown are {id, by, on} or null. state: 'amended' | 'unchecked' | 'checked' | 'shown'. Newest first.
   * o: {links, files, readings, day, areaName(id)}
   */
  function items(o) {
    var day = o.day, files = {}, readings = {}, replaced = {}, gates = {};
    (o.files || []).forEach(function (f) { if (t(f.id)) files[t(f.id)] = f; });
    (o.readings || []).forEach(function (r) { if (t(r.id)) readings[t(r.id)] = r; if (t(r.corrects_id)) replaced[t(r.corrects_id)] = t(r.id); });
    var links = (o.links || []).filter(function (l) { return tbl(l.from_table) === 'area_reading' && tbl(l.to_table) === 'file' && started(l, day) && open(l, day); });
    links.forEach(function (l) {
      var k = t(l.from_id) + '|' + t(l.to_id), role = t(l.role);
      // a gate ended on any day up to today is off now: Withdraw takes effect at once, not at midnight
      if ((role === ROLES.checked || role === ROLES.shown) && (!t(l.to_date) || t(l.to_date) > day)) {
        var g = gates[k] || (gates[k] = {});
        if (!g[role] || t(l.from_date) > t(g[role].on)) g[role] = { id: t(l.id), by: t(l.set_by), on: t(l.from_date) || t(l.set_on).slice(0, 10) };
      }
    });
    var out = [], own = {};
    links.forEach(function (l) { if (t(l.role) === ROLES.kept) own[t(l.from_id) + '|' + t(l.to_id)] = 1; });
    links.forEach(function (l) {
      if (t(l.role) !== ROLES.kept) return;
      var rid = t(l.from_id), fid = t(l.to_id), f = files[fid], r = readings[rid], via = '';
      // reading removed by a correction (17 Dec): show under the reading in force, until it has its own evidence link
      if (!r && replaced[rid]) {
        var cur = rid;
        for (var k = 0; k < 20 && replaced[cur] && !(readings[cur] && !replaced[cur]); k++) cur = replaced[cur];
        if (cur !== rid && readings[cur] && !replaced[cur] && !own[cur + '|' + fid]) { via = rid; rid = cur; r = readings[cur]; }
      }
      if (!f || !t(f.drive_file_id) || !r) return;
      var g = gates[rid + '|' + fid] || {}, amended = replaced[rid] || '';
      var checked = amended ? null : (g[ROLES.checked] || null), shown = checked ? (g[ROLES.shown] || null) : null;
      out.push({
        reading: rid, file: fid, drive: t(f.drive_file_id), link: t(l.id), area: t(r.area_id),
        areaName: o.areaName ? o.areaName(t(r.area_id)) : t(r.area_id),
        at: t(r.period_start) || t(r.taken_at), min: t(r.min_c), max: t(r.max_c), by: t(r.taken_by),
        amended: amended, checked: checked, shown: shown, via: via,
        state: amended ? 'amended' : shown ? 'shown' : checked ? 'checked' : 'unchecked'
      });
    });
    return out.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
  }

  /** Reading id -> Drive file id, only for photos an inspector may see (both gates open, reading not amended). */
  function viewable(o) {
    var m = {};
    items(o).forEach(function (x) { if (x.state === 'shown') m[x.reading] = x.drive; });
    return m;
  }

  function unread(o) {
    var day = o.day, files = {}, known = {};
    (o.files || []).forEach(function (f) { if (t(f.drive_file_id)) files[t(f.id)] = 1; });
    (o.readings || []).forEach(function (r) { known[t(r.id)] = 1; known[t(r.corrects_id)] = 1; });
    return (o.links || []).filter(function (l) {
      return t(l.role) === ROLES.kept && tbl(l.from_table) === 'area_reading' && tbl(l.to_table) === 'file' && started(l, day) && open(l, day)
        && files[t(l.to_id)] && !known[t(l.from_id)];
    }).length;
  }

  return { ROLES: ROLES, setUp: setUp, items: items, viewable: viewable, unread: unread };
}));
