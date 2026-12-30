/*!
 * BLDMedsRegister - the month's medicines register for an inspector: print and CSV (OVERSEER 13 for the owner, 21 Nov 2026,
 * priority 2 "legally compliant exports"). Read only: it never writes a row.
 * One line per medicine given. Every column an inspector asks for is always printed; a detail the record does not hold
 * says "not recorded" only for a legally required detail: the date, the dog, the medicine and the dose.
 * A blank name in Given by shows the default name passed in (opts.named / head.named), read by the page from the owner's
 * rule row register.given_by_default. No name is written in this file. With no default set, a blank name stays blank.
 * Time, batch, expiry, route, reason and the vet instruction are left blank when the record does not hold them.
 * A how-recorded mark (paper, import, several days) stays on the row for other code. It is not turned into a sentence on the print or the CSV.
 * Where the row was recorded (dog card or staff job) stays on the line for other code. It is not a column.
 * A column is read only by its own name (listed in FROM below); nothing is worked out from another column.
 * No licence number or staff code is in this file: the header names the kennel from the tenant row at run time.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedsRegister = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var Plain = (typeof module === 'object' && module.exports) ? require('./staff/lib/plain.js') : ((typeof BLDPlain !== 'undefined') ? BLDPlain : { plain: function (s) { return String(s == null ? '' : s); } });
  var MedRows = (typeof module === 'object' && module.exports) ? require('./meds-rows.js') : ((typeof self !== 'undefined' && self.BLDMedRows) || {});
  var Show = (typeof module === 'object' && module.exports) ? require('./staff/lib/show-note.js') : ((typeof self !== 'undefined' && self.BLDShowNote) || { human: function (s) { return String(s || ''); } });

  var NR = 'not recorded';
  /* Only these say "not recorded" when empty. The rest stay blank. A blank Given by shows opts.named instead. */
  var REQUIRED = { date: 1, dog: 1, product: 1, dose: 1 };
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* The register's columns, in print order: [key, heading]. */
  var COLUMNS = [
    ['date', 'Date'], ['time', 'Time'], ['dog', 'Dog'], ['chip', 'Microchip'], ['product', 'Medicine'],
    ['batch', 'Batch'], ['expiry', 'Expiry'], ['dose', 'Dose'], ['route', 'Route'], ['reason', 'Reason'],
    ['vet', 'Vet instruction'], ['given_by', 'Given by'], ['note', 'Note']
  ];
  var SOURCE = { dispense: 'dog card', job: 'staff job' };
  /* how_recorded stays on the row. It is not printed as a sentence (records only, 9 Dec 2026). A late save is never
     marked late: taken_at can be when the save arrived, hours after the dose (owner ruling 27 Nov). */
  var RESULT = { ok: 'done', done: 'done', concern: 'concern', not_done: 'not done', recorded: 'recorded', part_done: 'part done' };

  /* Where each detail is read from: the record's own column names, first one with a value wins. */
  var FROM = {
    batch: ['batch', 'batch_number', 'lot_batch'],
    expiry: ['expires_on', 'expiry', 'batch_use_by'],   // batch_use_by: the dog card's use-by (2 Dec 2026)
    dose: ['dose_volume', 'amount'],
    route: ['route'],
    reason: ['reason'],
    vet: ['vet_instruction', 'instructions'],
    given_by: ['given_by', 'taken_by'],
    note: ['note']
  };

  function str(v) { return String(v == null ? '' : v).trim(); }
  var doseOf = MedRows.doseOf || function (r) { return /^(not_done|not_given|void|note)$|needed$/.test(str(r && r.outcome).toLowerCase()) ? 'not' : 'given'; };
  var doseWord = MedRows.doseWord || function () { return ''; };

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

  function pick(r, cols) { for (var i = 0; i < cols.length; i++) { var v = str(r[cols[i]]); if (v) return v; } return ''; }

  /* A product written as "NOT STATED", "unknown" or flagged for a ruling is not a named medicine. */
  function unnamed(product, ruling) {
    var p = str(product);
    return !p || /not stated|unnamed|unknown/i.test(p) || !!str(ruling);
  }

  /* given_at (date and time) or given_on (date, sometimes with a time). Returns {date:'YYYY-MM-DD', time:'HH:MM'|''}. */
  /* An instant with Z or an offset is shown in UK time (Europe/London); a plain date or local time is kept as written. */
  var FMT = null;
  function when(r) {
    var s = str(r.given_at) || str(r.given_on);
    var m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
    if (!m) return { date: '', time: '' };
    if (m[2] && /(Z|[+-]\d{2}:?\d{2})$/.test(s) && !isNaN(new Date(s).getTime())) {
      if (!FMT) FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      var p = {}; FMT.formatToParts(new Date(s)).forEach(function (x) { p[x.type] = x.value; });
      return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
    }
    return { date: m[1], time: m[2] ? m[2] + ':' + m[3] : '' };
  }

  /**
   * The staff "Medicine given" job (check_type with type_key "medicine") saves to BLD-check_log, not BLD-dispense.
   * Its records join the register here, in the dispense shape: item = the medicine, amount = the dose, taken_by = who.
   * A note added later (note_for_id) joins its record's note; a job not done or part done says so; a correction says
   * which record it corrects, and the original stays. Nothing is filled in that the record does not hold.
   */
  function fromChecks(logs, types, today) {
    var med = {}, unit = {};
    (types || []).forEach(function (t) {
      if (!MedRows.isMedCheck || !MedRows.isMedCheck(t)) return;
      med[str(t.id)] = 1; unit[str(t.id)] = str(t.amount_unit);
    });
    var mine = (logs || []).filter(function (r) { return med[str(r.check_type_id)]; }), byId = {}, later = {};
    mine.forEach(function (r) { byId[str(r.id)] = r; if (str(r.outcome) === 'note' && str(r.note_for_id)) (later[str(r.note_for_id)] = later[str(r.note_for_id)] || []).push(r); });
    return mine.filter(function (r) {
      if (str(r.outcome) === 'note' && str(r.note_for_id)) return false;
      if (/needed$/.test(str(r.outcome))) return false;   // not needed (and its Undo) is no dose given (1.5.89)
      if (MedRows.procedureDrug && MedRows.procedureDrug(r.item, r.note)) return false;
      if (MedRows.doseEnded && MedRows.doseEnded(r, today)) return false;
      return true;
    }).map(function (r) {
      var out = str(r.outcome), amt = str(r.amount), u = unit[str(r.check_type_id)], o = byId[str(r.corrects_id)];
      var notes = [];
      if (out && out !== 'ok' && out !== 'done') notes.push('Job marked ' + (RESULT[out] || out) + '.');
      var own = Show.human(clean(r.note), { table: 'check_log', col: 'note', how: r.how_recorded }); if (own) notes.push(own);
      (later[str(r.id)] || []).forEach(function (n) { var bit = Show.human(clean(n.note), { table: 'check_log', col: 'note', how: n.how_recorded }); if (bit) notes.push('Later, by ' + (who(n.taken_by) || NR) + ': ' + bit); });
      if (str(r.corrects_id)) notes.push('Corrects the record of ' + (o ? (when({ given_at: o.happened_at || o.taken_at }).date || 'an earlier date') : 'an earlier date') + '.');
      if (mine.some(function (c) { return str(c.corrects_id) === str(r.id); })) notes.push('Corrected by a later record.');
      return { id: str(r.id), subject_id: str(r.subject_id), given_at: str(r.happened_at) || str(r.taken_at), product: str(r.item),
        dose_volume: amt && u && amt.indexOf(u) < 0 ? amt + ' ' + u : amt, taken_by: str(r.taken_by), given_by: str(r.given_by) || str(r.taken_by), note: notes.join(' '),
        time_given: str(r.time_given), to_date: str(r.to_date), end_reason: str(r.end_reason), _from: 'job', _off: doseOf(r) === 'not', _part: doseOf(r) === 'part', _word: doseOf(r) === 'not' ? '' : doseWord(r),
        how_recorded: str(r.how_recorded) };
    });
  }

  function ymd(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1] : ''; }
  function monthWords(ym) { var m = /^(\d{4})-(\d{2})$/.exec(ym || ''); return m ? MON[Number(m[2]) - 1] + ' ' + m[1] : ''; }

  /** Lines per month ('YYYY-MM' -> n), by the same date build() files a row under: the month picker's number is the list's. */
  function counts(rows) { var n = {}; (rows || []).forEach(function (r) { if (r._replaced || r._off) return; var d = when(r).date.slice(0, 7); if (d) n[d] = (n[d] || 0) + 1; }); return n; }

  /** The months that have a record, newest first, as 'YYYY-MM'. */
  function months(rows) {
    var seen = {};
    (rows || []).forEach(function (r) { var d = when(r).date; if (d) seen[d.slice(0, 7)] = 1; });
    return Object.keys(seen).sort().reverse();
  }

  /**
   * The register lines for one month, oldest first.
   * opts: { month: 'YYYY-MM', dog: function(subject_id) -> {name, chip} | null }
   * Each line: { id, date, time, dog, chip, product, ..., missing: [keys], offList: bool }
   */
  function build(rows, opts) {
    opts = opts || {};
    var ym = str(opts.month), dogOf = typeof opts.dog === 'function' ? opts.dog : function () { return null; }, named = str(opts.named);
    var out = [];
    (rows || []).forEach(function (r) {
      var w = when(r);
      if (!w.date || w.date.slice(0, 7) !== ym) return;
      var sid = str(r.subject_id), d = sid ? dogOf(sid) : null;
      var line = {
        id: str(r.id), replaced: str(r._replaced), off: !!r._off, word: str(r._word), sort: w.date + ' ' + (w.time || '99:99'),
        date: w.date, time: str(r.time_given).toLowerCase() === 'false' ? '' : w.time, noTime: str(r.time_given).toLowerCase() === 'false',
        source: SOURCE[str(r._from)] || SOURCE.dispense,   // _from, not the sheet's own source column (where a row came from)
        dog: d && str(d.name) ? str(d.name) : '', offList: !!sid && !d,
        sid: sid,
        chip: d ? str(d.chip) : '',
        product: unnamed(r.product, r.ruling_needed) ? '' : str(r.product)
      };
      Object.keys(FROM).forEach(function (k) { line[k] = pick(r, FROM[k]); });
      if (str(r._from) !== 'job') line.note = Show.human(clean(line.note));
      line.reason = Show.human(clean(line.reason)); line.vet = Show.human(clean(line.vet)); line.given_by = who(line.given_by) || named;
      /* 2 Dec 2026 (registers audit): a course dose has only a date of its own; its planned time is its time. A dose given
         late says so with the planned time (and prints the time it was given when the note holds it). An Amend says why. */
      var pm = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(str(r.planned_at)), extra = [];
      if (pm && !line.time && !line.noTime && pm[1] === w.date) line.time = pm[2];
      if (str(r.outcome) === 'late') {
        var at = /Given at (\d{1,2}:\d{2})/i.exec(str(r.note));
        if (at) { line.time = at[1].length === 4 ? '0' + at[1] : at[1]; line.note = line.note.replace(/\s*Given at \d{1,2}:\d{2}\.?\s*/i, ' ').trim(); }
        extra.push('Given late' + (pm ? ' (planned ' + pm[2] + ')' : '') + '.');
      }
      if (str(r._amended)) extra.push('Amended: ' + clean(r._amended) + '.');
      if (str(r.prescriber)) extra.push('Prescribed by ' + clean(r.prescriber) + '.');
      if (extra.length) line.note = extra.concat(line.note ? [line.note] : []).join(' ');
      line.missing = ['date', 'dog', 'product', 'dose'].filter(function (k) { return !line[k]; });
      out.push(line);
    });
    out.sort(function (a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : (a.id < b.id ? -1 : 1); });
    return out;
  }

  /** A line's value for a column as printed: "not recorded" for a missing detail. Note may be blank.
   *  iso: the date as YYYY-MM-DD (the CSV), so a spreadsheet in any country reads it the same. */
  /* paper (the print and the CSV) shows only what is recorded: a gap is a blank cell, never placeholder wording (Steward, 9 Dec 2026).
     The screen list keeps the wording, so the owner sees each gap to fix. */
  /* "14:05" as people read it: "2:05 PM". Anything else is returned as it is. */
  function ampm(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); if (!m) return t; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + (h < 12 ? ' AM' : ' PM'); }
  function cell(line, key, iso, paper, raw) {
    var v = screenCell(line, key, iso, raw);
    return paper && (v === NR || v === 'Dog not on the current list') ? '' : v;
  }
  function screenCell(line, key, iso, raw) {
    if (key === 'date') return line.date ? (iso ? line.date : ymd(line.date)) : NR;
    if (key === 'dog') return line.dog || (line.sid ? 'Dog not on the current list' : NR);
    if (key === 'note') return Plain.plain(line.note || '');
    if (key === 'time' && line.noTime) return '';
    if (key === 'time' && line.time && !iso && !raw) return ampm(line.time);   // the CSV keeps 24-hour
    var v = line[key] || '';
    if (key === 'dose' && line.word && !iso) v = [v, line.word].filter(Boolean).join(', ');
    if (v) return Plain.plain(v);
    return REQUIRED[key] ? NR : '';
  }

  /** How many lines miss each column: {key: n}. Only columns with a gap are listed. */
  function gaps(lines) {
    var g = {};
    lines.forEach(function (l) { l.missing.forEach(function (k) { g[k] = (g[k] || 0) + 1; }); });
    return g;
  }

  function heading(key) { for (var i = 0; i < COLUMNS.length; i++) if (COLUMNS[i][0] === key) return COLUMNS[i][1]; return key; }

  /* CSV: quoted when needed; a cell starting = + - @ is prefixed with ' so a spreadsheet does not run it. */
  function csvCell(v) {
    v = Plain.plain(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  /**
   * CSV text (UTF-8 with a BOM, so Excel shows accents and \u00a3 right): four header lines (kennel, month, printed, the "not recorded" rule), a blank line, then the table.
   * head: { kennel, month: 'YYYY-MM', printed: 'D Mon YYYY HH:MM' }
   */
  function toCsv(head, lines) {
    var out = [
      ['Medicines register', str(head.kennel)],
      head.year ? ['Year', str(head.year)] : ['Month', monthWords(head.month)],
      ['Printed', str(head.printed)],
      [],
      COLUMNS.map(function (c) { return c[1]; })
    ];
    lines.forEach(function (l) { out.push(COLUMNS.map(function (c) { return cell(l, c[0], true, true); })); });
    return '﻿' + out.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  function esc(s) { return String(Plain.plain(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* One month is one A4 landscape sheet, shrunk to fit (the temperature history rule). A year is one sheet per month. */
  function sheetHtml(head, lines, ym) {
    lines = printed(lines);
    if (!lines || !lines.length) return '';
    var cols = COLUMNS.filter(function (c) { return c[0] !== 'note'; });
    var title = 'Medicines register · ' + monthWords(ym || head.month);
    var body = '<table><thead><tr>' + cols.map(function (c) { return '<th scope="col">' + esc(c[1]) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + lines.map(function (l) {
        return '<tr>' + cols.map(function (c) {
          var v = cell(l, c[0], false, true);
          return '<td>' + esc(v) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
    var kennel = str(head.kennel);
    return '<section class="meds-sheet" data-meds-month="' + esc(ym || head.month) + '">'
      + '<h1>' + esc(title) + '</h1>'
      + '<p class="meta">' + (kennel ? '<span><b>Kennel:</b> ' + esc(kennel) + '</span>' : '') + '<span><b>Printed:</b> ' + esc(head.printed) + '</span>'
      + '<span><b>Entries:</b> ' + lines.length + '</span></p>'
      + body
      + '</section>';   // records only: no gaps commentary and no sign-off line (owner print rules, 8 Dec 2026)
  }
  var SHEET_CSS = '@page{size:A4 landscape;margin:8mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:9px system-ui,sans-serif;color:#111}}'
    + 'body{font:11px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;background:#fff;margin:16px}'
    + 'h1{font-size:16px;margin:0 0 4px}.meta{margin:0 0 10px}.meta span{margin-right:16px}'
    + 'table{border-collapse:collapse;width:100%}th,td{border:1px solid #595959;padding:3px 5px;text-align:left;vertical-align:top}'
    + 'th{background:#ECEAE6}thead{display:table-header-group}tr{break-inside:avoid}.nr{font-style:italic;color:#555}'
    + '.meds-sheet{width:281mm;box-sizing:border-box}'
    + '@media print{.noprint{display:none}body{margin:0}.meds-sheet{page-break-after:always;break-after:page}.meds-sheet:last-child{page-break-after:auto;break-after:auto}}';
  var SHEET_FIT = '<script>(function(){var done=0;function split(s,max){var t=s.querySelector("table"),b=t.tBodies[0],rows=[].slice.call(b.rows),name=s.querySelector("h1").textContent,top=s.getBoundingClientRect().top,used=b.getBoundingClientRect().top-top,at=b,last=s;'
    + 'var hs=rows.map(function(r){return r.getBoundingClientRect().height;});'
    + 'for(var i=0;i<rows.length;i++){var need=hs[i]+(rows[i+1]&&rows[i+1].hasAttribute("data-note")?hs[i+1]:0);if(at.rows.length&&!rows[i].hasAttribute("data-note")&&used+need>max){'
    + 'var n=s.cloneNode(false),h=document.createElement("h1"),c=t.cloneNode(false);h.textContent=name+" (continued)";c.appendChild(t.tHead.cloneNode(true));at=c.appendChild(document.createElement("tbody"));n.appendChild(h);n.appendChild(c);last.parentNode.insertBefore(n,last.nextSibling);last=n;used=at.getBoundingClientRect().top-n.getBoundingClientRect().top;}'
    + 'at.appendChild(rows[i]);used+=hs[i];}}'
    + 'function fit(){var max=194*96/25.4,nodes=document.querySelectorAll(".meds-sheet"),i,h;for(i=0;i<nodes.length;i++){nodes[i].style.zoom="";h=nodes[i].scrollHeight;if(h>max){var z=Math.min(1,Math.floor(max/h*100)/100);while(z>=0.85){nodes[i].style.zoom=String(z);if(nodes[i].getBoundingClientRect().height<=max - 12)break;z=Math.round((z-0.01)*100)/100;}if(z<0.85){nodes[i].style.zoom="";split(nodes[i],max - 12);}}}}'
    + 'function go(){if(done)return;done=1;fit();setTimeout(function(){window.print();},300);}'
    + 'if(document.readyState==="complete")go();else window.addEventListener("load",go);}());<\/script>';

  /** A whole printable page (A4 landscape, one month, shrunk to fit). It prints itself once open. */
  function toHtml(head, lines) {
    var title = 'Medicines register · ' + monthWords(head.month);
    return '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<title>' + esc(title) + '</title><meta name="robots" content="noindex,nofollow"><style>' + SHEET_CSS + '</style></head><body>'
      + sheetHtml(head, lines, head.month)
      + '<p class="noprint"><button type="button" onclick="window.print()">Print</button></p>'
      + SHEET_FIT + '</body></html>';
  }

  /** A whole year: one A4 sheet per month that has a record. A year with none is one line. */
  function toYearHtml(head, sheets) {
    var title = 'Medicines register · ' + str(head.year);
    var kept = (sheets || []).filter(function (s) { return s && printed(s.lines).length; });
    var body = kept.length ? kept.map(function (s) { return sheetHtml(head, s.lines, s.month); }).join('')
      : sheetHtml(head, [], str(head.year));
    return '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<title>' + esc(title) + '</title><meta name="robots" content="noindex,nofollow"><style>' + SHEET_CSS + '</style></head><body>'
      + body
      + '<p class="noprint"><button type="button" onclick="window.print()">Print</button></p>'
      + SHEET_FIT + '</body></html>';
  }

  /** A file name: medicines-register-YYYY-MM.csv (no kennel name, so nothing personal is in it). */
  function fileName(ym, ext) { return 'medicines-register-' + (str(ym) || 'month') + '.' + (ext || 'csv'); }

  /**
   * Every medicine record once: the dog card's rows, then the staff job's rows that no dog-card row came from. A dog-card
   * row naming a job record (note "from clg-...", or the bare id in source) is that dose: the job row is not printed twice.
   */
  function copyLinks(links) {
    var m = {};
    (links || []).forEach(function (l) {
      if (!l || l.from_table !== 'dispense' || l.role !== 'copy_of' || l.to_table !== 'check_log' || str(l.to_date)) return;
      if (str(l.from_id) && str(l.to_id)) (m[str(l.from_id)] = m[str(l.from_id)] || []).push(str(l.to_id));
    });
    return m;
  }
  function printed(lines) { return (lines || []).filter(function (l) { return !l.replaced && !l.off; }); }
  function combine(dispense, logs, types, today, links) {
    var copied = {}, seen = {}, out = [], paired = copyLinks(links);
    (dispense || []).forEach(function (r) { (paired[str(r.id)] || ids(r.note + ' ' + r.source)).forEach(function (i) { copied[i.toLowerCase()] = 1; }); });
    var skip = MedRows.notDoses ? MedRows.notDoses(dispense) : function () { return false; };
    /* 2 Dec 2026 (registers audit): an Amend row carries only what the form sent. It keeps the slot, the course, how it
       was given and WHO GAVE IT from the first record of its chain (the amender is not the giver), and says why. */
    var byId = {};
    (dispense || []).forEach(function (r) { if (str(r.id)) byId[str(r.id)] = r; });
    dispense = (dispense || []).map(function (r) {
      if (!str(r.corrects_id) || str(r.end_reason)) return r;
      var root = r, n = 0;
      while (str(root.corrects_id) && byId[str(root.corrects_id)] && n++ < 50) root = byId[str(root.corrects_id)];
      if (root === r) return r;
      return Object.assign({}, r, {
        planned_at: str(r.planned_at) || str(root.planned_at), course_id: str(r.course_id) || str(root.course_id),
        outcome: str(r.outcome) || str(root.outcome), prescription_id: str(r.prescription_id) || str(root.prescription_id),
        given_by: str(root.given_by) || str(r.given_by), _amended: str(r.change_reason) || 'details corrected'
      });
    });
    var jobs = fromChecks(logs, types, today), on = {}, old = [];
    jobs.forEach(function (j) { if (when(j).date) on['#' + str(j.id)] = 1; });
    var isOld = MedRows.carriedBy ? MedRows.carriedBy(logs, function (c) { return !!on['#' + str(c.id)] || !!copied[str(c.id).toLowerCase()]; }) : function () { return ''; };
    jobs = jobs.filter(function (j) { return !copied[String(j.id).toLowerCase()]; }).filter(function (j) { j._replaced = isOld(j.id); if (!j._replaced && !j._off) return true; old.push(j); return false; });
    (dispense || []).concat(jobs).forEach(function (r) {
      if (skip(r)) return;   // replaced by an Amend or Remove, or a course dose not given (1 Dec 2026)
      if (MedRows.doseEnded && MedRows.doseEnded(r, today)) return;
      if (MedRows.procedureDrug && MedRows.procedureDrug(r.product || r.item, r.note)) return;
      var day = str(r.given_at || r.given_on).slice(0, 10);
      var k = MedRows.doseKey && !r._part ? MedRows.doseKey(r.subject_id, day, r.product || r.item, r.planned_at) : '';
      if (k && seen[k]) return;
      if (k) seen[k] = 1;
      /* a course dose also stands for that day's plain record of the same medicine, so a staff job of the same dose is not
         printed a second time (two course doses keep their own slots) */
      if (str(r.planned_at) && MedRows.doseKey) seen[MedRows.doseKey(r.subject_id, day, r.product || r.item)] = 1;
      out.push(r);
    });
    out = out.concat(old);
    out.sort(function (a, b) {
      var da = str(a.given_at || a.given_on), db = str(b.given_at || b.given_on);
      return da < db ? 1 : da > db ? -1 : (str(a.id) < str(b.id) ? -1 : 1);
    });
    return out;
  }

  return { NR: NR, COLUMNS: COLUMNS, FROM: FROM, months: months, counts: counts, fromChecks: fromChecks, combine: combine, printed: printed, clean: clean, build: build, cell: cell, paperCell: function (l, k) { return cell(l, k, false, true); }, gaps: gaps,
    toCsv: toCsv, toHtml: toHtml, toYearHtml: toYearHtml, fileName: fileName, monthWords: monthWords };
}));
