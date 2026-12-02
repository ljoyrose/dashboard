/*!
 * BLDMedsExport - medicines export, logic only (1 Dec 2026; medicines export PR 1). Pure functions, no screen, no saves:
 * the page that uses them (a later PR) draws the choices, prints the PDF with the browser and offers the ZIP.
 *   select(tables, opts)        the doses (and prescriptions) for a date range and some or all dogs, each labelled
 *   quickRange(name, today)     this_month | last_3_months | this_year | all, as Europe/London dates
 *   toCsv(selection, opts)      one line per dose, stable columns, ISO dates, safe against spreadsheet formulas, UTF-8 BOM
 *   zipStore(files)             a store-only ZIP (no compression) as a Uint8Array: CRC32, UTF-8 names, DOS dates
 *   fileName(date, dog, product, ext)   a safe name for a photos/ or attachments/ entry
 *   about(selection, who, when) the about.txt text: filters, counts, made by, made at
 * Tables are the hub's copies keyed by file name (T['BLD-dispense.csv'] ...). Nothing is edited or deleted in the records:
 * Amend and Remove are NEW dispense rows whose corrects_id names the dose they replace; a Remove also has end_reason, an
 * Amend has change_reason. Columns another change adds later (course_id, planned_at, outcome, outcome_reason,
 * prescription_id; BLD-med_course, BLD-prescription) are read only when present. Proof is a BLD-links row from_table
 * dispense, role evidence, to_table files. No name is written in this file: a dog's name is the one stored on its row.
 * Works in a browser (window.BLDMedsExport) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDMedsExport = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MedRows = (typeof module === 'object' && module.exports) ? require('./meds-rows.js') : ((typeof self !== 'undefined' && self.BLDMedRows) || {});

  function str(v) { return String(v == null ? '' : v).trim(); }
  function rows(T, name) { return (T && T[name]) || []; }
  function has(list, col) { return list.some(function (r) { return r && Object.prototype.hasOwnProperty.call(r, col); }); }

  /* ---- dates (Europe/London) ------------------------------------------------------------------------------------- */
  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  /** The London calendar day of a date, a time stamp or a YYYY-MM-DD string. '' when it is not a date. */
  function londonDay(v) {
    if (v instanceof Date) return isNaN(v) ? '' : fmt(v);
    var s = str(v);
    if (DAY_RE.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
      // a time with a zone (Z or +hh:mm) is turned into London time; a bare local time is already London's
      if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) { var d = new Date(s.replace(' ', 'T')); return isNaN(d) ? s.slice(0, 10) : fmt(d); }
      return s.slice(0, 10);
    }
    return '';
  }
  function fmt(d) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }
  function londonParts(d) {
    var o = {};
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    } catch (e) { o = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() }; }
    return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /**
   * A quick range as {from, to} London days, inclusive. this_month: the 1st to today. last_3_months: the 1st of the month
   * two months back to today (this month and the two before). this_year: 1 January to today. all: no bounds ('' both).
   */
  function quickRange(name, today) {
    var t = londonDay(today == null ? new Date() : today);
    if (!t) return null;
    var y = +t.slice(0, 4), m = +t.slice(5, 7);
    if (name === 'this_month') return { from: t.slice(0, 8) + '01', to: t };
    if (name === 'last_3_months') { var mm = m - 2, yy = y; if (mm < 1) { mm += 12; yy -= 1; } return { from: yy + '-' + pad(mm) + '-01', to: t }; }
    if (name === 'this_year') return { from: y + '-01-01', to: t };
    if (name === 'all') return { from: '', to: '' };
    return null;
  }

  /* ---- selection ------------------------------------------------------------------------------------------------- */
  /* outcome values (the medicines record's own): given, late (given, but late), not_given. Blank = given. Any other value is
     read as given and named in warnings, so it is never hidden and never turns a given dose into one not given. */
  var OUTCOMES = { '': 'given', given: 'given', late: 'late', not_given: 'not_given' };
  function dogsById(T) {
    var out = {};
    rows(T, 'BLD-subject-Archive.csv').concat(rows(T, 'BLD-subject.csv')).forEach(function (s) {
      if (s && str(s.id)) out[str(s.id)] = { id: str(s.id), name: str(s.call_name) || str(s.name), chip: str(s.chip) || str(s.microchip) };
    });
    // the microchip, when the dog's row has none: BLD-microchip (subject_id, chip_number)
    rows(T, 'BLD-microchip.csv').forEach(function (m) { var d = m && out[str(m.subject_id)]; if (d && !d.chip) d.chip = str(m.chip_number) || str(m.microchip) || str(m.chip); });
    return out;
  }
  /** When a correction row was made: its own stamp when the sheet has one, else its date. */
  function madeOn(r) { return londonDay(r.created_at) || londonDay(r.set_on) || londonDay(r.updated_at) || londonDay(r.given_on); }
  function who(r) { return str(r.given_by) || str(r.set_by); }
  function imported(r) { return /^import/i.test(str(r.source)) || str(r.how_recorded) === 'import'; }

  /** Proof files per dose id: open links from dispense (role evidence) to files rows, with each file's details. */
  function proofs(T, fromRe) {
    fromRe = fromRe || /^dispenses?$/;
    var files = {}, out = {};
    rows(T, 'BLD-files.csv').forEach(function (f) { if (f && str(f.id)) files[str(f.id)] = f; });
    rows(T, 'BLD-links.csv').forEach(function (l) {
      if (!l || str(l.role) !== 'evidence' || !fromRe.test(str(l.from_table)) || !/^files?$/.test(str(l.to_table))) return;
      if (str(l.to_date) || str(l.end_reason)) return;   // an ended link is no longer proof for the dose
      var f = files[str(l.to_id)]; if (!f) return;
      (out[str(l.from_id)] = out[str(l.from_id)] || []).push({ file_id: str(f.id), name: str(f.name), kind: str(f.kind), mime: str(f.mime),
        drive_file_id: str(f.drive_file_id), url: str(f.url), taken_on: londonDay(f.taken_on), size_bytes: +str(f.size_bytes) || 0 });
    });
    return out;
  }

  /**
   * The doses for opts = {dogs: 'all' | [ids], from, to, includeRemoved, includeAmended, includePrescriptions}.
   * from / to are London days, inclusive; '' = no bound. A dose is in range by its own given_on (London day).
   * Each dose: {status: given | imported | removed | amended | not_given, current (a dose that stands), late (outcome late: given, but late), reason, changed_by, changed_on, corrects_id
   * (this row replaces that one), replaced_by_id (the Amend or Remove row), ...the record's own details, proof: [files]}.
   * A Remove row is not a dose of its own: it marks its original as removed. An Amend row is the dose as it now stands; the
   * row it replaced is listed as amended only when includeAmended. Removed doses are listed only when includeRemoved.
   */
  function select(T, opts) {
    opts = opts || {};
    var disp = rows(T, 'BLD-dispense.csv').filter(function (r) { return r && str(r.id); });
    // MedRows.notDoses(rows) -> a predicate, true for a row that is not a current dose: one another row's corrects_id
    // replaces, or outcome not_given (it does not mark a Remove row itself). Used only when meds-rows.js has it. It never
    // drops a row here: this file still labels every row; a row the predicate and the labels disagree on is named in warnings.
    var skip = typeof MedRows.notDoses === 'function' ? MedRows.notDoses(disp) : null;
    if (typeof skip !== 'function') skip = null;
    var cols = { corrects: has(disp, 'corrects_id'), outcome: has(disp, 'outcome'), course: has(disp, 'course_id'), prescription: has(disp, 'prescription_id'), planned: has(disp, 'planned_at') };
    var dogs = dogsById(T), proof = proofs(T), byId = {}, fix = {};
    disp.forEach(function (r) { byId[str(r.id)] = r; });
    // which row corrects which: the newest correction wins if (against the rules) a dose was corrected twice
    disp.forEach(function (r) {
      var c = str(r.corrects_id); if (!c || !byId[c]) return;
      var was = fix[c]; if (!was || madeOn(r) + str(r.id) > madeOn(was) + str(was.id)) fix[c] = r;
    });
    var want = opts.dogs === 'all' || opts.dogs == null ? null : {};
    if (want) (opts.dogs || []).forEach(function (id) { want[str(id)] = 1; });
    var from = londonDay(opts.from), to = londonDay(opts.to);
    var out = [], warnings = [];
    disp.forEach(function (r) {
      var id = str(r.id), c = str(r.corrects_id), removing = c && str(r.end_reason);
      if (removing) return;                                   // the Remove row marks its original; it is not a dose
      var day = londonDay(r.given_on || r.given_at);
      if (from && (!day || day < from)) return;
      if (to && (!day || day > to)) return;
      var sid = str(r.subject_id);
      if (want && !want[sid]) return;
      var dog = dogs[sid] || null, next = fix[id] || null, status = imported(r) ? 'imported' : 'given', reason = '', by = '', on = '';
      var outcome = cols.outcome ? str(r.outcome).toLowerCase() : '', kind = OUTCOMES[outcome], late = kind === 'late';
      if (!kind) warnings.push('Record ' + id + ': outcome "' + str(r.outcome) + '" is not given, late or not_given; exported as given.');
      if (kind === 'not_given') { status = 'not_given'; reason = str(r.outcome_reason) || 'not given'; }
      else if (late) reason = str(r.outcome_reason);
      if (next) {
        if (str(next.end_reason)) { status = 'removed'; reason = str(next.end_reason); }
        else { status = 'amended'; reason = str(next.change_reason); }
        by = str(next.saved_by) || who(next); on = madeOn(next);
      }
      var current = status === 'given' || status === 'imported';
      if (skip && !!skip(r) === current) warnings.push('Record ' + id + ': shown as ' + status + ', but the medicines list ' + (current ? 'does not count it as a current dose' : 'counts it as a current dose') + '.');
      if (status === 'removed' && !opts.includeRemoved) return;
      if (status === 'amended' && !opts.includeAmended) return;
      var orig = c ? byId[c] : null;
      out.push({
        id: id, status: status, current: current, late: late && status !== 'not_given', reason: reason, changed_by: by, changed_on: on,
        corrects_id: c, replaced_by_id: next ? str(next.id) : '',
        amends: orig ? { date: londonDay(orig.given_on || orig.given_at), product: str(orig.product), dose: str(orig.dose_volume) } : null,
        change_reason: c && !str(r.end_reason) ? str(r.change_reason) : '',
        date: day, subject_id: sid, dog: dog ? dog.name : '', chip: dog ? dog.chip : '',
        product: str(r.product), dose: str(r.dose_volume), route: str(r.route), batch: str(r.batch), use_by: londonDay(r.batch_use_by) || str(r.batch_use_by),
        given_by: who(r), prescriber: str(r.prescriber), note: str(r.note), source: str(r.source),
        course_id: cols.course ? str(r.course_id) : '', planned_at: cols.planned ? str(r.planned_at) : '',
        outcome: outcome, prescription_id: cols.prescription ? str(r.prescription_id) : '',
        dose_key: typeof MedRows.doseKey === 'function' ? MedRows.doseKey(sid, day, r.product) : '',
        proof: proof[id] || []
      });
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.dog < b.dog ? -1 : a.dog > b.dog ? 1 : (a.id < b.id ? -1 : 1)); });
    var pres = [];
    if (opts.includePrescriptions) {
      // BLD-prescription (issued_on, vet, product, dose, course_days, repeats, valid_until; a change or taking it off file
      // is a NEW row with corrects_id): the current version of each prescription that overlaps the range
      var rx = rows(T, 'BLD-prescription.csv'), rxGone = {}, rxProof = proofs(T, /^prescriptions?$/);
      rx.forEach(function (p) { if (str(p.corrects_id)) rxGone[str(p.corrects_id)] = 1; });
      rx.forEach(function (p) {
        if (!p || !str(p.id) || rxGone[str(p.id)] || (str(p.corrects_id) && str(p.end_reason))) return;
        var sid = str(p.subject_id); if (want && !want[sid]) return;
        var pf = londonDay(p.issued_on) || londonDay(p.from_date), pt = londonDay(p.valid_until) || londonDay(p.to_date);
        if (!pt && pf && +str(p.course_days) > 0) { var e = new Date(pf + 'T12:00:00Z'); e.setUTCDate(e.getUTCDate() + (+str(p.course_days)) - 1); pt = e.toISOString().slice(0, 10); }
        if (to && pf && pf > to) return;                     // starts after the range
        if (from && pt && pt < from) return;                 // ended before the range
        var dog = dogs[sid] || null;
        pres.push({ id: str(p.id), subject_id: sid, dog: dog ? dog.name : '', product: str(p.product) || str(p.product_id), dose: str(p.dose),
          instructions: str(p.instructions), days: str(p.course_days), repeats: str(p.repeats),
          prescriber: str(p.vet) || str(p.prescriber) || str(p.prescriber_party_id), from_date: pf, to_date: pt, note: str(p.note), proof: rxProof[str(p.id)] || [] });
      });
      pres.sort(function (a, b) { return a.from_date < b.from_date ? -1 : a.from_date > b.from_date ? 1 : (a.id < b.id ? -1 : 1); });
    }
    var counts = { given: 0, imported: 0, removed: 0, amended: 0, not_given: 0, late: 0, proof_files: 0 };
    out.forEach(function (d) { counts[d.status]++; if (d.late) counts.late++; counts.proof_files += d.proof.length; });
    return { opts: { dogs: want ? Object.keys(want) : 'all', from: from, to: to, includeRemoved: !!opts.includeRemoved, includeAmended: !!opts.includeAmended,
      includePrescriptions: !!opts.includePrescriptions }, doses: out, prescriptions: pres, counts: counts, warnings: warnings,
      columnsMissing: Object.keys(cols).filter(function (k) { return !cols[k]; }) };
  }

  /* ---- CSV ------------------------------------------------------------------------------------------------------- */
  var CSV_COLUMNS = [
    ['status', 'Status'], ['late', 'Late'], ['date', 'Date'], ['dog', 'Dog'], ['chip', 'Microchip'], ['product', 'Medicine'], ['dose', 'Dose'], ['route', 'Route'],
    ['batch', 'Batch'], ['use_by', 'Use by'], ['given_by', 'Given by'], ['reason', 'Reason'], ['changed_by', 'Changed by'], ['changed_on', 'Changed on'],
    ['prescriber', 'Prescriber'], ['note', 'Note'], ['proof_files', 'Proof files'], ['id', 'Record id'], ['corrects_id', 'Corrects record'],
    ['replaced_by_id', 'Replaced by record'], ['course_id', 'Course'], ['prescription_id', 'Prescription']
  ];
  /** One cell: quoted when it holds a comma, quote or line break; a leading = + - @ (or tab / CR) gets a ' so a spreadsheet
      never runs it as a formula. */
  function csvCell(v) {
    v = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  /** The CSV text: a UTF-8 BOM (so Excel reads it as UTF-8), the header, one line per dose, CRLF line ends.
      opts.proofName(dose, file, i) names each proof file as it is in the ZIP; default: the stored file name. */
  function toCsv(sel, opts) {
    opts = opts || {};
    var name = typeof opts.proofName === 'function' ? opts.proofName : function (d, f) { return f.name || f.file_id; };
    var lines = [CSV_COLUMNS.map(function (c) { return csvCell(c[1]); }).join(',')];
    ((sel && sel.doses) || []).forEach(function (d) {
      lines.push(CSV_COLUMNS.map(function (c) {
        if (c[0] === 'proof_files') return csvCell(d.proof.map(function (f, i) { return name(d, f, i); }).join('; '));
        if (c[0] === 'late') return d.late ? 'late' : '';
        return csvCell(d[c[0]]);
      }).join(','));
    });
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  /* ---- ZIP (store only) ------------------------------------------------------------------------------------------ */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  }());
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(s));
    var out = [], t = unescape(encodeURIComponent(String(s)));
    for (var i = 0; i < t.length; i++) out.push(t.charCodeAt(i));
    return new Uint8Array(out);
  }
  function bytesOf(x) {
    if (x == null) return new Uint8Array(0);
    if (x instanceof Uint8Array) return x;
    if (typeof ArrayBuffer !== 'undefined' && x instanceof ArrayBuffer) return new Uint8Array(x);
    return utf8(x);
  }
  /** DOS time and date of a moment, as the London wall clock (a ZIP holds no time zone). Before 1980: 1 Jan 1980. */
  function dosStamp(when) {
    var d = when instanceof Date ? when : new Date(when == null ? Date.now() : when);
    if (isNaN(d)) d = new Date();
    var p = londonParts(d);
    if (p.y < 1980) p = { y: 1980, mo: 1, d: 1, h: 0, mi: 0, s: 0 };
    return { time: (p.h << 11) | (p.mi << 5) | (p.s >> 1), date: ((p.y - 1980) << 9) | (p.mo << 5) | p.d };
  }
  /** files: [{name, bytes | string, date}] -> a ZIP as a Uint8Array. Names are UTF-8 (flag bit 11); nothing is compressed. */
  function zipStore(files) {
    var parts = [], central = [], offset = 0, count = 0;
    function u16(a, v) { a.push(v & 0xFF, (v >>> 8) & 0xFF); }
    function u32(a, v) { a.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF); }
    (files || []).forEach(function (f) {
      var name = utf8(String(f.name || '').replace(/\\/g, '/').replace(/^\/+/, '')), data = bytesOf(f.bytes != null ? f.bytes : f.string != null ? f.string : f.text);
      var crc = crc32(data), st = dosStamp(f.date), h = [];
      u32(h, 0x04034b50); u16(h, 20); u16(h, 0x0800); u16(h, 0); u16(h, st.time); u16(h, st.date);
      u32(h, crc); u32(h, data.length); u32(h, data.length); u16(h, name.length); u16(h, 0);
      var head = new Uint8Array(h);
      parts.push(head, name, data);
      var c = [];
      u32(c, 0x02014b50); u16(c, 0x0314); u16(c, 20); u16(c, 0x0800); u16(c, 0); u16(c, st.time); u16(c, st.date);
      u32(c, crc); u32(c, data.length); u32(c, data.length); u16(c, name.length); u16(c, 0); u16(c, 0); u16(c, 0); u16(c, 0);
      u32(c, (0x81A4 << 16) >>> 0); u32(c, offset);   // external attributes: a regular file, rw-r--r--
      central.push(new Uint8Array(c), name);
      offset += head.length + name.length + data.length; count++;
    });
    var cdSize = central.reduce(function (n, p) { return n + p.length; }, 0), e = [];
    u32(e, 0x06054b50); u16(e, 0); u16(e, 0); u16(e, count); u16(e, count); u32(e, cdSize); u32(e, offset); u16(e, 0);
    var all = parts.concat(central, [new Uint8Array(e)]), size = all.reduce(function (n, p) { return n + p.length; }, 0), out = new Uint8Array(size), at = 0;
    all.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }

  /* ---- names ----------------------------------------------------------------------------------------------------- */
  function slug(s, max) {
    s = String(s == null ? '' : s);
    if (s.normalize) s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    return s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max || 40).replace(/-+$/, '');
  }
  /** A safe entry name: YYYY-MM-DD_<dog>_<medicine>.<ext>, from the stored dog name and medicine only (a part that is blank
      is left out; nothing is made up). Letters, digits and - only; ext is 1-5 letters or digits, else bin. */
  function fileName(date, dog, product, ext) {
    var x = String(ext == null ? '' : ext).replace(/^\./, '').toLowerCase();
    if (!/^[a-z0-9]{1,5}$/.test(x)) x = 'bin';
    var parts = [londonDay(date), slug(dog, 40), slug(product, 40)].filter(Boolean);
    return (parts.join('_') || 'file') + '.' + x;
  }

  /* ---- about.txt ------------------------------------------------------------------------------------------------- */
  function about(sel, who, when) {
    sel = sel || { opts: {}, counts: {}, doses: [], prescriptions: [] };
    var o = sel.opts || {}, c = sel.counts || {}, at = when instanceof Date ? when : new Date(when == null ? Date.now() : when);
    var p = londonParts(at), made = p.y + '-' + pad(p.mo) + '-' + pad(p.d) + ' ' + pad(p.h) + ':' + pad(p.mi) + ' (UK time)';
    var dogNames = {};
    (sel.doses || []).forEach(function (d) { if (d.dog) dogNames[d.dog] = 1; });
    var yes = function (b) { return b ? 'yes' : 'no'; };
    return [
      'Medicines export',
      '',
      'Dogs: ' + (o.dogs === 'all' || !o.dogs ? 'all' : (o.dogs.length + ' chosen' + (Object.keys(dogNames).length ? ' (' + Object.keys(dogNames).sort().join(', ') + ')' : ''))),
      'Dates: ' + (o.from || 'the first record') + ' to ' + (o.to || 'the last record') + ' (inclusive)',
      'Removed doses included: ' + yes(o.includeRemoved),
      'Amended doses (the version before the change) included: ' + yes(o.includeAmended),
      'Prescriptions included: ' + yes(o.includePrescriptions),
      '',
      'Doses: ' + (sel.doses || []).length,
      '  given: ' + (c.given || 0),
      '  imported: ' + (c.imported || 0),
      '  not given: ' + (c.not_given || 0),
      '  of the given, late: ' + (c.late || 0),
      '  removed: ' + (c.removed || 0),
      '  amended: ' + (c.amended || 0),
      'Proof files: ' + (c.proof_files || 0),
      'Prescriptions: ' + (sel.prescriptions || []).length,
      '',
      'Made by: ' + (str(who) || 'not recorded'),
      'Made at: ' + made,
      '',
      'Nothing in the records was changed. A removed or amended dose stays on the record; the row that removed or amended it',
      'is named in the CSV (Replaced by record).'
    ].join('\r\n') + '\r\n';
  }

  return { select: select, quickRange: quickRange, toCsv: toCsv, CSV_COLUMNS: CSV_COLUMNS, csvCell: csvCell, zipStore: zipStore, crc32: crc32,
    fileName: fileName, about: about, londonDay: londonDay };
}));
