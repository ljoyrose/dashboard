/*!
 * BLDImportEngine - Import and export (owner only): one engine for every table the save script takes an add for,
 * driven by import-specs.json (generated from cdhub-write/apps-script/Specs.gs), so a new table or field gets its
 * template and its check with no new code here.
 *   template(spec, key)  the CSV the owner fills: line 1 a plain rule, line 2 the headings. A ref field (subject_id,
 *                        area_id ...) gets a name column beside its id column; the id wins. No example rows.
 *   check(spec, key, text, ctx)  every row sorted, nothing saved: ready / already on file / not filled in / a problem
 *                        with the reason, using the save script's own type rules (Validate.gs), so a ready row is not
 *                        refused on save. ctx: { today, find: {lookup: function (id, name) -> {hit}|{why}|{}},
 *                        existing: rows already on file, isOn: function (key) -> false when its switch is off }.
 * People, households and who owns what (IMPORT_PENDING) go in through the normal add, so every row waits for the
 * owner's approval: the check says how many (note), and names match approved rows only ("approve the people first").
 * Any other table that waits for approval (HOLD), or whose switch is off, is never saved from here: the check says
 * why and every row stays unsaved. Corrections (corrects_id) are never imported. Loaded only from More > Import and export.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDImportEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NOT_COLS = { corrects_id: 1, id: 1, tenant_id: 1 };   // never in a template: the script makes or refuses them
  /** Every table is classified on purpose (plan, 2 Dec 2026); one not listed here is never offered. */
  var CLASS = {
    IMPORT: ['check_log', 'items', 'item_kinds',
      'diet', 'dispense', 'med_batch', 'med_course', 'prescription', 'feed_products', 'feeding_plans', 'feeding_plan_lines',
      'area_reading', 'readings', 'sensor_reading', 'area_access', 'occupancy', 'occupancy_check', 'fit_to_breed',
      'inspection', 'finding'],
    // go in through the normal add, so each row waits for the owner's approval (owner, 7 Dec 2026); people first.
    // Sales and moves off site too (owner, 7 Dec 2026): the save script holds every one for approval.
    IMPORT_PENDING: ['person', 'household', 'household_member', 'subject_owner', 'sale', 'occupancy_out'],
    HOLD: [],   // a table that waits for approval and is not imported until the owner says
    NEVER: ['code_vaults', 'qr_tag', 'credential', 'credential_version',                          // secrets
      'duty_assignment', 'leave',                                                                  // rota and health: entered on the Rota page
      'field_visibility',                                                                          // privacy: ask the owner first
      'area_link', 'breeding_rule', 'check_field', 'check_setting', 'check_type', 'requirement',    // rules and settings
      'retention_setting', 'score_band', 'score_criterion', 'score_point', 'score_scheme', 'subject_status', 'thermometer',
      'guest_reading']                                                                             // guests only
  };
  var APPROVE_FIRST = { person: 'people', household: 'households' };
  function classOf(key) { for (var c in CLASS) if (CLASS[c].indexOf(key) >= 0) return c; return 'NEVER'; }
  var DAY_COL = { check_log: 'happened_at', area_reading: 'period_start', readings: 'taken_at', occupancy: 'moved_in', occupancy_out: 'moved_in' };
  var DATES = 'dates as 17/11/2026 or 2026-11-17';
  var WORD = { bool: 'yes or no', count: 'a whole number 0-999', number: 'a number, e.g. 21.4', temp: 'degrees C, e.g. 21.4', idlist: 'ids split by |' };
  var MAX_ROWS = 5000, MAX_TEXT = 500, TEMP_MIN = -30, TEMP_MAX = 60;   // the script's LIMITS (Config.gs)
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.\-]{0,80}$/, DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+\-]\d{2}:\d{2})$/;

  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function q(s) { s = String(s == null ? '' : s); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function pad(n) { return ('0' + n).slice(-2); }
  /** 2026-11-17, 17/11/2026, 17.11.26 -> 2026-11-17, or '' when it is not a real day. */
  function isoOf(d) {
    d = String(d || '').trim(); var m, y, mo, da;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d))) { y = m[1]; mo = m[2]; da = m[3]; }
    else if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(d))) { y = m[3].length === 2 ? '20' + m[3] : m[3]; mo = m[2]; da = m[1]; }
    else return '';
    var iso = y + '-' + pad(mo) + '-' + pad(da), t = new Date(iso + 'T12:00:00Z');
    return isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso ? '' : iso;
  }
  /** RFC 4180 rows, empty ones kept so a row's number is its line in the spreadsheet. */
  function csvRows(text) {
    var rows = [], row = [], cell = '', inq = false, t = String(text || '').replace(/^\uFEFF/, '');
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (inq) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') inq = false; else cell += ch; continue; }
      if (ch === '"') inq = true; else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function empty(r) { return !r.some(function (c) { return String(c).trim(); }); }
  /* The template's example row: its first cell starts EXAMPLE, so it is never saved, only shown as skipped */
  var EXAMPLE_RE = /^EXAMPLE\b/;
  function isExample(r) { return EXAMPLE_RE.test(String((r || [])[0] == null ? '' : r[0]).trim()); }
  var SAMPLE = { date: '17/11/2026', datetime: '17/11/2026', bool: 'yes', count: '1', number: '21.4', temp: '18.5' };
  /** One example value per column: what a filled-in row looks like. Names are placeholders, never a real record. */
  function exampleRow(fs) {
    var c = [];
    fs.forEach(function (f) {
      if (f.nameCol) c.push('Name as shown in the hub');
      var d = f.def, v = d.type === 'enum' ? d.values[0] : SAMPLE[d.type] || (d.type === 'text' && d.required ? 'text' : '');
      c.push(f.nameCol ? '' : v);
    });
    c[0] = 'EXAMPLE' + (c[0] ? ' ' + c[0] : '');
    return c;
  }

  /** The fields a template offers, in the script's order: [{name, def, nameCol}] (nameCol: the name beside a ref id). */
  /** o (optional): {fixed: {field: id}} set for every row, {drop: [field]} not asked; neither is a column. */
  function fields(t, o) {
    var off = {}; o = o || {};
    (o.drop || []).concat(Object.keys(o.fixed || {})).forEach(function (n) { off[n] = 1; });
    return Object.keys(t.input).filter(function (n) { return !NOT_COLS[n] && !off[n] && !(n === 'how_recorded' && auto(t)); }).map(function (n) {
      var d = t.input[n], nm = d.type === 'ref' && /_id$/.test(n) ? n.replace(/_id$/, '') : '';
      return { name: n, def: d, nameCol: nm && !t.input[nm] ? nm : '' };   // no name column when a field has that name
    });
  }
  /** how_recorded is filled in as 'import' when the table allows it, so it is not a column to fill. */
  function auto(t) { var h = t.input.how_recorded; return !!(h && h.values && h.values.indexOf('import') >= 0); }
  function headings(t, o) {
    var h = [];
    fields(t, o).forEach(function (f) { if (f.nameCol) h.push(f.nameCol); h.push(f.name); });
    return h;
  }

  /** {name, file, text} or null: why the table cannot be imported is check()'s job, the template is always offered. */
  /** o: as fields(), plus {title, file}. Fixed ids ride in the rule line as [fixed: field=id], so the file says what it is for. */
  function template(spec, key, o) {
    var t = spec && spec.tables && spec.tables[key]; if (!t || classOf(key) === 'NEVER') return null;
    var need = [], allowed = [], fixed = (o && o.fixed) || {};
    fields(t, o).forEach(function (f) {
      if (f.def.required || f.name === DAY_COL[key]) need.push(f.nameCol ? f.nameCol + ' or ' + f.name : f.name);
      if (f.def.type === 'enum') allowed.push(f.name + ': ' + f.def.values.join(' / '));
      else if (WORD[f.def.type]) allowed.push(f.name + ': ' + WORD[f.def.type]);
    });
    var rule = ((o && o.title) || key) + ': one row per record. Needed: ' + (need.join(', ') || 'nothing') + '; ' + DATES + '.' +
      (allowed.length ? ' Allowed: ' + allowed.join('; ') + '.' : '') + ' Ids win over names.' +
      (Object.keys(fixed).length ? ' [fixed: ' + Object.keys(fixed).map(function (k) { return k + '=' + fixed[k]; }).join('; ') + ']' : '');
    return { name: (o && o.title) || key, file: (o && o.file) || 'import-' + key.replace(/_/g, '-') + '.csv', base: q(rule) + '\r\n' + headings(t, o).join(',') + '\r\n',
      text: q(rule) + '\r\n' + headings(t, o).join(',') + '\r\n' + exampleRow(fields(t, o)).map(q).join(',') + '\r\n' };   // an export has no example row
  }

  /** Records on file in their template's layout (line 1 the rule, line 2 the headings), so the file reads back as "already
   *  on file". A row replaced by a correction is left out. nameOf(lookup, id) gives the name beside a ref id. Text that a
   *  spreadsheet would run as a formula gets a leading ' (stored text never starts that way: the script refuses it). */
  function safe(x) { return /^[=+\-@\t]/.test(x) ? "'" + x : x; }
  function exportCsv(spec, key, rows, nameOf, o) {
    var tp = template(spec, key, o); if (!tp) return null;
    var fs = fields(spec.tables[key], o), gone = {};
    rows = (rows || []).filter(Boolean);
    rows.forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
    var out = rows.filter(function (r) { return !gone[r.id]; }).map(function (r) {
      var c = [];
      fs.forEach(function (f) {
        var x = String(r[f.name] == null ? '' : r[f.name]);
        if (f.nameCol) c.push(safe(x && nameOf ? nameOf(f.def.lookup, x) || '' : ''));
        c.push(/^(number|temp|count)$/.test(f.def.type) ? x : safe(x));
      });
      return c.map(q).join(',');
    });
    return { file: tp.file.replace(/^import-/, 'export-'), count: out.length, text: tp.base + out.map(function (l) { return l + '\r\n'; }).join('') };
  }

  /** One cell by the script's type rules: {v} the value to send, or {why}. */
  function cell(def, v, today, now, slot) {
    switch (def.type) {
      case 'date': { var iso = isoOf(v); return !iso ? { why: 'date not understood (use 17/11/2026 or 2026-11-17)' } : iso > today ? { why: 'a future date' } : { v: iso }; }
      case 'datetime': {   // a day alone is kept as midday UTC; a full time needs its zone, as the script asks
        // today: never ahead of now (19 Dec 2026, live: refused as future), so a day alone before noon goes at now
        var d2 = isoOf(v), nw = Date.parse(now || new Date().toISOString()), noon = Date.parse(d2 + 'T12:00:00Z');
        if (d2) return d2 > today ? { why: 'a future date' } : noon <= nw ? { v: d2 + 'T12:00:00Z' } : slot ? (noon > nw + 3e5 ? { why: 'a time still to come' } : { v: d2 + 'T12:00:00Z' }) : { v: new Date(nw).toISOString() };   // a period_start names its slot: never moved
        return DT_RE.test(v) && !isNaN(Date.parse(v)) ? (v.slice(0, 10) > today ? { why: 'a future date' } : Date.parse(v) > nw + 3e5 ? { why: 'a time still to come' } : { v: v }) : { why: 'date not understood (use 17/11/2026 or 2026-11-17)' };
      }
      case 'enum': return def.values.indexOf(v) >= 0 ? { v: v } : def.values.indexOf(low(v)) >= 0 ? { v: low(v) } : { why: 'not one of: ' + def.values.join(', ') };
      case 'bool': return /^(true|yes|1)$/i.test(v) ? { v: 'true' } : /^(false|no|0)$/i.test(v) ? { v: 'false' } : { why: 'yes or no' };
      case 'count': return /^\d{1,3}$/.test(v) ? { v: String(parseInt(v, 10)) } : { why: 'a whole number from 0 to 999' };
      case 'number': v = v.replace(/^(-?\d+),(\d+)$/, '$1.$2'); return /^-?\d{1,9}(\.\d{1,6})?$/.test(v) ? { v: v } : { why: 'a number, e.g. 21.4' };
      case 'temp': {
        v = v.replace(/^(-?\d+),(\d)$/, '$1.$2');
        if (!/^-?\d{1,2}(\.\d)?$/.test(v)) return { why: 'degrees C with at most 1 decimal, e.g. 21.4' };
        var n = parseFloat(v); return n < TEMP_MIN || n > TEMP_MAX ? { why: 'outside ' + TEMP_MIN + ' to ' + TEMP_MAX + ' C' } : { v: n.toFixed(1) };
      }
      default: {
        var cap = def.max || MAX_TEXT;
        if (v.length > cap) return { why: 'too long (' + cap + ' characters at most)' };
        if (/[\u0000-\u0008\u000a-\u001f\u007f]/.test(v)) return { why: 'plain text on one line' };
        return /^[=+\-@\t]/.test(v) ? { why: 'starts with = + - or @ (a spreadsheet formula)' } : { v: v };
      }
    }
  }
  /** The script's repeat guard plus the day: the script only guards a short window, history needs the day too. */
  /* SAVE AUDIT H1 (17 Dec 2026): a table whose script key is its id alone (medicines given, courses, batches,
     prescriptions, diets, feeding) has no repeat guard, so a re-imported row is matched on every template column. */
  function whole(t) { return !t.dupKey.length || (t.dupKey.length === 1 && t.dupKey[0] === 'id'); }
  var STAMPED = { given_by: 1 };   // the script may write its own value over these (Specs.gs stamp), so a file's never matches
  function dupCols(t) {
    if (whole(t)) return fields(t).filter(function (f) { return !STAMPED[f.name]; }).map(function (f) { return f.name; });
    var k = t.dupKey.filter(function (c) { return c !== 'id'; }), dated = function (c) { return t.input[c] && /date/.test(t.input[c].type); };
    if (!k.some(dated)) { var d = Object.keys(t.input).filter(dated)[0]; if (d) k.push(d); }
    return k;
  }
  function dupOf(t, f, cols) {   // a whole-row match keeps a datetime's time: two doses on one day are two records
    var w = whole(t);
    return (cols || dupCols(t)).map(function (k) { var x = String(f[k] == null ? '' : f[k]).trim(), ty = t.input[k] && t.input[k].type; if (ty === 'idlist') return x.split('|').map(function (i) { return i.trim(); }).filter(function (i, n, all) { return i && all.indexOf(i) === n; }).sort().join('|'); if (k === 'time_given') return /^part:/i.test(x) ? x.toLowerCase() : ''; return ty === 'date' || (!w && /date/.test(ty)) ? x.slice(0, 10) : x; }).join('|');
  }

  /** {key, rows, error, off}: error = nothing can be imported (the heading, approval or a switch); rows = every data row. */
  function check(spec, key, text, ctx) {
    ctx = ctx || {}; var t = spec && spec.tables && spec.tables[key];
    if (!t || classOf(key) === 'NEVER') return { key: key, rows: [], error: 'Not a record type that can be imported.' };
    var rows = csvRows(text), want = headings(t), h = -1, cols = {};
    for (var i = 0; i < Math.min(rows.length, 5) && h < 0; i++) {
      var names = rows[i].map(low), hits = names.filter(function (n) { return want.indexOf(n) >= 0; }).length;
      if (hits >= Math.min(2, want.length)) { h = i; names.forEach(function (n, k) { if (n && cols[n] == null) cols[n] = k; }); }
    }
    if (h < 0) return { key: key, rows: [], error: 'The heading row was not found. Download the ' + key + ' template and fill that in.' };
    var data = rows.slice(h + 1), out = { key: key, rows: [] }, fixed = {};
    /* SAVE AUDIT M7 (17 Dec 2026): a column the template does not have is not imported; say which, never drop it silently */
    var extra = rows[h].map(function (c) { return String(c == null ? '' : c).trim(); }).filter(function (c, i, all) { return c && want.indexOf(low(c)) < 0 && all.indexOf(c) === i; });
    if (extra.length) out.unmatched = extra;
    rows.slice(0, h).forEach(function (r) {   // [fixed: field=id; ...] from a per-job template's rule line
      var m = /\[fixed: ([^\]]*)\]/.exec(r.join(',')); if (!m) return;
      m[1].split(';').forEach(function (p) { var kv = p.split('='), k = low(kv[0]), v = String(kv[1] || '').trim(); if (t.input[k] && t.input[k].type === 'ref' && ID_RE.test(v)) fixed[k] = v; });
    });
    if (Object.keys(fixed).length) out.fixed = fixed;
    if (data.length > MAX_ROWS) return { key: key, rows: [], error: 'Too many rows (' + MAX_ROWS + ' at most in one file): split the file.' };
    var queued = classOf(key) === 'IMPORT_PENDING';
    if (t.pending && !queued) out.error = 'These records wait for approval: they are not imported here. Nothing was saved.';
    else if (ctx.isOn && ctx.isOn(key) === false) out.off = 'Not switched on yet: nothing will be saved.';
    var have = {}, seen = {}, dc = dupCols(t);
    // a correction's content is on file too: an exported file (no corrects_id column) reads back as already there
    (ctx.existing || []).forEach(function (r) { have[dupOf(t, r, dc)] = 1; if (r.corrects_id) have[dupOf(t, Object.assign({}, r, { corrects_id: '' }), dc)] = 1; });
    var fs = fields(t), today = ctx.today || new Date().toISOString().slice(0, 10), find = ctx.find || {};
    data.forEach(function (r, n) {
      var get = function (c) { return fixed[c] && cols[c] == null ? fixed[c] : cols[c] == null ? '' : String(r[cols[c]] == null ? '' : r[cols[c]]).trim(); };
      if (empty(r)) return;   // an empty line is not a record
      if (isExample(r)) { (out.examples = out.examples || []).push(h + 2 + n); return; }   // the template's example: never saved
      var x = { line: h + 2 + n, state: 'bad', why: '', fields: {} };
      out.rows.push(x);
      var has = function (f) { return get(f.name) || (f.nameCol && get(f.nameCol)); };
      var missing = fs.filter(function (f) { return f.def.required && !has(f); });
      if (missing.length) {
        if (!fs.some(has)) { x.state = 'blank'; x.why = 'not filled in'; return; }
        x.why = 'needed: ' + missing.map(function (f) { return f.nameCol || f.name; }).join(', '); return;
      }
      for (var k = 0; k < fs.length; k++) {
        var f = fs[k], v = get(f.name), nm = f.nameCol ? get(f.nameCol) : '';
        var look = find[f.def.lookup];
        if (f.def.type === 'ref') {   // the id wins; a name is looked up only when there is no id
          if (!v && !nm) continue;
          if (v && !ID_RE.test(v)) { x.why = f.name + ': not a valid id'; return; }
          var bv = v || nm;   // built in (data_check, bb_check): no row to find, by id or in the name column (as the save script)
          if (f.def.builtIn && f.def.builtIn.indexOf(bv) >= 0) { x.fields[f.name] = bv; continue; }
          if (!look) { x.why = 'cannot check ' + (f.nameCol || f.name) + ' yet: nothing was saved'; return; }
          var res = look(v, v ? '' : nm) || {};
          if (res.why) { x.why = res.why; return; }
          if (!res.hit) {   // people and households are matched against approved rows only (the page passes those)
            var first = APPROVE_FIRST[f.def.lookup];
            x.why = (f.nameCol || f.name) + (first ? ' not found among approved records: approve the ' + first + ' first' : ' not found') + ': ' + (v || nm); return;
          }
          x.fields[f.name] = res.hit.id; continue;
        }
        if (f.def.type === 'idlist' && v) {
          var ids = v.split('|').map(function (s) { return s.trim(); }).filter(String).filter(function (s, i, a) { return a.indexOf(s) === i; });
          var bad = ids.filter(function (s) { return !ID_RE.test(s) || !look || !(look(s, '') || {}).hit; });
          if (bad.length) { x.why = f.name + ': not found: ' + bad.slice(0, 3).join(', '); return; }
          x.fields[f.name] = ids.sort().join('|'); continue;
        }
        if (!v) continue;
        var c = cell(f.def, v, today, ctx.now, f.name === 'period_start');
        if (c.why) { x.why = f.name + ': ' + c.why; return; }
        x.fields[f.name] = c.v;
      }
      if (auto(t)) x.fields.how_recorded = 'import';
      // a time more than 7 days back is a warning on save (Validate.gs PERIOD_MAX_AGE_HOURS): history is why we import
      var weekAgo = new Date(Date.parse(today + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
      if (fs.some(function (f) { return f.def.type === 'datetime' && x.fields[f.name] && x.fields[f.name].slice(0, 10) < weekAgo; })) x.fields.confirm_unusual = 'yes';
      var dk = dupOf(t, x.fields, dc);
      if (have[dk]) { x.state = 'have'; x.why = 'already on file'; return; }
      if (DAY_COL[key] && !x.fields[DAY_COL[key]]) { x.why = 'needed: Date'; return; }
      if (seen[dk] && !whole(t)) { x.why = 'repeated in this file (row ' + seen[dk] + ')'; return; }
      if (seen[dk]) { x.same = seen[dk]; out.same = (out.same || 0) + 1; }   // two doses on one day can be real: flagged, not blocked
      else seen[dk] = x.line;
      x.state = 'ready';
    });
    if (queued && !out.off) {
      var waits = out.rows.filter(function (x) { return x.state === 'ready'; }).length;
      out.rows.forEach(function (x) { if (x.state === 'ready') x.pending = true; });
      if (waits) out.note = waits + (waits === 1 ? ' row' : ' rows') + ' will wait for your approval.';
    }
    if (out.error || out.off) out.rows.forEach(function (x) { if (x.state === 'ready') { x.state = 'held'; x.why = out.error ? 'waits for approval' : 'not switched on yet'; } });
    return out;
  }
  function counts(p) {
    var n = { ready: 0, have: 0, blank: 0, bad: 0, held: 0 };
    (p.rows || []).forEach(function (x) { n[x.state]++; });
    return n;
  }
  /** The record types the owner may import (IMPORT, then IMPORT_PENDING in the order to import them), if in the specs. */
  function kinds(spec) {
    return CLASS.IMPORT.concat(CLASS.IMPORT_PENDING).filter(function (k) { return !!(spec && spec.tables && spec.tables[k]); });
  }
  /** Which importable table this file's heading row belongs to, or '' when none is a clear match.
      A per-job template names its job on the rule line ([fixed: check_type_id=...]). Extra columns are ignored. */
  function detect(spec, text) {
    if (/\[fixed: check_type_id=/.test(String(text || '').split(/\r?\n/).slice(0, 3).join('\n'))) return { key: 'check_log' };
    var rows = csvRows(text), list = kinds(spec), best = '', bestHits = 0, bestCover = 0, tie = false;
    for (var i = 0; i < Math.min(rows.length, 5); i++) {
      var names = rows[i].map(low).filter(Boolean);
      if (names.length < 2) continue;
      list.forEach(function (k) {
        var want = headings(spec.tables[k]).map(low);
        var hits = names.filter(function (n) { return want.indexOf(n) >= 0; }).length;
        var cover = hits / names.length;
        if (hits < 2 || cover < 0.6) return;
        if (hits > bestHits || (hits === bestHits && cover > bestCover + 1e-9)) { best = k; bestHits = hits; bestCover = cover; tie = false; }
        else if (k !== best && hits === bestHits && Math.abs(cover - bestCover) < 1e-9) tie = true;
      });
      if (best) break;
    }
    return { key: tie ? '' : best };
  }

  return { isExample: isExample, fields: fields, template: template, exportCsv: exportCsv, check: check, counts: counts, kinds: kinds, detect: detect, classOf: classOf, CLASS: CLASS, headings: headings, isoOf: isoOf, csvRows: csvRows, MAX_ROWS: MAX_ROWS };
}));
