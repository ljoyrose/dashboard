/*!
 * BLDRota - the rota's rules: who is on each shift, who is away, holiday hours, cover warnings and who may approve.
 *
 * Pure functions only: no page, no saving, no network. The hub (People > Rota) and the staff app (My shifts) both
 * load this file, so both work it out the same way, offline too. Spec: AA_ROTA-DUTIES-RESEARCH_2026-12-20 section 11.
 *
 * Shifts are two fixed codes, DAY and OVERNIGHT. Whoever is on OVERNIGHT is the key holder.
 * Settings are dated rule rows (breeding_rule), never fixed here; the numbers below are only the fallback:
 *   staffing.min.DAY (2)  staffing.min.OVERNIGHT (1)  staffing.dogs_per_staff (20)
 *   rota.week_a_starts (a Monday)  rota.repeat (weekly | fortnightly)  leave.year_start (04-01, MM-DD)
 *   leave.allowance_hours.person.<person_id>  rota.edit.roles (OWNER,MANAGER)
 * Rows (the two new tables, not live yet):
 *   duty_assignment: id, shift_code, person_id, on_date (blank = a pattern row), repeat_week (A | B | blank = every week),
 *                    dow (1 Mon .. 7 Sun), status (on | off), from_date, to_date, corrects_id
 *   leave:           id, person_id, leave_type (holiday | sick), from_date, to_date, hours, status (requested |
 *                    approved | declined), approved_by, approved_at, note, corrects_id
 * Weeks run Monday to Sunday. Who still owes anything, and every total, is worked out here, never stored.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDRota = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SHIFTS = ['DAY', 'OVERNIGHT'];
  var KEY_HOLDER_SHIFT = 'OVERNIGHT';
  var FALLBACK = {
    'staffing.min.DAY': '2', 'staffing.min.OVERNIGHT': '1', 'staffing.dogs_per_staff': '20',
    'rota.repeat': 'weekly', 'leave.year_start': '04-01', 'rota.edit.roles': 'OWNER,MANAGER'
  };
  var DAY_MS = 86400000;

  /* ---------- dates: 'YYYY-MM-DD' strings, worked in UTC so no clock change moves a day ---------- */
  function ms(iso) { var p = String(iso || '').split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function okDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(ms(s)); }
  function addDays(d, n) { return iso(ms(d) + n * DAY_MS); }
  function daysBetween(a, b) { return Math.round((ms(b) - ms(a)) / DAY_MS); }   // b - a
  function dow(d) { var w = new Date(ms(d)).getUTCDay(); return w === 0 ? 7 : w; }   // Mon 1 .. Sun 7
  function weekStart(d) { return addDays(d, 1 - dow(d)); }
  function inRange(d, from, to) { return (!from || d >= from) && (!to || d <= to); }

  /* ---------- rule rows ---------- */
  /** The value of a dated rule row on a day: the latest effective_from on or before it, not past its to_date. */
  function rule(rules, key, onDate) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (!r || r.rule_key !== key) return;
      var from = r.effective_from || '';
      if (from && onDate && from > onDate) return;
      if (r.to_date && onDate && r.to_date < onDate) return;
      if (!best || from >= (best.effective_from || '')) best = r;
    });
    return best ? String(best.value) : (key in FALLBACK ? FALLBACK[key] : '');
  }
  function num(rules, key, onDate) { var n = parseFloat(rule(rules, key, onDate)); return isNaN(n) ? 0 : n; }

  /** A row replaced by a later row (corrects_id) no longer counts; the newest wins. Nothing is ever deleted. */
  function current(rows) {
    var replaced = {};
    (rows || []).forEach(function (r) { if (r && r.corrects_id) replaced[r.corrects_id] = true; });
    return (rows || []).filter(function (r) { return r && !replaced[r.id]; });
  }

  /* ---------- the A / B fortnight ---------- */
  /** 'A' or 'B' for the week holding d. Whole weeks counted from rota.week_a_starts, backwards as well as forwards. */
  function weekLetter(d, rules) {
    var anchor = rule(rules, 'rota.week_a_starts', d);
    if (!okDate(anchor)) return 'A';
    var weeks = Math.floor(daysBetween(weekStart(anchor), weekStart(d)) / 7);
    return ((weeks % 2) + 2) % 2 === 0 ? 'A' : 'B';
  }

  /* ---------- people ---------- */
  /** The role a person holds on a day (person_role rows; the highest of OWNER, MANAGER, STAFF wins). '' = none. */
  function roleOf(personId, d, roles) {
    var rank = { OWNER: 3, MANAGER: 2, STAFF: 1 }, best = '';
    (roles || []).forEach(function (r) {
      if (!r || r.person_id !== personId || !rank[r.role_code]) return;
      if (!inRange(d, r.started_on, r.ended_on)) return;
      if (!best || rank[r.role_code] > rank[best]) best = r.role_code;
    });
    return best;
  }

  /* ---------- leave ---------- */
  /** Approved leave covering a day, or null. Requested and declined rows never take anyone off the rota. */
  function awayOn(personId, d, leave) {
    var hit = null;
    current(leave).forEach(function (l) {
      if (l.person_id === personId && l.status === 'approved' && inRange(d, l.from_date, l.to_date || l.from_date)) hit = hit || l;
    });
    return hit;
  }

  /** The leave year holding d: {from, to}. leave.year_start is MM-DD (04-01 = 1 April to 31 March). */
  function leaveYear(d, rules) {
    var md = rule(rules, 'leave.year_start', d);
    if (!/^\d{2}-\d{2}$/.test(md)) md = FALLBACK['leave.year_start'];
    var y = +String(d).slice(0, 4), start = y + '-' + md;
    if (d < start) start = (y - 1) + '-' + md;
    var next = (+start.slice(0, 4) + 1) + '-' + md;
    return { from: start, to: addDays(next, -1) };
  }

  /**
   * A booking that crosses the leave-year end becomes one row per year. Hours are typed per booking, so the split is
   * offered pro rata by days (to the nearest quarter hour, the rest on the last part) for the person to check.
   */
  function splitByYear(from, to, hours, rules) {
    to = to || from;
    var parts = [], start = from;
    while (start <= to) {
      var yr = leaveYear(start, rules), end = to < yr.to ? to : yr.to;
      parts.push({ from_date: start, to_date: end, days: daysBetween(start, end) + 1 });
      start = addDays(end, 1);
    }
    var total = parseFloat(hours), allDays = daysBetween(from, to) + 1, given = 0;
    parts.forEach(function (p, i) {
      if (isNaN(total)) { p.hours = ''; return; }
      p.hours = i === parts.length - 1 ? Math.round((total - given) * 100) / 100 : Math.round(total * p.days / allDays * 4) / 4;
      given += p.hours;
    });
    return parts.map(function (p) { return { from_date: p.from_date, to_date: p.to_date, hours: p.hours }; });
  }

  /** Approved hours of one type in the leave year holding d. A row counts in the year its from_date falls in. */
  function hoursUsed(personId, type, d, leave, rules) {
    var yr = leaveYear(d, rules), sum = 0;
    current(leave).forEach(function (l) {
      if (l.person_id !== personId || l.leave_type !== type || l.status !== 'approved') return;
      if (!inRange(l.from_date, yr.from, yr.to)) return;
      var h = parseFloat(l.hours); if (!isNaN(h)) sum += h;
    });
    return Math.round(sum * 100) / 100;
  }

  /** Holiday: {allowance, used, left, waiting}. allowance '' = not set yet (no row). */
  function holiday(personId, d, leave, rules) {
    var raw = rule(rules, 'leave.allowance_hours.person.' + personId, d), allowance = raw === '' ? '' : parseFloat(raw);
    var used = hoursUsed(personId, 'holiday', d, leave, rules), yr = leaveYear(d, rules), waiting = 0;
    current(leave).forEach(function (l) {
      if (l.person_id === personId && l.leave_type === 'holiday' && l.status === 'requested' && inRange(l.from_date, yr.from, yr.to)) {
        var h = parseFloat(l.hours); if (!isNaN(h)) waiting += h;
      }
    });
    return { allowance: allowance, used: used, left: allowance === '' || isNaN(allowance) ? '' : Math.round((allowance - used) * 100) / 100, waiting: waiting };
  }

  /* ---------- who is on ---------- */
  /**
   * Who is on one shift on one day: {people:[ids on], away:[{person_id, leave_type}], planned:[ids before leave]}.
   * Pattern rows (no on_date) for that weekday, A/B week and date window first; then single-day rows: on adds, off removes.
   */
  function onShift(d, shift, ctx) {
    var rules = ctx.rules, duties = current(ctx.duties), fortnight = rule(rules, 'rota.repeat', d) === 'fortnightly';
    var letter = weekLetter(d, rules), wd = dow(d), set = {}, order = [];
    function add(id) { if (!set[id]) { set[id] = true; order.push(id); } }
    function drop(id) { if (set[id]) { set[id] = false; } }
    duties.forEach(function (r) {
      if (r.shift_code !== shift || r.on_date || +r.dow !== wd || r.status === 'off') return;
      if (!inRange(d, r.from_date, r.to_date)) return;
      if (fortnight && r.repeat_week && r.repeat_week !== letter) return;
      add(r.person_id);
    });
    duties.forEach(function (r) {
      if (r.shift_code !== shift || r.on_date !== d) return;
      if (r.status !== 'off') add(r.person_id);
      else if (!awayOn(r.person_id, d, ctx.leave)) drop(r.person_id);   // off for a leave row this reader can see: kept, listed as away
    });
    var planned = order.filter(function (id) { return set[id]; }), people = [], away = [];
    planned.forEach(function (id) {
      var l = awayOn(id, d, ctx.leave);
      if (l) away.push({ person_id: id, leave_type: l.leave_type }); else people.push(id);
    });
    return { people: people, away: away, planned: planned };
  }

  /** The person on OVERNIGHT is the key holder. '' when nobody is. */
  function keyHolder(d, ctx) { return onShift(d, KEY_HOLDER_SHIFT, ctx).people[0] || ''; }

  /* ---------- warnings (Needs you) ---------- */
  /**
   * Cover warnings from `today` for `days` days (default 14), worst first.
   * ctx: {rules, duties, leave, dogsOn(date) -> number of dogs here}. Each: {kind, date, level, have, need, dogs, cause, away}.
   *   no_key_holder: OVERNIGHT below staffing.min.OVERNIGHT   day_short: DAY below staffing.min.DAY
   *   ratio: dogs / people on DAY above staffing.dogs_per_staff   requests: holiday requests waiting (one line)
   * level: 'late' for today, else 'soon'. cause 'leave' when approved leave made the gap.
   */
  function warnings(today, ctx, days) {
    var out = [], n = days == null ? 14 : days;
    for (var i = 0; i < n; i++) {
      var d = addDays(today, i), level = i === 0 ? 'late' : 'soon', rules = ctx.rules;
      var night = onShift(d, 'OVERNIGHT', ctx), minNight = num(rules, 'staffing.min.OVERNIGHT', d);
      if (night.people.length < minNight) out.push({ kind: 'no_key_holder', date: d, level: level, have: night.people.length, need: minNight, cause: night.away.length ? 'leave' : '', away: night.away.length });
      var day = onShift(d, 'DAY', ctx), minDay = num(rules, 'staffing.min.DAY', d);
      if (day.people.length < minDay) out.push({ kind: 'day_short', date: d, level: level, have: day.people.length, need: minDay, cause: day.away.length ? 'leave' : '', away: day.away.length });
      var dogs = typeof ctx.dogsOn === 'function' ? +ctx.dogsOn(d) || 0 : 0, per = num(rules, 'staffing.dogs_per_staff', d);
      if (dogs && per) {
        var needed = Math.ceil(dogs / per);
        if (day.people.length < needed && needed > minDay) out.push({ kind: 'ratio', date: d, level: level, have: day.people.length, need: needed, dogs: dogs, cause: day.away.length ? 'leave' : '', away: day.away.length });
      }
    }
    var waiting = current(ctx.leave).filter(function (l) { return l.leave_type === 'holiday' && l.status === 'requested'; }).length;
    if (waiting) out.push({ kind: 'requests', date: today, level: 'soon', have: waiting });
    var rank = { late: 0, soon: 1 }, kind = { no_key_holder: 0, day_short: 1, ratio: 2, requests: 3 };
    return out.sort(function (a, b) { return rank[a.level] - rank[b.level] || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || kind[a.kind] - kind[b.kind]; });
  }

  /* ---------- who may do what (the save script checks the same; this only decides what to show) ---------- */
  function editRoles(rules, d) { return rule(rules, 'rota.edit.roles', d).split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
  /** May this person change the rota? OWNER, plus the roles in rota.edit.roles. */
  function canEdit(personId, d, ctx) { var r = roleOf(personId, d, ctx.roles); return r === 'OWNER' || (!!r && editRoles(ctx.rules, d).indexOf(r) >= 0); }
  /** May see and record sickness: OWNER and MANAGER (owner decision 20 Dec 2026). Staff never. */
  function canSeeSickness(personId, d, ctx) { var r = roleOf(personId, d, ctx.roles); return r === 'OWNER' || r === 'MANAGER'; }
  /**
   * May approver approve this holiday request? OWNER or MANAGER; never their own request (owner decision 20 Dec 2026);
   * a MANAGER's request only by the OWNER (owner decision 20 Dec 2026).
   */
  function canApprove(approverId, request, d, ctx) {
    if (!request || request.leave_type !== 'holiday' || request.status !== 'requested') return false;
    var who = roleOf(approverId, d, ctx.roles), asker = roleOf(request.person_id, d, ctx.roles);
    /* The owner answers to nobody: their own holiday (for example one a manager entered for them) is theirs to approve,
       as one they record themselves starts approved. Everyone else never approves their own. */
    if (who === 'OWNER') return true;
    if (approverId === request.person_id) return false;
    return who === 'MANAGER' && asker !== 'MANAGER' && asker !== 'OWNER';
  }
  /** The status a new leave row starts with. Staff and managers ask for their own holiday; editors record others' leave. */
  function newStatus(enteredBy, row, d, ctx) {
    var r = roleOf(enteredBy, d, ctx.roles);
    if (row.leave_type === 'sick') return canSeeSickness(enteredBy, d, ctx) ? 'approved' : '';
    if (enteredBy === row.person_id) return r === 'OWNER' ? 'approved' : (r ? 'requested' : '');
    if (r !== 'OWNER' && r !== 'MANAGER') return '';
    /* Recording someone else's holiday: it starts approved only when this person could approve it, so a manager
       entering another manager's or the owner's holiday leaves it waiting for the owner. */
    return canApprove(enteredBy, { person_id: row.person_id, leave_type: 'holiday', status: 'requested' }, d, ctx) ? 'approved' : 'requested';
  }

  /* ---------- the staff device's own week (never colleagues, never sickness) ---------- */
  /**
   * {days:[{date, letter, shifts:[codes], off}], holiday:{allowance, used, left, waiting}, requests:[{from_date, to_date, hours, status}]}
   * `off` is true on any day with approved leave: the reason is never given, so a sick day reads as off.
   */
  function myWeek(personId, anyDay, ctx) {
    var mon = weekStart(anyDay), days = [];
    for (var i = 0; i < 7; i++) {
      var d = addDays(mon, i), shifts = [];
      SHIFTS.forEach(function (s) { if (onShift(d, s, ctx).planned.indexOf(personId) >= 0) shifts.push(s); });
      days.push({ date: d, letter: weekLetter(d, ctx.rules), shifts: shifts, off: !!awayOn(personId, d, ctx.leave) });
    }
    var mine = current(ctx.leave).filter(function (l) { return l.person_id === personId && l.leave_type === 'holiday'; })
      .map(function (l) { return { from_date: l.from_date, to_date: l.to_date || l.from_date, hours: l.hours, status: l.status }; });
    var h = holiday(personId, anyDay, ctx.leave, ctx.rules);
    return { days: days, holiday: h, requests: mine };
  }

  return {
    SHIFTS: SHIFTS, KEY_HOLDER_SHIFT: KEY_HOLDER_SHIFT,
    addDays: addDays, dow: dow, weekStart: weekStart, weekLetter: weekLetter, rule: rule, current: current,
    roleOf: roleOf, awayOn: awayOn, leaveYear: leaveYear, splitByYear: splitByYear, hoursUsed: hoursUsed, holiday: holiday,
    onShift: onShift, keyHolder: keyHolder, warnings: warnings,
    canEdit: canEdit, canSeeSickness: canSeeSickness, canApprove: canApprove, newStatus: newStatus, myWeek: myWeek
  };
}));
