/*!
 * BLDDueGroups - the due groups every job view shares, from BLDDue.forTarget results.
 *  - today:      daily jobs not done today, and any job late, due today or never recorded.
 *  - week:       next due within WEEK days after today: "due by <Day d Mon>", until recorded.
 *  - needed:     an as-needed job whose trigger happened after its last record.
 *  - whenNeeded: every other as-needed job, with its last date.
 * A job due later than that is up to date and not listed. Reads only; saving stays with the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'));
  else root.BLDDueGroups = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  var WEEK = 6, DAY = 86400000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var RANK = { late: 0, never: 1, today: 2 };

  function ymd(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function addDays(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  /** Day and short month, with the year when not this year. */
  function dayText(iso, today) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return '';
    return (+m[3]) + ' ' + MON[+m[2] - 1] + (m[1] !== String(today || '').slice(0, 4) ? ' ' + m[1] : '');
  }
  /** "Tue 29 Dec". */
  function weekDay(iso, today) { var d = ymd(iso); return d ? WD[new Date(d + 'T12:00:00Z').getUTCDay()] + ' ' + dayText(d, today) : ''; }

  /** The trigger a rule row names for an as-needed job: rule job.needed_when.<type_key>, '' when none. */
  function triggerOf(rules, typeKey, today) {
    if (!Due || !Due.ruleValue) return '';
    return String(Due.ruleValue(rules || [], 'job.needed_when.' + String(typeKey || '').trim(), today) || '').trim().toLowerCase();
  }
  /** The latest day on or before today that a subject left an area (areaId when given), '' when none. A stay ends on its own
      moved_out, or when the same subject's next stay row starts somewhere else (another area, or off site): moves and
      leaving rows add a new row and leave moved_out blank, so the next row's moved_in is the day the area was left. */
  function roomLeft(occupancy, today, areaId) {
    var best = '', bySubject = {};
    function seen(area, day) {
      day = ymd(day);
      if (!area || !day || day > today || (areaId && area !== areaId)) return;
      if (day > best) best = day;
    }
    (occupancy || []).forEach(function (r, i) {
      if (!r) return;
      seen(r.area_id, r.moved_out);
      if (r.subject_id) (bySubject[r.subject_id] = bySubject[r.subject_id] || []).push({ r: r, i: i, k: ymd(r.moved_in) });
    });
    Object.keys(bySubject).forEach(function (id) {
      var rows = bySubject[id].filter(function (x) { return x.k; }).sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i; });
      for (var n = 1; n < rows.length; n++) {
        var prev = rows[n - 1].r, next = rows[n].r;
        if (prev.area_id && next.area_id !== prev.area_id && !ymd(prev.moved_out)) seen(prev.area_id, next.moved_in);
      }
    });
    return best;
  }
  /** When a trigger happened after last (YYYY-MM-DD): {on, text}, else null. */
  var TRIGGERS = {
    room_left: function (ctx, last) {
      var on = roomLeft(ctx.occupancy, ctx.today, ctx.areaId);
      return on && (!last || on > last) ? { on: on, text: 'room left ' + dayText(on, ctx.today) } : null;
    }
  };

  /** The words for one job that is not as needed, as its group shows them: Today's words, "due by <Day d Mon>" this week,
      else "next <d Mon>". */
  function words(j, today) {
    today = ymd(today);
    if (!j) return '';
    if (j.status === 'late') return Due.lateText(j, today);
    if (j.status === 'never') return 'Never recorded';
    if (j.status === 'today') return 'Due today';
    var next = ymd(j.next_due);
    if (!next) return '';
    return next > today && next <= addDays(today, WEEK) ? 'due by ' + weekDay(next, today) : 'next ' + dayText(next, today);
  }

  /**
   * jobs: forTarget results ({type_key, label, every_days, status, next_due, last_done, days_late, never}).
   * opts: {today, rules, occupancy, areaId, daily: function (job) -> true for a daily job (default every_days 1)}.
   * Returns {today, week, needed, whenNeeded}: lists of {key, label, status, text, next, last, daily}.
   */
  function group(jobs, opts) {
    opts = opts || {};
    var today = ymd(opts.today), end = today ? addDays(today, WEEK) : '';
    var out = { today: [], week: [], needed: [], whenNeeded: [] };
    var isDaily = typeof opts.daily === 'function' ? opts.daily : function (j) { return j.every_days === 1; };
    (jobs || []).forEach(function (j) {
      if (!j || !j.type_key) return;
      var last = ymd(j.last_done), next = ymd(j.next_due);
      var row = { key: j.type_key, label: j.label || j.type_key, status: j.status, next: next, last: last, daily: !!isDaily(j), daysLate: +j.days_late || 0 };
      if (j.status === 'as_needed') {
        var fire = TRIGGERS[triggerOf(opts.rules, j.type_key, today)];
        var hit = fire ? fire({ occupancy: opts.occupancy, today: today, areaId: opts.areaId }, last) : null;
        if (hit) { row.text = hit.text; row.on = hit.on; out.needed.push(row); return; }
        row.text = last ? 'last ' + dayText(last, today) : 'none recorded';
        out.whenNeeded.push(row);
        return;
      }
      if (RANK[j.status] != null) { row.text = words(j, today); out.today.push(row); return; }
      if (row.daily) return;   // a daily job done today
      if (next && next > today && next <= end) { row.text = words(j, today); out.week.push(row); }
    });
    var byLabel = function (a, b) { return String(a.label).localeCompare(String(b.label)); };
    out.today.sort(function (a, b) { return (b.daily - a.daily) || (RANK[a.status] - RANK[b.status]) || (b.daysLate - a.daysLate) || byLabel(a, b); });
    out.week.sort(function (a, b) { return a.next < b.next ? -1 : a.next > b.next ? 1 : byLabel(a, b); });
    out.needed.sort(function (a, b) { return a.on < b.on ? -1 : a.on > b.on ? 1 : byLabel(a, b); });
    out.whenNeeded.sort(byLabel);
    return out;
  }

  return { group: group, words: words, triggerOf: triggerOf, roomLeft: roomLeft, weekDay: weekDay, dayText: dayText, WEEK: WEEK };
}));
