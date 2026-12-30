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
  var CHECK_AFTER_MS = 6 * 3600000, MAX_DAYS = 31, LOOK_DAYS = 400;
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
  function named(v) { return list(v).map(function (x) { return x.split(':')[0]; }); }
  function dogsOf(r) { return [str(r.subject_id)].concat(list(r.covered_ids), named(r.exceptions)).filter(Boolean); }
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
          if (!dogs.length) return !str(r.subject_id);
          var have = dogsOf(r);
          return dogs.some(function (x) { return have.indexOf(x) >= 0; });
        }
        return str(r.subject_id) === str(f.subject_id) && str(r.area_id) === str(f.area_id);
      });
    }
    return false;
  }
  function words(v) { return str(v).replace(/\s+/g, ' ').toLowerCase(); }
  function takesOff(r) { return !!str(r.corrects_id) && (!!str(r.end_reason) || words(r.outcome) === 'void'); }
  function everSaved(rows) {
    var by = {};
    rows.forEach(function (r) { var c = str(r.corrects_id); if (c) (by['#' + c] = by['#' + c] || []).push(r); });
    function gone(r, n) { return n < 50 && (by['#' + str(r.id)] || []).some(function (c) { return c !== r && (takesOff(c) || gone(c, n + 1)); }); }
    return rows.filter(function (r) { return !takesOff(r); }).map(function (r) { return { r: r, gone: words(r.outcome) === 'void' || (!!str(r.id) && gone(r, 0)) }; });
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
  function newestOf(all, id) {
    for (var n = 0; n < 50; n++) { var next = all.filter(function (r) { return str(r.corrects_id) === id && str(r.id) && str(r.id) !== id; }).pop(); if (!next) break; id = str(next.id); }
    return id;
  }
  function sameChange(item, r) {
    var b = item.body, f = b.fields || {};
    function same(k) { return words(f[k]) === words(r[k]); }
    if (b.table === 'area_reading') return slot(f.period_start) === slot(r.period_start) && ['area_id', 'thermometer_id', 'mitigation_note', 'room_empty'].every(same) && sameText(f, r, ['min_c', 'max_c', 'spot_c'], true);
    if (!['check_type_id', 'area_id', 'subject_id', 'time_given', 'outcome', 'note', 'amount', 'exceptions'].concat(THING).every(same) || timeOf(item, r) !== 'same') return false;
    var out = named(f.exceptions), mine = list(f.dog_ids).filter(function (d) { return out.indexOf(d) < 0; }), theirs = list(r.covered_ids);
    return mine.slice().sort().join('|') === theirs.slice().sort().join('|');
  }
  function judge(item, all, hit) {
    var b = item.body || {}, f = b.fields || {}, rows = everSaved(all), like, same;
    function ask(list) { if (hit) hit.removed = list.every(function (x) { return x.gone; }); return 'alike'; }
    same = rows.filter(function (x) { return str(x.r.request_id) && str(x.r.request_id) === str(item.id); });
    if (same.length) return same.some(function (x) { return !x.gone; }) ? 'found' : ask(same);
    if (str(f.corrects_id)) {
      like = all.filter(function (r) { return str(r.corrects_id) === str(f.corrects_id); });
      var last = newestOf(all, str(f.corrects_id)), off = all.some(function (r) { return str(r.id) === last && takesOff(r); });
      if (hit) { hit.newest = last; hit.removed = off; }
      if (off) return takesOff(f) ? 'found' : 'alike';
      return like.some(function (r) { return sameChange(item, r); }) ? 'found' : like.length ? 'alike' : 'missing';
    }
    if (b.table === 'dispense') {
      like = rows.filter(function (x) {
        var r = x.r;
        return str(r.subject_id) === str(f.subject_id) && day(r.given_on) === day(f.given_on) && words(r.product) === words(f.product)
          && (words(r.outcome) === 'not_given') === (words(f.outcome) === 'not_given')
          && !(str(r.planned_at) && str(f.planned_at) && str(r.planned_at) !== str(f.planned_at));
      });
      return like.length ? ask(like) : 'missing';
    }
    like = rows.filter(function (x) { var r = x.r; return found(item, [r]) && !(part(r.time_given) && part(f.time_given) && part(r.time_given) !== part(f.time_given)); });
    if (b.table === 'area_reading') {
      same = like.filter(function (x) { return sameText(f, x.r, ['min_c', 'max_c'], true) && sameText(f, x.r, ['room_empty']); });
      return same.some(function (x) { return !x.gone; }) ? 'found' : like.length ? ask(like) : 'missing';
    }
    like = like.filter(function (x) { return !(x.gone && timeOf(item, x.r) === 'other'); });
    same = like.filter(function (x) { return !x.gone && timeOf(item, x.r) === 'same' && sameText(f, x.r, ['outcome', 'note', 'amount', 'exceptions']); });
    var dogs = b.action === 'add_site' || b.action === 'add_session' ? list(f.dog_ids) : [], there = [];
    same.forEach(function (x) { there = there.concat(dogsOf(x.r)); });
    if (same.length && dogs.every(function (d) { return there.indexOf(d) >= 0; })) return 'found';
    return !item.undone && like.every(function (x) { return timeOf(item, x.r) === 'other'; }) || !like.length ? 'missing' : ask(like);
  }
  function sameRecord(item, r) {
    var b = (item && item.body) || {}, f = b.fields || {}, at = Date.parse(f.happened_at);
    if (b.table !== 'check_log' || isNaN(at) || !r) return false;
    if (!(Math.abs(Date.parse(r.happened_at) - at) < 60000) || !found(item, [r])) return false;
    if (b.action === 'add_site' || b.action === 'add_session') return list(f.dog_ids).length > 0 || str(r.subject_id) === '';
    return str(r.time_given) === str(f.time_given);
  }
  function rowIds(item, rows) {
    var gone = {};
    (rows || []).forEach(function (r) { if (r && str(r.corrects_id)) gone['#' + str(r.corrects_id)] = 1; });
    var ids = (rows || []).filter(function (r) { return r && str(r.id) && !gone['#' + str(r.id)] && str(r.outcome) !== 'void' && sameRecord(item, r); }).map(function (r) { return str(r.id); });
    var a = ((item && item.body) || {}).action;
    return ids.length > 1 && a !== 'add_site' && a !== 'add_session' ? [] : ids;
  }
  var SAYS = { dispense: 'A dose of this medicine is already on file for that day. Send only if this was another dose.',
    check_log: 'This job is already on file for that day. Send only if this was another time.', area_reading: 'A reading is already on file for that time. Send only if this one is different.' };
  function says(item) { var s = SAYS[(item.body || {}).table] || ''; if (item.removed) s = 'This was saved, then removed. Send only to save it again.'; else if (str(((item.body || {}).fields || {}).corrects_id)) s = 'This record has since been changed. Send only to use this change instead.'; return item.tried ? s.replace(/Send only .*$/, 'Could not send. Press Send again.') : s; }
  /** Read the records a day at a time, from the day before the first press to today; stop at the first match. */
  function check(item, read, today, hit, now) {
    now = now || Date.now();
    var b = item.body || {}, f = b.fields || {};
    if (b.table === 'dispense') {
      var on = day(f.given_on), to = today || day(new Date().toISOString());
      return !on ? Promise.resolve('unknown') : Promise.resolve(read(b.table, { from: shift(on, -MAX_DAYS), to: on > to ? on : to })).then(function (r) {
        if (!r || !r.ok || !seesColumns(item, r)) return 'unknown';
        var is = judge(item, r.rows || [], hit), far = !seesDays(item, r, now);
        if (hit) hit.far = far;
        return is === 'missing' && (r.truncated || far) || is === 'alike' && !(hit && hit.asks) ? 'unknown' : is;
      }, function () { return 'unknown'; });
    }
    var all = [], seen = {};
    var end = today || day(new Date().toISOString()), from = shift(day(item.at) || end, -1);
    var span = 1, cut = false, far = false, fine = '';
    if (shift(from, MAX_DAYS) < end) {
      if (shift(from, LOOK_DAYS) < end) { from = shift(end, -LOOK_DAYS); far = true; }
      span = Math.ceil((Date.parse(end) - Date.parse(from)) / 86400000 / MAX_DAYS);
    }
    function one(d, n) {
      if (d > end) { var is = judge(item, all, hit); if (hit) hit.far = far; if (hit && is === 'found') hit.ids = rowIds(item, all); return Promise.resolve(is === 'missing' && (cut || far) || is === 'alike' && !(hit && hit.asks) ? 'unknown' : is); }
      var to = shift(d, n - 1), q = { from: d, to: to > end ? end : to };
      if (b.table === 'area_reading' && f.area_id) q.area_id = f.area_id;
      return Promise.resolve(read(b.table, q)).then(function (r) {
        if (!r || !r.ok || !seesColumns(item, r)) return 'unknown';
        if (r.truncated && n > 1) { fine = q.to; return one(d, 1); }
        (r.rows || []).forEach(function (x) { var k = '#' + str(x.id); if (str(x.id) && seen[k]) return; seen[k] = 1; all.push(x); });
        if (r.truncated) cut = true;
        if (!seesDays(item, r, now)) far = true;
        return one(shift(d, n), shift(d, n) > fine ? span : 1);
      }, function () { return 'unknown'; });
    }
    return one(from, span);
  }
  return { CHECK_AFTER_MS: CHECK_AFTER_MS, needsCheck: needsCheck, found: found, sameThing: sameThing, sameRecord: sameRecord, rowIds: rowIds, check: check, says: says, slot: slot };
}));
