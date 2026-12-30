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
    if (b.table === 'dispense') { if (!item.undone || (b.action && b.action !== 'add') || (b.fields || {}).corrects_id || ((b.fields || {}).course_id && b.fields.planned_at)) return false; }
    else if (b.table !== 'area_reading' && b.table !== 'check_log') return false;
    if (b.action && b.action !== 'add' && b.action !== 'add_site' && b.action !== 'add_session') return false;
    if (item.checkFirst) return true;   // the script answered "may or may not have saved" (UNEXPECTED, 1 Dec 2026)
    var at = Date.parse(item.at);
    return !isNaN(at) && (now == null ? Date.now() : now) - at >= CHECK_AFTER_MS;
  }
  var THING = ['item_id', 'item', 'litter_id', 'note_for_id'];
  function sameThing(f, r) {
    return THING.every(function (k) { return words((f || {})[k]) === words((r || {})[k]); });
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
        if (str(r.check_type_id) !== str(f.check_type_id) || !sameThing(f, r) || (day(r.happened_at) || day(r.taken_at)) !== d) return false;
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
  function words(v) { return str(v).replace(/\s+/g, ' ').toLowerCase(); }
  function inForce(rows) {
    var over = {};
    rows.forEach(function (r) { if (str(r.corrects_id)) over['#' + str(r.corrects_id)] = 1; });
    return rows.filter(function (r) { return !over['#' + str(r.id)] && !str(r.end_reason) && !/^(void|not_given)$/i.test(str(r.outcome)); });
  }
  function part(v) { v = words(v); return v.indexOf('part:') === 0 ? v : ''; }
  function timeOf(item, r) {
    var h = Date.parse(((item.body || {}).fields || {}).happened_at), at = Date.parse(item.at), t;
    if (!isNaN(h)) { t = Date.parse(r.happened_at); return isNaN(t) ? '?' : Math.floor(t / 60000) === Math.floor(h / 60000) ? 'same' : 'other'; }
    t = Date.parse(r.happened_at || r.taken_at);
    if (isNaN(at) || isNaN(t)) return '?';
    return t - at < -60000 ? 'other' : t - at < 300000 ? 'same' : '?';
  }
  function sameText(f, r, keys, number) {
    return keys.every(function (k) {
      if (r[k] === undefined) return !str(f[k]);
      return number && str(r[k]) && str(f[k]) ? Number(r[k]) === Number(f[k]) : str(r[k]) === str(f[k]);
    });
  }
  var NEEDS = { check_log: ['id', 'check_type_id', 'subject_id', 'area_id', 'outcome', 'happened_at', 'taken_at', 'corrects_id', 'covered_ids'].concat(THING),
    dispense: ['id', 'subject_id', 'given_on', 'product', 'outcome', 'corrects_id', 'end_reason'], area_reading: ['area_id', 'period_start'] };
  function seesColumns(item, r) {
    return !Array.isArray(r.fields) || !r.fields.length || NEEDS[item.body.table].every(function (c) { return r.fields.indexOf(c) >= 0; });
  }
  function seesDays(item, r, now) {
    var m = /last (\d+) days/.exec(str(r.scope)), b = item.body;
    var from = b.table === 'dispense' ? Date.parse(day(b.fields.given_on)) : Date.parse(item.at) - 60000;
    return !m || from >= now - m[1] * 86400000;
  }
  function judge(item, all) {
    var b = item.body || {}, f = b.fields || {}, rows = inForce(all), like, same;
    if (all.some(function (r) { return str(r.request_id) && str(r.request_id) === str(item.id); })) return 'found';
    if (b.table === 'dispense') {
      like = rows.filter(function (r) {
        return str(r.subject_id) === str(f.subject_id) && day(r.given_on) === day(f.given_on) && words(r.product) === words(f.product)
          && !(str(r.planned_at) && str(f.planned_at) && str(r.planned_at) !== str(f.planned_at));
      });
      return like.length ? 'alike' : 'missing';
    }
    like = rows.filter(function (r) { return found(item, [r]) && !(part(r.time_given) && part(f.time_given) && part(r.time_given) !== part(f.time_given)); });
    if (!like.length) return 'missing';
    if (b.table === 'area_reading') return like.some(function (r) { return sameText(f, r, ['min_c', 'max_c'], true) && sameText(f, r, ['room_empty']); }) ? 'found' : 'alike';
    same = like.filter(function (r) { return timeOf(item, r) === 'same' && sameText(f, r, ['outcome', 'note', 'amount']); });
    var dogs = b.action === 'add_site' || b.action === 'add_session' ? list(f.dog_ids) : [], there = [];
    same.forEach(function (r) { there = there.concat(str(r.subject_id), list(r.covered_ids)); });
    if (same.length && dogs.every(function (d) { return there.indexOf(d) >= 0; })) return 'found';
    return !item.undone && like.every(function (r) { return timeOf(item, r) === 'other'; }) ? 'missing' : 'alike';
  }
  var SAYS = { dispense: 'A dose of this medicine is already on file for that day. Send only if this was another dose.',
    check_log: 'This job is already on file for that day. Send only if this was another time.', area_reading: 'A reading is already on file for that time. Send only if this one is different.' };
  function says(item) { var s = SAYS[(item.body || {}).table] || ''; return item.tried ? s.replace(/Send only .*$/, 'Could not send. Press Send again.') : s; }
  /** Read the records a day at a time, from the day before the first press to today; stop at the first match. */
  function check(item, read, today, hit, now) {
    now = now || Date.now();
    var b = item.body || {}, f = b.fields || {};
    if (b.table === 'dispense') {
      var on = day(f.given_on), to = today || day(new Date().toISOString());
      return !on ? Promise.resolve('unknown') : Promise.resolve(read(b.table, { from: shift(on, -MAX_DAYS), to: on > to ? on : to })).then(function (r) {
        if (!r || !r.ok || !seesColumns(item, r)) return 'unknown';
        var is = judge(item, r.rows || []);
        return is === 'missing' && (r.truncated || !seesDays(item, r, now)) ? 'unknown' : is;
      }, function () { return 'unknown'; });
    }
    var all = [], cut = false;
    var end = today || day(new Date().toISOString()), from = shift(day(item.at) || end, -1);
    if (shift(from, MAX_DAYS) < end) from = shift(end, -MAX_DAYS);
    function one(d) {
      if (d > end) { var is = judge(item, all); return Promise.resolve(is === 'missing' && cut ? 'unknown' : is); }
      var q = { from: d, to: d };
      if (b.table === 'area_reading' && f.area_id) q.area_id = f.area_id;
      return Promise.resolve(read(b.table, q)).then(function (r) {
        if (!r || !r.ok || !seesColumns(item, r)) return 'unknown';
        all = all.concat(r.rows || []);
        if (r.truncated || !seesDays(item, r, now)) cut = true;
        return one(shift(d, 1));
      }, function () { return 'unknown'; });
    }
    return one(from);
  }
  return { CHECK_AFTER_MS: CHECK_AFTER_MS, needsCheck: needsCheck, found: found, sameThing: sameThing, check: check, says: says, slot: slot };
}));
