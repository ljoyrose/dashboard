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
    if (b.table === 'dispense') { if ((b.action && b.action !== 'add') || (b.fields || {}).corrects_id || ((b.fields || {}).course_id && b.fields.planned_at)) return false; }
    else if (b.table !== 'area_reading' && b.table !== 'check_log') return false;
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
  function sameAs(item, rows) {
    var b = item.body || {}, f = b.fields || {};
    var eq = function (r, k, n) { return r[k] === undefined || f[k] === undefined || (n && str(r[k]) !== '' && str(f[k]) !== '' ? Number(r[k]) === Number(f[k]) : str(r[k]) === str(f[k])); };
    return rows.some(function (r) {
      if (!found(item, [r])) return false;
      return b.table === 'area_reading' ? eq(r, 'min_c', 1) && eq(r, 'max_c', 1) && eq(r, 'room_empty') : eq(r, 'outcome') && eq(r, 'note');
    });
  }
  function words(v) { return str(v).replace(/\s+/g, ' ').toLowerCase(); }
  function doseIn(item, rows) {
    var f = (item.body || {}).fields || {}, like = false, mine = false;
    (rows || []).forEach(function (r) {
      if (str(r.request_id) && str(r.request_id) === str(item.id)) mine = true;
      if (str(r.subject_id) !== str(f.subject_id) || day(r.given_on) !== day(f.given_on) || words(r.product) !== words(f.product)) return;
      if (str(r.planned_at) && str(f.planned_at) && str(r.planned_at) !== str(f.planned_at)) return;
      like = true;
    });
    return mine ? 'found' : like ? 'alike' : '';
  }
  /** Read the records a day at a time, from the day before the first press to today; stop at the first match. */
  function check(item, read, today) {
    var b = item.body || {}, f = b.fields || {};
    if (b.table === 'dispense') {
      var on = day(f.given_on);
      return !on ? Promise.resolve('unknown') : Promise.resolve(read(b.table, { from: on, to: on })).then(function (r) {
        return !r || !r.ok ? 'unknown' : doseIn(item, r.rows || []) || (r.truncated ? 'unknown' : 'missing');
      }, function () { return 'unknown'; });
    }
    var end = today || day(new Date().toISOString()), from = shift(day(item.at) || end, -1);
    if (shift(from, MAX_DAYS) < end) from = shift(end, -MAX_DAYS);
    function one(d) {
      if (d > end) return Promise.resolve('missing');
      var q = { from: d, to: d };
      if (b.table === 'area_reading' && f.area_id) q.area_id = f.area_id;
      return Promise.resolve(read(b.table, q)).then(function (r) {
        if (!r || !r.ok) return 'unknown';
        if (found(item, r.rows || [])) return sameAs(item, r.rows) ? 'found' : 'alike';
        if (r.truncated) return 'unknown';   // more rows that day than one read returns: cannot be sure
        return one(shift(d, 1));
      }, function () { return 'unknown'; });
    }
    return one(from);
  }
  return { CHECK_AFTER_MS: CHECK_AFTER_MS, needsCheck: needsCheck, found: found, check: check, slot: slot };
}));
