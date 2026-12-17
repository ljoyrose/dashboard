/*!
 * BLDChecksRegister - the month's checks register for an inspector: print and CSV (OVERSEER 13 for the owner, 21 Nov 2026,
 * priority 2 "legally compliant exports"; stacked on #739's daily records). Read only: it never writes a row.
 * One line per check record (BLD-check_log). Every column an inspector asks for is always printed; a detail the record
 * does not hold shows "not recorded", never a guess.
 *  - Action taken: for a concern, not done or part done, the note written at the time plus every note added later
 *    (a check_log row whose note_for_id points at it), each labelled with when and by whom.
 *  - Corrections: a record that corrects another (corrects_id) is its own line marked "Corrects ...", and the original
 *    stays, marked "Corrected by ...". Nothing is silently replaced.
 *  - A time the owner's default filled in (time_given = false) prints as "time not recorded"; a part of the day
 *    (time_given = part:<code>) prints the part, never the usual time it was saved at as if exact.
 *  - A whole-site row (covered_ids) prints a line per dog, each with its own id; a dog marked with a concern on it needs
 *    action like any concern. A record entered later (paper, several days) says the day it was entered.
 *  - Days a daily check was owed and has no record (worked out by the year pack's grids) print in their own section after
 *    the records, "Not done: no record", one line per check and dog or room with the days as runs (1–4, 9 Feb). The page
 *    can turn this off (OVERSEER 13 default, 2 Dec 2026, until the owner answers).
 * Times are UK time (Europe/London). No staff code or licence number is in this file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'));
  else root.BLDChecksRegister = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  var Show = (typeof module === 'object' && module.exports) ? require('./staff/lib/show-note.js') : ((typeof self !== 'undefined' && self.BLDShowNote) || { human: function (s) { return String(s || ''); } });
  var Plain = (typeof module === 'object' && module.exports) ? require('./staff/lib/plain.js') : ((typeof BLDPlain !== 'undefined') ? BLDPlain : { plain: function (s) { return String(s == null ? '' : s); } });

  var NR = 'not recorded', NO_TIME = 'time not recorded';
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var RESULT = { ok: 'done', done: 'done', concern: 'concern', not_done: 'not done', recorded: 'recorded', note: 'note', part_done: 'part done' };
  var NEEDS_ACTION = { concern: 1, not_done: 1, part_done: 1 };
  var HOW = { scanned: 'opened from tag', tapped: 'tapped', typed: 'typed', site_tap: 'whole-site tap', paper: 'entered later from paper', bulk: 'entered later (several days)', import: 'imported' };

  var COLUMNS = [
    ['date', 'Date'], ['time', 'Time'], ['check', 'Check'], ['subject', 'Dog / area'], ['result', 'Result'],
    ['detail', 'Detail'], ['note', 'Note'], ['action', 'Action taken'], ['by', 'Done by'], ['how', 'How recorded'],
    ['correction', 'Correction']
  ];

  function str(v) { return String(v == null ? '' : v).trim(); }

  /* No internal codes on paper (the owner, 23 Nov 2026). A record id looks like clg-20261118-042020-vf20 or sub-7k2q9x: 2 to 5
     letters, a hyphen, then letters and digits with at least one digit. "from <id>" is dropped whole; a bare id too. */
  var ID_SRC = '\\b[a-z]{2,5}-(?=[a-z0-9-]*\\d)[a-z0-9]+(?:-[a-z0-9]+)*\\b';
  function ids(s) { return String(s == null ? '' : s).match(new RegExp(ID_SRC, 'gi')) || []; }
  function clean(s) {
    return String(s == null ? '' : s)
      .replace(new RegExp('\\(?\\s*\\bfrom\\s+' + ID_SRC + '\\s*\\)?', 'gi'), ' ')
      .replace(new RegExp(ID_SRC, 'gi'), ' ')
      .replace(/\s+([.,;:])/g, '$1').replace(/([.,;:·|])(\s*[.,;:·|])+/g, '$1')
      .replace(/\s{2,}/g, ' ').replace(/^[\s.,;:·|]+|[\s,;:·|]+$/g, '').trim();
  }
  /* Who did it: a name. A visitor's record says visit:<link id>; that prints as "Visitor (shared link)". */
  function who(s) { s = str(s); return /^visit:/i.test(s) ? 'Visitor (shared link)' : Plain.plain(clean(s)); }


  /* UK date and time of an ISO instant: {date:'YYYY-MM-DD', time:'HH:MM'|''}. A bare date has no time. */
  var FMT = null;
  function london(at) {
    var s = str(at);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s, time: '' };
    var d = new Date(s);
    if (!s || isNaN(d.getTime())) return { date: '', time: '' };
    if (!FMT) FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var p = {}; FMT.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }
  function whenOf(r) { return london(r.happened_at || r.taken_at); }
  function ymd(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1] : ''; }
  function monthWords(ym) { var m = /^(\d{4})-(\d{2})$/.exec(ym || ''); return m ? MON[Number(m[2]) - 1] + ' ' + m[1] : ''; }
  function partOf(r) { var m = /^part:(.+)$/i.exec(str(r.time_given)); return m ? str(m[1]) : ''; }
  function exact(r) { var tg = str(r.time_given).toLowerCase(); return tg !== 'false' && !partOf(r); }
  function stamp(r) { var w = whenOf(r), t = exact(r) ? w.time : ''; return ymd(w.date) + (t ? ' ' + t : ''); }
  /* A part-of-day code as words: the owner's label when the page gives one, else the code (morning, late_eve -> late eve). */
  function partWords(code, label) { var s = typeof label === 'function' ? str(label(code)) : ''; return s || code.replace(/[_-]+/g, ' '); }

  function isNoteFor(r) { return str(r.outcome) === 'note' && !!str(r.note_for_id); }

  /** The months with a record, newest first ('YYYY-MM'). Notes added to another record are not counted. */
  function months(logs) {
    var seen = {};
    (logs || []).forEach(function (r) { if (isNoteFor(r)) return; var d = whenOf(r).date; if (d) seen[d.slice(0, 7)] = 1; });
    return Object.keys(seen).sort().reverse();
  }

  /**
   * The register lines for one month, oldest first.
   * opts: { month:'YYYY-MM', types:[check_type rows], typeId: '' (all) | id, subject: function(row) -> name | '' }
   */
  function build(logs, opts) {
    opts = opts || {};
    var ym = str(opts.month), only = str(opts.typeId), name = typeof opts.subject === 'function' ? opts.subject : function () { return ''; };
    var types = {}; (opts.types || []).forEach(function (t) { types[str(t.id)] = t; });
    var allowed = null;
    if (only && Due && Due.familyIds) {
      allowed = {};
      Due.familyIds(opts.types || [], only).forEach(function (id) { allowed[id] = 1; });
      allowed[only] = 1;
    }
    var byId = {}, later = {}, fixedBy = {};
    (logs || []).forEach(function (r) {
      byId[str(r.id)] = r;
      if (isNoteFor(r)) (later[str(r.note_for_id)] = later[str(r.note_for_id)] || []).push(r);
      if (str(r.corrects_id)) (fixedBy[str(r.corrects_id)] = fixedBy[str(r.corrects_id)] || []).push(r);
    });
    var dogName = typeof opts.dogName === 'function' ? opts.dogName : function () { return ''; };
    var ENTERED_LATER = { paper: 1, bulk: 1 };
    var flat = [];
    (logs || []).forEach(function (r) {
      var parts = (typeof BLDCheckRules !== 'undefined' && BLDCheckRules.expandLog) ? BLDCheckRules.expandLog(r, dogName) : [r];
      parts.forEach(function (p) { flat.push(p); });
    });
    var out = [];
    flat.forEach(function (r) {
      if (isNoteFor(r)) return;
      var w = whenOf(r);
      if (!w.date || w.date.slice(0, 7) !== ym) return;
      if (only && !(allowed ? allowed[str(r.check_type_id)] : str(r.check_type_id) === only)) return;
      var t = types[str(r.check_type_id)], id = str(r.id), outcome = str(r.outcome);
      var exConcern = r._exKind === 'concern';
      if (exConcern) outcome = 'concern';
      var notes = (later[id] || []).slice().sort(function (a, b) { return str(a.taken_at || a.happened_at) < str(b.taken_at || b.happened_at) ? -1 : 1; })
        .map(function (n) { var bit = Show.human(clean(n.note)); return bit ? 'Later, ' + stamp(n) + (who(n.taken_by) ? ', by ' + who(n.taken_by) : '') + ': ' + bit : ''; }).filter(Boolean);
      var own = Show.human(clean(r.note)), action = '';
      if (NEEDS_ACTION[outcome]) action = [own ? 'At the time: ' + own : ''].concat(notes).filter(Boolean).join(' | ');
      else if (notes.length) action = notes.join(' | ');
      var corr = [];
      if (str(r.corrects_id)) { var o = byId[str(r.corrects_id)]; corr.push('Corrects the record of ' + (o ? stamp(o) : 'an earlier date') + (o && str(o.outcome) ? ' (was ' + (RESULT[str(o.outcome)] || str(o.outcome)) + ')' : '')); }
      (fixedBy[id] || []).forEach(function (c) {
        var now = RESULT[str(c.outcome)] || str(c.outcome);
        corr.push('Corrected on ' + stamp(c) + (who(c.taken_by) ? ' by ' + who(c.taken_by) : '') + (now ? ' (now ' + now + ')' : ''));
      });
      var part = partOf(r), timeGiven = exact(r);
      var how = HOW[str(r.how_recorded)] || str(r.how_recorded), entered = london(r.taken_at).date;
      if (ENTERED_LATER[str(r.how_recorded)] && entered && entered !== w.date) how += ' on ' + ymd(entered);
      var lineId = r._session ? id + '#' + str(r.subject_id) : id;   // a whole-site row: one line per dog, each its own
      out.push({
        id: lineId, sort: w.date + ' ' + (w.time || '99:99') + ' ' + lineId,
        date: w.date, time: timeGiven ? w.time : '', noTime: !timeGiven && !part, part: part ? partWords(part, opts.partLabel) : '',
        check: t ? str(t.label) : '', sid: str(r.subject_id), subject: r._dogName ? clean(r._dogName) : clean(name(r)),
        result: r._exception ? r._exception : (outcome ? (RESULT[outcome] || outcome) : ''),
        detail: [clean(r.item), clean(r.amount)].filter(Boolean).join(', '),
        note: r._exception ? clean(r._exception + (own ? ': ' + own : '')) : own, action: action, needsAction: !!NEEDS_ACTION[outcome] && (!r._exception || exConcern),
        by: who(r.taken_by), how: how,
        correction: corr.join(' | ')
      });
    });
    out.sort(function (a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0; });
    return out;
  }

  /**
   * The missed days of one month as lines: one per check and dog / room / site, days as runs.
   * missed: [{date, check_type_id, label, sid, area_id, name}] (BLDYearlyPrint.missedFor). opts: {month, typeId, types}.
   */
  function missedLines(missed, opts) {
    opts = opts || {};
    var ym = str(opts.month), only = str(opts.typeId), types = {}, allowed = null, by = {}, order = [];
    (opts.types || []).forEach(function (t) { types[str(t.id)] = t; });
    if (only && Due && Due.familyIds) { allowed = {}; Due.familyIds(opts.types || [], only).forEach(function (id) { allowed[id] = 1; }); allowed[only] = 1; }
    (missed || []).forEach(function (x) {
      var d = str(x.date), tid = str(x.check_type_id);
      if (d.slice(0, 7) !== ym) return;
      if (only && !(allowed ? allowed[tid] : tid === only)) return;
      var t = types[tid], check = t ? str(t.label) : clean(x.label), subject = clean(x.name) || 'Whole site', k = check + '|' + subject;
      if (!by[k]) { by[k] = { check: check, subject: subject, sid: str(x.sid), days: [] }; order.push(k); }
      if (by[k].days.indexOf(d) < 0) by[k].days.push(d);
    });
    return order.map(function (k) {
      var l = by[k], ds = l.days.sort(), runs = [], a = null, b = null;
      ds.forEach(function (d) { var n = Number(d.slice(8)); if (a !== null && n === b + 1) b = n; else { if (a !== null) runs.push(a === b ? String(a) : a + '\u2013' + b); a = b = n; } });
      if (a !== null) runs.push(a === b ? String(a) : a + '\u2013' + b);
      l.when = runs.join(', ') + ' ' + MON[Number(ym.slice(5)) - 1].slice(0, 3);
      l.count = ds.length;
      return l;
    }).sort(function (x, y) { return x.check < y.check ? -1 : x.check > y.check ? 1 : x.subject < y.subject ? -1 : x.subject > y.subject ? 1 : 0; });
  }
  var MISSED_HEAD = 'Not done: no record';

  /** A line's value for a column. Blank only where nothing is owed (no detail asked, no note, no action needed). */
  /* paper (the print and the CSV) shows only what is recorded: a gap is a blank cell, never placeholder wording (Steward, 9 Dec 2026).
     The screen list keeps the wording, so the owner sees each gap to fix. */
  function cell(l, key, iso, paper) {
    var v = screenCell(l, key, iso);
    return paper && (v === NR || v === NO_TIME) ? '' : v;
  }
  function screenCell(l, key, iso) {
    if (key === 'date') return l.date ? (iso ? l.date : ymd(l.date)) : NR;
    if (key === 'time') return l.part ? l.part + ' (part of day)' : l.noTime ? NO_TIME : (l.time || NR);
    if (key === 'detail' || key === 'note' || key === 'correction') return Plain.plain(l[key] || '');
    if (key === 'action') return Plain.plain(l.action || (l.needsAction ? NR : ''));
    var v = l[key] || NR;
    return v === NR ? v : Plain.plain(v);
  }

  /** How many lines miss each column that is owed: {key: n}, in column order. */
  function gaps(lines) {
    var g = {};
    lines.forEach(function (l) { COLUMNS.forEach(function (c) { var v = cell(l, c[0]); if (v === NR || v === NO_TIME) g[c[0]] = (g[c[0]] || 0) + 1; }); });
    return g;
  }
  function heading(k) { for (var i = 0; i < COLUMNS.length; i++) if (COLUMNS[i][0] === k) return COLUMNS[i][1]; return k; }

  function csvCell(v) {
    v = Plain.plain(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  /** CSV (UTF-8 with a BOM): header lines, a blank line, then the table. Dates YYYY-MM-DD. */
  function toCsv(head, lines, missed) {
    var out = [
      ['Checks register', str(head.kennel)],
      ['Month', monthWords(head.month)],
      ['Checks', str(head.which) || 'All checks'],
      ['Printed', str(head.printed)],
      [],
      COLUMNS.map(function (c) { return c[1]; })
    ];
    lines.forEach(function (l) { out.push(COLUMNS.map(function (c) { return cell(l, c[0], true, true); })); });
    if (missed && missed.length) {
      out.push([], [MISSED_HEAD], ['Check', 'Dog / area', 'Days', 'How many']);
      missed.forEach(function (m) { out.push([m.check, m.subject, m.when, String(m.count)]); });
    }
    return '﻿' + out.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  function esc(s) { return String(Plain.plain(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* Print styles, scoped to the report, for printing inside the page (as Temperatures does): everything else is hidden. */
  var CSS = '#ckrReport{display:none;color:#111111;font:10px/1.3 system-ui,sans-serif}'
    + '@media print{@page{size:A4 landscape;margin:10mm}body.ckr-printing>*:not(#ckrReport){display:none!important}'
    + 'body.ckr-printing{background:#FFFFFF!important;margin:0!important;padding:0!important;zoom:1!important}body.ckr-printing #ckrReport{display:block}}'   // the page area is then exactly 277 mm, as BLDPrintFit measures
    + '#ckrReport h1{font-size:15px;margin:0 0 4px}#ckrReport .meta{margin:0 0 8px}#ckrReport .meta span{margin-right:14px}'
    + '#ckrReport table{border-collapse:collapse;width:100%}#ckrReport th,#ckrReport td{border:1px solid #595959;padding:2px 4px;text-align:left;vertical-align:top}'
    + '#ckrReport th{background:#ECEAE6}#ckrReport thead{display:table-header-group}#ckrReport tr{break-inside:avoid}#ckrReport .nr{font-style:italic}#ckrReport tr.cap th{background:none;border:0;padding:0;font-weight:normal}'
    + '#ckrReport .one{white-space:nowrap}#ckrReport .txt{min-width:40mm}';   /* a note keeps room to read as lines, not a word each */   /* the look is outside @media print so BLDPrintFit can measure it before printing */

  /* NAMES STAY ON ONE LINE (the owner's print rules, #1368), and so do the date and time; notes may wrap. Never cut to "…":
     Print runs BLDPrintFit.fit (print-fit.js), which shrinks the table when long names make it wider than the page. */
  var ONE_LINE = { date: 1, time: 1, subject: 1, by: 1 };

  /** The report's inner HTML (put inside #ckrReport). */
  /* PRINT RULE 2 (the owner, 17 Dec 2026): a line with only a date has no mark, so the print and its count leave it off;
     the CSV keeps it. Later it should show as a Gap to Fill or mark Not needed (the owner's blanks rule). */
  function dateOnly(l) { return !['check', 'subject', 'result', 'detail', 'note', 'action', 'by', 'correction'].some(function (k) { return str(l[k]); }); }
  function forPrint(lines) { return (lines || []).filter(function (l) { return !dateOnly(l); }); }
  function reportHtml(head, lines, missed) {
    lines = forPrint(lines);
    if (!lines.length && !(missed && missed.length)) return '';
    var cols = COLUMNS.filter(function (c) { return c[0] !== 'note'; });
    var title = 'Checks register · ' + esc(monthWords(head.month)),
      meta = (str(head.kennel) ? '<span><b>Kennel:</b> ' + esc(str(head.kennel)) + '</span>' : '') + '<span><b>Checks:</b> ' + esc(str(head.which) || 'All checks') + '</span>'
        + '<span><b>Printed:</b> ' + esc(head.printed) + '</span><span><b>Entries:</b> ' + lines.length + '</span>';
    /* PRINT RULE 1 (#1368): with entries, the title and details are the table's first heading row, repeated on every page. */
    return (lines.length ? '' : '<h1>' + title + '</h1><p class="meta">' + meta + '</p>')
      + (lines.length
        ? '<table><thead><tr class="cap"><th colspan="' + cols.length + '"><h1>' + title + '</h1><p class="meta">' + meta + '</p></th></tr><tr>' + cols.map(function (c) { return '<th scope="col">' + esc(c[1]) + '</th>'; }).join('') + '</tr></thead><tbody>'
          + lines.map(function (l) {
            return '<tr>' + cols.map(function (c) { var v = cell(l, c[0], false, true); return '<td' + (ONE_LINE[c[0]] ? ' class="one"' : c[0] === 'action' ? ' class="txt"' : '') + '>' + esc(v) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table>'
        : '')
      + (missed && missed.length ? '<h2 data-ckr-missed>' + MISSED_HEAD + '</h2><table><thead><tr><th scope="col">Check</th><th scope="col">Dog / area</th><th scope="col">Days</th><th scope="col">How many</th></tr></thead><tbody>'
        + missed.map(function (m) { return '<tr><td>' + esc(m.check) + '</td><td>' + esc(m.subject) + '</td><td>' + esc(m.when) + '</td><td>' + m.count + '</td></tr>'; }).join('') + '</tbody></table>' : '');   // records only: no gaps commentary and no sign-off line (owner print rules, 8 Dec 2026)
  }

  function fileName(ym) { return 'checks-register-' + (str(ym) || 'month') + '.csv'; }

  return { NR: NR, NO_TIME: NO_TIME, COLUMNS: COLUMNS, CSS: CSS, clean: clean, months: months, build: build, missedLines: missedLines, cell: cell, paperCell: function (l, k) { return cell(l, k, false, true); }, gaps: gaps,
    toCsv: toCsv, reportHtml: reportHtml, forPrint: forPrint, fileName: fileName, monthWords: monthWords };
}));
