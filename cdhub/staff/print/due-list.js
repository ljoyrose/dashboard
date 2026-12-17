/*!
 * BLDDueList - the printed due list (owner 2 Dec 2026, mockup "Printed due list"; Steward's print).
 * Loaded on demand (cdhub LAZY.duelist) when the due list is printed, not on first open (8 Dec 2026: the cdhub first load
 * may not grow). It counts jobs with the same helpers as the Jobs card: BLDJobsView._dl.
 *   BLDDueList.dueList(v, { span: 'today'|'week', words })  BLDDueList.dueListHtml(head, list)  BLDDueList.DUE_LIST_CSS
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../../cdhub-write/records/due.js'), require('../../jobs-view.js')._dl);
  else root.BLDDueList = factory(root.BLDDue, root.BLDJobsView && root.BLDJobsView._dl);
}(typeof self !== 'undefined' ? self : this, function (Due, J) {
  'use strict';
  var dogsNow = J.dogsNow, dogOne = J.dogOne, jobFor = J.jobFor, areaTarget = J.areaTarget, dogGroups = J.dogGroups, dogSince = J.dogSince;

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
    var span = opts && opts.span === 'week' ? 'week' : 'today', today = v.today, words = dlWords(opts && opts.words);
    var to = span === 'week' ? dlAdd(today, 6) : today, comingTo = dlAdd(to, 7);
    var rooms = {};
    (v.areas || []).forEach(function (a) { rooms[a.id] = a.code || a.name || a.label || ''; });
    var groups = [], coming = [], nLate = 0, nDue = 0;
    Due.jobsInForce(v.types, today).forEach(function (t) {
      if (!(Due.everyDays(t.every_days) > 1)) return;   // daily and as-needed jobs are not on this sheet (#1067)
      var col = dlColumn(t), due = [], soon = [];
      targetsOf(v, t, words).forEach(function (x) {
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
    return { span: span, from: today, to: to, coming_to: comingTo, groups: groups, coming: coming, late: nLate, due: nDue, words: words };
  }
  /** Every dog, room or litter a job is counted for, with its job state (the same targets the Jobs card counts). */
  function targetsOf(v, t, words) {
    var dogs = dogsNow(v), areas = v.areas || [], litters = v.litters || [];
    function dog(d) {
      var target = Due.perDogSite(t) ? { dogs: [dogOne(v, d)] } : { subject_id: d.id, everyDog: true, dogArea: d.area_id || d.areaId || '', groups: dogGroups(v, d), dob: d.dob || '', since: dogSince(v, d) };
      return { kind: 'dog', id: d.id, area_id: d.area_id || d.areaId || '', label: d.name || d.label || words.animal[0], job: jobFor(v, target, t.type_key) };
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
    if (t.target === 'litter') return litters.map(function (l) { return { kind: 'litter', id: l.id, area_id: l.area_id || '', label: l.name || l.label || words.group[0], job: jobFor(v, { litter_id: l.id, born: l.dob || l.born_on || l.born || '' }, t.type_key) }; });
    if (t.target === 'none') return [{ kind: 'site', id: '', label: 'Whole site', job: jobFor(v, {}, t.type_key) }];
    return [];
  }
  /* Unit words (header, "n dogs") come from the hub's species words (spW/spMany/spG), passed in as words:
     { animal: [One, one, many], group: [One, one, many] }. Without them: plain words. */
  function dlWords(w) {
    w = w || {};
    return { animal: w.animal || ['Animal', 'animal', 'animals'], group: w.group || ['Birth group', 'birth group', 'birth groups'] };
  }
  function dlUnit(words, unit) {
    var a = words.animal;
    if (unit === 'room') return ['Room', 'room', 'rooms'];
    if (unit === 'site') return ['Site', 'site', 'site'];
    if (unit === 'litter') return words.group;
    if (unit === 'dog or room') return [a[0] + ' or room', a[1] + ' or room', a[2] + ' or rooms'];
    return unit === 'dog' ? a : ['Site', 'site', 'site'];
  }
  function dlGroupHtml(e, g, inSoon, words) {
    var u = dlUnit(words, g.unit), n = g.rows.length;
    return '<section class="dl-job" data-dl-job="' + e(g.key) + '"><div class="dl-jh"><b>' + e(g.label) + '</b><span>every ' + g.every_days + ' days · ' + n + ' ' + (n === 1 ? u[1] : u[2]) + '</span></div>'
      + '<table><thead><tr><th class="dl-box">Done</th><th>' + u[0] + '</th><th class="dl-state">Due</th>' + (g.column ? '<th class="dl-x">' + e(g.column.label) + '</th>' : '') + '<th class="dl-who">Name</th></tr></thead><tbody>'
      + g.rows.map(function (r) {
        return '<tr data-dl-row="' + e(r.kind + ':' + r.id) + '"><td class="dl-box"><span class="dl-tick"></span></td><td class="one">' + e(r.name) + (r.room ? ' · ' + e(r.room) : '') + '</td>'
          + '<td class="dl-state' + (r.late && !inSoon ? ' dl-late' : '') + '">' + e(r.state) + '</td>' + (g.column ? '<td class="dl-x"></td>' : '') + '<td class="dl-who"></td></tr>';
      }).join('') + '</tbody></table></section>';
  }
  /**
   * The sheet. head: { kennel, printed ('Wed 2 Dec 2026, 09:15'), esc }. Pages are counted by the browser in the page's bottom margin
   * (17 Dec 2026: a counter on the fixed footer printed "Page 0 of 0"), so each page reads "Page 1 of 2" on paper.
   */
  function dueListHtml(head, list) {
    var e = head.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var title = list.span === 'week' ? 'Due list · week of ' + dlDay(list.from) + ' – ' + dlDay(list.to, true) : 'Due list · ' + dlDay(list.from, true);
    /* PRINT RULE 1 (#1368): the title is the heading row of one table round the sheet, so it repeats at the top of each page. */
    var h = '<table class="dl-sheet"><thead><tr><td><header class="dl-top"><div><h2>' + e(title) + '</h2></div>'
      + '<div class="dl-meta">' + (head.kennel ? 'Kennel: ' + e(head.kennel) + '<br>' : '') + (list.late + list.due) + ' due · ' + list.late + ' late</div></header></td></tr></thead><tbody><tr><td>';
    var words = list.words || dlWords();
    h += list.groups.map(function (g) { return dlGroupHtml(e, g, false, words); }).join('');   // nothing due: no line (the page does not print an empty sheet)
    if (list.coming.length) {   // an empty section is left out, no "nothing" line (the owner's print rules, 2 Dec 2026)
      h += '<h3 class="dl-soon" data-dl-coming>Coming up (next 7 days, to ' + e(dlDay(list.coming_to)) + ')</h3>'
        + list.coming.map(function (g) { return dlGroupHtml(e, g, true, words); }).join('');
    }
    h += '</td></tr></tbody></table><footer class="dl-foot"><span>Printed ' + e(head.printed || '') + '</span></footer>';   // records only: no legend, no app attribution (owner print rules, 8 Dec 2026)
    return h;
  }
  /* Print look: A4 portrait, one sheet per page where it fits; the page count is in the page's bottom margin. */
  var DUE_LIST_CSS = '#dlReport{display:none;font:9.5pt/1.3 system-ui,sans-serif;color:var(--ink)}'
    + '#dlReport .dl-top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid var(--ink);padding-bottom:3mm;margin-bottom:4mm}'
    + '#dlReport h2{font-size:15pt;margin:0}#dlReport .dl-meta{text-align:right;font-size:9pt}'
    + '#dlReport .dl-job{break-inside:avoid;margin-bottom:4mm}#dlReport .dl-jh{display:flex;justify-content:space-between;background:var(--card);padding:1.5mm 2mm;border:1px solid var(--line);border-bottom:0}'
    + '#dlReport table{width:100%;border-collapse:collapse;table-layout:fixed}#dlReport th,#dlReport td{border:1px solid var(--line);padding:1.4mm 2mm;text-align:left}'
    + '#dlReport th{font-size:8pt;font-weight:600}#dlReport .dl-sheet,#dlReport .dl-sheet>*>tr>td{border:0;padding:0}#dlReport .dl-box{width:11mm;text-align:center}#dlReport .dl-tick{display:inline-block;width:4.5mm;height:4.5mm;border:1.2px solid var(--ink)}'
    + '#dlReport .dl-state{width:30mm}#dlReport .dl-x{width:28mm}#dlReport .dl-who{width:30mm}#dlReport .dl-late{font-weight:600}#dlReport .one{white-space:nowrap}'
    + '#dlReport .dl-soon{font-size:11pt;margin:5mm 0 2mm}#dlReport .dl-foot{display:flex;justify-content:space-between;font-size:8pt;border-top:1px solid var(--line);padding-top:2mm;margin-top:4mm}'
    + '@media print{@page{size:A4 portrait;margin:12mm 12mm 14mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt system-ui,sans-serif}}body.dl-printing{margin:0!important;padding:0!important;zoom:1!important}body.dl-printing>*:not(#dlReport){display:none!important}body.dl-printing #dlReport{display:block}'
    + '#dlReport .dl-foot{position:fixed;bottom:0;left:0;right:0;background:var(--paper)}}';

  /* Compliance > Jobs: Today / This week and Print due list (owner 2 Dec 2026). The hub loads this file with Compliance
     (LAZY.dl) and the Jobs card draws the row from here, so none of it is on the first load. */
  function buttonHtml() {
    return '<div class="frow" data-dl-row><label for="dlSpan">Due list</label> <select id="dlSpan"><option value="today">Today</option><option value="week">This week</option></select> '
      + '<button type="button" class="btn" id="dlPrint">Print due list</button> <span class="mut" id="dlMsg" aria-live="polite"></span></div>';
  }
  /* Printing is inside the page, like the checks register; nothing is written. It reads the hub's own helpers (compJobsV,
     kennelNow, esc, dmy, todayISO, hhmmNow) and the species words (spW, spG, spGs, dogWord, capFirst). */
  function printFromPage(g, doc) {
    var s = doc.getElementById('dlSpan'), msg = doc.getElementById('dlMsg');
    if (!doc.getElementById('dlCss')) { var st = doc.createElement('style'); st.id = 'dlCss'; st.textContent = DUE_LIST_CSS; doc.head.appendChild(st); }
    var box = doc.getElementById('dlReport'); if (!box) { box = doc.createElement('section'); box.id = 'dlReport'; doc.body.appendChild(box); }
    var words = { animal: [g.capFirst(g.spW('common_name', 'animal')), g.dogWord(1), g.dogWord(2)], group: [g.capFirst(g.spG()), g.spG(), g.spGs()] };
    var list = dueList(g.compJobsV(), { span: s && s.value === 'week' ? 'week' : 'today', words: words });
    if (!list.groups.length && !list.coming.length) { if (msg) msg.textContent = 'Nothing due or late ' + (list.span === 'week' ? 'this week' : 'today') + '. Nothing printed.'; return; }   /* never an empty sheet (owner print rules) */
    var wd = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' }).format(new Date());
    box.innerHTML = dueListHtml({ kennel: g.kennelNow(), printed: wd + ' ' + g.dmy(g.todayISO()) + ', ' + g.hhmmNow(), esc: g.esc }, list);
    if (g.BLDPrintFit) g.BLDPrintFit.fit(box, 186);   /* a name stays on one line, smaller if need be, never cut (A4 portrait less 12 mm a side) */
    doc.body.classList.add('dl-printing'); if (msg) msg.textContent = 'Printing ' + (list.late + list.due) + ' due (' + list.late + ' late). Choose \u201cSave as PDF\u201d to keep a copy.';
    g.print();
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    document.addEventListener('click', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('#dlPrint')) printFromPage(window, document); });
    window.addEventListener('afterprint', function () { document.body.classList.remove('dl-printing'); });
  }

  return { dueList: dueList, dueListHtml: dueListHtml, DUE_LIST_CSS: DUE_LIST_CSS, words: dlWords, buttonHtml: buttonHtml };
}));
