/*!
 * BLDDogJobs - the jobs on one dog card, grouped or one by one (the owner approved the design 2 Dec 2026).
 *  - Grouped (the default): "Every day" groups with a 14-day strip per job, then "Repeating jobs" groups by
 *    check_type.group. Each group folds to one line: its name, how many jobs, and anything late or due.
 *  - One by one: every job in one list: needs doing (late first), up to date, as needed.
 *  - An as-needed job (blank every_days) never says "not yet today"; it shows the last time it was done.
 * Reads and draws only: saving stays with the hub (data-ddue-done, data-dday-key). No names in here.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'), require('./due-groups.js'));
  else root.BLDDogJobs = factory(root.BLDDue, root.BLDDueGroups);
}(typeof self !== 'undefined' ? self : this, function (Due, Groups) {
  'use strict';
  var DAILY_GROUP = 'Daily checks', OTHER_GROUP = 'Other jobs';
  var NOTES = { dognote: 1, litternote: 1 };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var LATE_RANK = { late: 0, never: 1, today: 2 };

  function yes(x) { return String(x == null ? '' : x).trim().toLowerCase() === 'true'; }
  function canon(k) { return Due.canonKey(k || ''); }
  /** "9 Feb", or "22 Nov 2027" when not this year. */
  function day(iso, today) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return '';
    return (+m[3]) + ' ' + MON[+m[2] - 1] + (m[1] !== String(today || '').slice(0, 4) ? ' ' + m[1] : '');
  }
  function safe(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* OWNER ONLY (16 Dec 2026): the dog's stay in force today follows an earlier open stay in the same room (no moved_out, no
     other row between), i.e. the room was recorded twice and the first stay never closed. A notice only: no button, no write.
     Reads the page's own rows (T) and who is acting (actingState), so the dog card passes nothing new. */
  function twice(dog, today) {
    var G = typeof self !== 'undefined' ? self : {};
    if (!G.actingState || !/^owner/.test(G.actingState()) || !G.T) return '';
    var rows = (G.T['BLD-occupancy.csv'] || []).map(function (r, i) { return { r: r, i: i, k: String(r.moved_in || '').slice(0, 10) }; })
      .filter(function (x) { return x.r.subject_id === dog && (!x.k || x.k <= today); })
      .sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i; });
    var cur = rows.pop(), prev = rows.pop();
    if (!cur || !prev || !cur.r.area_id || cur.r.moved_out || prev.r.moved_out || prev.r.area_id !== cur.r.area_id) return '';
    var on = function (x) { return x.k ? day(x.k, today) : 'a row with no date'; };   // an undated stay still reads as a phrase
    return '<p class="dj-who mut" data-dj-twice>Room recorded twice (from ' + safe(on(prev)) + ' and ' + safe(on(cur)) + '); the earlier stay was never closed.</p>';
  }
  function lower(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }

  /**
   * The card's model. o: {summary: BLDJobCal.dogSummary(...), jobs: BLDDue.forTarget(...) for this dog (all statuses),
   * types: the check_type rows in force, today}. Returns {daily: [{name, lines, notYet}], repeat: [{name, rows, late, due}],
   * flat: {needs, ok, asNeeded}}.
   */
  function model(o) {
    var s = o.summary || { lines: [], asNeeded: [] }, today = o.today, byKey = {}, labelOf = {};
    (o.types || []).forEach(function (t) { if (t && t.type_key) { byKey[canon(t.type_key)] = t; labelOf[String(t.type_key).trim()] = t.label || t.type_key; } });
    var dailyKeys = {}, daily = {}, dOrder = [];
    function dgroup(name) { if (!daily[name]) { daily[name] = { name: name, lines: [], notYet: 0 }; dOrder.push(name); } return daily[name]; }
    (s.lines || []).forEach(function (l) {
      dailyKeys[l.key] = 1;
      var g = dgroup(l.group || DAILY_GROUP);
      g.lines.push(l); if (!l.today) g.notYet++;
    });
    var groups = {}, rOrder = [], flat = { needs: [], ok: [], asNeeded: [] }, seenAsn = {};
    function rgroup(name) { if (!groups[name]) { groups[name] = { name: name, rows: [], late: 0, due: 0 }; rOrder.push(name); } return groups[name]; }
    var lastAsn = {}; (s.asNeeded || []).forEach(function (a) { lastAsn[a.key] = a; });
    (o.jobs || []).forEach(function (j) {
      var k = canon(j.type_key); if (dailyKeys[k] || NOTES[k] || Due.isRound(j.type_key)) return;
      var t = byKey[k] || {}, every = j.every_days, asn = j.status === 'as_needed';
      if (j.by_age) return;   /* a litter age job: not on a dog card */
      if (every === 1) {   /* a daily dog job with no record yet for this dog: one daily line, not yet today */
        var dl = { key: k, label: j.label, group: String(t.group || j.group || '').trim(), today: false, done: 0, of: 0, away: 0, strip: [], concern: null, concernsYear: 0, none: true };
        var dg = dgroup(dl.group || DAILY_GROUP); dg.lines.push(dl); dg.notYet++; return;
      }
      if (asn && !String(t.group || j.group || '').trim() && !lastAsn[k]) return;   /* an as-needed job with no group, never done for this dog: not listed */
      var name = String(t.group || j.group || '').trim() || OTHER_GROUP;
      var r = { key: j.type_key, ck: k, label: j.label, status: j.status, asNeeded: asn, last: j.last_done || (lastAsn[k] && lastAsn[k].last) || '', next: j.next_due || '',
        includes: String(t.includes || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return lower(labelOf[x] || x); }),
        asksItem: yes(t.asks_item), itemLabel: t.item_label || '', asksAmount: yes(t.asks_amount), unit: t.amount_unit || '', asksNote: yes(t.note_required), noteLabel: t.note_label || '',
        hasDays: !!lastAsn[k] };
      r.text = asn ? 'as needed · ' + (r.last ? 'last ' + day(r.last, today) : 'none recorded')
        : Groups ? Groups.words(j, today) + (j.status === 'ok' && r.includes.length ? ' · covers ' + r.includes.join(', ') : '')
        : j.status === 'late' ? Due.lateText(j, today)
        : j.status === 'today' ? 'Due today'
        : j.status === 'never' ? 'Never recorded'
        : 'next ' + day(j.next_due, today) + (r.includes.length ? ' · covers ' + r.includes.join(', ') : '');
      r.tone = asn ? '' : j.status === 'late' || j.status === 'never' ? 'late' : j.status === 'today' ? 'due' : 'ok';
      /* Done: on a job that needs doing, and on an as-needed job, except one that asks what and how much (medicine,
         food), which has its own form on the card */
      r.done = asn ? !(r.asksItem && r.asksAmount) : r.tone === 'late' || r.tone === 'due';
      r.daysLate = +j.days_late || 0;
      var g = rgroup(name); g.rows.push(r);
      if (r.tone === 'late') g.late++; else if (r.tone === 'due') g.due++;
      if (asn) { seenAsn[k] = 1; flat.asNeeded.push(r); } else if (r.done) flat.needs.push(r); else flat.ok.push(r);
    });
    /* an as-needed job done for this dog that no longer applies to it is still shown with its last date */
    (s.asNeeded || []).forEach(function (a) {
      if (seenAsn[a.key] || NOTES[a.key]) return;
      if ((o.jobs || []).some(function (j) { return canon(j.type_key) === a.key; })) return;
      var r = { key: (byKey[a.key] && byKey[a.key].type_key) || a.key, ck: a.key, label: a.label, status: 'as_needed', asNeeded: true, last: a.last, text: 'as needed · last ' + day(a.last, today), tone: '', done: false, includes: [], hasDays: true };
      rgroup(a.group || OTHER_GROUP).rows.push(r); flat.asNeeded.push(r);
    });
    /* the owner, 14 Dec 2026: a count of not done names its jobs, so a daily line not yet done today comes first */
    dOrder.forEach(function (n) { var ls = daily[n].lines; daily[n].lines = ls.filter(function (l) { return !l.today; }).concat(ls.filter(function (l) { return l.today; })); });
    var rank = function (r) { return r.asNeeded ? 3 : r.tone === 'late' ? 0 : r.tone === 'due' ? 1 : 2; };
    rOrder.forEach(function (n) { groups[n].rows.sort(function (a, b) { return rank(a) - rank(b) || (b.daysLate - a.daysLate) || String(a.next).localeCompare(String(b.next)) || String(a.label).localeCompare(String(b.label)); }); });
    flat.needs.sort(function (a, b) { return (LATE_RANK[a.status] - LATE_RANK[b.status]) || (b.daysLate - a.daysLate) || String(a.label).localeCompare(String(b.label)); });
    flat.ok.sort(function (a, b) { return String(a.next).localeCompare(String(b.next)) || String(a.label).localeCompare(String(b.label)); });
    flat.asNeeded.sort(function (a, b) { return String(a.label).localeCompare(String(b.label)); });
    /* daily lines in one by one: not yet today with the jobs that need doing, done today with the up to date ones */
    var dailyFlat = [];
    dOrder.forEach(function (n) { daily[n].lines.forEach(function (l) { dailyFlat.push(l); }); });
    rOrder.sort(function (a, b) { return a === OTHER_GROUP ? 1 : b === OTHER_GROUP ? -1 : 0; });
    return { daily: dOrder.map(function (n) { return daily[n]; }), repeat: rOrder.map(function (n) { return groups[n]; }), flat: flat, dailyFlat: dailyFlat };
  }

  /* ---------- drawing ---------- */
  function pill(cls, text, k) { return '<span class="pill dj-pill ' + cls + '"' + (k ? ' data-dj-pill="' + k + '"' : '') + '>' + text + '</span>'; }
  function stat(l, today) {
    if (l.none) return '<span class="dj-stat">' + (AWAY ? 'not here today' : 'not yet today') + ' · no record yet</span>';
    var missed = Math.max(0, (l.of || 0) - (l.done || 0));   /* of counts done and missed days only (not here and today are apart) */
    /* nothing in the last 30 days (a job that stopped, or a dog away): the last day it was done, with its year */
    var last = !l.of && l.last ? ' · last ' + day(l.last, '') : '';
    return '<span class="dj-stat">' + (l.today ? 'done today' + (l.via ? ' <span class="mut" data-dj-via>via ' + safe(lower(l.via)) + '</span>' : '') : AWAY ? 'not here today' : '<span class="dj-due">not yet today</span>') + (l.of ? ' · ' + l.done + ' of ' + l.of + ' days' : '') + last
      + (l.away ? ' · <span data-dday-away>' + l.away + ' not here</span>' : '')
      + '</span>' + (missed ? missList(l, missed, today) : '');
  }
  /* "N missed" opens the N dates (the owner, 14 Dec 2026); missedDays comes with the summary, the strip is the fallback */
  function missList(l, n, today) {
    var ds = l.missedDays || (l.strip || []).filter(function (c) { return c.st === 'missed'; }).map(function (c) { return c.iso; });
    return '<details class="dj-miss"><summary class="dday-miss" data-dj-missed>' + n + ' missed</summary><span class="dj-mdays" data-dj-mdays>Missed: '
      + ds.slice().reverse().map(function (d) { return safe(day(d, today)); }).join(', ') + '</span></details>';
  }
  var STRIP_WORD = { done: 'done', away: 'not here', missed: 'missed', due: 'not yet today', none: 'no record', before: 'before records' };
  function strip(e, l, dmy) {
    if (!l.strip || !l.strip.length) return '';
    var words = l.strip.map(function (c) { return (dmy ? dmy(c.iso) : c.iso) + ': ' + (c.concern ? 'done, concern' : STRIP_WORD[c.st] || c.st); });
    return '<span class="dj-strip" role="img" aria-label="' + e('Last 14 days. ' + words.join('; ')) + '">' + l.strip.map(function (c, i) {
      return '<i class="dj-d ' + (c.st === 'none' ? 'no' : c.st === 'before' ? 'bf' : c.st) + (c.concern ? ' con' : '') + (i === l.strip.length - 1 ? ' t' : '') + '" title="' + e(words[i]) + '"></i>'; }).join('') + '</span>';
  }
  function concernLine(e, l, today) {
    if (!l.concern) return '';
    return '<div class="dj-alert" data-dj-concern><b>Concern ' + e(day(l.concern.iso, today)) + ':</b> ' + e(l.concern.text || 'no note') + (l.concernsYear > 1 ? '. ' + l.concernsYear + ' this year.' : '.') + '</div>';
  }
  function doneBtn(e, r, dog) {
    if (!r.done) return '';
    var ask = '';
    if (r.asksItem) ask += '<label class="ddue-in">' + e(r.itemLabel || 'What') + ' <input data-ddue-item="' + e(r.key) + '" aria-label="' + e((r.itemLabel || 'What') + ': ' + r.label) + '"></label>';
    if (r.asksAmount) ask += '<label class="ddue-in">' + e(r.unit ? 'Amount (' + r.unit + ')' : 'Amount') + ' <input inputmode="decimal" data-ddue-amount="' + e(r.key) + '" aria-label="' + e((r.unit ? 'Amount (' + r.unit + ')' : 'Amount') + ': ' + r.label) + '"></label>';
    if (r.asksNote) ask += '<label class="ddue-in">' + e(r.noteLabel || 'Note') + ' <input data-ddue-note="' + e(r.key) + '" aria-label="' + e((r.noteLabel || 'Note') + ': ' + r.label) + '"></label>';
    if (typeof BLDSocPlan !== 'undefined' && BLDSocPlan.forType(r.key)) ask += BLDSocPlan.optionalHtml(e, r.key);
    var word = r.asksAmount && r.unit && !r.asksItem ? 'Add ' + r.unit : 'Done';
    /* job evidence photos (4 Dec 2026): the hub's "+ Photo" for a job whose evidence is optional or required, beside Done */
    var ev = EVPICK ? EVPICK(r.key, dog) || '' : '';
    return '<span class="ddue-act">' + ask + ev + '<button type="button" class="btn" data-ddue-done="' + e(r.key) + '" aria-label="' + e(word + ': ' + r.label) + '">' + e(word) + '</button></span>';
  }
  /* the last save's words for one job, shown at its own button (3 Dec 2026: "no messages far down the card") */
  var ROWMSG = null, EVPICK = null, AWAY = false;   /* AWAY: the dog is off site, collected or deceased today (15 Dec 2026) */
  function rowMsg(r) { return ROWMSG && ROWMSG.key === r.key ? '<span class="ddue-rmsg" data-ddue-rmsg role="status">' + ROWMSG.html + '</span>' : ''; }
  function row(e, r, dog, open) {
    var name = r.hasDays ? '<button type="button" class="dj-n dday-line' + (r.asNeeded ? ' dday-asn' : '') + '" data-dday-key="' + e(r.ck) + '" data-dday-dog="' + e(dog) + '" aria-expanded="' + (open === r.ck ? 'true' : 'false') + '">' + e(r.label) + '</button>'
      : '<span class="dj-n">' + e(r.label) + '</span>';
    var lab = r.group && r.group !== OTHER_GROUP ? '<span class="dj-glab mut" data-dj-glab>' + e(r.group) + '</span>' : '';
    return '<div class="dj-row ddue-row"' + (r.done ? ' data-ddue="' + e(r.key) + '"' : ' data-djob="' + e(r.key) + '"') + '>' + name + lab
      + '<span class="dj-s' + (r.tone ? ' ' + r.tone : '') + '"' + (r.done && !r.asNeeded ? ' data-ddue-state="' + (r.status === 'today' ? 'today' : r.status) + '"' : '') + '>' + e(r.text) + '</span>' + doneBtn(e, r, dog) + rowMsg(r) + '</div>';
  }
  /* A hook for another screen to add under one daily line (e.g. "Check this dog" under the health check): extra(dog,
     key) returns its own HTML, or '' / undefined for nothing. A hook that throws adds nothing; the card still draws. */
  function extraHtml(extra, dog, key) {
    if (typeof extra !== 'function') return '';
    var h = ''; try { h = extra(dog, key); } catch (err) { h = ''; }
    return h ? '<div class="dj-extra" data-dj-extra="' + key + '">' + h + '</div>' : '';
  }
  function dailyLine(e, l, dog, open, today, dmy, extra) {
    return '<div class="dj-daily' + (l.today || AWAY ? '' : ' nt') + '" data-dj-daily="' + e(l.key) + '"><div class="dj-dh">'
      + '<button type="button" class="dj-n dday-line" data-dday-key="' + e(l.key) + '" data-dday-dog="' + e(dog) + '" aria-expanded="' + (open === l.key ? 'true' : 'false') + '"' + (l.none ? ' disabled' : '') + '>' + e(l.label) + '</button>'
      + stat(l, today) + '</div>' + strip(e, l, dmy) + concernLine(e, l, today) + extraHtml(extra, dog, e(l.key)) + '</div>';
  }
  /* Repeating jobs: one closed row (count and the worst of late, due or up to date); open, the jobs by Late, Due and Done,
     Late and Due open, Done closed. Each row keeps its job group as a small label. st.open keys: repeat, repeat-late,
     repeat-due, repeat-done (a person's taps; missing = the default). */
  var REP = 'repeat';
  function repeatHtml(e, m, st, dog, open, calIn) {
    var all = [];
    m.repeat.forEach(function (g) { g.rows.forEach(function (r) { r.group = g.name; all.push(r); }); });
    var late = all.filter(function (r) { return r.tone === 'late'; }), due = all.filter(function (r) { return r.tone === 'due'; });
    var done = all.filter(function (r) { return r.tone !== 'late' && r.tone !== 'due'; });
    late.sort(function (a, b) { return (b.daysLate - a.daysLate) || String(a.label).localeCompare(String(b.label)); });
    due.sort(function (a, b) { return String(a.label).localeCompare(String(b.label)); });
    done.sort(function (a, b) { return (!!a.asNeeded - !!b.asNeeded) || String(a.next).localeCompare(String(b.next)) || String(a.label).localeCompare(String(b.label)); });
    var keys = all.map(function (r) { return r.ck; }), calHere = calIn(keys);
    var was = function (k, dflt) { return st.open && st.open[k] != null ? st.open[k] : dflt; };
    var isOpen = was(REP, false) || !!calHere || !!(ROWMSG && all.some(function (r) { return r.key === ROWMSG.key; }));
    var worst = late.length ? pill('no', late.length + ' late', 'late') : due.length ? pill('w', due.length + ' due', 'due') : pill('dj-okp', 'up to date', 'ok');
    function part(k, name, rows, dflt, toggle) {
      if (!rows.length) return '';
      var o = was(k, dflt) || (calHere && rows.some(function (r) { return r.ck === open; })) || (ROWMSG && rows.some(function (r) { return r.key === ROWMSG.key; }));
      return '<details class="dj-grp dj-rpart" data-dj-grp="' + k + '"' + (o ? ' open' : '') + '><summary><span class="dj-gname">' + name + '</span>' + pill('i', String(rows.length), 'n')
        + (toggle ? '<span class="dj-tg dj-tg-show">Show done</span><span class="dj-tg dj-tg-hide">Hide done</span>' : '') + '</summary><div class="dj-body">'
        + rows.map(function (r) { return row(e, r, dog, open); }).join('') + '</div></details>';
    }
    return '<details class="dj-grp dj-rep" data-dj-grp="' + REP + '" data-dj-rep' + (isOpen ? ' open' : '') + '><summary><span class="dj-gname">Repeating</span>'
      + pill('i', String(all.length), 'n') + worst + '</summary><div class="dj-body">'
      + part(REP + '-late', 'Late', late, true) + part(REP + '-due', 'Due', due, true) + part(REP + '-done', 'Done', done, false, true)
      + calHere + '</div></details>';
  }
  /**
   * The card section's inner HTML. st: {view: 'grouped'|'one', open: {group name: true|false} (a person's taps; missing =
   * the default), cal: '' or the open calendar's HTML, calKey, calGroup}. o.extra: optional hook, see extraHtml. The default: a daily group is open, a repeating
   * group opens when it has a late or due job.
   */
  function html(m, o) {
    ROWMSG = o.rowMsg || null; AWAY = !!o.off; EVPICK = typeof o.evPick === 'function' ? o.evPick : null;
    var e = o.esc, dog = o.dog, st = o.state || {}, view = st.view === 'one' ? 'one' : 'grouped', open = st.calKey || '', today = o.today, dmy = o.dmy;
    var sw = '<div class="dj-sw"><span class="dj-swl mut" id="djl-' + e(dog) + '">Show jobs</span><span class="dj-seg" role="group" aria-labelledby="djl-' + e(dog) + '">'
      + '<button type="button" data-dj-view="grouped" aria-pressed="' + (view === 'grouped') + '">Grouped</button>'
      + '<button type="button" data-dj-view="one" aria-pressed="' + (view === 'one') + '">One by one</button></span></div>';
    if (!m.daily.length && !m.repeat.length) return twice(dog, today);   // no jobs: the owner's notice still shows
    var cal = st.cal || '';
    function calIn(keys) { return cal && keys.indexOf(open) >= 0 ? cal : ''; }
    var out = '';
    if (view === 'grouped') {
      var dayOut = '', dayN = 0, dayNot = 0;
      m.daily.forEach(function (g) { dayN += g.lines.length; dayNot += g.notYet; });
      m.daily.forEach(function (g) {
        var isOpen = st.open && st.open[g.name] != null ? st.open[g.name] : true;
        var keys = g.lines.map(function (l) { return l.key; }), first = g.lines.filter(function (l) { return !l.none; })[0];
        var ny = g.lines.filter(function (l) { return !l.today; }).map(function (l) { return l.label; });   /* the owner, 14 Dec 2026: the count names its jobs */
        dayOut += '<details class="dj-grp" data-dj-grp="' + e(g.name) + '"' + (isOpen ? ' open' : '') + '><summary><span class="dj-gname">' + e(g.name) + '</span>'
          + pill('i', g.lines.length + ' job' + (g.lines.length === 1 ? '' : 's'), 'n')
          + (!g.notYet ? pill('dj-okp', 'all done today', 'ok') : AWAY ? pill('i', 'not here today', 'away')
            : pill('w dj-ny', (ny.length < 3 ? 'not yet today: ' + e(ny.join(' and ')) : ny.length + ' not yet today') + (o.noRoom ? ' · no room recorded, so not on the round' : ''), 'due')) + '</summary><div class="dj-body">'
          + (g.notYet && !AWAY && o.noRoom ? '<p class="dj-who" data-dj-noroom>No room recorded, so not on the round. <button type="button" class="btn quiet" data-move-dog="' + e(dog) + '" data-from="">Choose a room</button></p>' : '')
          + (ny.length > 2 && !AWAY ? '<p class="dj-who dj-nyl" data-dj-nyl>Not yet today: ' + e(ny.join(', ')) + '</p>' : '')
          + g.lines.map(function (l) { return dailyLine(e, l, dog, open, today, dmy, o.extra); }).join('')
          + (first ? '<div class="dj-links"><button type="button" class="btn quiet" data-dday-key="' + e(first.key) + '" data-dday-dog="' + e(dog) + '" data-dday-view="year">Year view</button>'
            + '<button type="button" class="btn quiet" data-dday-key="' + e(first.key) + '" data-dday-dog="' + e(dog) + '" data-dday-view="month">Month</button></div>' : '')
          + calIn(keys) + '</div></details>';
      });
      if (m.daily.length) dayOut += '<ul class="dj-key mut" aria-label="Day squares">' + [['done', 'done'], ['done con', 'done, concern'], ['away', 'not here'], ['missed', 'missed'], ['due t', 'not yet today'], ['no', 'no record'], ['bf', 'before records']]
        .map(function (k) { return '<li><i class="dj-d ' + k[0] + '"></i>' + k[1] + '</li>'; }).join('') + '</ul>';
      if (m.daily.length) {
        var tOpen = st.open && st.open.today != null ? st.open.today : (dayNot > 0 && !AWAY) || !!(cal && m.daily.some(function (g) { return g.lines.some(function (l) { return l.key === open; }); }));
        out += '<details class="dj-grp dj-today" data-dj-grp="today"' + (tOpen ? ' open' : '') + '><summary><span class="dj-gname">Today</span>' + pill('i', String(dayN), 'n')
          + (!dayNot ? pill('dj-okp', 'all done today', 'ok') : AWAY ? pill('i', 'not here today', 'away') : pill('w', dayNot + ' not yet', 'due')) + '</summary><div class="dj-body">' + dayOut + '</div></details>';
      }
      if (m.repeat.length) out += repeatHtml(e, m, st, dog, open, calIn);
    } else {
      var notYet = m.dailyFlat.filter(function (l) { return !l.today; }), doneToday = m.dailyFlat.filter(function (l) { return l.today; });
      var dl = function (l) { return '<div class="dj-row" data-djob="' + e(l.key) + '"><button type="button" class="dj-n dday-line" data-dday-key="' + e(l.key) + '" data-dday-dog="' + e(dog) + '" aria-expanded="' + (open === l.key ? 'true' : 'false') + '"' + (l.none ? ' disabled' : '') + '>' + e(l.label) + '</button>'
        + '<span class="dj-s ' + (l.today ? 'ok' : 'due') + '">' + (l.today ? '✓ today' : AWAY ? 'not here today' : 'not yet today') + (l.of ? ' · ' + l.done + '/' + l.of : '') + '</span></div>'; };
      var away = AWAY ? notYet : []; if (AWAY) notYet = [];
      if (m.flat.needs.length || notYet.length) out += '<div class="dj-sec">Needs doing</div>' + m.flat.needs.filter(function (r) { return r.tone === 'late'; }).map(function (r) { return row(e, r, dog, open); }).join('')
        + m.flat.needs.filter(function (r) { return r.tone !== 'late'; }).map(function (r) { return row(e, r, dog, open); }).join('') + notYet.map(dl).join('');
      if (away.length) out += '<div class="dj-sec">Not here today</div>' + away.map(dl).join('');
      if (doneToday.length || m.flat.ok.length) out += '<div class="dj-sec">Up to date</div>' + doneToday.map(dl).join('') + m.flat.ok.map(function (r) { return row(e, r, dog, open); }).join('');
      if (m.flat.asNeeded.length) out += '<div class="dj-sec">As needed</div>' + m.flat.asNeeded.map(function (r) { return row(e, r, dog, open); }).join('');
      out += cal;
    }
    var key = '';
    var who = (o.who ? '<p class="dj-who" data-dj-who>Jobs for ' + e(o.who) + '</p>' : '') + twice(dog, today);
    return who + sw + '<div class="dj-views" data-k="due" data-dog="' + e(dog) + '" data-dj-shown="' + view + '">' + out + key + '<p class="mut ddue-msg" data-ddue-msg role="status">' + (o.msg || '') + '</p></div>';
  }

  /* Print shows every repeating job: the section and its parts open for the print, then go back as they were. */
  if (typeof window !== 'undefined') {
    var printShut = [];
    window.addEventListener('beforeprint', function () {
      printShut = Array.prototype.filter.call(document.querySelectorAll('details.dj-rep, details.dj-rpart'), function (d) { return !d.open; });
      printShut.forEach(function (d) { d.open = true; });
    });
    window.addEventListener('afterprint', function () { printShut.forEach(function (d) { d.open = false; }); printShut = []; });
  }
  /* Selecting "not yet today" opens its group at the first job not yet done (a closed group showed only the count). */
  if (typeof document !== 'undefined') document.addEventListener('click', function (ev) {
    var p = ev.target.closest && ev.target.closest('.dj-ny'), d = p && p.closest('details'); if (!d) return;
    ev.preventDefault(); d.open = true; var n = d.querySelector('.dj-daily.nt'); if (n) n.scrollIntoView({ block: 'center' });
  });
  return { model: model, html: html, day: day, DAILY_GROUP: DAILY_GROUP, OTHER_GROUP: OTHER_GROUP };
}));
