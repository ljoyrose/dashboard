/*!
 * BLDKeptCheck - before a kept entry is sent again, is it already in the records? (the owner 29 Nov 2026: 62 kept
 * temperature readings were "not confirmed"; sending them again could save some twice.)
 * The save script remembers a request id for 6 hours at most (Apps Script's cache limit), and refuses a second reading
 * for the same slot only within 30 minutes of the first. So a kept entry first pressed 6 hours or more ago is checked
 * against the records first: a temperature by room, thermometer and slot; a daily check by check type, dog or room, and
 * day. Found = it was saved: it leaves the box as saved, nothing is sent. Not found = it is sent. Could not check = it
 * stays kept and is not sent this time.
 * check(item, read) -> Promise 'found' | 'missing' | 'unknown'; read(table, filter) -> Promise {ok, rows, truncated}.
 * The records are read one day at a time, from the day before the first press to today, so no read is cut short at the
 * script's row limit. Pure functions; a browser (window.BLDKeptCheck) and Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDKeptCheck = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CHECK_AFTER_MS = 6 * 3600000, MAX_DAYS = 31;
  function str(v) { return String(v == null ? '' : v).trim(); }
  function day(s) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(str(s)); return m ? m[1] : ''; }
  function shift(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /** "2026-11-11T12:00:00+00:00" and "2026-11-11 12:00" are the same slot: day and hour. */
  function slot(s) { s = str(s); return /^\d{4}-\d{2}-\d{2}[T ]\d{2}/.test(s) ? s.slice(0, 10) + ' ' + s.slice(11, 13) : s; }
  function list(s) { return str(s).split('|').map(str).filter(Boolean); }

  /** A kept temperature reading or daily check, first pressed 6 hours or more ago, or one the script answered UNEXPECTED. */
  function needsCheck(item, now) {
    var b = (item && item.body) || {};
    if (b.table !== 'area_reading' && b.table !== 'check_log') return false;
    if (b.action && b.action !== 'add' && b.action !== 'add_site' && b.action !== 'add_session') return false;
    if (item.checkFirst) return true;   // the script answered "may or may not have saved" (UNEXPECTED, 1 Dec 2026)
    var at = Date.parse(item.at);
    return !isNaN(at) && (now == null ? Date.now() : now) - at >= CHECK_AFTER_MS;
  }
  /** Is this kept entry among these record rows? */
  function found(item, rows) {
    var b = item.body || {}, f = b.fields || {};
    if (b.table === 'area_reading') {
      var s = slot(f.period_start), th = str(f.thermometer_id);
      if (!f.area_id || !s) return false;
      return (rows || []).some(function (r) {
        var rt = str(r.thermometer_id);
        // a row naming no thermometer is the room's only one (older rows)
        return str(r.area_id) === str(f.area_id) && slot(r.period_start) === s && (rt === th || !rt || !th);
      });
    }
    if (b.table === 'check_log') {
      var d = day(f.happened_at) || day(item.at), dogs = list(f.dog_ids);
      return (rows || []).some(function (r) {
        if (str(r.check_type_id) !== str(f.check_type_id) || (day(r.happened_at) || day(r.taken_at)) !== d) return false;
        if (b.action === 'add_site' || b.action === 'add_session') {
          if (!dogs.length) return true;   // one line for the whole site
          var have = [str(r.subject_id)].concat(list(r.covered_ids));
          return dogs.some(function (x) { return have.indexOf(x) >= 0; });
        }
        return str(r.subject_id) === str(f.subject_id) && str(r.area_id) === str(f.area_id);
      });
    }
    return false;
  }
  function text(v) { return str(v).toLowerCase().replace(/\s+/g, ' '); }
  function sameRecord(item, r) {
    var b = (item && item.body) || {}, f = b.fields || {}, at = Date.parse(f.happened_at);
    if (b.table !== 'check_log' || isNaN(at) || !r) return false;
    if (!(Math.abs(Date.parse(r.happened_at) - at) < 60000) || !found(item, [r])) return false;
    if (str(r.item_id) !== str(f.item_id) || text(r.item) !== text(f.item)) return false;
    if (b.action === 'add_site' || b.action === 'add_session') return list(f.dog_ids).length > 0 || str(r.subject_id) === '';
    return str(r.litter_id) === str(f.litter_id) && str(r.time_given) === str(f.time_given);
  }
  function rowIds(item, rows) {
    var gone = {};
    (rows || []).forEach(function (r) { if (r && str(r.corrects_id)) gone['#' + str(r.corrects_id)] = 1; });
    var ids = (rows || []).filter(function (r) { return r && str(r.id) && !gone['#' + str(r.id)] && str(r.outcome) !== 'void' && sameRecord(item, r); }).map(function (r) { return str(r.id); });
    var a = ((item && item.body) || {}).action;
    return ids.length > 1 && a !== 'add_site' && a !== 'add_session' ? [] : ids;
  }
  /** Read the records a day at a time, from the day before the first press to today; stop at the first match. */
  function check(item, read, today, hit) {
    var b = item.body || {}, f = b.fields || {};
    var end = today || day(new Date().toISOString()), from = shift(day(item.at) || end, -1);
    if (shift(from, MAX_DAYS) < end) from = shift(end, -MAX_DAYS);
    function one(d) {
      if (d > end) return Promise.resolve('missing');
      var q = { from: d, to: d };
      if (b.table === 'area_reading' && f.area_id) q.area_id = f.area_id;
      return Promise.resolve(read(b.table, q)).then(function (r) {
        if (!r || !r.ok) return 'unknown';
        if (found(item, r.rows || [])) { if (hit) hit.ids = rowIds(item, r.rows || []); return 'found'; }
        if (r.truncated) return 'unknown';   // more rows that day than one read returns: cannot be sure
        return one(shift(d, 1));
      }, function () { return 'unknown'; });
    }
    return one(from);
  }
  return { CHECK_AFTER_MS: CHECK_AFTER_MS, needsCheck: needsCheck, found: found, sameRecord: sameRecord, rowIds: rowIds, check: check, slot: slot };
}));
