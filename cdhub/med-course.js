/*!
 * BLDMedCourse - a medicine course is a PLAN, not doses (owner 1 Dec 2026: "start today, give med A twice daily for 7 days").
 * A course row (BLD-med_course) says what, how much, the set times of day, the start date and how many days (or an end
 * date, or a number of doses), and how it repeats (every day, every N days, or the Nth weekday of each month). Each planned dose is a slot "YYYY-MM-DDTHH:MM" (UK time). A slot is recorded by a dispense row with the course's
 * id and that slot in planned_at: outcome given, late or not_given. A slot with no row is missed once it is more than the
 * owner's meds.missed_after_minutes (default 120) past its time. A change to a course is a new row (corrects_id); a stop
 * early is a new row with end_reason and end_on. Reads and works out only; the page saves.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedCourse = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  function str(v) { return String(v == null ? '' : v).trim(); }
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function times(c) { return str(c.times).split('|').map(str).filter(function (t) { return TIME_RE.test(t); }).sort(); }

  /** The last day of the course: end_on, else start_on + days - 1, else the day of its last dose (doses). '' when none is set. */
  function lastDay(c) {
    var start = str(c.start_on), end = str(c.end_on), days = parseInt(c.days, 10);
    if (end) return end;
    if (start && days > 0) return addDays(start, days - 1);
    if (start && parseInt(c.doses, 10) > 0) { var s = slots(c); return s.length ? s[s.length - 1].slice(0, 10) : ''; }
    return '';
  }

  /* Repeats (1.5.54): daily (blank), every_n_days from start_on, or monthly_nth_weekday (repeat_n 1-4, or 5 = the last
     such weekday of the month) from the first match on or after start_on. Steps are UK calendar days, so a clock change
     never moves a dose. */
  var WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  function nthWeekday(y, m, wd, n) {   // m 0-11 (13 rolls into the next year); n 5 = the last
    var first = (wd - new Date(Date.UTC(y, m, 1, 12)).getUTCDay() + 7) % 7 + 1, dim = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
    var day = n >= 5 ? first + 7 * Math.floor((dim - first) / 7) : first + 7 * (n - 1);
    return day > dim ? '' : new Date(Date.UTC(y, m, day, 12)).toISOString().slice(0, 10);
  }
  function nextDay(c, d) {
    var rp = str(c.repeat), n = parseInt(c.repeat_n, 10);
    if (rp === 'every_n_days') return addDays(d, n >= 2 ? n : 1);
    if (rp !== 'monthly_nth_weekday') return addDays(d, 1);
    var wd = WD.indexOf(str(c.repeat_weekday).toLowerCase().slice(0, 3)), y = +d.slice(0, 4), m = +d.slice(5, 7) - 1;
    if (wd < 0 || !(n >= 1)) return '';
    for (var i = 0; i < 3; i++) { var x = nthWeekday(y, m + i, wd, n); if (x && x > d) return x; }
    return '';
  }

  /** Every planned slot, in order. A stopped course ends at its end_on. doses, when set, is the most slots there are. */
  function slots(c) {
    var start = str(c.start_on), end = str(c.end_on), days = parseInt(c.days, 10), cap = parseInt(c.doses, 10) > 0 ? parseInt(c.doses, 10) : 0;
    var last = end || (start && days > 0 ? addDays(start, days - 1) : ''), ts = times(c), out = [];
    if (!start || !(last || cap) || !ts.length || (last && last < start)) return out;
    var d = str(c.repeat) === 'monthly_nth_weekday' ? nextDay(c, addDays(start, -1)) : start;
    for (var n = 0; d && (!last || d <= last) && n < 400 && !(cap && out.length >= cap); d = nextDay(c, d), n++) {
      ts.forEach(function (t) { if (!cap || out.length < cap) out.push(d + 'T' + t); });
    }
    return out;
  }

  /** Courses in force for one dog: the newest row of each chain (a row nothing corrects). */
  function current(rows, dogId) {
    var gone = {};
    (rows || []).forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
    return (rows || []).filter(function (r) { return r.subject_id === dogId && !gone[r.id]; });
  }

  /** The first row of a course's chain: doses point at it, so a changed course keeps its doses. */
  function rootId(rows, c) {
    var byId = {}, cur = c, n = 0;
    (rows || []).forEach(function (r) { byId[r.id] = r; });
    while (cur && cur.corrects_id && byId[cur.corrects_id] && n++ < 50) cur = byId[cur.corrects_id];
    return cur ? cur.id : c.id;
  }

  /**
   * Each slot with its state: given, late, not_given, missed (no record, more than missedMin past), due (today, not
   * recorded yet), later (a later day), stopped (after a stop early) or history: an imported course (how_recorded import)
   * is a series that began before it was entered, so a slot on a day before it was entered with no record is history,
   * not missed, and is not counted. importedAt = that entry's set_at (importedAt() finds it for a changed course).
   */
  function plan(c, doses, now, missedMin, courseId, importedAt) {
    var id = courseId || c.id, rec = {}, stopped = !!str(c.end_reason);
    var hist = str(importedAt == null ? (str(c.how_recorded) === 'import' ? c.set_at : '') : importedAt).slice(0, 10);
    (doses || []).forEach(function (r) {
      if (r.course_id !== id || !r.planned_at || r.corrected) return;
      rec[str(r.planned_at).slice(0, 16)] = r;
    });
    var limit = missedMin > 0 ? missedMin : 120, today = str(now).slice(0, 10);
    var full = slots(Object.assign({}, c, stopped ? { end_on: '' } : {}));
    if (stopped && !full.length) full = slots(c);   // a stop row with no length of its own: its slots up to the stop
    return full.map(function (at) {
      var r = rec[at], st;
      if (r) st = r.outcome === 'not_given' ? 'not_given' : r.outcome === 'late' ? 'late' : 'given';
      else if (hist && at.slice(0, 10) < hist) st = 'history';
      else if (minutes(now) - minutes(at) > limit) st = stopped && at.slice(0, 10) > str(c.end_on) ? 'stopped' : 'missed';
      else if (stopped) st = 'stopped';   // a stop early takes every slot not yet given off the list
      else if (at.slice(0, 10) === today || at < now) st = 'due';
      else st = 'later';
      return { at: at, st: st, dose: r || null };
    });
  }

  function minutes(at) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(str(at)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : 0; }

  /** "7 of 14 given", the next slot not yet recorded, and how many were missed. Not given is a decision, not a miss (the owner,
      17 Dec 2026): it shows as not given, never in the missed count. */
  function progress(p) {
    var given = 0, missed = 0, next = null, live = 0;
    p.forEach(function (s) {
      if (s.st !== 'stopped' && s.st !== 'history') live++;
      if (s.st === 'given' || s.st === 'late') given++;
      if (s.st === 'missed') missed++;
      if (!next && (s.st === 'due' || s.st === 'later')) next = s.at;
    });
    return { given: given, total: live, missed: missed, next: next };
  }

  /** The set_at of the imported row a course's chain began from, '' when it was entered in the app. */
  function importedAt(rows, c) {
    var byId = {}, cur = c, n = 0;
    (rows || []).forEach(function (r) { byId[r.id] = r; });
    while (cur && n++ < 50) { if (str(cur.how_recorded) === 'import') return str(cur.set_at); cur = cur.corrects_id ? byId[cur.corrects_id] : null; }
    return '';
  }

  /** How a course repeats, in words: '' for every day, "every 28 days", "1st Saturday of the month", "last Saturday …". */
  var WDW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function repeatWords(c) {
    var rp = str(c.repeat), n = parseInt(c.repeat_n, 10), wd = WD.indexOf(str(c.repeat_weekday).toLowerCase().slice(0, 3));
    if (rp === 'every_n_days' && n >= 2) return 'every ' + n + ' days';
    if (rp === 'monthly_nth_weekday' && n >= 1 && wd >= 0) return (n >= 5 ? 'last' : ['1st', '2nd', '3rd', '4th'][n - 1]) + ' ' + WDW[wd] + ' of the month';
    return '';
  }

  /** The owner's rule meds.missed_after_minutes in force on a day, else 120. */
  function missedAfter(rules, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (str(r.rule_key) !== 'meds.missed_after_minutes') return;
      var from = str(r.effective_from); if (from && from > day) return;
      if (str(r.to_date) && str(r.to_date) < day) return;
      if (!best || from > str(best.effective_from)) best = r;
    });
    var n = best ? parseInt(best.value, 10) : NaN;
    return n > 0 ? n : 120;
  }

  /**
   * A prescription's state on a day (1 Dec 2026): ended (taken off file), expired (past valid_until), used (more
   * courses under it than 1 + repeats) or ok. courses = the course rows (all versions) for the dog.
   */
  function rxState(rx, courses, day) {
    var roots = {};
    (courses || []).forEach(function (c) { if (str(c.prescription_id) === rx.id) roots[c.corrects_id ? '' : c.id] = 1; });
    delete roots[''];
    var used = Object.keys(roots).length, allowed = 1 + (parseInt(rx.repeats, 10) || 0);
    var st = str(rx.end_reason) ? 'ended' : (str(rx.valid_until) && str(rx.valid_until) < day) ? 'expired' : used > allowed ? 'used' : 'ok';
    return { st: st, used: used, allowed: allowed };
  }

  /**
   * Batches on the stock list now (2 Dec 2026, PR 4): the newest row of each chain, not closed, with what is left
   * (quantity received less the doses that name that medicine and batch) and a state: expired (use-by passed), soon
   * (use-by within soonDays, default 60), out (none left) or ok. doses = dispense rows still on the record.
   */
  function stock(batches, doses, day, soonDays) {
    var gone = {}, used = {}, soon = new Date(day + 'T12:00:00Z');
    soon.setUTCDate(soon.getUTCDate() + (soonDays > 0 ? soonDays : 60));
    var soonDay = soon.toISOString().slice(0, 10);
    function key(p, b) { return str(p).toLowerCase() + '|' + str(b).toLowerCase(); }
    (batches || []).forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
    (doses || []).forEach(function (d) { if (!str(d.batch) || str(d.outcome) === 'not_given') return; var k = key(d.product, d.batch); used[k] = (used[k] || 0) + 1; });
    return (batches || []).filter(function (r) { return !gone[r.id] && !str(r.end_reason); }).map(function (r) {
      var u = used[key(r.product, r.batch)] || 0, q = parseFloat(r.quantity) || 0, left = Math.max(0, q - u);
      var st = str(r.use_by) && str(r.use_by) < day ? 'expired' : left <= 0 ? 'out' : str(r.use_by) && str(r.use_by) <= soonDay ? 'soon' : 'ok';
      return { b: r, used: u, left: left, st: st };
    }).sort(function (a, b) { return str(a.b.product).localeCompare(str(b.b.product)) || str(a.b.use_by).localeCompare(str(b.b.use_by)); });
  }

  return { stock: stock, rxState: rxState, slots: slots, plan: plan, importedAt: importedAt, repeatWords: repeatWords, progress: progress, current: current, rootId: rootId, lastDay: lastDay, times: times, missedAfter: missedAfter, TIME_RE: TIME_RE };
}));
