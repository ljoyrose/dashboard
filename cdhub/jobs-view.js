/*!
 * BLDJobsView - what the hub shows from BLD-check_type and BLD-check_log rows: done, due and late per job, per SOP and per
 * licence source, and each dog's or room's history. Nothing here names a job. Needs BLDDue. Reads and draws only.
 * A record says someone saved it; "opened from tag" says which screen they used, not that anyone was there.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory((root && root.BLDDue) || require('../cdhub-write/records/due.js'));
  else root.BLDJobsView = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  /* species words from the hub page (spW, spMany in index.html); neutral words without them */
  function sp() { var o = (typeof spW === 'function' ? spW('common_name', 'animal') : 'animal').toLowerCase(), m = typeof spMany === 'function' ? spMany() : 'Animals';
    return { one: o, a: (/^[aeiou]/.test(o) ? 'an ' : 'a ') + o, many: m.toLowerCase(), Many: m }; }
  var Show = (typeof module === 'object' && module.exports) ? require('./staff/lib/show-note.js') : ((typeof self !== 'undefined' && self.BLDShowNote) || { human: function (s) { return String(s || ''); } });

  var HOW = { scanned: 'opened from tag', tapped: 'tapped', typed: 'typed', site_tap: 'whole-site tap', paper: 'entered earlier', bulk: 'entered earlier (several days)', import: 'imported' };
  var OUTCOME = { ok: 'done', concern: 'concern', not_done: 'not done', recorded: 'recorded', note: 'note', part_done: 'part done' };
  var memo = null;

  /** One line per job in force: how many of its dogs or rooms are late, due or fine, and when it was last done. */
  function summary(v) {
    var litters = v.litters || [];   // only the litters the caller counts as current (a row decides; none = no litter jobs counted)
    function mix(rows) { var n = 0; (rows || []).forEach(function (r, i) { n = (n + i + String(r.performed_on || r.given_on || r.fitted_on || r.moved_in || r.moved_out || r.state || r.from_date || r.value || '').length * 13) % 1000003; }); return n; }
    var recN = v.records ? Object.keys(v.records).map(function (k) { return k + ':' + ((v.records[k] || []).length) + ':' + mix(v.records[k]); }).join(',') : '';
    var key = v.today + '|' + (v.visits || []).length + '|' + (v.rules || []).length + '|' + (v.links || []).length + '|' + v.logs.length + '|' + v.types.map(function (t) { return t.id; }).join(',') + '|' + (v.dogs || []).length + '|' + (v.subjects || []).length + '|' + (v.occupancy || []).length + ':' + mix(v.occupancy) + '|' + (v.statuses || []).length + ':' + mix(v.statuses) + '|' + recN + '|' + v.areas.length + '|' + litters.map(function (l) { return l.id; }).join(',');
    if (memo && memo.key === key) return memo.rows;
    var rows = {}, perDog = {};
    v.types.forEach(function (t) { if (Due.perDogRoom(t)) perDog[t.type_key] = true; });
    function add(targets, logs) {
      targets.forEach(function (t) {
        Due.forTarget(v.types, logs, t, v.today, v.visits, dueOpts(v)).forEach(function (j) {
          if (t.area_id && perDog[j.type_key]) return;   // counted dog by dog instead
          var r = rows[j.type_key] = rows[j.type_key] || { key: j.type_key, label: j.label, late: 0, due: 0, ok: 0, as_needed: 0, last_done: '' };
          if (j.status === 'late') r.late++;
          else if (j.status === 'today' || j.status === 'never') r.due++;
          else r[j.status]++;
          if (j.last_done > r.last_done) r.last_done = j.last_done;
        });
      });
    }
    var here = dogsNow(v);
    var groups = function (d) { return Due.groupsOf(v.links, d.id, v.today); };
    add(here.map(function (d) { return { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: groups(d), dob: d.dob || '', since: dogSince(v, d) }; }), v.logs);
    add(v.areas.map(function (a) { return areaTarget(a, here); }), v.logs);
    add(litters.map(function (l) { return { litter_id: l.id, born: l.dob || l.born_on || '' }; }), v.logs);   // born: for jobs due by the litter's age
    add([{ dogs: here.map(function (d) { return dogOne(v, d); }), litters: litters }], v.logs);   // a whole-site job about subjects is done once every one on site that day has a line
    /* every job in force is listed (NAV live check 21 Nov 2026), also one with nothing to count today: a litter job with no
       current litter, a Problem-button job (target optional). Its last record is still shown. */
    var keyOf = Due.familyKeyOf ? Due.familyKeyOf(v.types, v.today) : {}, lastOf = {};
    v.types.forEach(function (t) { if (!keyOf[t.id]) keyOf[t.id] = t.type_key; });
    v.logs.forEach(function (l) {
      var k = keyOf[l.check_type_id], d = Due.londonDate(l.happened_at || l.taken_at);
      if (!k || !d || d > v.today || l.outcome === 'note' || l.outcome === 'not_done' || l.outcome === 'part_done') return;
      if (!lastOf[k] || d > lastOf[k]) lastOf[k] = d;
    });
    function ownLast(t) {
      if (!Due.ownKey || !v.records) return '';
      var table = Due.ownKey(t);
      if (!table) return '';
      var best = '';
      (v.records[table] || []).forEach(function (r) {
        var d = Due.ownDate(table, r);
        if (d && d <= v.today && d > best) best = d;
      });
      return best;
    }
    var inForce = Due.jobsInForce(v.types, v.today);
    inForce.forEach(function (t) {
      var own = ownLast(t), last = lastOf[t.type_key] || '';
      if (own > last) last = own;
      if (!rows[t.type_key]) rows[t.type_key] = { key: t.type_key, label: t.label, late: 0, due: 0, ok: 0, as_needed: 0, last_done: last, none_now: t.target === 'optional' ? 'problem' : t.target === 'litter' ? 'no_litter' : 'none' };
      else if (last > rows[t.type_key].last_done) rows[t.type_key].last_done = last;
    });
    var list = inForce.map(function (t) {
      return Object.assign(rows[t.type_key], { sop: t.sop || '', source: t.source || '', every_days: Due.everyDays(t.every_days), frequency: String(t.frequency || '').trim() });
    }).sort(function (a, b) { return String(a.sop).localeCompare(String(b.sop)) || String(a.label).localeCompare(String(b.label)); });
    memo = { key: key, rows: list };
    return list;
  }

  /** Totals for each licence source the owner typed on the job rows. */
  function bySource(rows) {
    var m = {};
    rows.forEach(function (r) { var s = r.source || ''; var x = m[s] = m[s] || { source: s, jobs: 0, late: 0, due: 0 }; x.jobs++; x.late += r.late; x.due += r.due; });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }

  /** The owner's name for a part of the day (row job.day_part.<code>.label in force that day); no row = the code. */
  function partLabel(v, code, day) {
    var best = null;
    (v.rules || []).forEach(function (r) { if (r.rule_key === 'job.day_part.' + code + '.label' && r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day) && (!best || r.effective_from >= best.effective_from)) best = r; });
    return (best && String(best.value || '').trim()) || code;
  }

  /** How a record was made, in the owner's words (the owner 17 Nov 2026: "is that not for the app user to decide?"). Row
      job.how.<how>.label in force that day: its value is the words; "off" hides the words. No row = the starter words.
      The record always keeps how_recorded itself: only what the screen says is the owner's choice. */
  /* the owner 22 Nov 2026: "the user pays for the app, it is up to them what is displayed". Whether a screen says a record
     was entered later (entered earlier / imported / time not given / "(entered <date>)") is the owner's row
     display.entered_later in force that day: "on" shows it; no row or "off" hides it. The records always keep
     happened_at, taken_at, how_recorded and time_given: only what the screen says changes. */
  var LATE_HOW = { paper: 1, bulk: 1, import: 1 };
  function showLate(v, day) {
    var best = null;
    (v.rules || []).forEach(function (r) { if (r.rule_key === 'display.entered_later' && r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day) && (!best || r.effective_from >= best.effective_from)) best = r; });
    return !!best && /^on$/i.test(String(best.value || '').trim());
  }
  function howLabel(v, how, day) {
    if (!how) return '';
    var best = null;
    (v.rules || []).forEach(function (r) { if (r.rule_key === 'job.how.' + how + '.label' && r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day) && (!best || r.effective_from >= best.effective_from)) best = r; });
    if (!best) return LATE_HOW[how] && !showLate(v, day) ? '' : (HOW[how] || '');   // an owner's own label row for it still shows
    var w = String(best.value || '').trim();
    return /^off$/i.test(w) ? '' : w;
  }

  /** The file a record's link points at, as a Drive link: the file row's url when it is https, else its Drive file id. */
  function fileUrl(f) {
    var u = String(f.url || '').trim(), id = String(f.drive_file_id || '').trim();
    if (/^https:\/\//i.test(u)) return u;
    return /^[A-Za-z0-9_-]{20,}$/.test(id) ? 'https://drive.google.com/file/d/' + id + '/view' : '';
  }

  /** Files linked to each record (v.links rows from check_log to files, any role, link not ended), keyed by record id. */
  function filesByLog(v) {
    var files = {}, out = {};
    (v.files || []).forEach(function (f) { files[f.id] = f; });
    (v.links || []).forEach(function (k) {
      if (k.from_table !== 'check_log' || k.to_table !== 'files' || (k.to_date && k.to_date <= v.today)) return;
      var f = files[k.to_id], url = f && fileUrl(f);
      if (url) (out[k.from_id] = out[k.from_id] || []).push({ role: String(k.role || 'file').replace(/_/g, ' '), name: f.name || '', url: url });
    });
    return out;
  }

  /** Records for one dog ({subject_id}), one room ({area_id}) or one litter ({litter_id}), newest first. A corrected record gives way to its correction. */
  function history(v, target) {
    var byId = {}, replaced = {}, docs = filesByLog(v);
    v.types.forEach(function (t) { byId[t.id] = t; });
    v.logs.forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = true; });
    function sessionBit(l) {
      if (!target.subject_id) return null;
      var ids = String(l.covered_ids || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
      var ex = null;
      String(l.exceptions || '').split('|').forEach(function (p) {
        var bits = p.split(':'), id = (bits[0] || '').trim();
        if (id === target.subject_id) ex = { word: bits[1] === 'not_here' ? 'not here' : (bits[1] || 'note'), text: bits.slice(2).join(':').trim() };
      });
      if (ids.indexOf(target.subject_id) < 0 && !ex) return null;
      return ex;
    }
    return v.logs.filter(function (l) {
      if (replaced[l.id] || !byId[l.check_type_id]) return false;
      if (target.litter_id) return l.litter_id === target.litter_id;
      if (target.subject_id) return l.subject_id === target.subject_id || sessionBit(l) !== null || String(l.covered_ids || '').split('|').indexOf(target.subject_id) >= 0;
      return l.area_id === target.area_id;
    }).map(function (l) {
      var tg = String(l.time_given || ''), at = l.happened_at || l.taken_at || '', bit = target.subject_id && l.subject_id !== target.subject_id ? sessionBit(l) : null;
      var inRound = target.subject_id && l.subject_id !== target.subject_id && (String(l.covered_ids || '').split('|').indexOf(target.subject_id) >= 0 || bit);
      return { at: at, noTime: tg.toLowerCase() === 'false', part: /^part:/i.test(tg) ? partLabel(v, tg.slice(5), Due.londonDate(at)) : '', label: byId[l.check_type_id].label, outcome: l.outcome, by: l.taken_by || '', how: l.how_recorded || '', note: Show.human((bit && bit.text) || l.note || ''), item: inRound ? ('included in the round' + (bit ? ' · ' + bit.word : '')) : (l.item || ''), amount: l.amount || '', files: docs[l.id] || [] };
    }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  }

  /** Best to worst: fewest late, then fewest due, then SOP and name. */
  function bestFirst(a, b) { return a.late - b.late || a.due - b.due || String(a.sop).localeCompare(String(b.sop)) || String(a.label).localeCompare(String(b.label)); }

  /** Compliance: done, due and late per job, best to worst. Each number opens the SOP it belongs to (v.sopHref). */
  function complianceHtml(v, pill) {
    var e = v.esc, rows = summary(v).slice().sort(bestFirst), late = rows.reduce(function (n, r) { return n + r.late; }, 0);
    var open = v.fold ? v.fold('jobs') : ' open';
    var h = '<section class="card" id="compJobs"><details class="compfold" data-fold="jobs"' + open + '><summary><h3>Jobs' + pill(late) + '</h3></summary>';
    if (!rows.length) return h + '<p class="mut">No job rows yet.</p></details></section>';
    /* the printed due list (owner 2 Dec 2026): repeating jobs due or late, Today or This week, one A4 sheet to tick by hand */
    h += '<div class="frow" data-dl-row><label for="dlSpan">Due list</label> <select id="dlSpan"><option value="today">Today</option><option value="week">This week</option></select> '
      + '<button type="button" class="btn" id="dlPrint">Print due list</button> <span class="mut" id="dlMsg" aria-live="polite"></span></div>';
    function cell(r, n, cls, k) {
      var href = r.sop && v.sopHref ? v.sopHref(r.sop) : '';
      var inner = n ? '<span class="pill ' + cls + '">' + n + '</span>' : '<span class="mut">0</span>';
      return '<td data-n="' + k + '">' + (href ? '<a href="' + e(href) + '" aria-label="' + n + ' ' + k + ', open ' + e(r.sop) + '">' + inner + '</a>' : inner) + '</td>';
    }
    // the owner 17 Nov 2026 (checks A): an owner's note covering a past period (how_recorded owner_note) is shown as written,
    // with the day it was entered, so anyone reading sees it was recorded afterwards.
    var notes = (v.logs || []).filter(function (l) { return String(l.how_recorded || '') === 'owner_note' && l.note; });
    var seenNote = {};
    notes.forEach(function (l) { var k = l.note; if (seenNote[k]) return; seenNote[k] = 1;
      var lateOn = showLate(v, v.today || String(l.taken_at || '').slice(0, 10));
      h += '<p class="note" data-owner-note>Owner\u2019s note: ' + e(l.note) + (l.taken_at && lateOn ? ' <span class="mut">(entered ' + e(v.dmy ? v.dmy(String(l.taken_at).slice(0, 10)) : String(l.taken_at).slice(0, 10)) + (l.taken_by ? ' by ' + e(l.taken_by) : '') + ')</span>' : '') + '</p>'; });
    h += '<div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>SOP</th><th>job</th><th>done</th><th>due</th><th>late</th><th>last</th></tr></thead><tbody>'
      + rows.map(function (r) {
        var sop = r.sop ? (v.sopHref ? '<a href="' + e(v.sopHref(r.sop)) + '">' + e(r.sop) + '</a>' : e(r.sop)) : '—';
        var done = NONE_NOW[r.none_now] ? '<td data-n="done"><span class="mut">' + NONE_NOW[r.none_now] + '</span></td>'
          : r.as_needed && !r.ok ? '<td data-n="done"><span class="mut">as needed</span></td>' : cell(r, r.ok, 'ok', 'done');
        return '<tr data-job="' + e(r.key) + '"><td class="mut">' + sop + '</td><td><b>' + e(r.label) + '</b> <span class="mut" data-every>' + e(timing(r)) + '</span>' + rowDoneHtml(v, r) + '</td>' + done + cell(r, r.due, 'w', 'due') + cell(r, r.late, 'no', 'late')
          + '<td class="mut" data-n="last">' + e(r.last_done ? v.dmy(r.last_done) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    h += '<h4>By licence source</h4><div class="scroll" tabindex="0" role="group" aria-label="Table, scroll sideways for more"><table><thead><tr><th>source</th><th>jobs</th><th>due</th><th>late</th></tr></thead><tbody>'
      + bySource(rows).sort(function (a, b) { return a.late - b.late || a.due - b.due || String(a.source).localeCompare(String(b.source)); }).map(function (s) {
        function n(x, cls) { return '<td>' + (x ? '<span class="pill ' + cls + '">' + x + '</span>' : '<span class="mut">0</span>') + '</td>'; }
        return '<tr data-source="' + e(s.source) + '"><td>' + e(s.source || 'No source entered') + '</td><td>' + s.jobs + '</td>' + n(s.due, 'w') + n(s.late, 'no') + '</tr>';
      }).join('') + '</tbody></table></div>';
    return h + '</details></section>';
  }

  /** How often, in words, from the job row's every_days: 365 = every 12 months, 14 = every 2 weeks; null = as needed. */
  function everyWords(n) {
    if (!n) return 'as needed';
    if (n === 1) return 'daily';
    if (n === 7) return 'weekly';
    if (n % 365 === 0) return 'every ' + (n / 365 * 12) + ' months';
    if (n % 7 === 0) return 'every ' + (n / 7) + ' weeks';
    return 'every ' + n + ' days';
  }

  /** The job's timing in the owner's own words (its frequency, e.g. "Daily and when dirty"), else from every_days. */
  function timing(r) { return r.frequency || everyWords(r.every_days); }
  /** Why a job has nothing to count today: no current litter, or it is recorded from the Problem button. */
  var NONE_NOW = { no_litter: 'no litter now', problem: 'Problem button' };

  /** The job row in force today for a type_key, or null. */
  function typeInForce(v, key) {
    var list = Due.jobsInForce(v.types || [], v.today);
    for (var i = 0; i < list.length; i++) if (list[i].type_key === key) return list[i];
    return null;
  }
  function yes(v) { return String(v).toLowerCase() === 'true'; }
  /** A London wall-clock date and time as a UTC ISO time. Noon is the earlier-day default. */
  function londonIso(date, time) {
    var p = String(date || '').split('-').map(Number), q = String(time || '12:00').split(':').map(Number);
    if (p.length < 3 || !(p[0] > 0)) return '';
    var guess = Date.UTC(p[0], p[1] - 1, p[2], q[0] || 0, q[1] || 0);
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess));
    var g = {};
    f.forEach(function (x) { g[x.type] = Number(x.value); });
    return new Date(guess - (Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - guess)).toISOString();
  }
  /** Put the chosen day on a tap. Today keeps the real time. An earlier day is noon London, and confirm_unusual so an old day is kept. */
  function applyDay(fields, day, today, now) {
    if (day && day > today) return false;
    if (!day || day === today) { if (now) fields.happened_at = now; return true; }
    var at = londonIso(day, '12:00');
    if (!at) return false;
    fields.happened_at = at;
    fields.confirm_unusual = 'yes';
    return true;
  }
  /** Due, late, or never recorded. A job with no litter on site has nothing to record. */
  function needsRecord(r) {
    if (!r || r.none_now === 'no_litter') return false;
    if (r.due || r.late) return true;
    return !r.last_done;
  }
  function openJob(j) {
    if (!j) return false;
    if (j.status === 'late' || j.status === 'today' || j.status === 'never') return true;
    return j.status === 'as_needed' && !j.last_done;
  }
  function dueOpts(v) { return { rules: v.rules || [], settings: v.settings || [], records: v.records || null }; }
  function dogsNow(v) {
    var list = v.subjects || v.dogs || [];
    if (!v.occupancy) return v.dogs || [];
    return list.filter(function (d) { return Due.onSite(d, v.occupancy, v.statuses || [], v.today, v.rules || []); });
  }
  function areaTarget(a, here) {
    var inRoom = (here || []).filter(function (d) { return (d.area_id || d.areaId) === a.id; });
    return { area_id: a.id, roomDogIds: inRoom.map(function (d) { return d.id; }), roomDogs: inRoom.map(function (d) { return { id: d.id, dob: d.dob || '' }; }), areaKind: a.kind || '', areaUse: a.use || '', areaGroup: a.grouping || a.group || '', areaRetired: !!a.retired, areaNoDogs: !!a.noDogs };
    var ids = (here || []).filter(function (d) { return (d.area_id || d.areaId) === a.id; }).map(function (d) { return d.id; });
    return { area_id: a.id, roomDogIds: ids, areaKind: a.kind || '', areaUse: a.use || '', areaGroup: a.grouping || a.group || '', areaRetired: !!a.retired, areaNoDogs: !!a.noDogs };
  }
  function dogGroups(v, d) { return d.groups || Due.groupsOf(v.links || [], d.id, v.today); }
  /* the day a dog came (BLDDue.arrivedOn: born here = its birth day, else its first move in); '' when the view has no occupancy.
     A dog job counts from it, so a dog that came last week is not late for a 30-day job that started months ago (as on the staff Board). */
  function dogSince(v, d) { return d.since || (v.occupancy && Due.arrivedOn ? Due.arrivedOn(d, v.occupancy) : ''); }
  function dogOne(v, d) { return { id: d.id, area_id: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', kind: d.kind || '', since: dogSince(v, d) }; }
  function jobFor(v, target, key) {
    var list = Due.forTarget(v.types, v.logs, target, v.today, v.visits || [], dueOpts(v));
    for (var i = 0; i < list.length; i++) if (list[i].type_key === key) return list[i];
    return null;
  }
  /**
   * Who still needs this check recorded: dogs, rooms, litters, or one whole-site line.
   * A dog job (target dog) is listed dog by dog. Board > Jobs lists those done every few days on its site screen (BLDDue.dueTargets).
   */
  function dueItems(v, t) {
    var dogs = dogsNow(v), areas = v.areas || [], litters = v.litters || [];
    function dogItem(d) { return { kind: 'dog', id: d.id, area_id: d.area_id || d.areaId || '', label: d.name || d.label || d.id }; }
    if (Due.perDogSite(t)) {
      return dogs.filter(function (d) { return openJob(jobFor(v, { dogs: [dogOne(v, d)] }, t.type_key)); }).map(dogItem);
    }
    if (t.target === 'dog' || Due.perDogRoom(t)) {
      return dogs.filter(function (d) {
        return openJob(jobFor(v, { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', since: dogSince(v, d) }, t.type_key));
      }).map(dogItem);
    }
    if (t.target === 'area') {
      return areas.filter(function (a) {
        return openJob(jobFor(v, areaTarget(a, dogs), t.type_key));
      }).map(function (a) { return { kind: 'area', id: a.id, label: a.code || a.name || a.label || a.id }; });
    }
    if (t.target === 'either') {
      var ds = dogs.filter(function (d) {
        return openJob(jobFor(v, { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', since: dogSince(v, d) }, t.type_key));
      }).map(dogItem);
      var as = areas.filter(function (a) { return openJob(jobFor(v, areaTarget(a, dogs), t.type_key)); }).map(function (a) {
        return { kind: 'area', id: a.id, label: a.code || a.name || a.label || a.id };
      });
      return ds.concat(as);
    }
    if (t.target === 'litter') {
      return litters.filter(function (l) {
        return openJob(jobFor(v, { litter_id: l.id, born: l.dob || l.born_on || l.born || '' }, t.type_key));
      }).map(function (l) { return { kind: 'litter', id: l.id, label: l.name || l.label || 'Litter' }; });
    }
    if (t.target === 'none') {
      return openJob(jobFor(v, {}, t.type_key)) ? [{ kind: 'site', id: '', label: 'Whole site' }] : [];
    }
    if (t.target === 'optional') return [{ kind: 'site', id: '', label: t.label || 'This check' }];
    return [];
  }
  /**
   * Repeating jobs (every_days over 1) with a late dog, room or litter, for the hub Home "Needs you today":
   * [{ key, label, every_days, late, kind }], most late first. kind: dog, room, litter, mixed (dogs and rooms) or site.
   * late counts the late targets only (not due today, not never-recorded-but-not-yet-late); a whole-site job about dogs counts its late dogs.
   */
  function lateJobs(v) {
    var byKey = {};
    Due.jobsInForce(v.types, v.today).forEach(function (t) { byKey[t.type_key] = t; });
    return summary(v).map(function (r) {
      var t = byKey[r.key];
      if (!t || !(r.every_days > 1)) return null;
      var kind = Due.perDogSite(t) || Due.perDogRoom(t) || t.target === 'dog' ? 'dog' : t.target === 'area' ? 'room' : t.target === 'litter' ? 'litter' : t.target === 'either' ? 'mixed' : 'site';
      var n = r.late;
      if (Due.perDogSite(t)) {
        var young = Due.leavePupsOut ? Due.leavePupsOut(t, v.rules || [], v.today, v.settings || []) : Due.excludeJuvenile(v.rules || [], t.type_key, v.today, v.settings || []);
        var covered = {};
        Due.dogsFor(t, { dogs: dogsNow(v).map(function (d) { return dogOne(v, d); }) }).forEach(function (x) { covered[x.id] = 1; });
        n = dogsNow(v).filter(function (d) {
          if (!covered[d.id] || (young && Due.isJuvenile(d, v.today, v.rules || []))) return false;
          var j = jobFor(v, { dogs: [dogOne(v, d)] }, t.type_key);
          return !!j && j.status === 'late';
        }).length;
      }
      return n > 0 ? { key: r.key, label: r.label, every_days: r.every_days, frequency: r.frequency, late: n, kind: kind } : null;
    }).filter(Boolean).sort(function (a, b) { return b.late - a.late || String(a.label).localeCompare(String(b.label)); });
  }
  /**
   * Dogs, rooms or litters this job can be recorded against, including ones already done.
   * due is true when that one is still late, due or never recorded. A whole-site line is a single site item.
   */
  function pickList(v, t) {
    if (!t) return [];
    var dogs = dogsNow(v), areas = v.areas || [], litters = v.litters || [];
    function dogItem(d) {
      var target = { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', since: dogSince(v, d) };
      if (Due.perDogSite(t)) target = { dogs: [dogOne(v, d)] };
      var j = jobFor(v, target, t.type_key);
      if (!j) return null;
      return { kind: 'dog', id: d.id, area_id: d.area_id || d.areaId || '', label: d.name || d.label || d.id, due: openJob(j) };
    }
    if (Due.perDogSite(t)) {
      var covered = {}, out = [];
      Due.dogsFor(t, { dogs: dogs.map(function (d) { return dogOne(v, d); }) }).forEach(function (x) { covered[x.id] = x; });
      dogs.forEach(function (d) { if (!covered[d.id]) return; var item = dogItem(d); if (item) out.push(item); });
      return out;
    }
    if (t.target === 'dog' || Due.perDogRoom(t)) {
      return dogs.map(dogItem).filter(Boolean);
    }
    if (t.target === 'area') {
      return areas.map(function (a) {
        var j = jobFor(v, areaTarget(a, dogs), t.type_key);
        if (!j) return null;
        return { kind: 'area', id: a.id, label: a.code || a.name || a.label || a.id, due: openJob(j) };
      }).filter(Boolean);
    }
    if (t.target === 'either') {
      return dogs.map(dogItem).filter(Boolean).concat(areas.map(function (a) {
        var j = jobFor(v, areaTarget(a, dogs), t.type_key);
        if (!j) return null;
        return { kind: 'area', id: a.id, label: a.code || a.name || a.label || a.id, due: openJob(j) };
      }).filter(Boolean));
    }
    if (t.target === 'litter') {
      return litters.map(function (l) {
        var j = jobFor(v, { litter_id: l.id, born: l.dob || l.born_on || l.born || '' }, t.type_key);
        if (!j) return null;
        return { kind: 'litter', id: l.id, label: l.name || l.label || 'Litter', due: openJob(j) };
      }).filter(Boolean);
    }
    if (t.target === 'none') {
      var jn = jobFor(v, {}, t.type_key);
      return [{ kind: 'site', id: '', label: 'Whole site', due: openJob(jn) }];
    }
    if (t.target === 'optional') return [{ kind: 'site', id: '', label: t.label || 'This check', due: true }];
    return [];
  }
  /** A dog, room or litter job needs the same chooser the Board opens before it saves. A whole-site line does not. */
  function needsPick(t) {
    if (!t) return false;
    if (Due.perDogSite(t) || Due.perDogRoom(t)) return true;
    return t.target === 'dog' || t.target === 'area' || t.target === 'litter' || t.target === 'either';
  }
  /** What a save still needs, in the same words as the staff check form. */
  function gaps(type, entry) {
    var e = {};
    if (type.target === 'area' && !entry.area_id) e.area_id = 'Choose the room.';
    if (type.target === 'dog' && !entry.subject_id) e.subject_id = 'Choose the ' + sp().one + '.';
    if (type.target === 'litter' && !entry.litter_id) e.litter_id = 'Choose the litter.';
    if (type.target === 'either' && !entry.area_id && !entry.subject_id) e.area_id = 'Choose a room or ' + sp().a + '.';
    if (yes(type.asks_item) && !entry.item) e.item = (type.item_label || 'This') + ' is needed.';
    if (yes(type.asks_amount) && !entry.amount) e.amount = 'Amount is needed.';
    if (yes(type.note_required) && !entry.note) e.note = (type.note_label || 'A note') + ' is needed.';
    return e;
  }
  /**
   * The check_log saves for the ticked rows. Dog and room jobs are one add each (subject_id or area_id).
   * A litter job sends litter_id and no subject_id. A whole-site job about dogs is one add_site.
   * how_recorded is tapped, or site_tap for a whole-site line. happened_at is the real time. Never a paper catch-up.
   */
  function savePlans(v, key, picked, extra, now) {
    var t = typeInForce(v, key);
    if (!t) return { error: 'That check is not set up.' };
    extra = extra || {};
    var base = { check_type_id: t.id, outcome: String(t.asks_outcome).toLowerCase() === 'false' ? 'recorded' : 'ok', happened_at: now || '' };
    if (extra.item) base.item = extra.item;
    if (extra.amount) base.amount = extra.amount;
    if (extra.note) base.note = extra.note;
    var list = picked || [];
    if (t.target === 'none' && Due.perDogSite(t)) {
      var ids = list.filter(function (p) { return p.kind === 'dog' && p.id; }).map(function (p) { return p.id; });
      if (!ids.length) return { error: 'Tick ' + sp().a + '.' };
      var site = Object.assign({}, base, { how_recorded: 'site_tap', dog_ids: ids.join('|') });
      var sg = gaps(t, site), sk = Object.keys(sg)[0];
      if (sk) return { error: sg[sk] };
      return { plans: [{ action: 'add_site', fields: site }] };
    }
    if (!list.length && (t.target === 'none' || t.target === 'optional')) list = [{ kind: 'site' }];
    if (!list.length) return { error: 'Tick one.' };
    var plans = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i], f = Object.assign({}, base, { how_recorded: p.kind === 'site' && t.target === 'none' ? 'site_tap' : 'tapped' });
      if (p.kind === 'dog') f.subject_id = p.id;
      if (p.kind === 'area') f.area_id = p.id;
      if (p.kind === 'dog' && Due.perDogRoom(t) && p.area_id) f.area_id = p.area_id;
      if (p.kind === 'litter') { f.litter_id = p.id; delete f.subject_id; }
      var g = gaps(t, f), first = Object.keys(g)[0];
      if (first) return { error: g[first] };
      plans.push({ action: 'add', fields: f });
    }
    return { plans: plans };
  }
  /**
   * The save a tap on The Board, Jobs, sends for this job. Whole-site lines are one add_site
   * (how_recorded site_tap). A dog, room or litter line is one add (how_recorded tapped), and a
   * room job about dogs is one add_site for the ticked dogs in that room. Today uses the real time.
   * An earlier day is noon Europe/London. taken_by is stamped by the save from the signed-in user.
   */
  function tapPlans(v, key, picked, extra, day, now) {
    var t = typeInForce(v, key);
    if (!t) return { error: 'That check is not set up.' };
    /* 1 Dec 2026: a job that asks an amount (a weight) gets one box per ticked dog. A ticked one carries its own amount;
       a blank one is not sent and is given back in skipped (ids), and never takes another dog's amount. */
    var per = yes(t.asks_amount) && (picked || []).some(function (p) { return p && p.amount !== undefined; }), skipped = [];
    if (per) {
      picked = (picked || []).filter(function (p) {
        if (String(p.amount == null ? '' : p.amount).trim()) return true;
        skipped.push(p.id || ''); return false;
      });
      if (!picked.length) return { error: 'Type an amount for each ticked one. Nothing was sent.', skipped: skipped };
      var all = [];
      var groups = {}, order = [];
      picked.forEach(function (p) { var a = String(p.amount).trim(), g = (Due.perDogRoom(t) ? (p.area_id || '') : '') + '\u0000' + a; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(p); });
      for (var gi = 0; gi < order.length; gi++) {
        var list0 = groups[order[gi]], one = tapPlans(v, key, list0.map(function (p) { var c = Object.assign({}, p); delete c.amount; return c; }), Object.assign({}, extra || {}, { amount: String(list0[0].amount).trim() }), day, now);
        if (one.error) return { error: one.error, skipped: skipped };
        all = all.concat(one.plans);
      }
      return { plans: all, skipped: skipped };
    }
    day = day || v.today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return { error: 'Pick today or an earlier day.' };
    if (day > v.today) return { error: 'Pick today or an earlier day.' };
    extra = extra || {};
    var outcome = String(t.asks_outcome).toLowerCase() === 'false' ? 'recorded' : 'ok';
    function withExtra(fields) {
      if (extra.item) fields.item = extra.item;
      if (extra.amount) fields.amount = extra.amount;
      if (extra.note) fields.note = extra.note;
      return fields;
    }
    function dated(fields) {
      if (!applyDay(fields, day, v.today, now)) return null;
      return fields;
    }
    if (Due.perDogSite(t)) {
      var ids = (picked || []).filter(function (p) { return p.kind === 'dog' && p.id; }).map(function (p) { return p.id; });
      if (!ids.length) return { error: 'Tick ' + sp().a + '.' };
      var site = dated(withExtra({ check_type_id: t.id, outcome: outcome, how_recorded: 'site_tap', dog_ids: ids.join('|') }));
      if (!site) return { error: 'Pick today or an earlier day.' };
      var sg = gaps(t, site), sk = Object.keys(sg)[0];
      if (sk) return { error: sg[sk] };
      return { plans: [{ action: 'add_site', fields: site }] };
    }
    if (Due.perDogRoom(t)) {
      var groups = {};
      (picked || []).forEach(function (p) {
        if (p.kind !== 'dog' || !p.id || !p.area_id) return;
        (groups[p.area_id] = groups[p.area_id] || []).push(p.id);
      });
      var areas = Object.keys(groups);
      if (!areas.length) return { error: 'Tick ' + sp().a + '.' };
      var roomPlans = [];
      for (var i = 0; i < areas.length; i++) {
        var rf = dated(withExtra({ check_type_id: t.id, outcome: outcome, how_recorded: 'site_tap', area_id: areas[i], dog_ids: groups[areas[i]].join('|') }));
        if (!rf) return { error: 'Pick today or an earlier day.' };
        var rg = gaps(t, rf), rk = Object.keys(rg)[0];
        if (rk) return { error: rg[rk] };
        roomPlans.push({ action: 'add_site', fields: rf });
      }
      return { plans: roomPlans };
    }
    var list = picked || [];
    if (!list.length && (t.target === 'none' || t.target === 'optional')) list = [{ kind: 'site' }];
    var plan = savePlans(v, key, list, extra, now || '');
    if (plan.error || !plan.plans) return plan;
    if (t.target === 'none') plan.plans.forEach(function (p) { p.action = 'add_site'; p.fields.how_recorded = 'site_tap'; });
    for (var j = 0; j < plan.plans.length; j++) {
      if (!dated(plan.plans[j].fields)) return { error: 'Pick today or an earlier day.' };
    }
    return plan;
  }
  function recordFields(e, t, prefix, noAmount) {
    prefix = prefix || 'sop';
    var h = '';
    if (yes(t.asks_item)) h += '<div class="frow"><label>' + e(t.item_label || 'What') + ' <input data-' + prefix + '-item="' + e(t.type_key) + '" aria-label="' + e(t.item_label || 'What') + '"></label></div>';
    if (yes(t.asks_amount) && !noAmount) h += '<div class="frow"><label>' + e(t.amount_unit ? 'Amount (' + t.amount_unit + ')' : 'Amount') + ' <input data-' + prefix + '-amount="' + e(t.type_key) + '" aria-label="Amount"></label></div>';
    if (yes(t.note_required)) h += '<div class="frow"><label>' + e(t.note_label || 'Note') + ' <input data-' + prefix + '-note="' + e(t.type_key) + '" aria-label="' + e(t.note_label || 'Note') + '"></label></div>';
    return h;
  }
  function dayInput(e, attr, key, today, label) {
    return '<input type="date" ' + attr + '="' + e(key) + '" max="' + e(today || '') + '" value="' + e(today || '') + '" aria-label="Day done: ' + e(label) + '">';
  }
  /** Tick rows for a dog, room or litter chooser. Due ones start ticked, except a whole-site job about dogs (those start clear, as on the Board). */
  /* amount: {attr, unit} gives each row its own amount box (a job that asks an amount, several to tick) */
  function choiceHtml(e, attr, allAttr, key, items, precheck, amount) {
    var ticks = items.map(function (p) {
      var on = precheck(p) ? ' checked' : '';
      var tick = '<input type="checkbox" ' + attr + '="' + e(key) + '" data-kind="' + e(p.kind) + '"' + (p.area_id ? ' data-area="' + e(p.area_id) + '"' : '') + (p.due ? '' : ' data-done="1"') + ' value="' + e(p.id) + '"' + on + '> ' + e(p.label);
      if (!amount) return '<label class="dcs-row">' + tick + '</label>';
      var word = amount.unit ? 'Amount (' + amount.unit + ')' : 'Amount';
      return '<div class="dcs-row job-amt-row"><label>' + tick + '</label><input class="job-amt" inputmode="decimal" ' + amount.attr + '="' + e(key) + '" data-for="' + e(p.id) + '" data-label="' + e(p.label) + '" aria-label="' + e(word + ': ' + p.label) + '" placeholder="' + e(word) + '"></div>';
    }).join('');
    var all = items.length > 1 ? '<button type="button" class="btn quiet" ' + allAttr + '="' + e(key) + '">Select all</button>' : '';
    return all + ticks;
  }
  /** Date plus a tick on each Jobs row. Dog, room and litter jobs keep a chooser, hidden until the tick is pressed. */
  function rowDoneHtml(v, row) {
    var e = v.esc, t = typeInForce(v, row.key);
    if (!t) return '';
    var items = needsPick(t) ? pickList(v, t).filter(function (p) { return p.kind !== 'site'; }) : [];
    var asks = yes(t.asks_item) || yes(t.asks_amount) || yes(t.note_required);
    var pick = '';
    if (items.length || asks) {
      var pre = !Due.perDogSite(t);
      var perAmt = yes(t.asks_amount) && items.length > 1 ? { attr: 'data-job-amount-for', unit: t.amount_unit || '' } : null;
      pick = '<div data-job-pick="' + e(row.key) + '" hidden>' + choiceHtml(e, 'data-job-tick', 'data-job-all', row.key, items, function (p) { return pre && p.due; }, perAmt) + recordFields(e, t, 'job', !!perAmt) + '</div>';
    }
    var flash = v.doneNote && v.doneNote.key === row.key ? (v.doneNote.html || '') : '';
    return '<div class="frow" data-job-box="' + e(row.key) + '">' + dayInput(e, 'data-job-day', row.key, v.today, row.label)
      + '<button type="button" class="btn" data-job-done="' + e(row.key) + '" aria-label="Done: ' + e(row.label) + '">\u2713</button></div>'
      + (v.evPick ? v.evPick(row.key) : '') + pick + '<p class="mut" data-job-msg="' + e(row.key) + '" role="status">' + flash + '</p>';
  }
  /** Record / Done under a job. Due dogs or rooms start ticked. When none are due, the same control stays so an earlier day can still be recorded. */
  function recordHtml(v, row) {
    var e = v.esc, t = typeInForce(v, row.key);
    if (!t) return '';
    var open = dueItems(v, t);
    var items = open.length ? open : (needsPick(t) ? pickList(v, t).filter(function (p) { return p.kind !== 'site'; }) : (t.target === 'none' || t.target === 'optional' ? [{ kind: 'site', id: '', label: 'Whole site' }] : []));
    var pre = open.length > 0;
    var verb = (!row.last_done && !row.due && !row.late) ? 'Record' : 'Done';
    var day = dayInput(e, 'data-sop-day', row.key, v.today, row.label);
    if (!items.length) {
      return '<div data-sop-record="' + e(row.key) + '"><p class="mut" data-sop-empty="' + e(row.key) + '">Nothing here to record.</p><div class="frow">' + day
        + '<button type="button" class="btn" data-sop-save="' + e(row.key) + '">' + e(verb) + '</button></div>'
        + '<p class="mut" data-sop-msg="' + e(row.key) + '" role="status"></p></div>';
    }
    /* SOP card list (owner 4 Dec 2026): when some are due, the ones already done (or covered by an all-dogs record) stay in
       the list, shown ticked and marked done, so no one wonders where a dog went. They are not sent again. */
    var done = [];
    if (pre && needsPick(t)) {
      var openIds = {}; items.forEach(function (p) { openIds[p.kind + ':' + p.id] = 1; });
      done = pickList(v, t).filter(function (p) { return p.kind !== 'site' && !openIds[p.kind + ':' + p.id]; });
    }
    var many = items.length > 1 || (items.length === 1 && done.length > 0);
    var text = pre && many ? 'Mark all due as done today' : verb;
    var perAmt = many && yes(t.asks_amount) ? { attr: 'data-sop-amount-for', unit: t.amount_unit || '' } : null;
    var total = items.length + done.length;
    var bar = many ? '<div class="frow sop-bar" data-sop-bar="' + e(row.key) + '">'
      + (items.length > 1 ? '<button type="button" class="btn quiet" data-sop-all="' + e(row.key) + '">Select all</button><button type="button" class="btn quiet" data-sop-clear="' + e(row.key) + '">Clear</button>' : '')
      + (total >= FIND_FROM ? '<input type="search" class="find" data-sop-find="' + e(row.key) + '" placeholder="Find" aria-label="Find in this list: ' + e(row.label) + '">' : '')
      + '<span class="mut" data-sop-count="' + e(row.key) + '" aria-live="polite">' + e(countText(pre ? items.length : 0, done.length, total)) + '</span></div>' : '';
    /* "✓ done" when the dog (room, litter) has a record of this job of its own; "✓ via all dogs" when it is covered by an
       all-dogs (whole-site) record instead (site cover, #1163) */
    var own = {};
    if (done.length) {
      var ids = {}; (v.types || []).forEach(function (x) { if (x.type_key === t.type_key) ids[x.id] = 1; });
      (v.logs || []).forEach(function (l) { if (ids[l.check_type_id]) own[l.subject_id || l.area_id || l.litter_id || ''] = 1; });
    }
    var doneRows = done.map(function (p) {
      var how = own[p.id] ? '\u2713 done' : '\u2713 via all ' + sp().many;
      return '<label class="dcs-row sop-done" data-sop-row><input type="checkbox" checked disabled data-sop-was="' + e(row.key) + '"> ' + e(p.label) + ' <span class="mut" data-sop-how>' + how + '</span></label>';
    }).join('');
    var ticks = many ? items.map(function (p) {
      var on = pre ? ' checked' : '';
      var tick = '<input type="checkbox" data-sop-tick="' + e(row.key) + '" data-kind="' + e(p.kind) + '"' + (p.area_id ? ' data-area="' + e(p.area_id) + '"' : '') + ' value="' + e(p.id) + '"' + on + '> ' + e(p.label);
      if (!perAmt) return '<label class="dcs-row" data-sop-row>' + tick + '</label>';
      var word = perAmt.unit ? 'Amount (' + perAmt.unit + ')' : 'Amount';
      return '<div class="dcs-row job-amt-row" data-sop-row><label>' + tick + '</label><input class="job-amt" inputmode="decimal" data-sop-amount-for="' + e(row.key) + '" data-for="' + e(p.id) + '" data-label="' + e(p.label) + '" aria-label="' + e(word + ': ' + p.label) + '" placeholder="' + e(word) + '"></div>';
    }).join('') : '';
    if (many) ticks = bar + '<div class="sop-ticks" data-sop-ticks="' + e(row.key) + '">' + ticks + doneRows + '</div>';
    var one = many ? '' : ' data-one-kind="' + e(items[0].kind) + '" data-one-id="' + e(items[0].id || '') + '"' + (items[0].area_id ? ' data-one-area="' + e(items[0].area_id) + '"' : '');
    var who = (!many && items[0].kind !== 'site') ? '<span class="mut">' + e(items[0].label) + '</span>' : '';
    return '<div data-sop-record="' + e(row.key) + '"' + one + '>' + ticks + who + recordFields(e, t, 'sop', !!perAmt)
      + '<div class="frow">' + day + '<button type="button" class="btn" data-sop-save="' + e(row.key) + '">' + e(text) + '</button>'
      + '<span class="mut sop-msg" data-sop-msg="' + e(row.key) + '" role="status"></span></div>'
      + (v.evPick ? v.evPick(row.key) : '') + (v.sopPics ? picsHtml(v, row.key) : '') + '</div>';
  }
  /* The job's photos (owner 4 Dec 2026: a gallery on each SOP job). Files linked to this job's records (any version of the
     job), newest first, the latest SHOW_PICS. A picture is filled from Drive by the page (data-cal-photo-id), as on the
     calendars; a file that is not a picture shows as a link. */
  var SHOW_PICS = 12;
  function picsHtml(v, key) {
    var e = v.esc, ids = {}, docs = filesByLog(v), list = [], seen = {}, replaced = {}, pic = {};
    (v.files || []).forEach(function (f) {   // a picture's Drive id, to show it (not a PDF or a link)
      var id = String(f.drive_file_id || '').trim(), url = fileUrl(f);
      if (url && /^[A-Za-z0-9_-]{20,}$/.test(id) && /^image\//.test(String(f.mime || 'image/'))) pic[url] = id;
    });
    (v.types || []).forEach(function (t) { if (t.type_key === key) ids[t.id] = 1; });
    (v.logs || []).forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = 1; });
    (v.logs || []).filter(function (l) { return ids[l.check_type_id] && !replaced[l.id] && docs[l.id]; })
      .sort(function (a, b) { return String(b.happened_at || b.taken_at).localeCompare(String(a.happened_at || a.taken_at)); })
      .forEach(function (l) { docs[l.id].forEach(function (f) { if (seen[f.url]) return; seen[f.url] = 1; list.push({ f: f, on: Due.londonDate(l.happened_at || l.taken_at) || '' }); }); });
    if (!list.length) return '';
    var shown = list.slice(0, SHOW_PICS);
    return '<div class="sop-pics" data-sop-pics="' + e(key) + '"><p class="mut">' + list.length + ' photo' + (list.length === 1 ? '' : 's') + (list.length > SHOW_PICS ? ', the latest ' + SHOW_PICS + ' shown' : '') + '</p><div class="jcal-pics">'
      + shown.map(function (x) {
        return '<a href="' + e(x.f.url) + '" target="_blank" rel="noopener noreferrer" data-sop-pic title="' + e(x.f.name) + '">'
          + (pic[x.f.url] ? '<img data-cal-photo-id="' + e(pic[x.f.url]) + '" alt="' + e(x.f.role + ', ' + (v.dmy ? v.dmy(x.on) : x.on)) + '">' : '') + '<span>' + e(v.dmy ? v.dmy(x.on) : x.on) + '</span></a>';
      }).join('') + '</div></div>';
  }
  /* "3 ticked · 2 of 12 done": ticked = to save now; done = already recorded for this period */
  var FIND_FROM = 10;
  function countText(ticked, doneN, total) { return ticked + ' ticked \u00b7 ' + doneN + ' of ' + total + ' done'; }

  function sopHtml(v, name) {
    var e = v.esc, rows = summary(v).filter(function (r) { return r.sop === name; });
    if (!rows.length) return '';
    return '<div class="sopjobs" data-sopjobs="' + e(name) + '">' + rows.map(function (r) {
      /* the count opens the list to fix it (4 Dec 2026: "1 due" and "7 late" were dead ends) */
      var go = ' type="button" data-goto="[data-sop-record=&quot;' + e(r.key) + '&quot;]" aria-label="' + e((r.late ? r.late + ' late' : r.due + ' due') + ': ' + r.label + ', go to the list') + '"';
      var state = r.late ? '<button class="pill no"' + go + '>' + r.late + ' late</button>' : r.due ? '<button class="pill w"' + go + '>' + r.due + ' due</button>' : NONE_NOW[r.none_now] ? '<span class="mut" data-none>' + NONE_NOW[r.none_now] + '</span>' : '';
      return '<div class="dcs-row"><b>' + e(r.label) + '</b><span class="mut" data-every>' + e(timing(r)) + '</span><span class="mut">' + e(r.last_done ? 'last ' + v.dmy(r.last_done) : 'not recorded') + '</span>' + state + '</div>' + recordHtml(v, r);
    }).join('') + '</div>';
  }

  function historyHtml(v, target, icon) {
    var e = v.esc, rows = history(v, target), shown = rows.slice(0, 30);
    return '<details class="dcs" data-history="' + e(target.litter_id || target.subject_id || target.area_id) + '"><summary>' + icon + '<span class="dcs-label">'
      + (rows.length ? '<b>' + rows.length + '</b> job record' + (rows.length === 1 ? '' : 's') : '<span class="mut">no job records</span>') + '</span></summary><div class="dcs-bd">'
      + (shown.length ? shown.map(function (r) {
        return '<div class="dcs-row"><span class="mut">' + e(v.dmy(Due.londonDate(r.at) || String(r.at).slice(0, 10))) + '</span><b>' + e(r.label) + '</b>' + (r.outcome === 'ok' ? '' : '<span class="pill">' + e(OUTCOME[r.outcome] || r.outcome) + '</span>')
          + [r.item, r.amount, r.note, r.by, howLabel(v, r.how, Due.londonDate(r.at) || String(r.at).slice(0, 10)), r.part, r.noTime && showLate(v, Due.londonDate(r.at) || String(r.at).slice(0, 10)) ? 'time not given' : ''].filter(Boolean).map(function (x) { return '<span class="mut">' + e(x) + '</span>'; }).join('')
          + r.files.map(function (f) { return '<a href="' + e(f.url) + '" target="_blank" rel="noopener noreferrer" data-record-file title="' + e((typeof BLDFileName !== 'undefined' ? BLDFileName.shown(f.name) : f.name)) + '">' + e(f.role) + '</a>'; }).join('') + '</div>';
      }).join('') : '<span class="mut">No records</span>') + '</div></details>';
  }

  /* ---- printed due list (owner 2 Dec 2026, mockup "Printed due list") ------------------------------------------
     One A4 portrait sheet for staff to tick by hand: every repeating job (every_days over 1; never an as-needed job)
     with a dog, room or litter due or late in the window, grouped by job, late first; then "Coming up (next 7 days)".
     Today: late, due today or never recorded. This week: those and anything due within 7 days from today. */
  var DL_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dlAdd(iso, n) { var d = new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000); return d.toISOString().slice(0, 10); }
  function dlDay(iso, year) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + DL_MON[+m[2] - 1] + (year ? ' ' + m[1] : '') : ''; }
  /** What one dog, room or litter shows in the Due column. */
  function dlState(j, today) {
    if (j.status === 'late') return Due.lateText ? Due.lateText(j, today) : 'Late';
    if (j.status === 'never') return 'Never recorded';
    if (j.status === 'today' || j.next_due === today) return 'Due today';
    return 'Due ' + dlDay(j.next_due);
  }
  /** The extra column a job gets: kg for a weighing, "Chip read OK?" for a microchip check, else none. No notes on any
      print (the owner, 2 Dec 2026): record fields only. */
  function dlColumn(t) {
    var own = Due.ownKey ? Due.ownKey(t) : '';
    if (own === 'weight') return { key: 'kg', label: 'kg' };
    if (own === 'microchip' || /chip/i.test(String(t.type_key || '') + ' ' + String(t.label || ''))) return { key: 'chip', label: 'Chip read OK?' };
    return null;
  }
  /**
   * The due list: { span: 'today'|'week', from, to, groups: [{ key, label, every_days, unit, column, rows: [{ kind, id,
   * name, room, state, late, never, next_due, days_late }] }], coming: [same shape], late, due }.
   * opts: { span: 'today' | 'week' }. Rooms and dogs are named from v.areas and v.dogs; nothing is invented.
   */
  function dueList(v, opts) {
    var span = opts && opts.span === 'week' ? 'week' : 'today', today = v.today;
    var to = span === 'week' ? dlAdd(today, 6) : today, comingTo = dlAdd(to, 7);
    var rooms = {};
    (v.areas || []).forEach(function (a) { rooms[a.id] = a.code || a.name || a.label || ''; });
    var groups = [], coming = [], nLate = 0, nDue = 0;
    Due.jobsInForce(v.types, today).forEach(function (t) {
      if (!(Due.everyDays(t.every_days) > 1)) return;   // daily and as-needed jobs are not on this sheet (#1067)
      var col = dlColumn(t), due = [], soon = [];
      targetsOf(v, t).forEach(function (x) {
        var j = x.job;
        if (!j || j.status === 'as_needed' || !j.next_due && j.status !== 'never') return;
        var row = { kind: x.kind, id: x.id, name: x.label, room: x.kind === 'dog' ? rooms[x.area_id] || '' : x.kind === 'litter' ? rooms[x.area_id] || '' : '',
          late: j.status === 'late', never: j.status === 'never' || !!j.never, next_due: j.next_due || '', days_late: +j.days_late || 0, state: dlState(j, today) };
        if (j.status === 'late' || j.status === 'today' || j.status === 'never' || (j.next_due && j.next_due <= to)) due.push(row);
        else if (j.next_due && j.next_due <= comingTo) soon.push(row);
      });
      var order = function (a, b) { return (b.late - a.late) || (b.days_late - a.days_late) || String(a.next_due).localeCompare(String(b.next_due)) || String(a.name).localeCompare(String(b.name)); };
      var unit = Due.perDogSite(t) || Due.perDogRoom(t) || t.target === 'dog' ? 'dog' : t.target === 'area' ? 'room' : t.target === 'litter' ? 'litter' : t.target === 'either' ? 'dog or room' : 'site';
      var base = { key: t.type_key, label: t.label, every_days: Due.everyDays(t.every_days), unit: unit, column: col };
      if (due.length) { due.sort(order); groups.push(Object.assign({ rows: due }, base)); due.forEach(function (r) { if (r.late) nLate++; else nDue++; }); }
      if (soon.length) { soon.sort(order); coming.push(Object.assign({}, base, { rows: soon })); }
    });
    var lateFirst = function (a, b) { var la = a.rows.filter(function (r) { return r.late; }).length, lb = b.rows.filter(function (r) { return r.late; }).length; return (lb > 0) - (la > 0) || String(a.label).localeCompare(String(b.label)); };
    groups.sort(lateFirst);
    coming.sort(function (a, b) { return String(a.label).localeCompare(String(b.label)); });
    return { span: span, from: today, to: to, coming_to: comingTo, groups: groups, coming: coming, late: nLate, due: nDue };
  }
  /** Every dog, room or litter a job is counted for, with its job state (the same targets the Jobs card counts). */
  function targetsOf(v, t) {
    var dogs = dogsNow(v), areas = v.areas || [], litters = v.litters || [];
    function dog(d) {
      var target = Due.perDogSite(t) ? { dogs: [dogOne(v, d)] } : { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', since: dogSince(v, d) };
      return { kind: 'dog', id: d.id, area_id: d.area_id || d.areaId || '', label: d.name || d.label || 'Dog', job: jobFor(v, target, t.type_key) };
    }
    function area(a) { return { kind: 'area', id: a.id, area_id: a.id, label: a.code || a.name || a.label || 'Room', job: jobFor(v, areaTarget(a, dogs), t.type_key) }; }
    if (Due.perDogSite(t)) {
      var covered = {};
      Due.dogsFor(t, { dogs: dogs.map(function (d) { return dogOne(v, d); }) }).forEach(function (x) { covered[x.id] = 1; });
      var young = Due.excludeJuvenile(v.rules || [], t.type_key, v.today, v.settings || []);
      return dogs.filter(function (d) { return covered[d.id] && !(young && Due.isJuvenile(d, v.today, v.rules || [])); }).map(dog);
    }
    if (t.target === 'dog' || Due.perDogRoom(t)) return dogs.map(dog);
    if (t.target === 'area') return areas.map(area);
    if (t.target === 'either') return dogs.map(dog).concat(areas.map(area));
    if (t.target === 'litter') return litters.map(function (l) { return { kind: 'litter', id: l.id, area_id: l.area_id || '', label: l.name || l.label || 'Litter', job: jobFor(v, { litter_id: l.id, born: l.dob || l.born_on || l.born || '' }, t.type_key) }; });
    if (t.target === 'none') return [{ kind: 'site', id: '', label: 'Whole site', job: jobFor(v, {}, t.type_key) }];
    return [];
  }
  var DL_UNIT = { dog: ['Dog', 'dog', 'dogs'], room: ['Room', 'room', 'rooms'], litter: ['Litter', 'litter', 'litters'], 'dog or room': ['Dog or room', 'dog or room', 'dogs or rooms'], site: ['Site', 'site', 'site'] };
  function dlGroupHtml(e, g, inSoon) {
    var u = DL_UNIT[g.unit] || DL_UNIT.site, n = g.rows.length;
    return '<section class="dl-job" data-dl-job="' + e(g.key) + '"><div class="dl-jh"><b>' + e(g.label) + '</b><span>every ' + g.every_days + ' days · ' + n + ' ' + (n === 1 ? u[1] : u[2]) + '</span></div>'
      + '<table><thead><tr><th class="dl-box">Done</th><th>' + u[0] + '</th><th class="dl-state">Due</th>' + (g.column ? '<th class="dl-x">' + e(g.column.label) + '</th>' : '') + '<th class="dl-who">Initials</th></tr></thead><tbody>'
      + g.rows.map(function (r) {
        return '<tr data-dl-row="' + e(r.kind + ':' + r.id) + '"><td class="dl-box"><span class="dl-tick"></span></td><td>' + e(r.name) + (r.room ? ' · ' + e(r.room) : '') + '</td>'
          + '<td class="dl-state' + (r.late && !inSoon ? ' dl-late' : '') + '">' + e(r.state) + '</td>' + (g.column ? '<td class="dl-x"></td>' : '') + '<td class="dl-who"></td></tr>';
      }).join('') + '</tbody></table></section>';
  }
  /**
   * The sheet. head: { kennel, printed ('Wed 2 Dec 2026, 09:15'), esc }. Pages are counted by the browser (CSS counters),
   * so the footer reads "Page 1 of 2" on paper.
   */
  function dueListHtml(head, list) {
    var e = head.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var title = list.span === 'week' ? 'Due list · week of ' + dlDay(list.from) + ' – ' + dlDay(list.to, true) : 'Due list · ' + dlDay(list.from, true);
    var h = '<header class="dl-top"><div><h2>' + e(title) + '</h2><div class="dl-legend"><span>☐ tick when done</span><span>Initials of who did it</span><span>Late first in each job</span></div></div>'
      + '<div class="dl-meta">' + (head.kennel ? 'Kennel: ' + e(head.kennel) + '<br>' : '') + (list.late + list.due) + ' due · ' + list.late + ' late</div></header>';
    h += list.groups.map(function (g) { return dlGroupHtml(e, g, false); }).join('');   // nothing due: no line (the page does not print an empty sheet)
    if (list.coming.length) {   // an empty section is left out, no "nothing" line (the owner's print rules, 2 Dec 2026)
      h += '<h3 class="dl-soon" data-dl-coming>Coming up (next 7 days, to ' + e(dlDay(list.coming_to)) + ')</h3>'
        + list.coming.map(function (g) { return dlGroupHtml(e, g, true); }).join('');
    }
    h += '<footer class="dl-foot"><span>Printed ' + e(head.printed || '') + ' · from CD Hub, Compliance › Jobs</span><span class="dl-pages"></span></footer>';
    return h;
  }
  /* Print look: A4 portrait, one sheet per page where it fits; the footer page count comes from CSS counters. */
  var DUE_LIST_CSS = '#dlReport{display:none;font:9.5pt/1.3 system-ui,sans-serif;color:var(--ink)}'
    + '#dlReport .dl-top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid var(--ink);padding-bottom:3mm;margin-bottom:4mm}'
    + '#dlReport h2{font-size:15pt;margin:0}#dlReport .dl-meta{text-align:right;font-size:9pt}#dlReport .dl-legend{font-size:8.5pt;display:flex;gap:4mm;flex-wrap:wrap}'
    + '#dlReport .dl-job{break-inside:avoid;margin-bottom:4mm}#dlReport .dl-jh{display:flex;justify-content:space-between;background:var(--card);padding:1.5mm 2mm;border:1px solid var(--line);border-bottom:0}'
    + '#dlReport table{width:100%;border-collapse:collapse;table-layout:fixed}#dlReport th,#dlReport td{border:1px solid var(--line);padding:1.4mm 2mm;text-align:left}'
    + '#dlReport th{font-size:8pt;font-weight:600}#dlReport .dl-box{width:11mm;text-align:center}#dlReport .dl-tick{display:inline-block;width:4.5mm;height:4.5mm;border:1.2px solid var(--ink)}'
    + '#dlReport .dl-state{width:52mm}#dlReport .dl-x{width:28mm}#dlReport .dl-who{width:20mm}#dlReport .dl-late{font-weight:600}'
    + '#dlReport .dl-soon{font-size:11pt;margin:5mm 0 2mm}#dlReport .dl-foot{display:flex;justify-content:space-between;font-size:8pt;border-top:1px solid var(--line);padding-top:2mm;margin-top:4mm}'
    + '@media print{@page{size:A4 portrait;margin:12mm 12mm 14mm}body.dl-printing>*:not(#dlReport){display:none!important}body.dl-printing #dlReport{display:block}'
    + '#dlReport .dl-foot{position:fixed;bottom:0;left:0;right:0;background:var(--paper)}#dlReport .dl-pages:after{content:"Page " counter(page) " of " counter(pages)}}';

  return { dueList: dueList, dueListHtml: dueListHtml, DUE_LIST_CSS: DUE_LIST_CSS, summary: summary, everyWords: everyWords, timing: timing, bySource: bySource, history: history, howLabel: howLabel, complianceHtml: complianceHtml, sopHtml: sopHtml, historyHtml: historyHtml, needsRecord: needsRecord, dueItems: dueItems, lateJobs: lateJobs, pickList: pickList, savePlans: savePlans, tapPlans: tapPlans, londonIso: londonIso, recordHtml: recordHtml, countText: countText };
}));
