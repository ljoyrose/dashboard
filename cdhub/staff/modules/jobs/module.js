/*!
 * Jobs after a scan, and today's whole-site list. Every job is an owner's BLD-check_type row; nothing here names one.
 */
(function () {
  'use strict';
  var RANK = { late: 0, never: 1, today: 2, as_needed: 3, ok: 4 }, REPORT_KEY = 'report', ctx0 = StaffPage.ctx;

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* "2 Mar 2026" on every screen, staff and owner (the owner 13/11) */
  function dmy(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso)); return m && MON[+m[2] - 1] ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : iso; }
  /* never: a job done every few days with no record yet; it is late, due or next from its start or the day the dog came */
  function dueLine(j) {
    var never = j.never ? ', never recorded' : '';
    var cap = BLDDue.lateSince ? BLDDue.lateSince(j) : '';   /* over 60 days late: the day it became late */
    if (cap) return cap;
    if (j.status === 'late') return (j.days_late === 1 ? '1 day late' : j.days_late + ' days late') + never;
    if (j.status === 'today') return 'Due today' + never;
    if (j.status === 'never') return 'Due';   // a daily job not yet recorded
    if (j.status === 'ok') return 'Next ' + dmy(j.next_due) + never;
    return 'As needed';
  }
  function isDue(j) { return j.status === 'late' || j.status === 'today' || j.status === 'never'; }
  /* One line for all dogs ("I just need one line for Health check: all dogs, so the tick shows; the
     same with Exercise"). On the site list these jobs start with every dog on site ticked, untick only a dog left out, and
     one select saves one whole-site row (the save script keeps it as one session row). Other whole-site dog jobs keep
     their unticked list. */
  var ONE_LINE = { health_check_all: 1, exercise_all: 1 };
  function oneLine(t) { return !!(t && ONE_LINE[t.type_key] && BLDDue.perDogSite(t)); }
  function byRank(a, b) { return (RANK[a.status] - RANK[b.status]) || String(a.label).localeCompare(String(b.label)); }
  /* daily jobs first (feed, health check), then the less often ones (grooming, ears), as needed last;
     A-Z within the same frequency. The frequency is the owner's every_days on the job row; a group goes by its most frequent job. */
  function every(j) { var n = parseInt(j.every_days, 10); return n > 0 ? n : 1e6; }
  function byFrequency(list) {
    var g = {};
    list.forEach(function (j) { if (j.group) g[j.group] = Math.min(g[j.group] || 1e6, every(j)); });
    var f = function (j) { return j.group ? g[j.group] : every(j); };
    return function (a, b) { return (f(a) - f(b)) || String(a.group || a.label).localeCompare(String(b.group || b.label)) || (every(a) - every(b)) || String(a.label).localeCompare(String(b.label)); };
  }
  function worst(list) { return list.slice().sort(byRank)[0]; }
  function isOn(r) { return String(r.active).toLowerCase() !== 'false'; }
  /* how a late entry came in: one at a time (paper) or several days at once (bulk). Owner-only; staff never see it */
  var PAPER_HOW = 'paper', BULK_HOW = 'bulk';
  /* JOB EVIDENCE PHOTOS ("a group of items with frequency and evidence as normal, nothing specific").
     A job whose check_type row says evidence = optional or required shows "+ Photo" by its Done (several photos, each
     removable). Required: Done waits for one. After the save the photos go to this phone's photo outbox (lib/photo-outbox.js,
     IndexedDB): kept in Drive, then joined to each saved row as evidence. A save kept on this phone (no signal) keeps its
     photos too; they join the row once the save is delivered. One outbox for the page. */
  var PO = null, poSeen = null;   // poSeen: the open screen's redraw of its photo lines
  function photoOutbox(c) {   // the page's one box (lib/photo-outbox.js shared): Temps and the outbox line use it too
    if (PO || !window.BLDPhotoOutbox || !BLDPhotoOutbox.shared || !c || !c.save) return PO;
    PO = BLDPhotoOutbox.shared(c.save);
    if (PO) PO.listen(function () { if (poSeen) poSeen(); });
    return PO;
  }
  /* files loaded when first needed (Earlier, several days; job photos; the temperature round's photo helper), from beside this
     one. null when one could not load (no signal); tried again next time */
  var HERE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '') || 'modules/jobs/', lazyP = {};
  function lazy(file, name) {
    if (window[name]) return Promise.resolve(window[name]);
    return lazyP[name] = lazyP[name] || new Promise(function (ok) { var sc = document.createElement('script'); sc.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src(HERE + file) : HERE + file);
      sc.onload = function () { ok(window[name] || null); if (!window[name]) delete lazyP[name]; }; sc.onerror = function () { delete lazyP[name]; sc.remove(); ok(null); }; document.head.appendChild(sc); });
  }
  /* starting default for a new app only: the owner's rule row job.paper_default_time (or .<type_key>) wins */
  var START_TIME = '12:00';
  var PLUS = '<svg class="ic-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  function addDays(day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  /** The London wall clock at a moment: {year, month, day, hour, minute} as 2-digit strings. */
  function ldn(d) { var g = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(function (x) { g[x.type] = x.value; }); return g; }
  /** A London wall-clock date and time (YYYY-MM-DD, HH:MM) as a UTC ISO time, summer time included. */
  function londonIso(date, time) {
    var p = date.split('-').map(Number), q = (time || '12:00').split(':').map(Number), guess = Date.UTC(p[0], p[1] - 1, p[2], q[0], q[1]), g = ldn(new Date(guess));
    return new Date(guess - (Date.UTC(+g.year, g.month - 1, +g.day, +g.hour, +g.minute) - guess)).toISOString();
  }

  function open(host, c) {
    var h = c.h, tag = c.params.tag, how = tag ? 'scanned' : 'tapped';
    var spW = c.save && c.save.w ? c.save.w : function (k, d) { return d; };
    var sp1 = String(spW('n', 'dog')).toLowerCase(), spN = String(spW('p', sp1 + 's')).toLowerCase(), spG = String(spW('g', 'litter')).toLowerCase();
    var spCap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); }, spGs = spG + (/(s|x|z|ch|sh)$/.test(spG) ? 'es' : 's');
    function moves() { c.go('mv/' + tag); }
    function readNow(key) { return c.save.read(key, undefined, { fresh: true }).then(function (r) { return r.ok ? r : { ok: false, rows: [], code: r.code, message: r.message }; }); }
    host.textContent = 'Loading...';
    BLDChecks.register(c.save);
    if (c.addTable) c.addTable('dispense', { label: 'Medicines given', file: 'BLD-dispense.csv', fields: {
      subject_id: { type: 'ref', lookup: 'subject', required: true, label: 'Dog' }, given_on: { type: 'date', required: true, label: 'Date' },
      product: { type: 'text', required: true, label: 'Medicine' }, dose_volume: { type: 'text', required: true, label: 'Dose' }, route: { type: 'text', label: 'Route' },
      source: { type: 'text', label: 'Source' }, note: { type: 'text', label: 'Note' }, course_id: { type: 'text', label: 'Course' }, planned_at: { type: 'text', label: 'Planned' },
      outcome: { type: 'enum', values: ['given', 'late', 'not_given'], label: 'Outcome' }, outcome_reason: { type: 'text', label: 'Why not given' }, prescription_id: { type: 'text', label: 'Prescription' } } });
    // the lists are shared for the session (save library), the job records are always read fresh, and the
    // whole wait gives up after 45 s with Try again (shell limit).
    (c.limit || function (p) { return p; })(Promise.all([c.data(), c.readOptional('check_type'), c.readOptional('check_log'), tag ? c.readOptional('qr_tag') : { ok: true, rows: [] }, c.readOptional('litter'), c.readOptional('check_field'), c.readOptional('breeding_rule'), c.readOptional('check_setting'),
      tag ? c.readOptional('area_capacity') : { ok: true, rows: [] }, tag ? c.readOptional('area_access') : { ok: true, rows: [] }, c.readOptional('weight'),
      c.readOptional('links'), readNow('med_course'), readNow('dispense')]), host, function () { open(host, c); }).then(function (v) {
      var medRows = v[v.length - 2] || {}, doseRows = v[v.length - 1] || {};   // medicine courses (optional; none read = no block)
      var EP = window.BLDEvidencePhoto; if (EP && EP.useRows) EP.useRows((v[6] && v[6].rows) || [], c.today);   // proof spots follow file.types / file.max_bytes
      /* a visitor's records count here only when stamped counts_due true: this screen does not read the visit's grant */
      var d = v[0], typesRead = v[1], logs = (v[2].rows || []).filter(function (l) { return !BLDDue.visitOf(l) || String(l.counts_due).toLowerCase() === 'true'; }), tags = v[3], off = !typesRead.ok || !c.save.banner('check_log').canSave || !d.ok;
      if (off && tag) { moves(); return; }
      host.textContent = '';
      if (!d.ok) { host.appendChild(h('p', { class: 'msg bad', text: d.message })); return; }
      if (off) { host.appendChild(h('p', { class: 'msg', text: typesRead.ok ? c.save.banner('check_log').text : 'Jobs are not switched on yet.' })); return; }
      var hid = [[medRows, 'medicine doses due', 'med_course'], [doseRows, 'doses given', 'med_course'], [v[7], 'job settings', 'check_setting']].filter(function (x) { return x[0].code === 'NOT_ALLOWED' && c.save.banner(x[2]).kind !== 'off'; }).map(function (x) { return x[1]; });   // a list switched on but not readable is said, never shown as nothing to do
      if (hid.length) host.appendChild(h('p', { class: 'msg warn', text: 'Not shown here: ' + hid.join(', ') + '. This code may not see them; ask the owner.' }));

      var target = {}, title = 'Today', site = true, dobOf = {}, sinceOf = {};
      /* a dog's groups today (BLD-links member_of), so a job for some groups only (only_groups, e.g. a microchip check for breeding
         dogs) shows only for those dogs. The links list not readable with this code: groups not known, so such a job shows as before */
      var links = v[11] && v[11].ok ? (v[11].rows || []) : null, groupsOf = links ? function (id) { return BLDDue.groupsOf(links, id, c.today()); } : null;
      ((d.raw && d.raw.subject) || []).forEach(function (s) { if (s && s.id) { dobOf[s.id] = s.dob || ''; sinceOf[s.id] = BLDDue.arrivedOn ? BLDDue.arrivedOn(s, (d.raw && d.raw.occupancy) || []) : ''; } });
      /* the day each dog came (its first room stay, or birth here): a job it never had counts from then, not from the job's start */
      function withSince(one) { if (sinceOf[one.id]) one.since = sinceOf[one.id]; return one; }
      if (tag) {
        var row = (tags.rows || []).filter(function (t) { return t.tag === tag && isOn(t); })[0];
        if (!row || ['subject', 'area', 'site', 'litter'].indexOf(row.kind) < 0) { moves(); return; }
        site = row.kind === 'site';
        if (row.kind === 'subject') { target.subject_id = row.ref_id; target.dob = dobOf[row.ref_id] || ''; if (sinceOf[row.ref_id]) target.since = sinceOf[row.ref_id]; if (groupsOf) target.groups = groupsOf(row.ref_id); title = ((d.subjects.filter(function (x) { return x.id === row.ref_id; })[0]) || {}).label || spCap(sp1); }
        if (row.kind === 'litter') {
          var lit = (v[4].rows || []).filter(function (x) { return x.id === row.ref_id; })[0] || {}, dam = d.subjects.filter(function (x) { return x.id === lit.dam_subject_id; })[0];
          target.litter_id = row.ref_id; target.born = lit.dob || lit.born_on || ''; title = spCap(spG) + (dam ? ' of ' + dam.label : '');
        }
        if (row.kind === 'area') { target.area_id = row.ref_id; title = ((d.areas.filter(function (x) { return x.id === row.ref_id; })[0]) || {}).label || 'Room'; }
      }
      ctx0.reportFor = target.litter_id ? {} : { subject_id: target.subject_id, area_id: target.area_id };
      var roomDogs = target.area_id ? d.dogs.filter(function (x) { return x.areaId === target.area_id && !x.away; }) : [];
      if (target.area_id && !target.subject_id) target.roomDogIds = roomDogs.map(function (x) { return x.id; });
      if (target.area_id && !target.subject_id && typeof BLDOccupancy !== 'undefined' && BLDOccupancy.emptyOn) {   // a room marked empty (room.empty)
        var reqE = (d.raw && d.raw.requirement) || [], occE = (d.raw && d.raw.occupancy) || [], dayE = c.today();
        target.areaEmpty = !roomDogs.length && BLDOccupancy.emptyOn(target.area_id, dayE, reqE, occE, (v[6] && v[6].rows) || []);
        target.areaEmptyTo = BLDOccupancy.emptyEnded ? BLDOccupancy.emptyEnded(target.area_id, dayE, reqE, occE) : '';
      }
      /* the dogs here, for a whole-site job about dogs (health check): each dog as they go, or all at once */
      var labelOf = {};
      if (!target.litter_id) {
        target.dogs = d.dogs.filter(function (x) { return !x.away && x.areaId && (site || x.areaId === target.area_id || x.id === target.subject_id); })
          .map(function (x) { labelOf[x.id] = x.label; var one = withSince({ id: x.id, area_id: x.areaId, dob: dobOf[x.id] || '' }); if (groupsOf) one.groups = groupsOf(x.id); return one; });
      }

      /* owner rule rows (the shared rule list): key.<type_key> beats key; the row in force on that day; none = the starting default */
      var rules = (v[6] && v[6].rows) || [], settings = (v[7] && v[7].rows) || [];
      /* a weights-table row is a done for the weight jobs (Weight, Weight and condition); not readable = judged from job records only */
      var dueOpts = { rules: rules, settings: settings, areas: (d && d.raw && d.raw.area) || null };
      if (v[10] && v[10].ok) dueOpts.records = { weight: v[10].rows || [] };
      /* doses: a dose given counts for the medicine job, a wormer, flea or tick dose for the parasites job (BLDDue.ownRows) */
      if (doseRows.ok) { dueOpts.records = dueOpts.records || {}; dueOpts.records.dispense = doseRows.rows || []; if (links) dueOpts.records.links = links; }
      var today0 = c.today();
      function rule(key, typeKey, day) {
        function pick(k) {
          var best = null;
          rules.forEach(function (r) { if (r.rule_key === k && r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day) && (!best || r.effective_from >= best.effective_from)) best = r; });
          return best ? String(best.value || '').trim() : '';
        }
        return pick(key + '.' + typeKey) || pick(key);
      }
      function paperTime(typeKey, day) { var t = rule('job.paper_default_time', typeKey, day); return /^\d{1,2}:\d{2}$/.test(t) ? t : START_TIME; }
      /* Earlier, how the time is given (owner rows): job.paper_time_options = a pipe list of exact|part|none|now, the first preselected;
         job.day_part.<code>.label/.at/.sort = the parts of the day. No options row = the optional time box, as before. */
      function timeOptions(typeKey, day) {
        var ok = { exact: 1, part: 1, none: 1, now: 1 }, seen = {};
        var list = rule('job.paper_time_options', typeKey, day).split('|').map(function (x) { return x.trim().toLowerCase(); })
          .filter(function (x) { if (!ok[x] || seen[x]) return false; seen[x] = 1; return true; });
        if (!dayParts(typeKey, day).length) list = list.filter(function (x) { return x !== 'part'; });
        if (day !== today) list = list.filter(function (x) { return x !== 'now'; });
        return list;
      }
      function dayParts(typeKey, day) {
        var codes = {};
        rules.forEach(function (r) { var m = /^job\.day_part\.([a-z0-9_-]+)\.at$/i.exec(r.rule_key || ''); if (m) codes[m[1]] = true; });
        return Object.keys(codes).map(function (code) {
          var p = 'job.day_part.' + code + '.';
          return { code: code, label: rule(p + 'label', typeKey, day) || code, at: rule(p + 'at', typeKey, day), sort: parseFloat(rule(p + 'sort', typeKey, day)) };
        }).filter(function (x) { return /^\d{1,2}:\d{2}$/.test(x.at); })
          .sort(function (a, b) { return ((isNaN(a.sort) ? 1e9 : a.sort) - (isNaN(b.sort) ? 1e9 : b.sort)) || a.code.localeCompare(b.code); });
      }
      function oldestDay(typeKey, day) { var n = parseInt(rule('job.paper_back_days', typeKey, day), 10); return n > 0 ? addDays(day, -n) : ''; }
      var nameOf = {};
      (d.dogs || []).forEach(function (x) { nameOf[x.id] = x.label; });

      /* type_keys starting "round." are rows The round writes for itself: never a job on this screen */
      var today = c.today(), types = (typesRead.rows || []).filter(function (t) { return String(t.type_key || '').indexOf('round.') !== 0 && t.target !== 'item'; }), inForce = BLDDue.jobsInForce(types, today), byKey = {}, keyOf = BLDDue.familyKeyOf ? BLDDue.familyKeyOf(types, today) : {};
      inForce.forEach(function (t) { byKey[t.type_key] = t; });
      types.forEach(function (t) { if (!keyOf[t.id]) keyOf[t.id] = t.type_key; });
      /* today's lines for a job, newest first; a corrected line gives way to its correction, and a Not needed and its Undo
         (outcome needed, note_for_id the marker) both drop out, as if neither was saved (1.5.89) */
      function todays(key) {
        var replaced = {};
        logs.forEach(function (l) {
          if (l.corrects_id) replaced[l.corrects_id] = true;
          if (l.outcome === 'needed') { replaced[l.id] = true; if (l.note_for_id) replaced[l.note_for_id] = true; }
        });
        return logs.filter(function (l) { return !replaced[l.id] && keyOf[l.check_type_id] === key && BLDDue.londonDate(l.happened_at || l.taken_at) === today && String(l.item || '').indexOf('[activity] ') !== 0; })   // a plan activity is not today's tick
          .sort(function (a, b) { return String(b.taken_at).localeCompare(String(a.taken_at)); });
      }
      /* the dogs a whole-site session row (one line for all dogs) covers: covered_ids, less its exceptions */
      function coveredBy(l) {
        if (l.subject_id || !String(l.covered_ids || '').trim()) return [];
        var ex = {};
        String(l.exceptions || '').split('|').forEach(function (p) { var id = String(p.split(':')[0] || '').trim(); if (id) ex[id] = 1; });
        return String(l.covered_ids).split('|').map(function (x) { return x.trim(); }).filter(function (id) { return id && !ex[id]; });
      }
      /* each dog's newest line today (not "not done"): its own row, or a session row that covers it. The dog shows a tick */
      function doneToday(key) {
        var m = {};
        todays(key).forEach(function (l) {
          if (l.outcome === 'not_done' || l.outcome === 'note' || l.outcome === 'part_done') return;
          (l.subject_id ? [l.subject_id] : coveredBy(l)).forEach(function (id) { if (!m[id]) m[id] = l; });
        });
        return m;
      }
      var EVP = {};   // job key -> photos picked for its next Done (kept across redraws of this screen)
      /* job photos (jobs/photos.js, 8 Dec 2026): loaded on the first "+ Photo" or Done, or at once when photos wait on this
         phone for this screen (held before a refresh, or still sending). evCards: each photo card's redraw. */
      var evCards = {}, JP = null;
      function evShow() { Object.keys(evCards).forEach(function (k) { evCards[k].draw(); }); }
      function jp() {
        return (window.BLDStaffPhotoBox ? BLDStaffPhotoBox() : Promise.resolve()).then(function () { return lazy('photos.js', 'BLDJobsPhotos'); }).then(function (L) {
          return JP = JP || (L ? L.screen({ c: c, today: today, target: target, EVP: EVP, cards: evCards, show: evShow, say: say, rules: rules, list: list, photoBox: photoBox, dmy: dmy,
            po: function () { return photoOutbox(c); }, evidence: function () { return lazy('../temperature/evidence.js', 'BLDTempEvidence'); },
            todays: todays, doneToday: doneToday, coveredBy: coveredBy, here: here }) : null);
        });
      }
      /* photos waiting on this device load the box at page start (shell.js): this screen waits for that check to end (.start),
         even when it opens first, and never loads the box itself */
      Promise.resolve(window.BLDStaffPhotoBox && (BLDStaffPhotoBox.start || BLDStaffPhotoBox.p)).then(function () { var po0 = photoOutbox(c);
      if (po0) { poSeen = evShow; po0.ready.then(function () {
        var tail = '|' + [target.subject_id, target.area_id, target.litter_id].join('/') + '|' + today;
        if (po0.jobs().some(function (j) { return j.key.slice(-tail.length) === tail; })) jp().then(function (J) { if (J) J.restore(); });
      }); } });
      var kept = {}, paperDone = {};   // paperDone: type_key -> the last row saved from paper on this screen (an earlier day still gets its tick)
      function here(l) {
        if (target.litter_id) return l.litter_id === target.litter_id;
        if (target.subject_id) return l.subject_id === target.subject_id;
        if (target.area_id) return l.area_id === target.area_id;
        return !l.subject_id && !l.area_id && !l.litter_id;
      }
      /* the card's tick: from today's lines, so it shows after a save and when the screen opens again */
      function showDone(card, key, dogIds) {
        var all = todays(key).filter(function (x) {
          return dogIds ? dogIds.indexOf(x.subject_id) >= 0 || coveredBy(x).some(function (id) { return dogIds.indexOf(id) >= 0; }) : here(x);
        });
        var l = all.filter(function (x) { return x.outcome !== 'note'; })[0];
        if (!l && paperDone[key]) { var pd = paperDone[key]; BLDDone.mark(card, { outcome: pd.outcome, at: pd.time_given ? '' : pd.happened_at, who: pd.taken_by, extra: [dmy(BLDDue.londonDate(pd.happened_at)), pd._part].filter(Boolean).join(' '), note: pd.note }); return; }
        if (!l) return;
        if (l._queued) { BLDDone.wait(card, l._queued); return; }
        var n = dogIds ? Object.keys(doneToday(key)).filter(function (x) { return dogIds.indexOf(x) >= 0; }).length : 0;
        var notes = [l.note].concat(all.filter(function (x) { return x.outcome === 'note' && x.note_for_id === l.id; }).reverse().map(function (x) { return x.note; }));
        BLDDone.mark(card, { outcome: l.outcome, at: l.taken_at, who: l.taken_by, note: notes.filter(Boolean).join('\n'), extra: dogIds && dogIds.length > 1 ? n + ' of ' + dogIds.length + ' ' + spN : '' });
      }
      /* a job's form: the owner's check_field rows in force today, in their sort order */
      var formOf = {}, latestField = {};
      (v[5].rows || []).forEach(function (r) {
        if (!r.type_key || !r.field_key || !r.effective_from || r.effective_from > today) return;
        var k = r.type_key + '|' + r.field_key;
        if (!latestField[k] || r.effective_from > latestField[k].effective_from) latestField[k] = r;
      });
      Object.keys(latestField).forEach(function (k) { var r = latestField[k]; if (isOn(r)) (formOf[r.type_key] = formOf[r.type_key] || []).push(r); });
      Object.keys(formOf).forEach(function (k) { formOf[k].sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.label).localeCompare(String(b.label)); }); });
      if (medLost()) hid.push('medicine doses due');
      if (tag && !hid.length && !BLDDue.forTarget(types, logs, target, today, null, dueOpts).length && !medDue().length) { moves(); return; }   // a dose due, or a list not readable, keeps the jobs screen

      host.appendChild(h('h2', { text: title }));
      /* a room's jobs show its capacity too: the rows in force today, the same check as Move dogs */
      if (target.area_id && window.BLDCapacity && v[8] && v[8].ok && (v[8].rows || []).some(function (r) { return r.area_id === target.area_id; })) {
        var fact = BLDCapacity.facts({ subjects: d.raw.subject, litters: (v[4] && v[4].rows) || [], weights: (v[10] && v[10].rows) || [], weightsRead: !!(v[10] && v[10].ok), rules: rules, today: today0 });
        var capWords = { one: sp1, many: spN };
        var capR = BLDCapacity.check({ areaId: target.area_id, access: BLDCapacity.accessOn((v[9] && v[9].rows) || [], target.area_id, today0), capacity: v[8].rows, dogs: roomDogs.map(function (x) { return fact(x.id); }), date: today0, words: capWords });
        host.appendChild(h('p', { class: capR.status === 'over' ? 'msg bad' : 'sub', 'data-k': 'capacity', text: capR.status === 'over' ? capR.message : BLDCapacity.summary(capR) }));
      }
      /* a room scan: who is in the room now, each opening that dog's own jobs; Move dogs is below */
      if (target.area_id) {
        var dogTag = {};
        (tags.rows || []).forEach(function (t) { if (t.kind === 'subject' && isOn(t)) dogTag[t.ref_id] = t.tag; });
        host.appendChild(h('div', { class: 'here-now', 'data-k': 'here' }, [h('h3', { text: 'Here now' })].concat(roomDogs.length
          ? roomDogs.slice().sort(function (x, y) { return String(x.label).localeCompare(String(y.label)); }).map(function (x) {
            return dogTag[x.id] ? h('button', { class: 'chip', type: 'button', 'data-dog': x.id, text: x.label, onclick: function () { c.go('s/' + dogTag[x.id]); } })
              : h('span', { class: 'chip', 'data-dog': x.id, text: x.label }); })
          : [h('p', { class: 'sub', text: 'No ' + spN + ' here.' })])));
      }
      /* this code cannot read past records (no read rows for check_log): say so, never a silent "Due" */
      /* jobs the owner had just saved still said Due: one neutral line whatever the reason (no
         answer in time, or no read rows for check_log yet), always with Try again; never "Ask <name>", never blame. */
      if (!v[2].ok) {
        host.appendChild(h('p', { class: 'msg warn', 'data-no-history': '1', 'data-why': String(v[2].code || ''), text: 'Couldn\u2019t check what\u2019s done yet. Try again.' }));
        host.appendChild(h('button', { class: 'btn quiet', type: 'button', 'data-retry-history': '1', text: 'Try again', onclick: function () { open(host, c); } }));
      }
      var status = h('p', { class: 'msg', role: 'status' }), list = h('div', { class: 'cards' }), group = '', more = false;
      var photoBox = h('div', { 'data-diary-photo': '1' });   // "Add the diary page" after an Earlier save; outside the list, so a redraw keeps it
      host.appendChild(status); host.appendChild(photoBox); host.appendChild(list);
      var dueBox = h('div', { class: 'due-site', 'data-due-site': '1' });   // jobs done every few days, by dog, room or litter (site screen only)
      if (site) host.appendChild(dueBox);
      if (tag && !site) host.appendChild(h('button', { class: 'btn quiet job-move', type: 'button', text: 'Move ' + spN, onclick: moves }));

      /* a room job restarted by a bigger job, such as the whole-site clean, says which */
      function byLine(job) { var b = job.reset_by && byKey[job.reset_by]; return b && job.status === 'ok' ? ' · ' + b.label : ''; }
      function say(text, kind) { status.className = 'msg ' + (kind || ''); status.textContent = text; }

      /* every tap shows something on the card: Saving..., then a tick or a plain red line */
      function send(job, t, outcome, inputs, panelMsg, state, noteFor) {
        try { sendNow(job, t, outcome, inputs, panelMsg, state, noteFor); }
        catch (e) { BLDDone.fail(state.card, 'Not saved. Something went wrong on this screen; try again.'); if (window.console) console.error(e); }
      }
      function sendNow(job, t, outcome, inputs, panelMsg, state, noteFor) {
        function stop(text) { panelMsg.textContent = ''; BLDDone.fail(state.card, text); }   // on the card, so it shows even with the panel shut
        var entry = { check_type_id: t.id, outcome: outcome, how_recorded: how };
        if (target.subject_id) entry.subject_id = target.subject_id;
        if (target.area_id) entry.area_id = target.area_id;
        if (target.litter_id) entry.litter_id = target.litter_id;
        if (inputs.item) entry.item = inputs.item.value.trim();
        if (inputs.amount) entry.amount = inputs.amount.value.trim();
        if (inputs.note) entry.note = inputs.note.value.trim();
        if (window.BLDSocPlan && BLDSocPlan.forType(t.type_key)) {
          var socNote = BLDSocPlan.encodeNote(BLDSocPlan.pickedGoals(state.card), entry.note || '', '');
          if (socNote) entry.note = socNote;
        }
        if (noteFor) {   // a note added to a job already done: its own row, same room, dog or litter as the done row, pointing at it
          ['subject_id', 'area_id', 'litter_id'].forEach(function (k) { if (noteFor[k]) entry[k] = noteFor[k]; else delete entry[k]; });
          entry.note_for_id = noteFor.id;
        }
        var paper = state.paper && state.paper.date.value ? state.paper : null;
        if (paper) {   // Earlier: the real day, judged by the job as it was set up on that day
          var day = paper.date.value;
          if (day > today) { stop('Pick today or an earlier day.'); return; }
          var oldest = oldestDay(t.type_key, today);
          if (oldest && day < oldest) { stop('Too far back for this job.'); return; }
          var then = BLDDue.jobsInForce(types, day).filter(function (x) { return x.type_key === t.type_key; })[0];
          if (!then) { stop('This job was not set up on ' + dmy(day) + '.'); return; }
          t = then; entry.check_type_id = then.id;
          var mode = paper.mode && !paper.mode.hidden ? paper.mode.value : '', partLabel = '';
          if (mode === 'now') {
            if (day !== today) { stop('Now is only for today.'); return; }
            entry.happened_at = new Date().toISOString();
          } else if (mode === 'part') {
            var pt = dayParts(t.type_key, day).filter(function (x) { return x.code === paper.part.value; })[0];
            if (!pt) { stop('Pick a part of the day.'); return; }
            entry.happened_at = londonIso(day, pt.at); entry.time_given = 'part:' + pt.code; partLabel = pt.label;
            if (Date.parse(entry.happened_at) > Date.now()) entry.happened_at = new Date().toISOString();   // today, a part not yet at its usual time: now
          } else if (mode === 'exact') {
            if (!paper.time.value) { stop('Type the time.'); return; }
            entry.happened_at = londonIso(day, paper.time.value);
          } else {
            entry.happened_at = londonIso(day, paper.time.value || paperTime(t.type_key, day));
            if (!paper.time.value) entry.time_given = 'false';   // the owner's default time was used: the owner sees "time not given"
          }
          if (Date.parse(entry.happened_at) > Date.now() + 60000) { stop('That time is still to come.'); return; }
          entry.how_recorded = PAPER_HOW;
          entry.confirm_unusual = 'yes';   // the day was picked on purpose, so an older day is not a slip
          if (noteFor) { noteFor = null; delete entry.note_for_id; }   // a note on today's done row does not belong to an earlier day
        }
        if (!paper && !entry.note_for_id && !entry.time_given && BLDDue.timesPerDay) {   // a job done n times a day: this press is the next part, never a repeat of the last
          var times = BLDDue.timesPerDay(rules, t.type_key, today, null);
          if (times > 1) {
            var mine = todays(t.type_key).filter(function (l) {
              return l.outcome !== 'note' && l.outcome !== 'not_done' && ['subject_id', 'area_id', 'litter_id'].every(function (k) { return String(l[k] || '') === String(entry[k] || ''); });
            });
            var used = {};
            mine.forEach(function (l) { var m = /^part:([a-z0-9_]{1,40})$/i.exec(String(l.time_given || '')); if (m) used[m[1].toLowerCase()] = 1; });
            var named = dayParts(t.type_key, today).map(function (x) { return String(x.code).toLowerCase(); }), codes = [];
            if (named.length >= times) codes = named.slice(0, times); else for (var ci = 1; ci <= times; ci++) codes.push(String(ci));
            var next = codes.filter(function (x) { return !used[x]; })[0] || String(mine.length + 1);
            entry.time_given = 'part:' + next;
          }
        }
        var check = Object.assign({}, entry);
        delete check.confirm_unusual;
        if (t.target === 'none') delete check.area_id;
        var bad = BLDChecks.checkEntry(t, check), first = Object.keys(bad)[0];
        if (first) { stop(bad[first]); return; }
        var values = {}, missing = '';
        (state.form || []).forEach(function (q) {
          var val = q.input.value.trim();
          if (val) values[q.field.field_key] = val; else if (!missing && String(q.field.required).toLowerCase() === 'true') missing = q.field.label;
        });
        if (missing) { stop('This is needed: ' + missing + '.'); return; }
        var opts = { requestId: state.rid = state.rid || c.save.newRequestId() };
        if (Object.keys(values).length) opts.values = values;
        if (noteFor) { /* one plain row: never a whole-site tap, never a second done */ }
        else if (state.ticks) {
          var ticked = state.ticks.filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
          if (!ticked.length && state.one && Object.keys(doneToday(t.type_key)).length) { if ((EVP[t.type_key] || []).length) jp().then(function (J) { var w = J && J.now(t, state, EVP[t.type_key]); if (w) say(w, 'good'); evShow(); }); showDone(state.card, t.type_key, state.dogIds); return; }   // done today already: a later tap writes nothing, but photos picked join today's row
          if (!ticked.length) { stop('Tick a ' + sp1 + '.'); return; }
          opts.action = 'add_site'; entry.dog_ids = ticked.join('|');
        } else if (BLDDue.perDogSite(t) && target.subject_id) { opts.action = 'add_site'; entry.dog_ids = target.subject_id; }
        if (site && !noteFor) { opts.action = 'add_site'; entry.how_recorded = paper ? PAPER_HOW : 'site_tap'; if (!entry.happened_at) entry.happened_at = new Date().toISOString(); }   // never a blank time (8 Dec 2026)
        var evPh = state.evMode && !noteFor && ['ok', 'recorded', 'concern'].indexOf(outcome) >= 0 ? (EVP[t.type_key] || []) : [];
        if (state.evMode === 'required' && !noteFor && (outcome === 'ok' || outcome === 'recorded') && !evPh.length) { stop('Add a photo first: this job needs one.'); return; }
        panelMsg.className = 'msg'; panelMsg.textContent = ''; BLDDone.saving(state.card);
        /* saves on this phone go one at a time, so a waiting save says "Waiting, 2 ahead" */
        opts.onTurn = function (n) { BLDDone.saving(state.card, BLDDone.turn(n)); };
        c.save.submit('check_log', entry, opts).then(function (r) {
          if (!r.ok) {
            var fe = r.fields && Object.keys(r.fields)[0], q = fe && (state.form || []).filter(function (x) { return 'values.' + x.field.field_key === fe; })[0];
            panelMsg.textContent = '';   // said once, on the card
            /* a repeat means the first save landed (a slow reply, or a second tap), so show the tick, not only a red line */
            if (r.code === 'DUPLICATE') { state.rid = null; if (paper) { paperDone[job.type_key] = Object.assign({}, entry, { _part: partLabel }); paper.date.value = ''; paper.time.value = ''; paper.refresh(); } repeatTick(job, t, entry, paper); return; }
            BLDDone.fail(state.card, 'Not saved: ' + (fe ? (q ? q.field.label + ': ' : '') + r.fields[fe] : (r.message || 'try again.')));
            if (r.kept && evPh.length) jp().then(function (J) { if (J) say(J.send(t, evPh, [], [r.requestId]), 'warn'); });   // the photos wait on this phone with the save
            if (r.code !== 'NETWORK') state.rid = null; return;
          }
          (state.form || []).forEach(function (x) { x.input.value = ''; });
          if (paper) { paperDone[job.type_key] = Object.assign({}, entry, { taken_by: r.who || '', _part: partLabel }); paper.date.value = ''; paper.time.value = ''; paper.refresh(); }
          var at = r.at || new Date().toISOString(), mine = { taken_at: at, taken_by: r.who || '', _queued: r.status === 'queued' ? (r.message || 'Waiting for signal') : '' };
          var dogs = entry.dog_ids ? entry.dog_ids.split('|') : [], real = r.ids && r.ids.length === dogs.length;   // a row id we can point a note at only when the reply gives one per dog
          logs = logs.concat(r.session ? [Object.assign({}, entry, mine, { id: r.id, covered_ids: r.covered_ids != null ? r.covered_ids : (entry.dog_ids || ''), subject_id: '', exceptions: r.exceptions != null ? r.exceptions : (entry.exceptions || '') })]
            : (dogs.length ? dogs.map(function (dog, i) { return Object.assign({}, entry, mine, { id: real ? r.ids[i] : r.id + '-' + i, _noId: !real, subject_id: dog }); })
            : [Object.assign({}, entry, mine, { id: r.id })]));
          var recIds = dogs.length ? (real ? r.ids.slice() : []) : (r.id ? [r.id] : []), saved = r.ids && r.ids.length ? r.ids.slice() : (r.id ? [r.id] : []);
          var left = r.left_out ? r.left_out.isolation + r.left_out.no_room + r.left_out.off_site + r.left_out.repeat : 0, leftSay = left ? 'Left out: ' + left + '.' : '';
          kept[job.type_key] = true;   // stays on today's list with its tick, not gone without a trace
          say(leftSay, left ? 'warn' : 'good');
          draw();
          /* the photos picked go to the saved rows; then the photo offer, or for an Earlier entry with real ids the diary page */
          jp().then(function (J) {
            if (!J) return;
            if (evPh.length) say([leftSay, r.status === 'queued' ? J.send(t, evPh, [], [], saved.map(function (id) { return { table: 'check_log', id: id, day: today }; })) : J.send(t, evPh, saved, [])].join(' ').trim(), left ? 'warn' : 'good');
            if (!paper) J.offer(job, t, entry, r);
            else if (recIds.length && r.status !== 'queued') J.diary(job, recIds, BLDDue.londonDate(entry.happened_at) || today);
          });
        });
      }

      /* a save refused as a repeat: the card ticks from today's line (or, with none read yet, from this tap) and says why nothing new was saved */
      function repeatTick(job, t, entry, paper) {
        var dogs = entry.dog_ids ? entry.dog_ids.split('|') : [];
        var has = todays(job.type_key).some(function (l) { return l.outcome !== 'not_done' && l.outcome !== 'note' && l.outcome !== 'part_done' && (dogs.length ? dogs.indexOf(l.subject_id) >= 0 : here(l)); });
        if (!has) {
          var line = Object.assign({}, entry, { taken_at: new Date().toISOString(), taken_by: '', _noId: true });
          delete line.dog_ids;
          logs = logs.concat(dogs.length ? dogs.map(function (dog, i) { return Object.assign({}, line, { id: 'dup-' + job.type_key + '-' + i, subject_id: dog }); }) : [Object.assign(line, { id: 'dup-' + job.type_key })]);
        }
        kept[job.type_key] = true;
        draw();
        var card = list.querySelector('[data-job="' + job.type_key + '"] .done-line');
        if (card) { var n = document.createElement('span'); n.className = 'done-note'; n.textContent = paper ? 'Already in the records, so not saved twice.' : 'Already saved a moment ago, so not saved twice. To add to it, use Note.'; card.appendChild(n); }
      }

      /* one form question from a check_field row: text, number, date, yes or no, or a choice */
      function question(f, changed) {
        var label = f.label + (String(f.required).toLowerCase() === 'true' ? '' : ' (optional)'), el;
        if (f.kind === 'yesno' || f.kind === 'choice') {
          var opts = f.kind === 'yesno' ? [['yes', 'Yes'], ['no', 'No']] : String(f.choices || '').split('|').filter(Boolean).map(function (x) { return [x, x]; });
          el = h('select', { class: 'inp', 'aria-label': label, onchange: changed }, [h('option', { value: '', text: label })].concat(opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })));
        } else {
          el = h('input', { class: 'inp', 'aria-label': label, placeholder: label, oninput: changed,
            type: f.kind === 'date' ? 'date' : 'text', inputmode: f.kind === 'number' ? 'decimal' : null });
        }
        el.setAttribute('data-field', f.field_key);
        return el;
      }

      function jobCard(job) {
        var t = byKey[job.type_key], a = BLDChecks.askedFields(t), dogJob = BLDDue.perDogSite(t), many = site || dogJob || BLDDue.perDogRoom(t), form = many ? [] : (formOf[t.type_key] || []);
        var one = oneLine(t) && site && !target.subject_id;   // one tap = one line for every dog on site
        var needs = a.item || a.amount || a.noteRequired || form.length > 0 || (dogJob && site && !one);   // a whole-site or per-dog tap has no form: the save script refuses one
        var panel = h('div', { class: 'job-panel', hidden: true }), panelMsg = h('p', { class: 'msg', role: 'status' }), inputs = {}, state = { rid: null, panel: panel };
        state.form = form.map(function (f) { var q = { field: f, input: question(f, function () { state.rid = null; }) }; panel.appendChild(q.input); return q; });
        function input(key, label) { inputs[key] = h('input', { class: 'inp', 'aria-label': label, placeholder: label, oninput: function () { state.rid = null; } }); panel.appendChild(inputs[key]); }
        if (a.item) input('item', t.item_label || 'What');
        if (a.amount) input('amount', t.amount_unit ? 'Amount (' + t.amount_unit + ')' : 'Amount');
        input('note', (window.BLDSocPlan && BLDSocPlan.forType(t.type_key)) ? 'What we did (optional)' : (t.note_label || 'Note'));
        if (window.BLDSocPlan && BLDSocPlan.forType(t.type_key)) {
          var chips = h('div', { class: 'soc-chips', 'data-soc-box': '1', role: 'group', 'aria-label': 'Plan goals' });
          BLDSocPlan.codes(BLDSocPlan.forType(t.type_key)).forEach(function (g) {
            chips.appendChild(h('button', { type: 'button', class: 'btn quiet', 'data-soc-goal': g.code, 'aria-pressed': 'false', 'aria-label': g.code + ': ' + g.title, text: g.code }));
          });
          panel.insertBefore(chips, inputs.note);
        }
        var done = a.outcome ? 'ok' : 'recorded', roomList = null;
        var EP = window.BLDEvidencePhoto, evMode = EP && EP.evidenceMode ? EP.evidenceMode(t) : '', evHost = null;
        state.evMode = evMode;
        if (evMode) {
          evHost = h('div', { class: 'job-ev', 'data-ev-host': t.type_key });
          var evDraw = function () {   // only when it changed: a redraw mid-pick would drop the photos being picked
            var w = JP ? JP.words(t) : '', x = EP.pickHtml(t.type_key, EVP[t.type_key] || [], evMode) + (w ? '<p class="msg" data-ev-sent role="status">' + w + '</p>' : '');
            if (evHost._x !== x) evHost.innerHTML = evHost._x = x;
          };
          evCards[t.type_key] = { t: t, st: state, draw: evDraw };
          jp();   // a job with photos on screen: load the photo code now, while there is signal, not at a "+ Photo" with none
          evHost.addEventListener('change', function (e) {
            var f = e.target; if (!f || !f.matches || !f.matches('[data-ev-file]')) return;
            var files = Array.prototype.slice.call(f.files || []); f.value = ''; if (!files.length) return;
            Promise.all([EP.readPhotos(files, { day: today, source: 'Job done: ' + (t.label || t.type_key) }), jp()]).then(function (x) {
              var r = x[0], J = x[1], w = J && r.photos.length ? J.now(t, state, r.photos) : '';
              if (w) say(w, 'good');
              else r.photos.forEach(function (p) { var l = EVP[t.type_key] = EVP[t.type_key] || []; l.push(p); if (J) J.hold(t, p, l.length); });
              evDraw();
              if (r.failed) { var sy = evHost.querySelector('[data-ev-say]'); if (sy) { sy.className = 'msg bad ev-say'; sy.textContent = r.failed + ' could not be read here. Take the photo again.'; } }
            });
          });
          evHost.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-ev-rm]'); if (!b) return;
            var p = (EVP[t.type_key] || []).splice(+b.getAttribute('data-ev-i'), 1)[0], po = photoOutbox(c); if (p && p.poId && po) po.drop(p.poId); evDraw();
          });
          evDraw();
        }
        if (BLDDue.perDogRoom(t) && target.area_id) {   // all ticked: untick only a dog that missed out
          var roomDid = doneToday(t.type_key);
          state.ticks = roomDogs.map(function (x) { return h('input', { type: 'checkbox', value: x.id, checked: !roomDid[x.id], onchange: function () { state.rid = null; } }); });
          roomList = h('div', { class: 'job-dogs' }, roomDogs.length ? roomDogs.map(function (x, i) { return dogRow(state.ticks[i], x.label, roomDid[x.id]); }) : [h('p', { class: 'sub', text: 'No ' + spN + ' here.' })]);
          state.dogIds = roomDogs.map(function (x) { return x.id; });
        }
        if (dogJob && !target.subject_id) {   // every dog starts unticked; tick dogs one by one, or Select all and untick a dog that needs a comment
          var did = doneToday(t.type_key), dogs = BLDDue.dogsFor(t, target).slice().sort(function (x, y) { return String(labelOf[x.id]).localeCompare(String(labelOf[y.id])); });
          state.ticks = dogs.map(function (x) { return h('input', { type: 'checkbox', value: x.id, checked: one && !did[x.id], onchange: function () { state.rid = null; } }); });
          state.one = one;
          var all = h('button', { class: 'btn quiet job-all', type: 'button', text: 'Select all', onclick: function () {
            state.ticks.forEach(function (b, i) { if (!did[dogs[i].id]) b.checked = true; }); state.rid = null; if (state.countTicks) state.countTicks();
          } });
          roomList = h('div', { class: 'job-dogs' }, (dogs.length > 1 ? [all] : []).concat(dogs.map(function (x, i) { return dogRow(state.ticks[i], labelOf[x.id], did[x.id]); })));
          state.dogIds = dogs.map(function (x) { return x.id; });
          if (site) { panel.insertBefore(roomList, panel.firstChild); roomList = null; }
        }
        /* "Done: N" saves the ticked ones. */
        if (state.ticks && state.ticks.length > 1) {
          var tickBtn = h('button', { class: 'btn job-ticks-done', type: 'button', 'data-ticks-done': '1', onclick: function () { send(job, t, done, inputs, panelMsg, state); } });
          var count = function () { var n = state.ticks.filter(function (x) { return x.checked; }).length; tickBtn.textContent = 'Done: ' + n + ' ' + (n === 1 ? sp1 : spN); tickBtn.disabled = !n; };
          state.ticks.forEach(function (b) { b.addEventListener('change', count); });
          var dogBox = roomList || panel.querySelector('.job-dogs');
          dogBox.appendChild(tickBtn); state.countTicks = count; count();
        }
        /* Note: not always a problem, just an explanation. On a job not done today it saves it as done, with the note.
           On a job already done today it waits for the save script's note record (outcome note + note_for_id). */
        var dogIds = state.dogIds || (dogJob && target.subject_id ? [target.subject_id] : null);
        var doneLine = (dogIds && dogIds.length > 1) ? null : todays(t.type_key).filter(function (l) { return l.outcome !== 'not_done' && l.outcome !== 'note' && !l._queued && !l._noId && (dogIds ? dogIds.indexOf(l.subject_id) >= 0 : here(l)); })[0];
        var problems = h('div', { class: 'job-btns', hidden: true }, [
          h('button', { class: 'btn quiet', type: 'button', text: 'Note', onclick: function () {
            var goals = window.BLDSocPlan ? BLDSocPlan.pickedGoals(state.card) : [];
            if (!inputs.note.value.trim() && !goals.length) { BLDDone.fail(state.card, 'Write the note.'); return; }
            if (doneLine) send(job, t, 'note', inputs, panelMsg, state, doneLine);   // already done today: add the note, not a second done
            else send(job, t, done, inputs, panelMsg, state);
          } })
        ].concat([
          h('button', { class: 'btn quiet', type: 'button', text: 'Concern', onclick: function () { send(job, t, 'concern', inputs, panelMsg, state); } }),
          h('button', { class: 'btn quiet', type: 'button', text: 'Not done', onclick: function () { send(job, t, 'not_done', inputs, panelMsg, state); } }),
          h('button', { class: 'btn quiet', type: 'button', text: 'Part done', onclick: function () { send(job, t, 'part_done', inputs, panelMsg, state); } })   // needs a note; not counted as done
        ]));
        /* Earlier: the day and time it was really done, then any button saves for that day */
        var WHEN = { exact: 'Time', part: 'Part of day', none: 'Not known', now: 'Now' };
        var pDate = h('input', { class: 'inp', type: 'date', max: today, 'aria-label': 'Day done', onchange: function () { state.rid = null; refresh(); } });
        var pTime = h('input', { class: 'inp', type: 'time', 'aria-label': 'Time done (optional)', onchange: function () { state.rid = null; } });
        var pMode = h('select', { class: 'inp', 'aria-label': 'When', hidden: true, onchange: function () { state.rid = null; show(); } });
        var pPart = h('select', { class: 'inp', 'aria-label': 'Part of day', hidden: true, onchange: function () { state.rid = null; } });
        function show() {
          var m = pMode.hidden ? '' : pMode.value;
          pTime.hidden = !!m && m !== 'exact'; pPart.hidden = m !== 'part';
          pTime.setAttribute('aria-label', m === 'exact' ? 'Time done' : 'Time done (optional)');
        }
        /* the choices in force on the picked day (today until a day is picked); a choice still offered stays picked */
        function refresh() {
          var day = pDate.value || today, opts = timeOptions(t.type_key, day), was = pMode.value, wasPart = pPart.value;
          pMode.textContent = ''; opts.forEach(function (o) { pMode.appendChild(h('option', { value: o, text: WHEN[o] })); });
          pMode.hidden = !opts.length; if (opts.indexOf(was) >= 0) pMode.value = was;
          pPart.textContent = ''; dayParts(t.type_key, day).forEach(function (p) { pPart.appendChild(h('option', { value: p.code, text: p.label })); });
          if (wasPart) pPart.value = wasPart; if (!pPart.value && pPart.options.length) pPart.selectedIndex = 0;
          show();
        }
        var paperRow = h('div', { class: 'job-paper', hidden: true }, [pDate, pMode, pTime, pPart]);
        refresh();
        state.paper = { date: pDate, time: pTime, mode: pMode, part: pPart, refresh: refresh };
        panel.insertBefore(paperRow, panel.firstChild);
        panel.appendChild(problems); panel.appendChild(panelMsg);
        var head = h('div', { class: 'job-head' }, [
          h('div', { class: 'job-txt' }, [h('div', { class: 'nm', text: job.label }), h('div', { class: 'ds', text: dueLine(job) + byLine(job) })]),
          h('button', { class: 'btn', type: 'button', 'data-done-btn': '1', text: site ? 'Yes' : 'Done', 'aria-label': (site ? 'Yes, done: ' : 'Done: ') + job.label, onclick: function () {
            if (needs && panel.hidden) { panel.hidden = false; return; }
            if (roomList) panel.hidden = false;
            send(job, t, done, inputs, panelMsg, state);
          } })
        ]);
        var kids = roomList ? [head, roomList] : [head];
        if (evHost) kids.push(evHost);
        if (one && state.ticks && state.ticks.length) kids.push(h('button', { class: 'job-prob', type: 'button', 'data-one-dogs': '1', text: spCap(spN), 'aria-label': spCap(spN) + ': ' + job.label + ' (untick a ' + sp1 + ' left out)', onclick: function () { panel.hidden = false; } }));
        if (one && t.type_key === 'health_check_all' && state.dogIds && state.dogIds.length) kids = kids.concat(oneDogCheck(state.dogIds));
        if (a.outcome) kids.push(h('button', { class: 'job-prob', type: 'button', text: 'Problem/Note?', 'aria-label': 'Problem: ' + job.label, onclick: function () { panel.hidden = false; problems.hidden = false; } }));
        if (window.BLDSocPlan && BLDSocPlan.forType(t.type_key)) kids.push(h('button', { class: 'job-prob', type: 'button', text: 'What we did', 'aria-label': 'What we did: ' + job.label, onclick: function () { panel.hidden = false; } }));
        /* "Earlier" + plus icon (AA_BLD-SCHEMA §14): one word for any late entry, from paper, an app or memory */
        kids.push(earlierBtn('job-prob job-paper-btn', 'Earlier: ' + job.label, function () { panel.hidden = false; paperRow.hidden = false; if (a.outcome) problems.hidden = false; }));
        kids.push(panel);
        var card = state.card = h('div', { class: 'card job s-' + job.status, 'data-job': job.type_key }, kids);
        showDone(card, t.type_key, dogIds);
        return card;
      }
      /* Check one dog: the per-dog health check (cdhub/health-check-ui.js, the hub's panel, loaded on first use)
         for a dog picked here. It saves through this page's save library; a photo is sent once the check is saved. */
      var hcP = null;
      function healthPanel() {
        if (window.BLDHealthCheckUI) return Promise.resolve(window.BLDHealthCheckUI);
        return hcP = hcP || new Promise(function (ok, no) {
          var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src('../health-check-ui.js') : '../health-check-ui.js');
          s.onload = function () { if (window.BLDHealthCheckUI) ok(window.BLDHealthCheckUI); else { hcP = null; no(); } };
          s.onerror = function () { hcP = null; no(); };
          document.head.appendChild(s);
        });
      }
      function healthCtx() {
        var P = window.BLDEvidencePhoto, send = P && P.staffSender(c.save);
        return { T: { 'BLD-check_type.csv': types, 'BLD-check_log.csv': logs, 'BLD-check_field.csv': (v[5] && v[5].rows) || [], 'BLD-breeding_rule.csv': rules,
            'BLD-area.csv': (d.areas || []).map(function (x) { return { id: x.id, code: x.label }; }) },
          dogs: d.dogs.map(function (x) { return { id: x.id, name: x.label, area_id: x.areaId }; }), today: today, owner: false, photoWaits: false,
          roomName: function (r) { return r.code; }, rid: c.save.newRequestId,
          send: function (b) { return c.save.submit('check_log', b.fields, { action: b.action, requestId: b.request_id }).then(function (r) { return r && r.ok ? { ok: true, result: r } : r; }); },
          pqAdd: function (o) {
            /* a row waiting for approval: the photo waits for it in this page's photo outbox, which joins it once approved
               (Bugbot, PR 1444: this sender linked at once with no row id); resolves the box's job (j.mem: memory only) */
            if (o.awaits && o.awaits.length) return window.BLDStaffPhotoBox ? BLDStaffPhotoBox().then(function (PO) {
              return PO ? PO.add({ id: o.id, fromTable: o.fromTable, awaits: o.awaits.map(function (id) { return { table: o.fromTable, id: id, day: o.date }; }), date: o.date, file: o.file, label: 'Health check' }) : null;
            }) : Promise.resolve(null);
            if (!send) return;
            send.fileAdd(o.file).then(function (f) { if (f && f.ok && f.id) send.linkAdd({ from_table: o.fromTable, from_id: o.fromId, role: 'evidence', to_table: 'files', to_id: f.id, from_date: o.date }); });
          } };
      }
      function oneDogCheck(dogIds) {
        var sel = h('select', { class: 'inp', 'aria-label': spCap(sp1) + ' to check', 'data-hc-dog': '1' }, [h('option', { value: '', text: 'Pick a ' + sp1 })]
          .concat(dogIds.map(function (id) { return h('option', { value: id, text: labelOf[id] || id }); })));
        var msg = h('p', { class: 'msg', role: 'status' });
        var go = h('button', { class: 'btn', type: 'button', text: 'Open the check', onclick: function () {
          if (!sel.value) { msg.textContent = 'Pick a ' + sp1 + '.'; return; }
          msg.textContent = '';
          healthPanel().then(function (UI) { UI.setContext(healthCtx); return UI.open({ dogId: sel.value }); }, function () { msg.textContent = 'The check could not load. Try again.'; });
        } });
        var box = h('div', { class: 'job-panel', hidden: true, 'data-hc-pick': '1' }, [sel, go, msg]);
        return [h('button', { class: 'job-prob', type: 'button', text: 'Check one ' + sp1 + '\u2026', 'aria-label': 'Check one ' + sp1 + ': health check', onclick: function () { box.hidden = !box.hidden; } }), box];
      }
      /* one dog in a tick list: a dog with a line today shows a tick and the time */
      function dogRow(box, label, line) {
        var kids = [box, h('span', { text: label || '' })];
        if (line) kids.push(line.outcome === 'not_needed' ? h('span', { class: 'dog-done', 'data-nn': '1', text: 'Not needed' }) : h('span', { class: 'dog-done', html: line._queued ? '' : BLDDone.TICK }),
          h('span', { class: 'dog-at', text: line._queued ? 'Waiting' : BLDDone.hhmm(line.taken_at) }));   // not needed: never a tick (1.5.89)
        return h('label', { class: 'job-dog' }, kids);
      }

      /* "Earlier" + plus icon: the one word for any late entry (the owner 13/11) */
      function earlierBtn(cls, label, onclick) {
        var b = h('button', { class: cls, type: 'button', 'aria-label': label, onclick: onclick });
        b.innerHTML = PLUS; b.appendChild(document.createTextNode('Earlier'));
        return b;
      }

      /* Earlier, several days at once (one job, up to 31 days, a row per dog, room or site per day) lives in earlier.js,
         loaded on the first press. No signal then: it says so; today's jobs and anything waiting on this phone are not touched. */
      function catchUp() {
        list.textContent = ''; say(''); dueBox.hidden = true;
        list.appendChild(h('p', { class: 'msg', role: 'status', text: 'Loading...' }));
        lazy('earlier.js', 'BLDJobsEarlier').then(function (L) {
          if (L) { L.open({ c: c, h: h, list: list, say: say, dueBox: dueBox, today: today, site: site, target: target, title: title, types: types, inForce: inForce, d: d, nameOf: nameOf,
            sp1: sp1, spCap: spCap, dueOpts: dueOpts, keyOf: keyOf, oldestDay: oldestDay, paperTime: paperTime, draw: draw, dmy: dmy, addDays: addDays, londonIso: londonIso,
            byFrequency: byFrequency, DUE_BATCH: DUE_BATCH, sendBatches: sendBatches, BULK_HOW: BULK_HOW, logs: function () { return logs; }, addLog: function (x) { logs = logs.concat([x]); } }); return; }
          list.textContent = '';
          list.appendChild(h('button', { class: 'back', type: 'button', text: '← All jobs', onclick: function () { draw(); } }));
          list.appendChild(h('p', { class: 'msg bad', role: 'status', 'data-earlier-fail': '1', text: 'Earlier could not load. Check signal and try again. Jobs saved today and anything waiting on this device are safe.' }));
          list.appendChild(h('button', { class: 'btn', type: 'button', text: 'Try again', onclick: catchUp }));
        });
      }

      function groupCard(name, jobs) {
        var w = worst(jobs);
        return h('button', { class: 'card job go-group s-' + w.status, type: 'button', 'data-group': name, onclick: function () { group = name; say(''); draw(); } }, [
          h('div', { class: 'nm', text: name }), h('div', { class: 'ds', text: dueLine(w) })
        ]);
      }

      /* Owner's order for today's list (rule row job.order, dated, with a source): a pipe list of type_keys, group:<name>,
         or screen:<module id>=<label> for another staff screen (e.g. temperatures). Listed ones come first in that order;
         the rest follow by frequency. No row = by frequency only. */
      var order = rule('job.order', '', today).split('|').map(function (x) { return x.trim(); }).filter(Boolean);
      function pos(j) { var i = order.indexOf(j.type_key); if (i < 0 && j.group) i = order.indexOf('group:' + j.group); return i < 0 ? 1e6 : i; }
      function screenCard(entry) {
        var m = /^screen:([a-z0-9_-]+)(?:=(.+))?$/i.exec(entry);
        if (!m) return null;
        return h('button', { class: 'card job go-group job-screen', type: 'button', 'data-screen': m[1], onclick: function () { c.go('m/' + m[1]); } }, [
          h('div', { class: 'nm', text: m[2] || m[1] })
        ]);
      }

      /* MEDICINES DUE. A course is a plan (med_course); each planned dose for a dog here that has no record yet shows as a card
         with Given and Not given (a reason). Given after the owner's missed time saves as late. One dispense row per tap,
         with the course and the slot. Needs read access to med_course and dispense; with none, a line says so. */
      var MED_WHY = ['Dog refused', 'Dog was sick', 'Vet said skip', 'None left', 'Dog not on site'];
      function medNow() { var p = ldn(new Date()); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute; }
      function medWaiting() { return c.save.outbox ? c.save.outbox.items().filter(function (x) { return x.table === 'dispense'; }).map(function (x) { return Object.assign({ id: 'wait-' + x.id }, x.fields); }) : []; }
      function medLost() { return !medRows.ok && ['NOT_ALLOWED', 'FILE_MISSING', 'FILE_NOT_ALLOWED', 'READ_OFF', 'NO_CODE', 'BAD_CODE', 'TABLE_OFF'].indexOf(medRows.code) < 0; }
      function medDue() {
        var C = window.BLDMedCourse, rows = medRows.rows || [];
        if (!C || !medRows.ok || !rows.length) return [];
        var here = {}; (target.dogs || []).forEach(function (x) { here[x.id] = 1; }); if (target.subject_id) here[target.subject_id] = 1;
        var now = medNow(), miss = C.missedAfter(rules, today), doses = (doseRows.rows || []).concat(medWaiting()), gone = {}, out = [];
        doses.forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
        doses = doses.filter(function (r) { return !gone[r.id]; });
        Object.keys(here).forEach(function (dog) {
          C.current(rows, dog).forEach(function (cr) {
            if (String(cr.end_reason || '').trim()) return;
            var root = C.rootId(rows, cr), plan = C.plan(cr, doses, now, miss, root);
            plan.forEach(function (sl, i) { if (sl.at.slice(0, 10) === today && (sl.st === 'due' || sl.st === 'missed')) out.push({ dog: dog, c: cr, root: root, s: sl, n: i + 1, of: plan.length }); });
          });
        });
        return out.sort(function (a, b) { return a.s.at.localeCompare(b.s.at); });
      }
      function medCard(m) {
        var card = h('div', { class: 'card job s-' + (m.s.st === 'missed' ? 'late' : 'due'), 'data-med-slot': m.root + '|' + m.s.at, 'data-dog': m.dog });
        var msg = h('div', { class: 'msg', role: 'status' });
        var name = labelOf[m.dog] || ((d.subjects.filter(function (x) { return x.id === m.dog; })[0]) || {}).label || spCap(sp1);
        function save(outcome, why, btn) {
          var f = { subject_id: m.dog, given_on: today, product: m.c.product, dose_volume: m.c.dose_volume, route: String(m.c.route || '').toLowerCase(), source: '',
            course_id: m.root, planned_at: m.s.at, outcome: outcome };
          if (why) f.outcome_reason = why;
          if (m.c.prescription_id) f.prescription_id = m.c.prescription_id;
          card.rid = card.rid || c.save.newRequestId();
          btn.disabled = true; BLDDone.saving(card);
          c.save.submit('dispense', f, { requestId: card.rid }).then(function (r) {
            if (!r.ok) { btn.disabled = false; if (r.code !== 'NETWORK') card.rid = null; BLDDone.fail(card, 'Not saved: ' + ((r.fields && r.fields[Object.keys(r.fields)[0]]) || r.message || 'try again.')); return; }
            doseRows = { ok: true, rows: (doseRows.rows || []).concat([Object.assign({ id: r.id || ('kept-' + card.rid) }, f)]) };
            say((r.status === 'queued' ? 'Sent, waiting for approval: ' : '') + (outcome === 'not_given' ? 'Not given: ' : 'Given: ') + m.c.product + ' for ' + name);   // queued = the approvals queue, not the signal (17 Dec 2026)
            draw();
          });
        }
        var given = h('button', { class: 'btn', type: 'button', text: 'Given', 'aria-label': 'Given: ' + m.c.product + ' for ' + name + ' ' + m.s.at.slice(11) });
        given.onclick = function () { save(m.s.st === 'missed' ? 'late' : 'given', '', given); };
        var whySel = h('select', { 'aria-label': 'Why not given' }, [h('option', { value: '', text: 'Why not given? (optional)' })].concat(MED_WHY.map(function (w) { return h('option', { value: w, text: w.replace(/^Dog\b/, spCap(sp1)) }); })));
        var notBtn = h('button', { class: 'btn quiet', type: 'button', text: 'Save not given' });
        var notBox = h('div', { class: 'job-panel', hidden: true }, [whySel, notBtn]);
        notBtn.onclick = function () { save('not_given', whySel.value, notBtn); };   // why is optional: blank saves blank
        var notOpen = h('button', { class: 'job-prob', type: 'button', text: 'Not given' });
        notOpen.onclick = function () { notBox.hidden = !notBox.hidden; if (!notBox.hidden) whySel.focus(); };
        card.appendChild(h('div', { class: 'job-head' }, [h('div', { class: 'job-txt' }, [
          h('div', { class: 'nm', text: (m.s.st === 'missed' ? 'Missed ' : 'Due ') + m.s.at.slice(11) + ' · ' + m.c.product }),
          h('div', { class: 'ds', text: name + ' · ' + m.c.dose_volume + ' · dose ' + m.n + ' of ' + m.of })]), given]));
        card.appendChild(notOpen); card.appendChild(notBox); card.appendChild(msg);
        return card;
      }
      function medBlock() {
        var due = medDue(), lost = medLost() || (due.length && !doseRows.ok); if (!due.length && !lost) return;
        list.appendChild(h('h3', { class: 'med-due-h', text: 'Medicines due' }));
        if (lost) {
          list.appendChild(h('p', { class: 'msg warn', 'data-k': 'med-lost', text: 'Not loaded' }));
          list.appendChild(h('button', { class: 'btn quiet', type: 'button', text: 'Try again', onclick: function () { open(host, c); } }));
          return;
        }
        due.forEach(function (m) { list.appendChild(medCard(m)); });
      }
      function draw() {
        var jobs = BLDDue.forTarget(types, logs, target, today, null, dueOpts), freq = byFrequency(jobs);
        jobs.sort(function (a, b) { return (pos(a) - pos(b)) || freq(a, b); });
        /* socialisation and enrichment cards take their goal chips from soc-plan.js, fetched the first time such a job is on
           the list (16 Dec 2026: it no longer loads with the page); drawn again when it arrives unless a box is being typed in */
        if (!window.BLDSocPlan && jobs.some(function (j) { return /^(socialisation|enrichment)$/.test(j.type_key); })) {
          lazy('../../../soc-plan.js', 'BLDSocPlan').then(function (L) {
            var a = document.activeElement;
            if (L && !(a && list.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) draw();
          });
        }
        list.textContent = ''; dueBox.hidden = !!group;
        if (group) {
          list.appendChild(h('button', { class: 'back', type: 'button', text: '← All jobs', onclick: function () { group = ''; say(''); draw(); } }));
          list.appendChild(h('h3', { text: group }));
          jobs.filter(function (j) { return j.group === group; }).forEach(function (j) { list.appendChild(jobCard(j)); });
          return;
        }
        var shown = site && !more ? jobs.filter(function (j) { return isDue(j) || kept[j.type_key] || j.last_done === today; }) : jobs, rest = jobs.length - shown.length, seen = {};
        var screens = order.map(function (e, i) { return { e: e, i: i }; }).filter(function (x) { return x.e.indexOf('screen:') === 0; });
        function screensBefore(p) { while (screens.length && screens[0].i < p) { var card = screenCard(screens.shift().e); if (card) list.appendChild(card); } }
        shown.forEach(function (j) {
          screensBefore(pos(j));
          if (!j.group) { list.appendChild(jobCard(j)); return; }
          if (seen[j.group]) return;
          seen[j.group] = true;
          list.appendChild(groupCard(j.group, jobs.filter(function (x) { return x.group === j.group; })));
        });
        screensBefore(1e6);
        medBlock();
        if (!shown.length) list.appendChild(h('p', { class: 'sub', text: jobs.length ? 'All done.' : 'No jobs set up.' }));
        if (rest > 0) list.appendChild(h('button', { class: 'btn quiet', type: 'button', text: 'More', onclick: function () { more = true; draw(); } }));
        if (jobs.length) list.appendChild(earlierBtn('btn quiet job-paper-btn job-earlier-all', 'Earlier: several days', catchUp));
      }
      /* Due by dog, room or litter (grooming, nails, deep clean and the other jobs done every few days
         showed only after a scan, so 34 dogs meant 34 scans). On the whole-site screen: each such job some dog, room or litter
         still needs today, with how many (BLDDue.dueTargets, the same judgement as each one's own screen, dog groups included).
         A tap opens the list: the ones due start ticked. "Done: N" saves one plain record each (subject_id, area_id or
         litter_id) through the save line and the outbox, as a scanned Done does; never a whole-site save. */
      var DUE_NOUN = { dog: [sp1, spN], area: ['room', 'rooms'], litter: [spG, spGs] }, DUE_FIELD = { dog: 'subject_id', area: 'area_id', litter: 'litter_id' }, DUE_BATCH = 25;
      function dueTargetsNow() {
        var on = (d.dogs || []).filter(function (x) { return !x.away && x.areaId; }), onIds = {}, rawArea = {}, pups = {}, pupHere = {}, labels = {};
        on.forEach(function (x) { onIds[x.id] = true; });
        ((d.raw && d.raw.area) || []).forEach(function (a) { if (a && a.id) rawArea[a.id] = a; });
        ((d.raw && d.raw.subject) || []).forEach(function (x) { var l = x && x.birth_litter_id; if (!l) return; pups[l] = true; if (onIds[x.id]) pupHere[l] = true; });
        var dogs = on.map(function (x) { labels['dog|' + x.id] = x.label; var one = withSince({ id: x.id, area_id: x.areaId, dob: dobOf[x.id] || '' }); if (groupsOf) one.groups = groupsOf(x.id); return one; });
        var O = typeof BLDOccupancy !== 'undefined' ? BLDOccupancy : null, req = (d.raw && d.raw.requirement) || [], occ = (d.raw && d.raw.occupancy) || [];
        var areas = (d.areas || []).map(function (a) {
          var r = rawArea[a.id] || {}, here = on.filter(function (x) { return x.areaId === a.id; });
          labels['area|' + a.id] = a.label;
          return { id: a.id, dogIds: here.map(function (x) { return x.id; }), kind: r.kind || '', use: r.use || '', group: r.grouping || r.group || '', noDogs: a.dogs === false, empty: !here.length && !!(O && O.emptyOn && O.emptyOn(a.id, today, req, occ, rules)), emptyTo: O && O.emptyEnded ? O.emptyEnded(a.id, today, req, occ) : '' };
        });
        /* a current litter: a puppy of it on site, or no puppies recorded yet and its dam on site */
        var litters = ((v[4] && v[4].rows) || []).filter(function (l) { return l && l.id && (pupHere[l.id] || (!pups[l.id] && onIds[l.dam_subject_id])); }).map(function (l) {
          labels['litter|' + l.id] = spCap(spG) + (nameOf[l.dam_subject_id] ? ' of ' + nameOf[l.dam_subject_id] : '');
          return { id: l.id, born: l.dob || l.born_on || '' };
        });
        return { targets: { dogs: dogs, areas: areas, litters: litters }, labels: labels };
      }
      function dueRows(now) {
        return BLDDue.dueTargets(types, logs, now.targets, today, dueOpts).filter(function (r) {
          return byKey[r.type_key] && !(formOf[r.type_key] || []).some(function (f) { return String(f.required).toLowerCase() === 'true'; });   // a job with a form question to answer is done one at a time
        });
      }
      function dueWords(r) {
        var n = r ? DUE_NOUN[r.target] || ['', ''] : null;
        if (!r || !r.open) return 'All done';
        return r.open + ' ' + (r.open === 1 ? n[0] : n[1]) + ' due' + (r.late ? ', ' + r.late + ' late' : '');
      }
      function drawDue() {
        if (!site) return;
        dueBox.textContent = '';
        var now = dueTargetsNow(), rows = dueRows(now);
        if (!rows.length) return;
        dueBox.appendChild(h('h3', { text: 'Due by ' + sp1 + ', room or ' + spG }));
        rows.forEach(function (r) { dueBox.appendChild(dueCard(r, now.labels)); });
      }
      /* DUE_BATCH at a time as one list save; one at a time when this page's save code has no list save */
      function sendBatches(items, each) {
        var i = 0;
        function next() {
          if (i >= items.length) return Promise.resolve();
          var part = items.slice(i, i + DUE_BATCH); i += part.length;
          var p = typeof c.save.submitMany === 'function' ? c.save.submitMany('check_log', part)
            : part.reduce(function (q, it) { return q.then(function (a) { return c.save.submit('check_log', it.fields, { requestId: it.requestId, action: it.action }).then(function (r) { return a.concat([r]); }); }); }, Promise.resolve([]));
          return p.then(function (answers) { part.forEach(function (it, k) { each(it, answers[k] || { ok: false, code: 'UNEXPECTED', message: 'No answer.' }); }); return next(); });
        }
        return next();
      }
      function dueCard(r, labels) {
        var t = byKey[r.type_key], a = BLDChecks.askedFields(t), outcome = a.outcome ? 'ok' : 'recorded', field = DUE_FIELD[r.target], busy = false, noun = DUE_NOUN[r.target];
        var ds = h('div', { class: 'ds', 'data-due-count': '1', text: dueWords(r) });
        var head = h('button', { class: 'due-head', type: 'button', 'aria-expanded': 'false', 'aria-label': r.label + ': ' + dueWords(r) }, [h('div', { class: 'nm', text: r.label }), ds]);
        var panel = h('div', { class: 'job-panel', hidden: true }), msg = h('p', { class: 'msg', role: 'status', 'data-due-msg': '1' }), shared = {};
        function sharedInput(key, label) { shared[key] = h('input', { class: 'inp', 'aria-label': label, placeholder: label }); panel.appendChild(shared[key]); }
        if (a.item) sharedInput('item', t.item_label || 'What');
        if (a.noteRequired) sharedInput('note', t.note_label || 'Note');
        var unit = t.amount_unit ? 'Amount (' + t.amount_unit + ')' : 'Amount';
        var rowsOf = r.items.map(function (x) {
          var s = { id: x.id, label: labels[r.target + '|' + x.id] || x.id, rid: null, done: false };
          s.box = h('input', { type: 'checkbox', value: x.id, checked: x.open, 'aria-label': s.label + ': ' + dueLine(x), onchange: function () { count(); } });
          s.state = h('span', { class: 'dog-at', 'data-due-state': '1', text: dueLine(x) });
          s.amt = a.amount ? h('input', { class: 'inp due-amt', inputmode: 'decimal', 'aria-label': unit + ': ' + s.label, placeholder: unit, oninput: function () { s.rid = null; } }) : null;
          s.row = h('div', { class: 'due-row', 'data-due-item': x.id }, [h('label', { class: 'job-dog' }, [s.box, h('span', { text: s.label }), s.state])].concat(s.amt ? [s.amt] : []));
          return s;
        });
        var btn = h('button', { class: 'btn job-ticks-done', type: 'button', 'data-due-done': '1', onclick: save });
        function count() {
          var n = rowsOf.filter(function (s) { return s.box.checked && !s.done; }).length;
          btn.textContent = 'Done: ' + n + ' ' + (n === 1 ? noun[0] : noun[1]); btn.disabled = busy || !n;
        }
        panel.appendChild(h('div', { class: 'job-dogs' }, rowsOf.map(function (s) { return s.row; })));
        panel.appendChild(btn); panel.appendChild(msg);
        count();
        head.onclick = function () { panel.hidden = !panel.hidden; head.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true'); };
        var card = h('div', { class: 'card due-job s-' + (r.late ? 'late' : 'today'), 'data-due-job': r.type_key }, [head, panel]);
        function rowSays(s, text, cls) { s.state.textContent = text; s.state.className = 'dog-at' + (cls ? ' due-' + cls : ''); }
        function settled(s, text, cls) { s.done = true; s.box.checked = false; s.box.disabled = true; rowSays(s, text, cls); }
        function save() {
          var picked = rowsOf.filter(function (s) { return s.box.checked && !s.done; });
          if (!picked.length) { msg.className = 'msg bad'; msg.textContent = 'Tick one.'; return; }
          var base = { check_type_id: t.id, outcome: outcome, how_recorded: how }, noAmount = [], refused = [], items = [], who = {};
          if (shared.item) base.item = shared.item.value.trim();
          if (shared.note) base.note = shared.note.value.trim();
          picked.forEach(function (s) {
            var e = Object.assign({}, base);
            e[field] = s.id;
            if (s.amt) {   // each dog its own amount: a ticked dog with none is not sent, and is named below
              var amt = s.amt.value.trim();
              if (!amt) { noAmount.push(s.label); rowSays(s, 'Not sent: no amount', 'bad'); return; }
              e.amount = amt;
            }
            var bad = BLDChecks.checkEntry(t, e), first = Object.keys(bad)[0];
            if (first) { refused.push(s.label + ' (' + bad[first] + ')'); rowSays(s, 'Not sent', 'bad'); return; }
            s.rid = s.rid || c.save.newRequestId();
            who[s.rid] = s; items.push({ fields: e, requestId: s.rid });
          });
          var skipped = (noAmount.length ? ' Not sent, no amount: ' + noAmount.join(', ') + '.' : '') + (refused.length ? ' Not sent: ' + refused.join('; ') + '.' : '');
          if (!items.length) { msg.className = 'msg bad'; msg.textContent = skipped.trim(); return; }
          busy = true; count();
          items.forEach(function (it) { rowSays(who[it.requestId], 'Saving...'); });
          msg.className = 'msg'; msg.textContent = 'Saving ' + items.length + '... (can take up to a minute)';
          var saved = 0, dup = 0, queued = 0, kept = 0, fails = [];
          sendBatches(items, function (it, res) {
            var s = who[it.requestId];
            if (res.ok && res.status === 'queued') { queued++; settled(s, 'Waiting for approval', 'wait'); return; }
            if (res.ok || res.code === 'DUPLICATE') {   // a repeat means the first save landed
              if (res.ok) saved++; else dup++;
              settled(s, res.ok ? 'Saved ' + BLDDone.hhmm(res.at) : 'Already saved', 'good');
              logs = logs.concat([Object.assign({}, it.fields, { id: res.id || 'due-' + it.requestId, taken_at: res.at || new Date().toISOString(), taken_by: res.who || '' })]);
              return;
            }
            if (res.kept) { kept++; settled(s, 'Kept on this device', 'wait'); return; }   // the outbox sends it again by itself
            var fe = res.fields && Object.keys(res.fields)[0];
            fails.push(s.label + ' (' + (fe ? res.fields[fe] : (res.message || 'try again')) + ')');
            rowSays(s, 'Not saved', 'bad');
            if (res.code !== 'NETWORK') s.rid = null;
          }).then(function () {
            busy = false; count();
            msg.className = 'msg ' + (fails.length || kept || queued || skipped ? 'warn' : 'good');
            msg.textContent = 'Saved ' + saved + ' of ' + items.length + '.' + (dup ? ' ' + dup + ' already in the records.' : '') + (queued ? ' ' + queued + ' waiting for approval.' : '')
              + (kept ? ' ' + kept + ' kept on this device. They send by themselves.' : '') + (fails.length ? ' Not saved: ' + fails.join('; ') + '.' : '') + skipped;
            var now = dueRows(dueTargetsNow()).filter(function (x) { return x.type_key === r.type_key; })[0];
            ds.textContent = dueWords(now); head.setAttribute('aria-label', r.label + ': ' + dueWords(now));
            card.className = 'card due-job s-' + (!now ? 'ok' : now.late ? 'late' : 'today');
          });
        }
        return card;
      }
      drawDue();
      draw();
    });
  }

  /* Report anything: the owner's row with type_key "report" says it is switched on and how the note is labelled. */
  function openReport(host, c) {
    var h = c.h, was = ctx0.reportFor || {};
    host.textContent = 'Loading...';
    BLDChecks.register(c.save);
    (c.limit || function (p) { return p; })(Promise.all([c.data(), c.readOptional('check_type')]), host, function () { openReport(host, c); }).then(function (v) {
      /* the kinds of report are the owner's job rows with target "optional" (incident, accident, lost dog...): no fixed key */
      var d = v[0], kinds = v[1].ok ? BLDDue.jobsInForce(v[1].rows, c.today()).filter(function (t) { return t.target === 'optional' && isOn(t); })
        .sort(function (a, b) { return (a.type_key === REPORT_KEY ? -1 : b.type_key === REPORT_KEY ? 1 : 0) || String(a.label).localeCompare(String(b.label)); }) : [], type = kinds[0];
      host.textContent = '';
      if (!d.ok) { host.appendChild(h('p', { class: 'msg bad', text: d.message })); return; }
      if (!type || !c.save.banner('check_log').canSave) { host.appendChild(h('p', { class: 'msg', text: 'Reports are not switched on yet.' })); return; }
      function select(label, blank, pairs, value) {
        var s = h('select', { class: 'inp', 'aria-label': label }, [h('option', { value: '', text: blank })].concat(pairs.map(function (p) { return h('option', { value: p[0], text: p[1] }); })));
        s.value = value || '';
        return s;
      }
      var rw = String(c.save && c.save.w ? c.save.w('n', 'dog') : 'dog').toLowerCase(), RW = rw.charAt(0).toUpperCase() + rw.slice(1), dog = select(RW, RW + ' (optional)', d.subjects.filter(function (x) { return x.id === was.subject_id || d.dogs.some(function (y) { return y.id === x.id; }); }).map(function (x) { return [x.id, x.label]; }), was.subject_id);
      var room = select('Room', 'Room (optional)', d.areas.map(function (x) { return [x.id, x.label]; }), was.area_id);
      var kind = kinds.length > 1 ? select('Kind', 'Kind', kinds.map(function (t) { return [t.id, t.label]; }), type.id) : null;
      if (kind) kind.firstChild.disabled = true;
      function picked() { return kind ? kinds.filter(function (t) { return t.id === kind.value; })[0] || type : type; }
      var note = h('textarea', { class: 'inp', rows: '4', 'aria-label': type.note_label || 'What happened?', placeholder: type.note_label || 'What happened?' });
      if (kind) kind.addEventListener('change', function () { var t = picked(); note.placeholder = t.note_label || 'What happened?'; note.setAttribute('aria-label', note.placeholder); heading.textContent = t.label || 'Problem'; rid = null; });
      var msg = h('p', { class: 'msg', role: 'status' }), rid = null, photoHost = h('div', { 'data-report-photo': '1' });
      note.addEventListener('input', function () { rid = null; photoHost.textContent = ''; });
      /* after a report is saved, offer a photo or PDF of what happened; optional, the report stands */
      function reportPhoto(r, t) {
        var P = window.BLDEvidencePhoto, ids = r.ids && r.ids.length ? r.ids : [r.id];
        photoHost.textContent = '';
        if (!P || r.status === 'queued' || !ids[0]) return;
        P.offer(photoHost, { send: P.staffSender(c.save), fromTable: 'check_log', fromIds: ids, day: c.today(),
          name: 'report.jpg', source: 'Report: ' + (t.label || 'problem'), title: 'Add photo', hint: 'A photo of what happened, or skip.' });
      }
      var btn = h('button', { class: 'btn', type: 'button', text: 'Send', onclick: function () {
        var text = note.value.trim();
        if (!text) { msg.className = 'msg bad'; msg.textContent = 'Say what happened.'; return; }
        var f = { check_type_id: picked().id, outcome: 'recorded', note: text, how_recorded: 'tapped' };
        if (dog.value) f.subject_id = dog.value;
        if (room.value) f.area_id = room.value;
        rid = rid || c.save.newRequestId(); btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving... (can take up to a minute)';
        var sentAs = picked();
        c.save.submit('check_log', f, { requestId: rid, onTurn: function (n) { msg.textContent = BLDDone.turn(n); } }).then(function (r) {
          btn.disabled = false;
          if (r.ok) { rid = null; note.value = ''; msg.className = 'msg good'; msg.textContent = r.status === 'queued' ? r.message : '✓ Sent'; reportPhoto(r, sentAs); return; }
          if (r.code === 'DUPLICATE') { rid = null; note.value = ''; msg.className = 'msg good'; msg.textContent = '\u2713 Sent'; return; }   // a repeat: the first save is in the records
          msg.className = 'msg bad'; msg.textContent = r.message;
          if (r.code !== 'NETWORK') rid = null;
        });
      } });
      var heading = h('h2', { text: type.label || 'Problem' });
      [heading, kind, dog, room, note, btn, msg, photoHost].forEach(function (n) { if (n) host.appendChild(n); });
    });
  }

  StaffPage.register({ id: 'jobs', title: 'Jobs', icon: ctx0.icons.dogs, order: 5, open: open });
  StaffPage.register({ id: 'report', title: 'Problem', hidden: true, open: openReport });
}());
