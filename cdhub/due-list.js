/*!
 * BLDDueList - one due list for every job view, from BLDDue.forTarget results.
 *  - today:      daily jobs not done today, and any job late, due today or never recorded.
 *  - week:       next due within WEEK days after today: "due by <Day d Mon>", until recorded.
 *  - needed:     an as-needed job whose trigger happened after its last record.
 *  - whenNeeded: every other as-needed job, with its last date.
 * A job due later than that is up to date and not listed. Reads only; saving stays with the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'));
  else root.BLDDueList = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  var WEEK = 6, DAY = 86400000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var RANK = { late: 0, never: 1, today: 2 };

  function ymd(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function addDays(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  /** "9 Feb", or "9 Feb 2027" when not this year. */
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
  /** The latest day on or before today that a dog left (occupancy moved_out), in areaId when given; '' when none. */
  function roomLeft(occupancy, today, areaId) {
    var best = '';
    (occupancy || []).forEach(function (r) {
      var out = ymd(r && r.moved_out);
      if (!out || out > today || (areaId && r.area_id !== areaId)) return;
      if (out > best) best = out;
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
      if (RANK[j.status] != null) {
        row.text = j.status === 'late' ? Due.lateText(j, today) : j.status === 'never' ? 'Never recorded' : 'Due today';
        out.today.push(row);
        return;
      }
      if (row.daily) return;   // a daily job done today
      if (next && next > today && next <= end) { row.text = 'due by ' + weekDay(next, today); out.week.push(row); }
    });
    var byLabel = function (a, b) { return String(a.label).localeCompare(String(b.label)); };
    out.today.sort(function (a, b) { return (b.daily - a.daily) || (RANK[a.status] - RANK[b.status]) || (b.daysLate - a.daysLate) || byLabel(a, b); });
    out.week.sort(function (a, b) { return a.next < b.next ? -1 : a.next > b.next ? 1 : byLabel(a, b); });
    out.needed.sort(function (a, b) { return a.on < b.on ? -1 : a.on > b.on ? 1 : byLabel(a, b); });
    out.whenNeeded.sort(byLabel);
    return out;
  }

  return { group: group, triggerOf: triggerOf, roomLeft: roomLeft, weekDay: weekDay, dayText: dayText, WEEK: WEEK };
}));
