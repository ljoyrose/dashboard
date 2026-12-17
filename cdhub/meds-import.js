/*!
 * BLDMedsImport - medicines import, logic only (1 Dec 2026; medicines PR 2). Pure functions, no screen, no saves: the page
 * that uses them (a later PR) shows the preview, lets the person untick rows and sends the saves through the outbox.
 *   parseCsv(text)                          RFC 4180 text -> {delimiter, headers, rows: [{n, cells}]}; ; or , found itself
 *   mapColumns(headers)                     {map: {field: column}, unmapped: [header]}: which column is which detail
 *   preview(rows, mapping, tables, opts)    one item per row: new | on_file | problem | out_of_range, ticked, reasons
 *   toSaves(items, opts)                    the ticked items as dispense add saves, plus the proof plan
 *   summary(items)                          counts and the date span
 * An import only ever adds NEW dispense rows: never corrects_id, never an edit. A dose already on file is shown and
 * left unticked. Dates are UK day first (31/12/2026) or ISO (2026-12-31); a date that only reads month first is flagged,
 * never swapped. A dog is found by microchip, else by its stored name exactly (any case); never a near match. No name
 * is written in this file. Works in a browser (window.BLDMedsImport) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedsImport = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MedRows = (typeof module === 'object' && module.exports) ? require('./meds-rows.js') : ((typeof self !== 'undefined' && self.BLDMedRows) || {});

  function str(v) { return String(v == null ? '' : v).trim(); }
  function rowsOf(T, name) { return (T && T[name]) || []; }

  /* ---- CSV ------------------------------------------------------------------------------------------------------- */
  /** The delimiter of the header line: ; when it has more ; than , outside quotes, else ,. */
  function delimiterOf(t) {
    var q = false, c = 0, s = 0;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (ch === '"') q = !q;
      else if (!q && (ch === '\n' || ch === '\r')) break;
      else if (!q && ch === ',') c++;
      else if (!q && ch === ';') s++;
    }
    return s > c ? ';' : ',';
  }
  /** RFC 4180: quoted cells may hold the delimiter, "" and line breaks; CRLF or LF; a BOM at the start is dropped.
      rows[i].n is the record's row number as a spreadsheet shows it (the header is row 1). Blank lines are skipped. */
  function parseCsv(text) {
    var t = String(text == null ? '' : text).replace(/^﻿/, ''), d = delimiterOf(t), recs = [], rec = [], cell = '', q = false, i = 0;
    for (; i < t.length; i++) {
      var ch = t[i];
      if (q) {
        if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === d) { rec.push(cell); cell = ''; }
      else if (ch === '\r' || ch === '\n') { if (ch === '\r' && t[i + 1] === '\n') i++; rec.push(cell); recs.push(rec); rec = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || rec.length) { rec.push(cell); recs.push(rec); }
    var headers = (recs.shift() || []).map(str), rows = [];
    recs.forEach(function (r, k) { if (r.some(function (c) { return str(c); })) rows.push({ n: k + 2, cells: r }); });
    return { delimiter: d, headers: headers, rows: rows };
  }

  /* ---- columns --------------------------------------------------------------------------------------------------- */
  var NAMES = {
    given_on: ['date', 'given on', 'given_on', 'date given', 'given date', 'day'],
    dog: ['dog', 'name', 'dog name', 'call name', 'subject'],
    chip: ['microchip', 'chip', 'microchip number', 'chip number', 'microchip no', 'chip no'],
    product: ['medicine', 'product', 'drug', 'medication', 'medicine name'],
    dose_volume: ['dose', 'amount', 'dose volume', 'dose_volume', 'quantity'],
    route: ['route'],
    batch: ['batch', 'lot', 'batch number', 'lot number', 'batch no', 'lot no'],
    batch_use_by: ['expiry', 'use by', 'use-by', 'batch use by', 'batch_use_by', 'expiry date', 'expires', 'expires on'],
    prescriber: ['vet', 'prescriber', 'prescribed by', 'vet name'],
    reason: ['reason', 'why'],
    given_by: ['given by', 'given_by', 'staff'],
    time: ['time', 'planned at', 'planned_at', 'time given'],
    note: ['note', 'notes', 'comment', 'comments']
  };
  function norm(h) { return str(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Which column holds which detail. The first column whose header matches a field wins; the rest are unmapped. */
  function mapColumns(headers) {
    var look = {};
    Object.keys(NAMES).forEach(function (f) { NAMES[f].forEach(function (n) { look[norm(n)] = f; }); });
    var map = {}, unmapped = [];
    (headers || []).forEach(function (h, i) {
      var f = look[norm(h)];
      if (f && map[f] == null) map[f] = i; else unmapped.push(str(h));
    });
    return { map: map, unmapped: unmapped };
  }

  /* ---- dates ----------------------------------------------------------------------------------------------------- */
  function realDay(y, m, d) {
    if (!(y >= 1900 && m >= 1 && m <= 12 && d >= 1)) return '';
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > last) return '';
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  /**
   * A date cell -> {iso, why, dayFirst, low}. ISO 2026-12-31 (a time after it is ignored) or day first 31/12/2026 (/ - . ).
   * low: both parts 12 or under, so the order cannot be told from the date alone.
   * A date only real month first (12/31/2026) is flagged, never swapped. A two-digit year is flagged.
   */
  function parseDate(v) {
    var s = str(v), m;
    if (!s) return { iso: '', why: '' };
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s))) {
      var iso = realDay(+m[1], +m[2], +m[3]);
      return iso ? { iso: iso } : { iso: '', why: 'Date ' + s + " isn't a real date" };
    }
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s))) {
      if (m[3].length === 2) return { iso: '', why: 'Date ' + s + ': write the year in full (e.g. 2026)' };
      var a = +m[1], b = +m[2], y = +m[3], uk = realDay(y, b, a);
      if (uk) return { iso: uk, dayFirst: true, low: a <= 12 && b <= 12 };
      if (b > 12 && a <= 12 && realDay(y, a, b)) return { iso: '', why: 'Date ' + s + ' reads month first; write it day first (' + b + '/' + a + '/' + y + ')' };
      return { iso: '', why: 'Date ' + s + " isn't a real date" };
    }
    return { iso: '', why: 'Date ' + s + " isn't a date (use 31/12/2026 or 2026-12-31)" };
  }
  function hhmm(v) { var m = /^(\d{1,2})[:.](\d{2})$/.exec(str(v)); return m && +m[1] < 24 && +m[2] < 60 ? (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2] : ''; }

  /* ---- dogs and doses on file ------------------------------------------------------------------------------------ */
  function digits(v) { return str(v).replace(/\D+/g, ''); }
  function dogIndex(T) {
    var all = rowsOf(T, 'BLD-subject.csv').concat(rowsOf(T, 'BLD-subject-Archive.csv')), byId = {}, byChip = {}, byName = {};
    all.forEach(function (s) { if (s && str(s.id) && !byId[str(s.id)]) byId[str(s.id)] = { id: str(s.id), name: str(s.call_name) || str(s.name), names: [str(s.call_name), str(s.name)].filter(Boolean) }; });
    function chip(id, c) { c = digits(c); if (c && byId[id]) (byChip[c] = byChip[c] || []).indexOf(id) < 0 && byChip[c].push(id); }
    all.forEach(function (s) { if (s && str(s.id)) { chip(str(s.id), s.chip); chip(str(s.id), s.microchip); } });
    rowsOf(T, 'BLD-microchip.csv').forEach(function (r) { chip(str(r.subject_id), r.chip_number || r.microchip || r.chip); });
    Object.keys(byId).forEach(function (id) { byId[id].names.forEach(function (n) { var k = n.toLowerCase(); (byName[k] = byName[k] || []).indexOf(id) < 0 && byName[k].push(id); }); });
    return { byId: byId, byChip: byChip, byName: byName };
  }
  /* MedRows.doseKey(dog, day, product[, planned_at]): the time is passed only when doseKey takes it (4 arguments). */
  function keyOf(sid, day, product, plannedAt) {
    if (typeof MedRows.doseKey !== 'function') return sid + '|' + day + '|' + str(product).toLowerCase();
    return MedRows.doseKey.length >= 4 ? MedRows.doseKey(sid, day, product, plannedAt) : MedRows.doseKey(sid, day, product);
  }
  /** The current doses on file per dog, day and medicine (keyOf without a time), each as its planned time or '': a row
      another row replaces, a Remove row and a dose not given do not count. */
  function onFile(T) {
    var disp = rowsOf(T, 'BLD-dispense.csv').filter(function (r) { return r && str(r.id); }), replaced = {}, counts = {};
    var skip = typeof MedRows.notDoses === 'function' ? MedRows.notDoses(disp) : null;
    if (typeof skip !== 'function') skip = null;
    var byId = {};
    disp.forEach(function (r) { byId[str(r.id)] = r; if (str(r.corrects_id)) replaced[str(r.corrects_id)] = 1; });
    /* an import keeps its time in its note; Amend saves the note as shown (without it), so look back along the chain */
    function noteTime(r) {
      for (var n = 0; r && n < 50; n++, r = byId[str(r.corrects_id)]) { var t = /^Imported from .*?, row \d+\. Time (\d\d:\d\d)/.exec(str(r.note)); if (t) return t[1]; }
      return '';
    }
    disp.forEach(function (r) {
      if (skip ? skip(r) : (replaced[str(r.id)] || str(r.outcome) === 'not_given')) return;
      if (str(r.corrects_id) && str(r.end_reason)) return;   // a Remove row is not a dose
      var k = keyOf(str(r.subject_id), str(r.given_on).slice(0, 10), r.product, ''), t = str(r.planned_at) ? '' : noteTime(r);
      if (k) (counts[k] || (counts[k] = [])).push({ at: str(r.planned_at) || (t ? str(r.given_on).slice(0, 10) + 'T' + t : ''), used: false });
    });
    return counts;
  }
  /* 17 Dec 2026: a dose saved by hand has no planned time (an earlier import's time is read back from its note), so a file
     row with a time matched nothing and was imported twice. Each dose on file is used once, best match first across all
     rows: a row takes a dose with its own time (or no time for a row with none); then a row with a time takes one with no
     time; then a row with no time takes any. With the old 3-argument doseKey the time is not compared at all. */
  function takeOnFile(cands) {
    var timed = typeof MedRows.doseKey === 'function' && MedRows.doseKey.length >= 4;
    var tiers = !timed ? [function () { return true; }]
      : [function (d, at) { return d.at === at; }, function (d, at) { return at && !d.at; }, function (d, at) { return !at; }];
    tiers.forEach(function (t) {
      cands.forEach(function (c) {
        if (c.hit || !c.list) return;
        var pick = c.list.filter(function (d) { return !d.used && t(d, c.at); })[0];
        if (pick) { pick.used = true; c.hit = true; }
      });
    });
  }

  /* ---- preview --------------------------------------------------------------------------------------------------- */
  var FIELDS = ['given_on', 'dog', 'chip', 'product', 'dose_volume', 'route', 'batch', 'batch_use_by', 'prescriber', 'reason', 'given_by', 'time', 'note'];
  /**
   * One item per row: {n, status: new | on_file | problem | out_of_range, ticked, reasons: [], warnings: [], subject_id, dog,
   * fields: {given_on, product, dose_volume, route, batch, batch_use_by, prescriber, reason, given_by, time, planned_at, note}}.
   * opts: {from, to, today} as YYYY-MM-DD (London days; from / to may be blank). A dose already on file (MedRows.doseKey,
   * counted, so a second dose the same day stays new) is on_file; a row the same as an earlier one in the file is a problem.
   */
  function preview(rows, mapping, T, opts) {
    opts = opts || {};
    var map = (mapping && mapping.map) || mapping || {}, dogs = dogIndex(T), have = onFile(T), seen = {}, items = [], cands = [];
    var today = str(opts.today), from = str(opts.from), to = str(opts.to);
    var parsed = (rows || []).map(function (r) {
      var cells = r.cells || r, v = {};
      FIELDS.forEach(function (f) { v[f] = map[f] != null ? str(cells[map[f]]) : ''; });
      return { n: r.n, v: v, d: parseDate(v.given_on), u: parseDate(v.batch_use_by) };
    });
    // a file that has any date only real month first: its day-first dates with both parts 12 or under cannot be trusted
    var monthFirst = parsed.some(function (p) { return /reads month first/.test(p.d.why || ''); });
    parsed.forEach(function (p) {
      var v = p.v, reasons = [], warnings = [], sid = '', dog = '';
      // the dog: microchip first, then the exact stored name; never a near match
      if (v.chip) {
        var c = digits(v.chip), ids = dogs.byChip[c] || [];
        if (!ids.length) reasons.push('No match for microchip ending ' + (c.slice(-4) || v.chip));
        else if (ids.length > 1) reasons.push('More than one has microchip ending ' + c.slice(-4));
        else { sid = ids[0]; dog = dogs.byId[sid].name;
          if (v.dog && dogs.byId[sid].names.every(function (n) { return n.toLowerCase() !== v.dog.toLowerCase(); })) warnings.push('The microchip is ' + dog + "'s, not " + v.dog); }
      } else if (v.dog) {
        var byN = dogs.byName[v.dog.toLowerCase()] || [];
        if (!byN.length) reasons.push('No match for the name ' + v.dog);
        else if (byN.length > 1) reasons.push('More than one is called ' + v.dog + '; add the microchip');
        else { sid = byN[0]; dog = dogs.byId[sid].name; }
      } else reasons.push('No match: no name or microchip');
      // the date
      var day = p.d.iso;
      if (!v.given_on) reasons.push('No date');
      else if (!day) reasons.push(p.d.why);
      else if (monthFirst && p.d.low) { reasons.push('Date ' + v.given_on + ': this file has month-first dates, so day and month cannot be told apart'); day = ''; }
      else if (today && day > today) reasons.push('Date ' + v.given_on + ' is in the future');
      if (!v.product) reasons.push('No medicine');
      if (!v.dose_volume) reasons.push('No dose');
      // use by: a warning only
      var useBy = p.u.iso;
      if (v.batch_use_by && !useBy) warnings.push('Use-by ' + p.u.why.replace(/^Date /, ''));
      else if (useBy && day && useBy < day) warnings.push('Use-by ' + useBy + ' is before the date given');
      var t = hhmm(v.time) || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v.time) ? v.time.slice(11, 16) : '');
      if (v.time && !t) warnings.push('Time ' + v.time + ' is not HH:MM; left out');
      var fields = { given_on: day, product: v.product, dose_volume: v.dose_volume, route: v.route, batch: v.batch, batch_use_by: useBy,
        prescriber: v.prescriber, reason: v.reason, given_by: v.given_by, time: t, planned_at: day && t ? day + 'T' + t : '', note: v.note };
      // the same row twice in this file
      var same = [sid || v.chip || v.dog.toLowerCase(), day || v.given_on, v.product.toLowerCase(), v.dose_volume.toLowerCase(), t, v.route.toLowerCase(), v.batch.toLowerCase()].join('|');
      if (seen[same]) reasons.push('Same as row ' + seen[same] + ' in this file' + (t ? '' : ' (a second dose that day needs its time)'));
      else seen[same] = p.n;
      var status = 'new';
      if (reasons.length) status = 'problem';
      else if ((from && day < from) || (to && day > to)) { status = 'out_of_range'; reasons.push('Date ' + day + ' is outside ' + (from || '…') + ' to ' + (to || '…')); }
      var it = { n: p.n, status: status, ticked: status === 'new', reasons: reasons, warnings: warnings, subject_id: sid, dog: dog, fields: fields };
      if (status === 'new') cands.push({ it: it, list: have[keyOf(sid, day, v.product, '')], at: fields.planned_at });
      items.push(it);
    });
    takeOnFile(cands);
    cands.forEach(function (c) { if (c.hit) { c.it.status = 'on_file'; c.it.ticked = false; c.it.reasons.push('Already on file for ' + c.it.dog + ' on ' + c.it.fields.given_on); } });
    return items;
  }

  /* ---- saves ----------------------------------------------------------------------------------------------------- */
  /**
   * The ticked items as {saves: [{table: 'dispense', action: 'add', fields, request_id}], proof: [...]}.
   * opts: {sourceName, sourceFileId, rid: function () -> a new request id, plannedAt: true to send planned_at (only once the
   * sheet has that column)}. Never corrects_id: an import only adds new rows. The note keeps the file and row number and the
   * time. given_by is sent from the file's column when it has one: the save script keeps it only for an owner's import (the
   * source starts "import:"); for anyone else it stamps who saves, and saved_by always records the saver. proof: one plan per dose,
   * to link the source file as evidence through the photo outbox once the dose has its id (the page does the queueing).
   */
  function toSaves(items, opts) {
    opts = opts || {};
    var name = str(opts.sourceName) || 'file', rid = typeof opts.rid === 'function' ? opts.rid : null, saves = [], proof = [];
    if (!rid) throw new Error('toSaves needs opts.rid');
    (items || []).forEach(function (it) {
      if (!it || !it.ticked) return;
      var f = it.fields || {}, extra = [f.time ? 'Time ' + f.time : '', f.note].filter(Boolean).join('. ');
      var fields = { subject_id: it.subject_id, given_on: f.given_on, product: f.product, dose_volume: f.dose_volume,
        source: 'import: ' + name, note: 'Imported from ' + name + ', row ' + it.n + '.' + (extra ? ' ' + extra : '') };
      ['route', 'batch', 'batch_use_by', 'prescriber', 'reason', 'given_by'].forEach(function (k) { if (str(f[k])) fields[k] = f[k]; });
      if (opts.plannedAt && f.planned_at) fields.planned_at = f.planned_at;
      var id = rid();
      saves.push({ table: 'dispense', action: 'add', fields: fields, request_id: id });
      if (opts.sourceFileId) proof.push({ request_id: id, from_table: 'dispense', role: 'evidence', to_table: 'files', file_id: str(opts.sourceFileId), name: name, row: it.n });
    });
    return { saves: saves, proof: proof };
  }

  /** Counts by status, how many are ticked, and the first and last valid date. */
  function summary(items) {
    var out = { total: 0, new: 0, on_file: 0, problem: 0, out_of_range: 0, ticked: 0, from: '', to: '' };
    (items || []).forEach(function (it) {
      out.total++; out[it.status] = (out[it.status] || 0) + 1; if (it.ticked) out.ticked++;
      var d = it.fields && it.fields.given_on;
      if (d) { if (!out.from || d < out.from) out.from = d; if (!out.to || d > out.to) out.to = d; }
    });
    return out;
  }

  return { parseCsv: parseCsv, mapColumns: mapColumns, parseDate: parseDate, preview: preview, toSaves: toSaves, summary: summary };
}));
