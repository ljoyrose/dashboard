/*!
 * BLDYearlyPrint - one yearly (or one-month) A4 print and a CSV for every record the hub keeps.
 * Read only: it never writes a row. Check types come from BLD-check_type, so a future type prints
 * with no change here. Other industries pass their own check_type rows and the same fixed tables.
 *
 * Layout, same idea as the temperature history Print / PDF (temps-report.js):
 *   one A4 landscape page per month per record, shrunk to fit, signature line,
 *   header = business name, record, month.
 *   Daily jobs (every_days 1, or a per-dog / per-area job with no gap set) are a grid:
 *   dogs, areas or items down the side, days across, tick / part / concern / missed.
 *   The mark is a character, so it still reads in greyscale.
 *   Anything else is a list: date, what, who, outcome (or that table's own columns).
 *
 * No staff code or licence number is read out. A column whose name is a secret is left off.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'));
  else root.BLDYearlyPrint = factory(root.BLDDue);
}(typeof self !== 'undefined' ? self : this, function (Due) {
  'use strict';
  var Plain = (typeof module === 'object' && module.exports) ? require('./staff/lib/plain.js') : ((typeof BLDPlain !== 'undefined') ? BLDPlain : { plain: function (s) { return String(s == null ? '' : s); } });
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var PAGE_W = 281, PAGE_H = 194, BODY_H = 168;
  var SECRET = /licen[cs]e|staff_?code|password|\bsecret\b|\btoken\b|\bpin\b/i;
  var ID_SRC = '\\b[a-z]{2,5}-(?=[a-z0-9-]*\\d)[a-z0-9]+(?:-[a-z0-9]+)*\\b';
  var RESULT = { ok: 'done', done: 'done', concern: 'concern', not_done: 'not done', recorded: 'recorded', note: 'note', part_done: 'part done', not_needed: 'not needed', needed: 'needed again' };
  var MARK = { tick: '\u2713', part: '~', concern: '!', miss: '\u2717', nn: 'NN' };   // nn: not needed, so not done (never a miss)
  var DATE_KEYS = ['happened_at', 'taken_at', 'given_at', 'given_on', 'performed_on', 'born_on', 'whelped_on', 'mated_on', 'assessed_on', 'done_on', 'registered_on', 'implanted_on', 'chipped_on', 'raised_on', 'noticed_on', 'inspection_date', 'verified_on', 'declared_on', 'signed_on', 'period_start', 'on_date', 'moved_in', 'tested_on', 'screened_on', 'noted_on', 'completed_at', 'counted_on', 'recorded_on', 'sold_on', 'collected_on', 'handover_on', 'from_date'];

  function str(v) { return String(v == null ? '' : v).trim(); }
  function e(s) { return String(Plain.plain(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymOf(y, m) { return y + '-' + pad2(m + 1); }
  function isoDay(y, m, d) { return ymOf(y, m) + '-' + pad2(d); }
  function daysIn(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }
  function listOf(v) { return str(v).split('|').map(function (x) { return x.trim(); }).filter(Boolean); }
  function human(s) {
    s = str(s).replace(/[._]+/g, ' ').replace(/\s+/g, ' ');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }
  function everyDays(v) {
    var s = str(v);
    if (!/^[0-9]+$/.test(s)) return null;
    var n = parseInt(s, 10);
    return n > 0 ? n : null;
  }
  function clean(s) {
    return str(s)
      .replace(new RegExp('\\(?\\s*\\bfrom\\s+' + ID_SRC + '\\s*\\)?', 'gi'), ' ')
      .replace(new RegExp(ID_SRC, 'gi'), ' ')
      .replace(/\s+([.,;:])/g, '$1').replace(/([.,;:·|])(\s*[.,;:·|])+/g, '$1')
      .replace(/\s{2,}/g, ' ').replace(/^[\s.,;:·|]+|[\s,;:·|]+$/g, '').trim();
  }
  function who(s) { s = str(s); return /^visit:/i.test(s) ? 'Visitor (shared link)' : Plain.plain(clean(s)); }
  function secretKey(k) { return SECRET.test(String(k || '')); }
  function noteCol(c) { return c && (c[0] === 'note' || c[0] === 'notes'); }

  var FMT = null;
  function london(at) {
    if (at instanceof Date && !isNaN(at.getTime())) at = at.toISOString();
    var s = str(at);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s, time: '' };
    /* A date and time with no zone is the clock time as written (noon stays that day). Z or an offset is UK time. */
    var wall = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(s);
    if (wall && !/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) return { date: wall[1], time: wall[2] + ':' + wall[3] };
    var d = new Date(s);
    if (!s || isNaN(d.getTime())) return { date: '', time: '' };
    if (!FMT) FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    var p = {}; FMT.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }
  function dateOf(row) {
    var i, w;
    for (i = 0; i < DATE_KEYS.length; i++) {
      w = london(row[DATE_KEYS[i]]);
      if (w.date) return w;
    }
    return { date: '', time: '' };
  }
  function pick(row, keys) {
    var i, v;
    for (i = 0; i < keys.length; i++) { if (secretKey(keys[i])) continue; v = clean(row[keys[i]]); if (v) return v; }
    return '';
  }
  function monthWords(ym) { var m = /^(\d{4})-(\d{2})$/.exec(ym || ''); return m ? MON[Number(m[2]) - 1] + ' ' + m[1] : ''; }
  function ymd(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1] : ''; }

  /**
   * Grid or list, from the check_type row alone (not from its name).
   * Grid when the job is daily (every_days 1), or when every_days is blank and the job is per dog
   * (site_scope per_dog) or per area (target area). A yearly or weekly per-dog job stays a list.
   * Returns 'dogs' | 'areas' | 'items' | 'site' | 'list'.
   */
  function layoutOf(type) {
    if (!type) return 'list';
    var every = everyDays(type.every_days);
    var perDog = type.site_scope === 'per_dog' || type.target === 'dog' || type.target === 'subject';
    var perArea = type.target === 'area' || type.target === 'either';
    var perItem = type.target === 'item';
    var daily = every === 1 || (every == null && (type.site_scope === 'per_dog' || type.target === 'area'));
    if (!daily) return 'list';
    if (perDog && type.target !== 'area' && type.target !== 'either') return 'dogs';
    if (type.site_scope === 'per_dog') return 'dogs';
    if (perArea) return 'areas';
    if (perItem) return 'items';
    return 'site';
  }

  /** Months that have started, as {y, m} with m 0-11. A future month is left out. */
  function monthsFor(o) {
    var y = parseInt(o.year, 10), today = str(o.today);
    var list = o.period === 'year' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [parseInt(o.month, 10)];
    return list.filter(function (m) { return m >= 0 && m < 12 && isoDay(y, m, 1) <= today; })
      .map(function (m) { return { y: y, m: m, ym: ymOf(y, m) }; });
  }

  /** How far to shrink a page so it fits one sheet. 1 means it already fits. */
  function zoomFor(scrollPx, pageMm) {
    var max = (pageMm || PAGE_H) * 96 / 25.4;
    if (!(scrollPx > max)) return 1;
    return Math.floor(max / scrollPx * 1000) / 1000;
  }

  function dogName(ctx, id) {
    id = str(id);
    if (!id) return '';
    var n = ctx.dogName ? ctx.dogName(id) : '';
    return n || 'Dog not on the current list';
  }
  function areaName(ctx, id) {
    id = str(id);
    if (!id) return '';
    var n = ctx.areaName ? ctx.areaName(id) : '';
    return n || 'Room not on the list';
  }
  function itemName(ctx, id) {
    id = str(id);
    if (!id) return '';
    var n = ctx.itemName ? ctx.itemName(id) : '';
    return n || 'Item not on the list';
  }
  function litterName(ctx, id) {
    id = str(id);
    if (!id) return '';
    var n = ctx.litterName ? ctx.litterName(id) : '';
    return n || 'Litter not on the list';
  }

  function rowsOf(ctx, file) {
    var t = (ctx && ctx.tables) || {};
    return (t[file] || []).concat(t[file.replace(/\.csv$/, '-Archive.csv')] || []);
  }

  /* ---- catalogue ------------------------------------------------------- */

  var CHECK_PRINT = 'Compliance > Yearly print. Also: Compliance > Daily records > Print / PDF (the calendars), and Compliance > Checks register > Print / PDF';
  var CHECK_CSV = 'Compliance > Yearly print > Download CSV. The Checks register Download CSV is the one-month table';

  function canonKey(s) { return str(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function baseId(id) { var m = /^(cty-.+)-\d+$/.exec(str(id)); return m ? m[1] : ''; }
  function normLabel(s) { return str(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  /** Exercise and play, Exercise all, and the enrichment key are one check. */
  function exerciseFamily(t) {
    var c = canonKey(t && t.type_key), lab = normLabel(t && t.label);
    return c === 'exerciseall' || c === 'exerciseandplay' || c === 'exerciseenrichment' || c === 'exercise' || /^exercise\b/.test(lab);
  }

  function checkSources(ctx) {
    var today = str(ctx.today), out = [];
    var rows = (ctx.types || []).filter(function (t) {
      return t && str(t.type_key) && str(t.id) && str(t.type_key).toLowerCase() !== 'medicine';
    });
    /* Same check: shared type key, base id (cty-water_bowls-1 and -2), or label. Exercise and play and Exercise all are one check too. */
    var parent = [], byKey = {}, byBase = {}, byLabel = {}, ex = null;
    function find(i) { if (parent[i] == null) parent[i] = i; if (parent[i] !== i) parent[i] = find(parent[i]); return parent[i]; }
    function unite(a, b) { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); }
    rows.forEach(function (t, i) {
      var k = canonKey(t.type_key), b = baseId(t.id), lab = normLabel(t.label);
      if (k) { if (byKey[k] != null) unite(byKey[k], i); byKey[k] = find(i); }
      if (b) { if (byBase[b] != null) unite(byBase[b], i); byBase[b] = find(i); }
      if (lab.length > 2) { if (byLabel[lab] != null) unite(byLabel[lab], i); byLabel[lab] = find(i); }
      if (exerciseFamily(t)) { if (ex != null) unite(ex, i); ex = find(i); }
    });
    var groups = {};
    rows.forEach(function (t, i) { var g = find(i); (groups[g] = groups[g] || []).push(t); });
    Object.keys(groups).forEach(function (g) {
      var group = groups[g], keyRow = null;
      group.forEach(function (r) { if (canonKey(r.type_key) === 'exerciseall') keyRow = r; });
      var main = Due && Due.mainOf ? Due.mainOf(group, today) : null;
      var t = main || group[group.length - 1];
      var k = str((keyRow || t).type_key);
      var label = str(t.label);
      if (!label || /_/.test(label)) label = human(label || k);
      var layout = layoutOf(t);
      out.push({
        id: 'check:' + k, kind: 'check', typeKey: k, label: label, group: human(t.group) || (layout === 'list' ? 'Other checks' : 'Daily checks'),
        table: 'BLD-check_log.csv', layout: layout, type: t, typeIds: group.map(function (r) { return str(r.id); }),
        printPath: CHECK_PRINT, exportPath: CHECK_CSV
      });
    });
    out.sort(function (a, b) { return a.typeKey < b.typeKey ? -1 : a.typeKey > b.typeKey ? 1 : 0; });
    return out;
  }

  function fixedSources() {
    function src(id, label, group, file, layout, printPath, exportPath) {
      return { id: id, kind: 'table', label: label, group: group, table: file, layout: layout || 'list', printPath: printPath, exportPath: exportPath };
    }
    var yp = 'Compliance > Yearly print';
    var csv = 'Compliance > Yearly print > Download CSV';
    return [
      src('medicines', 'Medicines register', 'Medicines', 'BLD-dispense.csv + BLD-check_log.csv (type medicine)', 'meds',
        'Compliance > Medicines register (one month or whole year), and Compliance > Yearly print',
        'Compliance > Medicines register > Download CSV (one month or whole year), and Compliance > Yearly print > Download CSV'),
      src('microchip', 'Microchip register', 'Dog records', 'BLD-microchip.csv', 'list', yp, csv),
      src('microchip_registration', 'Microchip registration', 'Dog records', 'BLD-microchip_registration.csv', 'list', yp, csv),
      src('fit_to_breed', 'Fit to breed', 'Dog records', 'BLD-fit_to_breed.csv', 'list', yp, csv),
      src('weight', 'Weights', 'Dog records', 'BLD-weight.csv', 'list', yp, csv),
      src('vaccination', 'Vaccinations', 'Dog records', 'BLD-vaccination.csv', 'list', yp, csv),
      src('health_screen', 'Health screening', 'Dog records', 'BLD-health_screen.csv', 'list', yp, csv),
      src('clinical_note', 'Clinical notes', 'Dog records', 'BLD-clinical_note.csv', 'list', yp, csv),
      src('dna_result', 'DNA results', 'Dog records', 'BLD-dna_result.csv', 'list', yp, csv),
      src('litter', 'Litters', 'Litters and puppies', 'BLD-litter.csv', 'list', yp, csv),
      src('mating', 'Matings', 'Litters and puppies', 'BLD-mating.csv', 'list', yp, csv),
      src('sale', 'Puppy handover and sales', 'Litters and puppies', 'BLD-sale.csv', 'list', yp, csv),
      src('visit', 'Vet visits', 'Visits and findings', 'BLD-visit.csv', 'list', yp, csv),
      src('finding', 'Findings', 'Visits and findings', 'BLD-finding.csv', 'list', yp, csv),
      src('inspection', 'Inspections', 'Visits and findings', 'BLD-inspection.csv', 'list', yp, csv),
      src('deviation', 'Deviations', 'Visits and findings', 'BLD-deviation.csv', 'list', yp, csv),
      src('verification', 'Verifications', 'Visits and findings', 'BLD-verification.csv', 'list', yp, csv),
      src('area_reading', 'Room temperatures', 'Temperatures', 'BLD-area_reading.csv', 'list',
        'Compliance > Yearly print, and Compliance > Room temperatures > Temperature history > Print / PDF (the room grid)',
        csv),
      src('outdoor_temp', 'Outdoor temperature', 'Temperatures', 'BLD-outdoor_temp.csv', 'list', yp, csv),
      src('items', 'Items and PAT history', 'Items', 'BLD-check_log.csv (item tests) + BLD-readings.csv', 'list', yp, csv),
      src('occupancy', 'Placements', 'Movements', 'BLD-occupancy.csv', 'list', yp, csv),
      src('stock_level', 'Medicine stock', 'Medicines', 'BLD-stock_level.csv', 'list', yp, csv),
      src('checklist_instance', 'Checklist records', 'Other records', 'BLD-checklist_instance.csv', 'list', yp, csv),
      src('credential', 'External requirements', 'Other records', 'BLD-credential.csv + BLD-credential_version.csv', 'list', yp, csv)
    ];
  }

  function catalogue(ctx) {
    ctx = ctx || {};
    return checkSources(ctx).concat(fixedSources());
  }

  function coverage(ctx) {
    return catalogue(ctx).map(function (s) {
      return { record: s.label, table: s.table, print: s.printPath, export: s.exportPath, layout: s.layout, id: s.id };
    });
  }

  /* ---- check logs ------------------------------------------------------ */

  function standing(logs) {   // as BLDDue.standing: a corrected row, and a not_needed undone by a later needed row, drop out
    var replaced = {};
    (logs || []).forEach(function (r) {
      if (str(r.corrects_id)) replaced[str(r.corrects_id)] = 1;
      if (str(r.outcome) === 'needed') { replaced[str(r.id)] = 1; if (str(r.note_for_id)) replaced[str(r.note_for_id)] = 1; }
    });
    return (logs || []).filter(function (r) { return !replaced[str(r.id)]; });
  }
  function isNoteFor(r) { return str(r.outcome) === 'note' && !!str(r.note_for_id); }
  /** The live log plus the archive, once each. A round row and a per-dog row both stay. */
  function allLogs(ctx) {
    var out = [], seen = {};
    function add(list) {
      (list || []).forEach(function (r) {
        if (!r) return;
        var id = str(r.id);
        if (id && seen[id]) return;
        if (id) seen[id] = 1;
        out.push(r);
      });
    }
    var tables = (ctx && ctx.tables) || {};
    add(ctx && ctx.logs);
    add(tables['BLD-check_log.csv']);
    add(tables['BLD-check_log-Archive.csv']);
    return out;
  }
  function logWhen(row) {
    var w = london(row.happened_at);
    if (!w.date) w = london(row.taken_at);
    if (!w.date) w = london(row.period_start);
    if (!w.date) w = dateOf(row);
    return w;
  }
  /** Dogs a row counts for: the dog on the row, each dog named on a round row (covered_ids), and its concern or note dogs. */
  function dogsOf(row) {
    var ids = [], skip = {};
    str(row.exceptions).split('|').forEach(function (p) {
      var bits = p.split(':'), id = str(bits[0]), kind = str(bits[1]).toLowerCase();
      if (id && (kind === 'not_here' || kind === 'not_done' || kind === 'miss')) skip[id] = 1;
    });
    function add(id) { id = str(id); if (!id || skip[id] || ids.indexOf(id) >= 0) return; ids.push(id); }
    add(row.subject_id);
    str(row.covered_ids).split('|').forEach(add);
    str(row.exceptions).split('|').forEach(function (p) { add(p.split(':')[0]); });   // a concern or note dog was seen, not left out (not in covered_ids)
    return ids;
  }
  /** Dogs a round row marks with a concern (exceptions dogId:concern:words): their box shows the concern, not a tick. */
  function concernsOf(row) {
    var out = {};
    str(row.exceptions).split('|').forEach(function (p) { var bits = p.split(':'); if (str(bits[0]) && str(bits[1]).toLowerCase() === 'concern') out[str(bits[0])] = 1; });
    return out;
  }
  function logsFor(source, ctx) {
    var ids = {}, later = {};
    (source.typeIds || []).forEach(function (id) { ids[id] = 1; });
    var rows = standing(allLogs(ctx)).filter(function (r) { return ids[str(r.check_type_id)]; });
    rows.forEach(function (r) { if (isNoteFor(r)) (later[str(r.note_for_id)] = later[str(r.note_for_id)] || []).push(r); });
    return rows.filter(function (r) { return !isNoteFor(r); }).map(function (r) {
      var extra = (later[str(r.id)] || []).map(function (n) { return clean(n.note); }).filter(Boolean);
      var note = [clean(r.note)].concat(extra).filter(Boolean).join(' ');
      var w = logWhen(r);
      return { row: r, dogs: dogsOf(r), concern: concernsOf(r), date: w.date, time: /^(false|part:)/i.test(str(r.time_given)) ? '' : w.time, note: note, outcome: str(r.outcome).toLowerCase() };
    });
  }

  function markOf(list, required) {
    if (!list.length) return required ? 'miss' : '';
    var outs = list.map(function (l) { return l.outcome; });
    if (outs.indexOf('concern') >= 0) return 'concern';
    if (outs.indexOf('part_done') >= 0) return 'part';
    if (outs.some(function (o) { return o === 'ok' || o === 'done' || o === 'recorded' || o === ''; })) return 'tick';
    if (outs.every(function (o) { return o === 'not_done'; })) return 'miss';
    if (outs.every(function (o) { return o === 'not_needed' || o === 'not_done'; })) return 'nn';
    return 'tick';
  }

  function ageMonths(dob, today) {
    dob = str(dob).slice(0, 10); today = str(today).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
    var m = (Number(today.slice(0, 4)) - Number(dob.slice(0, 4))) * 12 + (Number(today.slice(5, 7)) - Number(dob.slice(5, 7)));
    if (Number(today.slice(8, 10)) < Number(dob.slice(8, 10))) m--;
    return m < 0 ? null : m;
  }
  /** A litter puppy (kind Pup, still on its birth litter, or the generated "Dam x Sire 2026 - Black male 1" name). */
  function litterPup(dog, today) {
    if (!dog) return false;
    if (dog.puppy === true) return true;
    if (/^pup/i.test(str(dog.kind))) return true;
    var name = str(dog.name);
    if (/\bx\b/i.test(name) && /\b(male|female)\b/i.test(name) && /\b20\d{2}\b/.test(name)) return true;
    if (dog.birth_litter_id || dog.birthLitter) {
      var age = ageMonths(dog.dob, today);
      if (age == null || age < 6) return true;
    }
    return false;
  }
  function checkWantsPups(type) {
    return /pup/i.test(str(type && type.type_key) + ' ' + str(type && type.label) + ' ' + str(type && type.only_groups));
  }
  function adultsOnlyType(type) {
    if (Due && Due.adultsOnly) return Due.adultsOnly(type);
    return ['true', 'yes', 'on', '1'].indexOf(str(type && type.adults_only).toLowerCase()) >= 0;
  }
  /** A check for one kind of subject: a puppy check, or adults only. A subject with no kind set is not listed on it. */
  function kindSpecific(type) { return checkWantsPups(type) || adultsOnlyType(type); }
  function expectedDog(type, dog, today, areas) {
    if (!dog) return false;
    if (kindSpecific(type) && !str(dog.kind)) return false;
    if (litterPup(dog, today) && !checkWantsPups(type)) return false;
    var never = listOf(type.not_in_areas);
    if (dog.area_id && never.indexOf(dog.area_id) >= 0) return false;
    var only = listOf(type.only_in_areas);
    if (!only.length && areas && /^iso(lation)?_/.test(str(type.type_key))) only = areas.filter(function (a) { return /^\s*isolation\b/i.test(str(a.use)); }).map(function (a) { return a.id; }).concat('-');   /* as Due inRooms */
    if (only.length && only.indexOf(dog.area_id || '') < 0) return false;
    return true;
  }

  /** Every check_type row of this check (its versions and copies); the source's own row when the list has none. */
  function familyRows(source, ctx) {
    var ids = {};
    (source.typeIds || []).forEach(function (id) { ids[str(id)] = 1; });
    var rows = ((ctx && ctx.types) || []).filter(function (t) { return t && ids[str(t.id)]; });
    return rows.length ? rows : (source.type ? [source.type] : []);
  }
  /**
   * Is this check in force on `iso`? The job calendar's inForce (job-calendar.js): per type_key, the latest row with
   * effective_from on or before the day and no to_date before it, and that row is not switched off. A row with no
   * effective_from counts from the start (as Due.mainOf reads it). No rows at all: in force, as before.
   * A day before the check started is never "missed", on the print or in the Checks register.
   */
  function inForceOn(rows, iso) {
    if (!rows || !rows.length) return true;
    var best = {};
    rows.forEach(function (r) {
      var f = str(r.effective_from).slice(0, 10), t = str(r.to_date).slice(0, 10);
      if ((f && f > iso) || (t && t < iso)) return;
      var k = canonKey(r.type_key) || str(r.id), cur = best[k];
      if (!cur || f >= str(cur.effective_from).slice(0, 10)) best[k] = r;
    });
    return Object.keys(best).some(function (k) { return str(best[k].active).toLowerCase() !== 'false'; });
  }
  /** A young dog on an adults-only check that day (Due.isJuvenile, as the job calendar's dogsOn): not owed that day. */
  function youngOn(type, row, iso, ctx) {
    if (!adultsOnlyType(type) || !Due || !Due.isJuvenile) return false;
    var rules = (ctx && (ctx.rules || (ctx.tables || {})['BLD-breeding_rule.csv'])) || [];
    return Due.isJuvenile({ kind: row.kind, dob: row.dob }, iso, rules);
  }

  /** The day the daily run starts. A gap of more than 60 days means the earlier entries did not start it. */
  function trackedFrom(dates) {
    var seen = {}, list = [];
    (dates || []).forEach(function (d) {
      d = str(d).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && !seen[d]) { seen[d] = 1; list.push(d); }
    });
    list.sort();
    if (!list.length) return '';
    function num(iso) { return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000; }
    var start = list[0], prev = num(list[0]);
    for (var i = 1; i < list.length; i++) {
      var n = num(list[i]);
      if (n - prev > 60) start = list[i];
      prev = n;
    }
    return start;
  }

  function goneOcc(r) {
    var k = str(r.off_site_kind).toLowerCase(), c = str(r.classification).toLowerCase();
    return k === 'sold' || k === 'owned_by_family' || k === 'deceased' || c === 'sold' || c === 'collected' || c === 'deceased';
  }
  /** On site at some point from `start` to `end` (ISO days, both counted). The day moved in and the day moved out both
      count. With no occupancy rows, the subject's current on-site flag is used. */
  function onSiteBetween(dog, start, end, ctx) {
    if (!dog) return false;
    var all = rowsOf(ctx, 'BLD-occupancy.csv');
    if (!all.length) return !!dog.onSite;
    return spansHit(all.filter(function (r) { return str(r.subject_id) === str(dog.id); }), start, end);
  }
  function spansHit(mine, start, end) {
    return mine.some(function (r) {
      if (goneOcc(r)) return false;
      var inn = str(r.moved_in).slice(0, 10), out = str(r.moved_out).slice(0, 10);
      if (inn && inn > end) return false;
      if (out && out < start) return false;
      return true;
    });
  }
  /** Each day of `days` -> on site that day. */
  function onSiteDays(dog, days, ctx) {
    var all = rowsOf(ctx, 'BLD-occupancy.csv'), out = {};
    var mine = all.length ? all.filter(function (r) { return str(r.subject_id) === str(dog.id); }) : null;
    days.forEach(function (iso) { out[iso] = mine ? spansHit(mine, iso, iso) : !!dog.onSite; });
    return out;
  }
  /** On site during YYYY-MM. */
  function onSiteIn(dog, ym, ctx) {
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1;
    return onSiteBetween(dog, ym + '-01', isoDay(y, m, daysIn(y, m)), ctx);
  }
  function reqRows(ctx) {
    return (ctx && (ctx.requirements || ((ctx.tables || {})['BLD-requirement.csv']))) || [];
  }
  function nonRoom(a) {
    if (!a) return true;
    if (a.room === false || a.dogs === false) return true;
    var k = str(a.kind || a.grouping).toLowerCase(), u = str(a.use).toLowerCase();
    return /^(corridor|corridors|field|fields|hall|site)$/.test(k) || /^(corridor|corridors|field|fields|hall|site)$/.test(u) || /corridor/.test(k) || /corridor/.test(u);
  }
  function needOn(rows, type, id, day, absent) {
    var mine = [];
    (rows || []).forEach(function (r) {
      if (!r || r.need_type !== type || str(r.target_id) !== str(id)) return;
      if (r.target_table && r.target_table !== 'area') return;
      mine.push(r);
    });
    if (!mine.length) return absent;
    return mine.some(function (r) {
      var f = str(r.from_date).slice(0, 10), t = str(r.to_date).slice(0, 10);
      return (!f || f <= day) && (!t || t >= day);
    });
  }
  /** How room.empty rows are read on `day`, as BLDNeeds.newestReading: rule room.empty.reading = newest_row in force that day. */
  function newestReading(rules, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (!r || str(r.rule_key).trim() !== 'room.empty.reading') return;
      var f = str(r.effective_from).slice(0, 10), t = str(r.to_date).slice(0, 10);
      if (!f || f > day || (t && t < day)) return;
      if (!best || f >= str(best.effective_from).slice(0, 10)) best = r;
    });
    return !!best && str(best.value).trim().toLowerCase() === 'newest_row';
  }
  function rulesOf(ctx) { return (ctx && (ctx.rules || (ctx.tables || {})['BLD-breeding_rule.csv'])) || []; }
  /** room.empty on `day`: from the day the newest-row reading is in force, the newest row decides (BLDNeeds.latestSays): the
      latest from_date on or before the day, a tie to the later row. Before it, any row covering the day. */
  function emptyNeedOn(rows, id, day, rules) {
    if (!newestReading(rules, day)) return needOn(rows, 'room.empty', id, day, false);
    var best = null, bestFrom = '';
    (rows || []).forEach(function (r) {
      if (!r || r.need_type !== 'room.empty' || str(r.target_id) !== str(id) || (r.target_table && r.target_table !== 'area')) return;
      var f = str(r.from_date).slice(0, 10);
      if (f && f > day) return;
      if (best === null || f >= bestFrom) { best = r; bestFrom = f; }
    });
    var t = best ? str(best.to_date).slice(0, 10) : '';
    return !!best && (!t || t >= day);
  }
  function monthProbe(ym, today) {
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1;
    var day = isoDay(y, m, Math.min(daysIn(y, m), 28));
    today = str(today).slice(0, 10);
    if (today && day > today) return today.slice(0, 7) === ym ? today : ym + '-01';
    return day;
  }
  /** One row per active room id. Retired, empty and non-room kinds are left out (keepEmpty: an empty room stays, for the
      temperatures sheet, which prints it as empty). Names that clash get a suffix. */
  function activeAreas(ctx, ym, keepEmpty) {
    var day = monthProbe(ym, ctx && ctx.today), req = reqRows(ctx), byId = {}, order = [];
    (ctx.areas || []).forEach(function (a) {
      var id = str(a && a.id);
      if (!id || byId[id] || nonRoom(a)) return;
      var tagged = req.some(function (r) {
        return r && str(r.target_id) === id && (r.need_type === 'room.in_use' || r.need_type === 'room.empty' || r.need_type === 'room.no_dogs');
      });
      var inUse = tagged ? needOn(req, 'room.in_use', id, day, true) : (a.onSite === true && a.retired !== true);
      var empty = (tagged && emptyNeedOn(req, id, day, rulesOf(ctx))) || a.empty === true;
      var noDogs = (tagged && needOn(req, 'room.no_dogs', id, day, false)) || a.room === false || a.dogs === false;
      if (!inUse || (empty && !keepEmpty) || noDogs) return;
      byId[id] = { id: id, name: str(a.name || a.code) || areaName(ctx, id) || 'Room' };
      order.push(id);
    });
    var used = {};
    return order.map(function (id) {
      var row = byId[id], base = row.name || 'Room', name = base, n = 2;
      while (used[name]) { name = base + ' (' + n + ')'; n++; }
      used[name] = 1;
      row.name = name;
      return row;
    });
  }

  /**
   * The days a daily check was owed and has no record, for the Checks register (registers audit, 2 Dec 2026; the owner
   * may turn this off). From the same grids as the year pack, so paper and register agree. Days before `before` only (the
   * day in progress is not missed yet). Returns [{date, check_type_id, label, sid, area_id, name}], oldest first.
   */
  function missedFor(ctx, ym, before) {
    var out = [], stop = str(before || ctx.today).slice(0, 10);
    catalogue(ctx).forEach(function (s) {
      if (s.kind !== 'check' || !(s.layout === 'dogs' || s.layout === 'areas' || s.layout === 'site')) return;
      var g = gridMonth(s, ym, ctx), tid = (s.typeIds || [])[0] || '';
      if (g.untracked) return;
      g.rows.forEach(function (r) {
        g.days.forEach(function (iso) {
          if (g.marks[r.id][iso] !== 'miss' || (stop && iso >= stop)) return;
          out.push({ date: iso, check_type_id: tid, label: s.label, sid: s.layout === 'dogs' ? r.id : '', area_id: s.layout === 'areas' ? r.id : '', name: s.layout === 'site' ? '' : r.name });
        });
      });
    });
    return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  /** One month grid: {rows, days, marks, notes, entries, untracked}. */
  function gridMonth(source, ym, ctx) {
    var type = source.type || {}, all = logsFor(source, ctx), mine = all.filter(function (l) { return l.date && l.date.slice(0, 7) === ym; });
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1, n = daysIn(y, m), days = [];
    for (var d = 1; d <= n; d++) days.push(isoDay(y, m, d));
    var axis = source.layout, byId = {}, order = [];
    function add(id, name, expected, dob, kind) {
      if (!id || byId[id]) { if (id && byId[id] && expected) byId[id].expected = true; return; }
      byId[id] = { id: id, name: name, expected: !!expected, dob: dob || '', kind: kind || '' };
      order.push(id);
    }
    var today = str(ctx.today).slice(0, 10);
    if (axis === 'dogs') {
      (ctx.dogs || []).forEach(function (dog) {
        if (!onSiteIn(dog, ym, ctx) || !expectedDog(type, dog, today, ctx.areas)) return;
        add(dog.id, dog.name || dogName(ctx, dog.id), true, dog.dob, dog.kind);
        byId[dog.id].here = onSiteDays(dog, days, ctx);
      });
    } else if (axis === 'areas') {
      activeAreas(ctx, ym).forEach(function (a) { add(a.id, a.name, true, ''); });
    } else if (axis === 'items') {
      (ctx.items || []).forEach(function (it) { if (it.onSite) add(it.id, it.name || itemName(ctx, it.id), true, ''); });
      mine.forEach(function (l) { var id = str(l.row.item_id); if (id) add(id, itemName(ctx, id), false, ''); });
    } else {
      add('site', 'Whole site', true, '');
    }
    order.sort(function (a, b) { return byId[a].name < byId[b].name ? -1 : byId[a].name > byId[b].name ? 1 : 0; });
    var first = trackedFrom(all.map(function (l) { return l.date; })), marks = {}, notes = [], entries = [];
    var fam = familyRows(source, ctx), inForce = {};
    days.forEach(function (iso) { inForce[iso] = inForceOn(fam, iso); });
    var owed = {}, setRows = rowsOf(ctx, 'BLD-check_setting.csv');
    days.forEach(function (iso) { owed[iso] = !Due || !Due.owedDaily || Due.owedDaily(fam, setRows, iso); });
    order.forEach(function (id) {
      marks[id] = {};
      days.forEach(function (iso) {
        var hit = mine.filter(function (l) {
          if (l.date !== iso) return false;
          if (axis === 'dogs') return (l.dogs || []).indexOf(id) >= 0;
          if (axis === 'areas') return str(l.row.area_id) === id;
          if (axis === 'items') return str(l.row.item_id) === id;
          return true;
        }).map(function (l) { return axis === 'dogs' && l.concern && l.concern[id] ? Object.assign({}, l, { outcome: 'concern' }) : l; });
        var born = byId[id].dob && iso < String(byId[id].dob).slice(0, 10);
        var away = axis === 'dogs' && byId[id].here && !byId[id].here[iso];   // not on site that day: before arrival, after leaving
        var required = byId[id].expected && !born && !away && iso <= today && !!first && iso >= first && inForce[iso] && owed[iso]
          && !(axis === 'dogs' && youngOn(type, byId[id], iso, ctx));
        var mark = markOf(hit, required);
        /* a whole-site job done n times a day is part done until it has n rows that day */
        if (axis === 'site' && mark === 'tick' && Due && Due.timesPerDay) {
          var times = Due.timesPerDay((ctx.rules || (ctx.tables || {})['BLD-breeding_rule.csv']) || [], str(type.type_key), iso, {});
          var done = hit.filter(function (l) { return l.outcome === 'ok' || l.outcome === 'done' || l.outcome === 'recorded' || l.outcome === ''; }).length;
          if (times > 1 && done < times) mark = 'part';
        }
        marks[id][iso] = mark;
        hit.forEach(function (l) {
          var whoBits = [who(l.row.taken_by), l.time ? ampm(l.time) : ''].filter(Boolean).join(' ');   // the full name, never initials (Steward, 9 Dec 2026)
          entries.push({ date: iso, name: byId[id].name, who: whoBits });
        });
      });
    });
    var end = days.length ? days[days.length - 1] : ym + '-01';
    var untracked = !!first && end < first;
    var asNeeded = !days.some(function (iso) { return owed[iso]; });
    return { rows: order.map(function (id) { return byId[id]; }), days: days, marks: marks, notes: notes, entries: entries, untracked: untracked, asNeeded: asNeeded };
  }

  function checkLine(l, ctx) {
    var r = l.row;
    var what = [r.subject_id ? dogName(ctx, r.subject_id) : '', r.area_id ? areaName(ctx, r.area_id) : '', r.litter_id ? litterName(ctx, r.litter_id) : '', r.item_id ? itemName(ctx, r.item_id) : '', clean(r.item), clean(r.amount)].filter(Boolean).join(', ');
    if (!r.subject_id && (l.dogs || []).length) what = [l.dogs.map(function (id) { return dogName(ctx, id); }).join(', ')].concat(what ? [what] : []).join(', ');   // a round row names its dogs
    return { date: l.date, time: l.time, what: what || 'Whole site', who: who(r.taken_by), outcome: RESULT[l.outcome] || l.outcome || '', note: l.note };
  }

  /* ---- other tables ---------------------------------------------------- */

  var LIST5 = [['date', 'Date'], ['what', 'What'], ['who', 'Who'], ['outcome', 'Outcome'], ['note', 'Note']];

  function looseLine(row, ctx) {
    var w = dateOf(row);
    var bits = [];
    ['item', 'product', 'product_shorthand', 'test', 'kind', 'event_kind', 'label', 'wording_as_given', 'what_happened', 'title', 'name', 'marker_code', 'genotype', 'method', 'diseases_covered'].forEach(function (k) {
      if (secretKey(k)) return;
      var v = clean(row[k]); if (/^(wording_as_given|what_happened)$/.test(k) && typeof BLDShowNote !== 'undefined') v = BLDShowNote.human(v);
      if (v && bits.indexOf(v) < 0) bits.push(v);
    });
    var whoV = who(pick(row, ['taken_by', 'given_by', 'recorded_by', 'administered_by', 'verified_by', 'noticed_by', 'set_by', 'vet_name', 'practice']));
    var outcome = clean(pick(row, ['outcome', 'result', 'grade', 'status', 'state', 'interpretation']));
    var note = clean(pick(row, ['note', 'notes', 'mitigation_note', 'reason', 'action_taken', 'action_agreed', 'outcome_summary']));
    var what = [row.subject_id ? dogName(ctx, row.subject_id) : '', row.dam_subject_id ? dogName(ctx, row.dam_subject_id) : '', row.area_id ? areaName(ctx, row.area_id) : '', row.item_id ? itemName(ctx, row.item_id) : ''].concat(bits).filter(Boolean).join(', ');
    return { date: w.date, time: w.time, what: what, who: whoV, outcome: outcome, note: note, _undated: !w.date };
  }

  function tableLines(source, ctx, every) {
    var id = source.id, rows = [];
    if (id === 'items') return itemLines(ctx);
    if (id === 'credential') return credentialLines(ctx);
    if (id === 'microchip') rows = rowsOf(ctx, 'BLD-microchip.csv');
    else if (id === 'microchip_registration') rows = rowsOf(ctx, 'BLD-microchip_registration.csv');
    else if (id === 'fit_to_breed') rows = rowsOf(ctx, 'BLD-fit_to_breed.csv');
    else if (id === 'weight') rows = rowsOf(ctx, 'BLD-weight.csv');
    else if (id === 'vaccination') {
      var all = rowsOf(ctx, 'BLD-vaccination.csv'), now = Due.standingRows ? Due.standingRows(all) : all;
      if (!every) rows = now;
      else return all.map(function (r) { var l = shaped(id, r, ctx); if (now.indexOf(r) < 0) l.note = [l.note, 'replaced by a newer entry'].filter(Boolean).join(', '); return l; });
    }
    else if (id === 'health_screen') rows = rowsOf(ctx, 'BLD-health_screen.csv');
    else if (id === 'clinical_note') rows = rowsOf(ctx, 'BLD-clinical_note.csv');
    else if (id === 'dna_result') rows = rowsOf(ctx, 'BLD-dna_result.csv');
    else if (id === 'litter') rows = rowsOf(ctx, 'BLD-litter.csv');
    else if (id === 'mating') rows = rowsOf(ctx, 'BLD-mating.csv');
    else if (id === 'sale') rows = rowsOf(ctx, 'BLD-sale.csv');
    else if (id === 'visit') rows = rowsOf(ctx, 'BLD-visit.csv');
    else if (id === 'finding') rows = rowsOf(ctx, 'BLD-finding.csv');
    else if (id === 'inspection') rows = rowsOf(ctx, 'BLD-inspection.csv');
    else if (id === 'deviation') rows = rowsOf(ctx, 'BLD-deviation.csv');
    else if (id === 'verification') rows = rowsOf(ctx, 'BLD-verification.csv');
    else if (id === 'area_reading') {   // a reading a correction replaces is left out; the correction stands for it (17 Dec 2026)
      var gone = {}, byId = {}, all = rowsOf(ctx, 'BLD-area_reading.csv');
      all.forEach(function (r) { byId[str(r.id)] = r; if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
      rows = all.filter(function (r) { return !gone[str(r.id)]; }).map(function (r) {
        // a correction with no period_start keeps its original's slot, as on the printed sheet (Bugbot on #1465)
        var o = r, k = 0;
        while (!str(o.period_start) && str(o.corrects_id) && byId[str(o.corrects_id)] && k++ < 20) o = byId[str(o.corrects_id)];
        return o === r || !str(o.period_start) ? r : Object.assign({}, r, { period_start: o.period_start });
      });
    }
    else if (id === 'outdoor_temp') rows = rowsOf(ctx, 'BLD-outdoor_temp.csv');
    else if (id === 'occupancy') rows = rowsOf(ctx, 'BLD-occupancy.csv');
    else if (id === 'stock_level') rows = rowsOf(ctx, 'BLD-stock_level.csv');
    else if (id === 'checklist_instance') rows = rowsOf(ctx, 'BLD-checklist_instance.csv');
    return rows.map(function (r) { return shaped(id, r, ctx); });
  }

  function shaped(id, r, ctx) {
    var base = looseLine(r, ctx);
    if (id === 'microchip') {
      base.what = [dogName(ctx, r.subject_id), pick(r, ['chip_number', 'number', 'chip', 'microchip_number'])].filter(Boolean).join(', ');
      base.outcome = pick(r, ['status', 'state']);
    } else if (id === 'microchip_registration') {
      /* The registration row points at a chip (microchip_id). The number and the dog live on that chip row. */
      var chip = null;
      rowsOf(ctx, 'BLD-microchip.csv').forEach(function (c) { if (str(c.id) === str(r.microchip_id)) chip = c; });
      var wreg = london(r.registered_on || r.from_date);
      base.date = wreg.date; base.time = wreg.time; base._undated = !wreg.date;
      var sid = str(r.subject_id) || (chip ? str(chip.subject_id) : '');
      var num = pick(r, ['chip_number', 'number', 'chip', 'microchip_number']) || (chip ? pick(chip, ['chip_number', 'number', 'chip', 'microchip_number']) : '');
      base.what = [sid ? dogName(ctx, sid) : '', num, pick(r, ['registry', 'database', 'registered_with'])].filter(Boolean).join(', ');
      base.outcome = pick(r, ['status', 'state']);
    } else if (id === 'health_screen') {
      base.what = [dogName(ctx, r.subject_id), pick(r, ['test', 'screen'])].filter(Boolean).join(', ');
      base.outcome = pick(r, ['grade', 'result']);
      base.who = who(pick(r, ['attributed_to', 'taken_by']));
      base.note = [pick(r, ['certainty']), pick(r, ['note', 'notes'])].filter(Boolean).join(' ');
    } else if (id === 'fit_to_breed') {
      var w = london(r.assessed_on || r.done_on);
      base.date = w.date; base.time = w.time; base._undated = !w.date;
      base.what = [dogName(ctx, r.subject_id), pick(r, ['vet_name', 'vet'])].filter(Boolean).join(', ');
      base.outcome = pick(r, ['outcome', 'result']);
      base.note = [pick(r, ['note', 'notes']), pick(r, ['valid_until']) ? 'valid until ' + pick(r, ['valid_until']) : ''].filter(Boolean).join(' ');
    } else if (id === 'weight') {
      var kg = pick(r, ['weight_kg', 'kg']), unit = pick(r, ['unit']) || 'kg';
      base.what = dogName(ctx, r.subject_id);
      base.outcome = kg ? (kg + (kg.indexOf(unit) < 0 ? ' ' + unit : '')) : '';
      base.note = [pick(r, ['body_condition_score']) ? 'condition ' + pick(r, ['body_condition_score']) : '', pick(r, ['note', 'notes'])].filter(Boolean).join(' ');
    } else if (id === 'vaccination') {
      base.what = [dogName(ctx, r.subject_id), pick(r, ['product_shorthand', 'product']), pick(r, ['diseases_covered'])].filter(Boolean).join(', ');
      base.who = who(pick(r, ['administered_by', 'practice', 'taken_by']));
      base.note = [pick(r, ['note', 'notes']), str(r.voided_on) ? 'voided ' + str(r.voided_on) : '', pick(r, ['next_due_on_card']) ? 'next due ' + pick(r, ['next_due_on_card']) : ''].filter(Boolean).join(' ');
    } else if (id === 'litter') {
      var bw = london(r.born_on || r.whelped_on);
      base.date = bw.date; base.time = ''; base._undated = !bw.date;
      base.what = ['dam ' + dogName(ctx, r.dam_subject_id), r.sire_subject_id ? 'sire ' + dogName(ctx, r.sire_subject_id) : ''].filter(Boolean).join(', ');
      base.note = pick(r, ['notes', 'note']);
    } else if (id === 'mating') {
      base.what = ['dam ' + dogName(ctx, r.dam_subject_id), r.sire_subject_id ? 'sire ' + dogName(ctx, r.sire_subject_id) : '', pick(r, ['method'])].filter(Boolean).join(', ');
      base.note = [pick(r, ['notes', 'note']), pick(r, ['due_from_this_mating']) ? 'due ' + pick(r, ['due_from_this_mating']) : ''].filter(Boolean).join(' ');
    } else if (id === 'area_reading') {
      var rw = london(r.period_start || r.taken_at);
      base.date = rw.date; base.time = rw.time; base._undated = !rw.date;
      base.what = [areaName(ctx, r.area_id), (pick(r, ['min_c']) || pick(r, ['min_temp'])) ? (pick(r, ['min_c']) || pick(r, ['min_temp'])) + '\u2013' + (pick(r, ['max_c']) || pick(r, ['max_temp']) || '') + ' \u00b0C' : '', pick(r, ['spot_c']) ? 'bed ' + pick(r, ['spot_c']) : ''].filter(Boolean).join(', ');
      base.who = who(r.taken_by);
      base.outcome = /^(yes|true)$/i.test(str(r.room_empty)) ? 'room empty' : (str(r.in_range).toLowerCase() === 'false' || str(r.compliant).toLowerCase() === 'false' ? 'outside' : '');
      base.note = pick(r, ['mitigation_note', 'note']);
    } else if (id === 'outdoor_temp') {
      base.what = [pick(r, ['min_temp']), pick(r, ['max_temp'])].filter(Boolean).join('\u2013') + (pick(r, ['min_temp']) || pick(r, ['max_temp']) ? ' \u00b0C' : '');
      base.outcome = pick(r, ['reading_kind', 'kind']);
      base.note = pick(r, ['phrase', 'note']);
    } else if (id === 'visit') {
      if (str(r.status).toLowerCase() === 'booked' || str(r.status).toLowerCase() === 'cancelled') base._skip = true;
      base.what = [dogName(ctx, r.subject_id), pick(r, ['kind']), pick(r, ['start_time']), pick(r, ['reason'])].filter(Boolean).join(', ');
      base.outcome = pick(r, ['status']);
      base.note = pick(r, ['note', 'notes']);
    } else if (id === 'occupancy') {
      base.what = [dogName(ctx, r.subject_id), areaName(ctx, r.area_id)].filter(Boolean).join(', ');
      base.note = [pick(r, ['moved_out']) ? 'moved out ' + pick(r, ['moved_out']) : '', pick(r, ['classification_note', 'note'])].filter(Boolean).join(' ');
    } else if (id === 'sale') {
      base.what = dogName(ctx, r.subject_id);
      base.outcome = [str(r.seen_with_dam) ? 'seen with dam ' + str(r.seen_with_dam) : '', str(r.vet_record_given) ? 'vet record ' + str(r.vet_record_given) : ''].filter(Boolean).join(', ');
      base.note = pick(r, ['notes', 'note']);
    }
    return base;
  }

  /* An item's main photo beside its row (1 Dec 2026): ctx.itemPhoto(id) gives the Drive id of the chosen main, else the latest
     gallery photo. The page fills <img data-photo-drive> with its signed-in loader before printing; no photo = empty. */
  function itemPhoto(ctx, id) {
    var d = ctx && ctx.itemPhoto && id ? str(ctx.itemPhoto(str(id))) : '';
    return d ? '<img data-photo-drive="' + e(d) + '" alt="">' : '';
  }

  function itemLines(ctx) {
    var types = {};
    (ctx.types || []).forEach(function (t) { types[str(t.id)] = t; });
    var readings = {};
    var replacedReading = {};
    rowsOf(ctx, 'BLD-readings.csv').forEach(function (r) { if (str(r.corrects_id)) replacedReading[str(r.corrects_id)] = 1; });
    rowsOf(ctx, 'BLD-readings.csv').forEach(function (r) {
      if (replacedReading[str(r.id)]) return;
      var id = str(r.check_log_id);
      if (!id) return;
      var bit = [clean(r.label || r.key), clean(r.value), clean(r.unit)].filter(Boolean).join(' ');
      if (bit) (readings[id] = readings[id] || []).push(bit);
    });
    return logsFor({ typeIds: Object.keys(types) }, ctx)
      .filter(function (l) { return str(l.row.item_id) || (types[str(l.row.check_type_id)] && types[str(l.row.check_type_id)].target === 'item'); })
      .map(function (l) {
        var line = checkLine(l, ctx);
        var rd = (readings[str(l.row.id)] || []).join('; ');
        if (rd) line.note = [line.note, rd].filter(Boolean).join(' ');
        var t = types[str(l.row.check_type_id)];
        if (t && str(t.label)) line.what = [itemName(ctx, l.row.item_id), str(t.label)].filter(Boolean).join(', ');
        line._photo = itemPhoto(ctx, l.row.item_id);
        return line;
      });
  }

  function credentialLines(ctx) {
    var cred = {};
    rowsOf(ctx, 'BLD-credential.csv').forEach(function (r) { if (!secretKey('label')) cred[str(r.id)] = r; });
    var vers = rowsOf(ctx, 'BLD-credential_version.csv');
    if (!vers.length) return rowsOf(ctx, 'BLD-credential.csv').map(function (r) { return looseLine(r, ctx); });
    return vers.map(function (r) {
      var c = cred[str(r.credential_id)] || {};
      var line = looseLine(r, ctx);
      var w = london(r.from_date);
      line.date = w.date; line._undated = !w.date;
      line.what = [clean(c.label), r.area_id ? areaName(ctx, c.area_id || r.area_id) : ''].filter(Boolean).join(', ');
      // the record fact only: a stored source tag names the app, and no app or tool name goes in a print or export (Steward, 9 Dec 2026)
      line.note = pick(r, ['to_date']) ? 'until ' + pick(r, ['to_date']) : '';
      return line;
    });
  }

  function columnsFor(source) {
    if (source.kind === 'meds') return null;   // the medicines register supplies its own
    return LIST5;
  }
  /** Printed columns: the item list gets a Photo column first when the page can give item photos (never in the CSV). */
  function printCols(source, ctx) {
    var cols = (columnsFor(source) || LIST5).filter(function (c) { return !noteCol(c); });
    return source && source.id === 'items' && ctx && ctx.itemPhoto ? [['_photo', 'Photo']].concat(cols) : cols;
  }

  /* ---- pages ----------------------------------------------------------- */

  /** The kennel name from the page, a Settings row, or the tenant row. A licence number is never used. */
  function kennelName(ctx) {
    ctx = ctx || {};
    function ok(v) { v = str(v); if (!v || /licen[cs]e/i.test(v)) return ''; return v; }
    var direct = ok(ctx.kennel);
    if (direct) return direct;
    var tables = ctx.tables || {}, today = str(ctx.today).slice(0, 10);
    var want = { 'kennel.name': 1, 'kennel_name': 1, 'business.name': 1, 'print.kennel': 1 };
    var best = null;
    (tables['BLD-breeding_rule.csv'] || ctx.rules || []).forEach(function (r) {
      var k = str(r.rule_key);
      if (!want[k] || /licen[cs]e/i.test(k)) return;
      var v = ok(r.value);
      if (!v) return;
      var from = str(r.effective_from);
      if (from && today && from > today) return;
      if (str(r.to_date) && today && str(r.to_date) < today) return;
      if (!best || from >= str(best.effective_from)) best = r;
    });
    if (best) return ok(best.value);
    var t = (tables['BLD-tenant.csv'] || [])[0] || {};
    var cols = ['trading_name', 'display_name', 'legal_name', 'kennel_name', 'business_name', 'name'];
    for (var i = 0; i < cols.length; i++) { var v = ok(t[cols[i]]); if (v) return v; }
    return '';
  }
  function head(kennel, title, sub) {
    var name = str(kennel);
    var left = name ? name + ' \u00b7 ' + title : title;
    return '<div class="yp-head" data-kennel="' + (name ? 'set' : 'missing') + '"><b>' + e(left) + '</b><span>' + e(sub) + '</span></div>';
  }
  function foot(printed) {
    return '<div class="yp-foot"><span>Printed ' + e(printed || '') + '</span></div>';   // records only: no sign-off line (owner print rules, 8 Dec 2026)
  }
  function pageOpen(source, ym, layout) {
    return '<section class="yp-page" data-yp-page data-yp-id="' + e(source.id) + '" data-month="' + e(ym) + '" data-layout="' + e(layout) + '">';
  }
  /** Heading stays with the first paragraph. The rest flows, and a new page starts only when the page is full. */
  function sheet(source, ym, layout, kennel, label, sub, body, printed) {
    var rest = body || '', lead = '';
    var m = /^\s*(<p\b[\s\S]*?<\/p>)/.exec(rest);
    if (m) { lead = m[1]; rest = rest.slice(m[0].length); }
    return pageOpen(source, ym, layout)
      + '<div class="yp-stick">' + head(kennel, label, sub) + lead + '</div>'
      + rest + foot(printed) + '</section>';
  }

  /* The name column fits its longest name on one line (owner print rules, 8 Dec 2026): about 1.7 mm a character at 8px,
     at most 70 mm; past that the name font shrinks (never under 5.5px) instead of wrapping. */
  function nameCol(names, ph) {
    var len = 4;
    (names || []).forEach(function (n) { len = Math.max(len, String(n || '').length); });
    var want = len * 1.7 + 3 + (ph ? ph + 1 : 0), mm = Math.min(70, Math.max(16, want));
    var fs = want > 70 ? Math.max(5.5, 8 * 70 / want) : 8;
    return { mm: mm, fs: fs.toFixed(2), cols: function (days) {
      return '<colgroup><col style="width:' + mm.toFixed(1) + 'mm">' + new Array(days + 1).join('<col>') + '</colgroup>';
    } };
  }

  function gridHtml(source, g, ctx) {
    var counts = { tick: 0, part: 0, concern: 0, miss: 0, nn: 0 };
    var colW = (PAGE_W - nameCol(g.rows.map(function (r) { return r.name; }), 0).mm) / Math.max(1, g.days.length);
    var rowH = (BODY_H - 4) / Math.max(1, g.rows.length + 1);
    var fs = Math.max(4.5, Math.min(8, colW * 3.78 / 1.4, rowH * 3.78 / 1.3));
    // item photos fit inside the row height (at most 12 mm), so they add no pages; under 4 mm they are left out
    var ph = source.layout === 'items' && ctx && ctx.itemPhoto ? Math.min(12, rowH - 1) : 0;
    if (ph < 4) ph = 0;
    if (!g.rows.length) return '';
    var nc = nameCol(g.rows.map(function (r) { return r.name; }), ph);
    var h = '<table class="yp-t" style="--fs:' + fs.toFixed(2) + 'px;--nfs:' + nc.fs + 'px' + (ph ? ';--ph:' + ph.toFixed(1) + 'mm' : '') + '">' + nc.cols(g.days.length) + '<thead><tr><th>' + (source.layout === 'dogs' ? 'Dog' : source.layout === 'areas' ? 'Area' : source.layout === 'items' ? 'Item' : '') + '</th>';
    g.days.forEach(function (iso) { h += '<th>' + Number(iso.slice(8)) + '</th>'; });
    h += '</tr></thead><tbody>';
    g.rows.forEach(function (row) {
      h += '<tr><th>' + (ph ? '<span class="yp-ph">' + itemPhoto(ctx, row.id) + '</span>' : '') + e(row.name) + '</th>';
      g.days.forEach(function (iso) {
        var mark = (g.marks[row.id] || {})[iso] || '';
        if (counts[mark] != null) counts[mark]++;
        h += '<td class="m-' + (mark || 'blank') + '" data-day="' + e(iso) + '" data-mark="' + e(mark) + '">' + (MARK[mark] || '') + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table>';
    h += '<p class="yp-tot" data-yp-totals>Done <b>' + counts.tick + '</b> \u00b7 part <b>' + counts.part + '</b> \u00b7 concern <b>' + counts.concern + '</b> \u00b7 missed <b>' + counts.miss + '</b>' + (counts.nn ? ' \u00b7 NN = not needed <b>' + counts.nn + '</b>' : '') + '</p>';   // the key line appears only when an NN is shown
    if (g.entries && g.entries.length) {
      h += '<ul class="yp-log">';
      g.entries.forEach(function (en) {
        h += '<li>' + e([ymd(en.date), en.name, en.who].filter(Boolean).join(' \u00b7 ')) + '</li>';
      });
      h += '</ul>';
    }
    return h;
  }

  function listHtml(cols, lines, cell) {
    if (!lines.length) return '';
    var grow = cols.some(function (c) { return c[0] === 'what'; }) ? 'what' : '';
    var cls = function (c) { return c[0] === grow ? ' class="yp-grow"' : ''; };
    var h = '<table class="yp-list' + (grow ? '' : ' yp-hug') + '"><thead><tr>' + cols.map(function (c) { return '<th scope="col"' + cls(c) + '>' + e(c[1]) + '</th>'; }).join('') + '</tr></thead><tbody>';
    lines.forEach(function (l) {
      h += '<tr>' + cols.map(function (c) {
        if (c[0] === '_photo') return '<td class="yp-phc">' + (l._photo || '') + '</td>';   // built by itemPhoto, already escaped
        var v = cell ? cell(l, c[0]) : (l[c[0]] || '');
        return '<td' + cls(c) + '>' + e(v) + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }

  /* "14:05" as people read it: "2:05 PM". Anything else is returned as it is. */
  function ampm(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); if (!m) return t; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + (h < 12 ? ' AM' : ' PM'); }
  function showLine(l) {
    var d = l.date && /^\d{4}-\d{2}-\d{2}$/.test(l.date) ? ymd(l.date) : (l.date || '');
    return { date: d + (l.time ? ' ' + ampm(l.time) : ''), what: l.what || '', who: l.who || '', outcome: l.outcome || '', _photo: l._photo || '' };
  }
  /** A line with nothing to show in any printed column is not a record: it prints no row and adds nothing to Entries. */
  function filled(cols, cell) {
    return function (l) {
      return cols.some(function (c) { return c[0] !== '_photo' && str(cell ? cell(l, c[0]) : l[c[0]]) !== ''; });
    };
  }
  function listPage(source, ym, lines, ctx, cols, cell) {
    cols = (cols || []).filter(function (c) { return !noteCol(c); });
    var shown = (cell ? lines : lines.map(showLine)).filter(filled(cols, cell));
    if (!shown.length) return '';
    var title = monthWords(ym);
    var body = listHtml(cols, shown, cell);
    var n = '<p class="yp-tot" data-yp-totals>Entries <b>' + shown.length + '</b></p>';
    return sheet(source, ym, 'list', ctx.kennel, source.label, title, body + n, ctx.printed);
  }

  /**
   * The pages for a choice: {period:'month'|'year', year, month:0-11, ids:[source id], today}.
   * ctx: kennel, printed, today, types, logs, tables, dogs, areas, items, dogName, areaName, itemName, litterName,
   *      meds: function(ym) -> {columns, lines, cell} | null
   */
  /** One month of room temperatures: each room, each day, the lowest and the highest. One sheet, not one row per reading. */
  function tempMonth(ym, ctx) {
    var y = parseInt(ym.slice(0, 4), 10), m = parseInt(ym.slice(5, 7), 10) - 1, n = daysIn(y, m), days = [];
    for (var d = 1; d <= n; d++) days.push(isoDay(y, m, d));
    var byArea = {}, order = [];
    function room(id) {
      if (!id) return null;
      if (!byArea[id]) { byArea[id] = { id: id, name: areaName(ctx, id) || id, days: {} }; order.push(id); }
      return byArea[id];
    }
    var allowed = {};
    activeAreas(ctx, ym, true).forEach(function (a) { allowed[a.id] = a.name; room(a.id); if (byArea[a.id]) byArea[a.id].name = a.name; });
    var readings = rowsOf(ctx, 'BLD-area_reading.csv'), gone = {}, byId = {};
    readings.forEach(function (r) { byId[str(r.id)] = r; if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
    readings.forEach(function (r) {
      if (str(r.linked_from) || gone[str(r.id)]) return;   // a corrected reading: only its correction counts
      var o = r, k = 0;
      while (!str(o.period_start) && str(o.corrects_id) && byId[str(o.corrects_id)] && k++ < 20) o = byId[str(o.corrects_id)];   // a correction keeps its original's slot
      var day = london(o.period_start || r.period_start || r.taken_at || r.happened_at).date;
      if (!day || day.slice(0, 7) !== ym) return;
      if (!allowed[str(r.area_id)]) return;
      var rec = room(str(r.area_id));
      if (!rec) return;
      var cell = rec.days[day] || (rec.days[day] = { min: null, max: null, empty: false });
      if (/^(yes|true)$/i.test(str(r.room_empty))) cell.empty = true;
      var lo = parseFloat(r.min_c), hi = parseFloat(r.max_c);
      if (!isNaN(lo) && (cell.min == null || lo < cell.min)) cell.min = lo;
      if (!isNaN(hi) && (cell.max == null || hi > cell.max)) cell.max = hi;
    });
    /* a day the room is marked empty (room.empty row, or the room itself flagged empty) prints "empty", never a gap and never left out */
    var req = reqRows(ctx), flagged = {};
    (ctx.areas || []).forEach(function (a) { if (a && a.empty === true) flagged[str(a.id)] = 1; });
    order.forEach(function (id) {
      days.forEach(function (day) {
        if (ctx.today && day > str(ctx.today).slice(0, 10)) return;
        if (!flagged[id] && !emptyNeedOn(req, id, day, rulesOf(ctx))) return;
        var c = byArea[id].days[day] || (byArea[id].days[day] = { min: null, max: null, empty: false });
        if (c.min == null && c.max == null) c.empty = true;
      });
    });
    order.sort(function (a, b) { return byArea[a].name < byArea[b].name ? -1 : byArea[a].name > byArea[b].name ? 1 : 0; });
    var any = false;
    order.forEach(function (id) { if (Object.keys(byArea[id].days).length) any = true; });
    return { days: days, rooms: order.map(function (id) { return byArea[id]; }), any: any };
  }
  function tempNum(n) { return n == null ? '' : (Math.round(n * 10) / 10).toFixed(1); }
  function tempHtml(g) {
    if (!g.any) return '<p>No readings this month.</p>';
    var nc = nameCol(g.rooms.map(function (r) { return r.name; }), 0);
    var colW = (PAGE_W - nc.mm) / Math.max(1, g.days.length);
    var rowH = (BODY_H - 4) / Math.max(1, g.rooms.length + 1);
    var fs = Math.max(4.5, Math.min(8, colW * 3.78 / 5.6, rowH * 3.78 / 1.3));   // fits "12.0\u201320.0" in a day cell, never clipped
    var h = '<table class="yp-t" data-temp-grid style="--fs:' + fs.toFixed(2) + 'px;--nfs:' + nc.fs + 'px">' + nc.cols(g.days.length) + '<thead><tr><th>Room</th>';
    g.days.forEach(function (iso) { h += '<th>' + Number(iso.slice(8)) + '</th>'; });
    h += '</tr></thead><tbody>';
    g.rooms.forEach(function (room) {
      h += '<tr><th>' + e(room.name) + '</th>';
      g.days.forEach(function (iso) {
        var c = room.days[iso];
        var text = c && (c.min != null || c.max != null) ? tempNum(c.min) + '\u2013' + tempNum(c.max) : c && c.empty ? 'empty' : '';
        h += '<td data-day="' + e(iso) + '">' + e(text) + '</td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }

  function pack(pages) {
    return { html: pages.map(function (p) { return p.html; }).join(''), pages: pages };
  }

  function build(choice, ctx) {
    ctx = ctx || {}; choice = choice || {};
    ctx.today = str(choice.today || ctx.today);
    ctx.kennel = kennelName(ctx);
    var cat = catalogue(ctx), want = {}, pages = [], html = '', gaps = [];
    (choice.ids || []).forEach(function (id) { want[id] = 1; });
    var sources = cat.filter(function (s) { return want[s.id]; });
    var months = monthsFor({ period: choice.period, year: choice.year, month: choice.month, today: ctx.today });
    if (!sources.length || !months.length) {
      html = sheet({ id: '', label: 'Yearly print' }, '', 'empty', ctx.kennel, 'Yearly print', '', '<p>Nothing to print for that choice.</p>', ctx.printed);
      return pack([{ id: '', month: '', layout: 'empty', html: html }]);
    }
    sources.forEach(function (source) {
      if (source.id === 'area_reading') {
        months.forEach(function (mo) {
          var g = tempMonth(mo.ym, ctx);
          if (!g.any) return;
          var one = sheet(source, mo.ym, 'temps', ctx.kennel, source.label, monthWords(mo.ym), tempHtml(g), ctx.printed);
          pages.push({ id: source.id, month: mo.ym, layout: 'temps', html: one });
          html += one;
        });
        return;
      }
      if (source.kind === 'check' && source.layout !== 'list') {
        months.forEach(function (mo) {
          var g = gridMonth(source, mo.ym, ctx);
          if (!g.entries.length) return;
          var title = monthWords(mo.ym);
          var one = sheet(source, mo.ym, source.layout, ctx.kennel, source.label, title, gridHtml(source, g, ctx), ctx.printed);
          pages.push({ id: source.id, month: mo.ym, layout: source.layout, html: one });
          html += one;
        });
        return;
      }
      if (source.id === 'medicines') {
        months.forEach(function (mo) {
          var pack = ctx.meds ? ctx.meds(mo.ym) : null;
          var cols = pack && pack.columns ? pack.columns : LIST5;
          var lines = pack && pack.lines ? pack.lines : [];
          if (!lines.length) return;
          var one = listPage(source, mo.ym, lines, ctx, cols, pack && pack.cell);
          if (!one) return;
          pages.push({ id: source.id, month: mo.ym, layout: 'meds', html: one });
          html += one;
        });
        return;
      }
      var all = source.kind === 'check' ? logsFor(source, ctx).map(function (l) { return checkLine(l, ctx); }) : tableLines(source, ctx).filter(function (l) { return !l._skip; });
      var dated = [], undated = [];
      all.forEach(function (l) { if (l._undated || !l.date) undated.push(l); else dated.push(l); });
      months.forEach(function (mo) {
        var lines = dated.filter(function (l) { return l.date.slice(0, 7) === mo.ym; });
        lines.sort(function (a, b) { return (a.date + (a.time || '')) < (b.date + (b.time || '')) ? -1 : 1; });
        var one = listPage(source, mo.ym, lines, ctx, printCols(source, ctx), null);
        if (!one) return;
        pages.push({ id: source.id, month: mo.ym, layout: 'list', html: one });
        html += one;
      });
      /* a record with no date is a data fault for the owner, never a print section (Steward, 9 Dec 2026): listed on screen by gapsHtml */
      var ucols = printCols(source, ctx).filter(function (c) { return !noteCol(c); });
      undated.map(showLine).filter(filled(ucols, null)).forEach(function (l) { gaps.push({ label: source.label, fields: [l.what, l.who, l.outcome].filter(Boolean) }); });
    });
    var out = pack(pages);
    out.gaps = gaps;
    return out;
  }

  /** Screen only, beside the Print button: the records the print left out because they have no date, for the owner to fix. */
  function gapsHtml(gaps) {
    if (!gaps || !gaps.length) return '';
    return '<div class="card acc2" data-yp-gaps><h4>Not printed, no date: ' + gaps.length + '</h4><ul>'   // the records as entered, nothing added
      + gaps.map(function (g) { return '<li>' + e(g.label) + ': ' + e(g.fields.join(', ')) + '</li>'; }).join('')
      + '</ul></div>';
  }

  /* ---- CSV ------------------------------------------------------------- */

  function csvCell(v) {
    v = Plain.plain(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function csvRow(cells) { return cells.map(csvCell).join(','); }

  function linesOf(source, ctx, choice, every) {
    var months = monthsFor(choice), allow = {};
    months.forEach(function (mo) { allow[mo.ym] = 1; });
    var year = choice.period === 'year';
    function keep(l) {
      if (l._skip) return false;
      if (!l.date) return true;   // a chip number or a grade with no date is still part of the export
      return !!allow[l.date.slice(0, 7)];
    }
    if (source.id === 'medicines') {
      var cols = null, lines = [];
      months.forEach(function (mo) {
        var pack = ctx.meds ? ctx.meds(mo.ym) : null;
        if (pack) { cols = pack.columns; (pack.all || pack.lines || []).forEach(function (l) { lines.push({ pack: pack, line: l }); }); }
      });
      return { columns: cols || LIST5, lines: lines, meds: true };
    }
    if (source.kind === 'check' && source.layout !== 'list') {
      var flat = [];
      months.forEach(function (mo) {
        var g = gridMonth(source, mo.ym, ctx);
        g.rows.forEach(function (row) {
          g.days.forEach(function (iso) {
            var mark = (g.marks[row.id] || {})[iso] || '';
            if (!mark) return;
            flat.push({ date: iso, what: row.name, who: '', outcome: { tick: 'done', part: 'part done', concern: 'concern', miss: 'missed' }[mark] || mark, note: '' });
          });
        });
      });
      return { columns: LIST5, lines: flat, meds: false };
    }
    var all = source.kind === 'check' ? logsFor(source, ctx).map(function (l) { return checkLine(l, ctx); }) : tableLines(source, ctx, every);
    return { columns: columnsFor(source), lines: all.filter(keep), meds: false };
  }

  function toCsv(choice, ctx) {
    ctx = ctx || {}; choice = choice || {};
    ctx.today = str(choice.today || ctx.today);
    var cat = catalogue(ctx), want = {};
    (choice.ids || []).forEach(function (id) { want[id] = 1; });
    var sources = cat.filter(function (s) { return want[s.id]; });
    var period = choice.period === 'year' ? String(choice.year) : ymOf(parseInt(choice.year, 10), parseInt(choice.month, 10));
    var blocks = [];
    sources.forEach(function (source) {
      var got = linesOf(source, ctx, choice, true);
      var head = [
        [source.label, kennelName(ctx)],
        ['Period', choice.period === 'year' ? String(choice.year) : monthWords(period)],
        ['Printed', str(ctx.printed)]
      ];   // records only: no commentary line in the export (owner print rules, 8 Dec 2026)
      var cols = got.columns;
      var body = [cols.map(function (c) { return c[1]; })];
      got.lines.forEach(function (l) {
        if (got.meds) body.push(cols.map(function (c) { return l.pack.cell ? l.pack.cell(l.line, c[0], false, false, true) : (l.line[c[0]] || ''); }));
        else body.push(cols.map(function (c) { return c[0] === 'date' && l.date ? l.date : (l[c[0]] || ''); }));
      });
      blocks.push(head.concat([[]]).concat(body));
    });
    if (!blocks.length) blocks.push([['Yearly print', ''], ['Period', ''], [], ['Nothing to export']]);
    var text = blocks.map(function (rows) { return rows.map(csvRow).join('\r\n'); }).join('\r\n\r\n');
    return '\ufeff' + text + '\r\n';
  }

  function fileName(choice) {
    var period = choice.period === 'year' ? String(choice.year) : ymOf(parseInt(choice.year, 10), parseInt(choice.month, 10));
    var slug = (choice.ids || []).length === 1 ? String(choice.ids[0]).replace(/^check:/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() : 'records';
    return 'yearly-' + (slug || 'records') + '-' + period + '.csv';
  }

  /* ---- counts (rows already loaded; a missed day on a grid is not a row) -- */

  function monthAllow(choice) {
    var allow = {};
    monthsFor({
      period: choice.period,
      year: choice.year,
      month: choice.month,
      today: str(choice.today)
    }).forEach(function (mo) { allow[mo.ym] = 1; });
    return allow;
  }
  function inPeriod(date, allow) { return !!(date && allow[String(date).slice(0, 7)]); }

  function countMeds(ctx, allow) {
    if (typeof ctx.meds === 'function') {
      var n = 0;
      Object.keys(allow).forEach(function (ym) {
        var pack = ctx.meds(ym);
        n += pack && pack.lines ? pack.lines.length : 0;
      });
      return n;
    }
    var copied = {}, n = 0, re = new RegExp(ID_SRC, 'gi');
    var disp = rowsOf(ctx, 'BLD-dispense.csv'), gone = {}, paired = {};
    disp.forEach(function (r) { if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
    rowsOf(ctx, 'BLD-links.csv').forEach(function (l) {
      if (!l || l.from_table !== 'dispense' || l.role !== 'copy_of' || l.to_table !== 'check_log' || str(l.to_date) || !str(l.from_id) || !str(l.to_id)) return;
      (paired[str(l.from_id)] = paired[str(l.from_id)] || []).push(str(l.to_id));
    });
    disp.forEach(function (r) {
      /* 2 Dec 2026: a replaced dose, a Remove and a course dose not given are not doses (as the register) */
      var notDose = (str(r.id) && gone[str(r.id)]) || str(r.end_reason) || str(r.outcome) === 'not_given';
      if (!notDose && inPeriod(london(r.given_at || r.given_on).date, allow)) n++;
      if (paired[str(r.id)]) { paired[str(r.id)].forEach(function (id) { copied[id.toLowerCase()] = 1; }); return; }
      var note = str(r.note), m;
      re.lastIndex = 0;
      while ((m = re.exec(note))) copied[m[0].toLowerCase()] = 1;
    });
    var med = {};
    (ctx.types || []).forEach(function (t) {
      if (str(t.type_key).toLowerCase() === 'medicine') med[str(t.id)] = 1;
    });
    allLogs(ctx).forEach(function (r) {
      if (!r || !med[str(r.check_type_id)] || isNoteFor(r)) return;
      if (copied[str(r.id).toLowerCase()]) return;
      if (inPeriod(logWhen(r).date, allow)) n++;
    });
    return n;
  }

  function countEntries(source, ctx, allow) {
    if (source.id === 'medicines') return countMeds(ctx, allow);
    if (source.id === 'area_reading') {
      var rooms = 0, gone = {};
      rowsOf(ctx, 'BLD-area_reading.csv').forEach(function (r) { if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
      rowsOf(ctx, 'BLD-area_reading.csv').forEach(function (r) {
        if (str(r.linked_from) || !str(r.area_id) || gone[str(r.id)]) return;
        if (inPeriod(london(r.period_start || r.taken_at || r.happened_at).date, allow)) rooms++;
      });
      return rooms;
    }
    if (source.kind === 'check') return null;
    var n = 0;
    tableLines(source, ctx).forEach(function (l) {
      if (l._skip || !inPeriod(l.date, allow)) return;
      n++;
    });
    return n;
  }

  /** { source id: number of rows in the chosen months }. One pass over the logs. */
  function entryCounts(ctx, choice) {
    ctx = ctx || {};
    choice = choice || {};
    var today = str(choice.today || ctx.today);
    var allow = monthAllow({ period: choice.period, year: choice.year, month: choice.month, today: today });
    var cat = catalogue(ctx), out = {}, idToSource = {};
    cat.forEach(function (s) {
      if (s.kind === 'check') {
        out[s.id] = 0;
        (s.typeIds || []).forEach(function (id) { idToSource[id] = s.id; });
      } else out[s.id] = countEntries(s, ctx, allow);
    });
    standing(allLogs(ctx)).forEach(function (r) {
      if (isNoteFor(r)) return;
      var sid = idToSource[str(r.check_type_id)];
      if (sid && inPeriod(logWhen(r).date, allow)) out[sid]++;
    });
    return out;
  }

  function countHtml(id, n) {
    n = n || 0;
    return '<span class="cnt' + (String(n).length > 2 ? ' wide' : '') + '" data-yp-n="' + e(id) + '">' + n + '</span>';
  }

  /* ---- screen (existing card, button and field classes only) ---------- */

  function presetIds(sub, cat, ctx) {
    sub = str(sub);
    if (sub === 'cal') {
      var keys = ctx.calKeys || [];
      return cat.filter(function (s) { return s.typeKey && keys.indexOf(s.typeKey) >= 0; }).map(function (s) { return s.id; });
    }
    if (sub === 'checks') return cat.filter(function (s) { return s.kind === 'check'; }).map(function (s) { return s.id; });
    if (sub) {
      var hit = cat.filter(function (s) { return (s.typeIds || []).indexOf(sub) >= 0; });
      if (hit.length) return hit.map(function (s) { return s.id; });
    }
    return [];
  }

  function screenHtml(ctx) {
    ctx = ctx || {};
    var cat = catalogue(ctx), preset = {}, today = str(ctx.today) || '2026-01-01';
    presetIds(ctx.preset, cat, ctx).forEach(function (id) { preset[id] = 1; });
    var y = parseInt(today.slice(0, 4), 10), m = parseInt(today.slice(5, 7), 10) - 1;
    var counts = entryCounts(ctx, { period: 'month', year: y, month: m, today: today });
    var years = [];
    for (var i = 0; i < 6; i++) years.push(y - i);
    var groups = [], by = {};
    cat.forEach(function (s) { if (!by[s.group]) { by[s.group] = []; groups.push(s.group); } by[s.group].push(s); });
    var h = '<h2>Yearly print</h2><p class="sub help">One A4 landscape page for each month of each record, to save as a PDF. A daily check is a grid. Anything recorded now and then is a list. Nothing on this page is saved.</p>';
    h += '<div class="card"><div class="frow"><label for="ypPeriod">Period</label> <select id="ypPeriod" aria-label="Period"><option value="month" selected>One month</option><option value="year">Whole year</option></select> ';
    h += '<span class="lblpair"><label for="ypMonth">Month</label> <select id="ypMonth" aria-label="Month">' + MON.map(function (name, i) { return '<option value="' + i + '"' + (i === m ? ' selected' : '') + '>' + name + '</option>'; }).join('') + '</select></span> ';   // the label stays beside its box (2 Dec 2026)
    h += '<label for="ypYear">Year</label> <select id="ypYear" aria-label="Year">' + years.map(function (yy) { return '<option value="' + yy + '"' + (yy === y ? ' selected' : '') + '>' + yy + '</option>'; }).join('') + '</select></div>';
    h += '<div class="frow"><button type="button" class="btn" id="ypPrint">Print / PDF</button> <button type="button" class="btn" id="ypCsv">Download CSV</button> <button type="button" class="btn" id="ypAll">Select all</button> <button type="button" class="btn" id="ypNone">None</button> <button type="button" class="btn" id="ypEntries">Select all with entries</button></div>';
    h += '<p class="mut" id="ypMsg" aria-live="polite">In the print window choose Save as PDF.</p><div id="ypGaps"></div></div>';
    groups.forEach(function (g) {
      h += '<section class="card"><h3>' + e(g) + '</h3><div class="frow">';
      by[g].forEach(function (s) {
        h += '<label><input type="checkbox" name="ypType" value="' + e(s.id) + '"' + (preset[s.id] ? ' checked' : '') + '> ' + e(s.label) + ' ' + countHtml(s.id, counts[s.id]) + '</label> ';
      });
      h += '</div>';
      if (g === 'Temperatures') h += '<p class="mut">Room temperatures print as one sheet a month: each room\u2019s lowest and highest each day, the same idea as Temperature history.</p>';
      h += '</section>';
    });
    if (!kennelName(ctx)) h += '<p class="mut" data-kennel-hint>The kennel name is not set. Add it on the tenant row, or a Settings row named kennel.name. Printed pages leave it off.</p>';
    return h;
  }

  var CSS = '#ypReport{display:none}#ypReport.yp-measure{display:block;position:absolute;left:-10000px;top:0;width:281mm}'
    + '#ypReport{color:var(--ink);font:9px/1.25 system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + '#ypReport .yp-page{box-sizing:border-box}'
    + '#ypReport .yp-head{display:flex;justify-content:space-between;gap:8px;font-size:13px;border-bottom:1px solid var(--ink);margin-bottom:4px}'
    + '#ypReport .yp-foot{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:8px}'
    + '#ypReport .yp-tot{margin:4px 0}#ypReport .yp-notes{margin:2px 0 0 14px;padding:0}'
    + '.yp-ph{display:inline-block;width:var(--ph,0);height:var(--ph,0);vertical-align:middle;margin-right:1mm}.yp-ph img{width:100%;height:100%;object-fit:contain;object-position:center;display:block}'
    + '.yp-list td.yp-phc{width:14mm}.yp-phc img{width:13mm;height:13mm;object-fit:contain;object-position:center;display:block}'
    + '#ypReport .yp-t{width:100%;border-collapse:collapse;table-layout:fixed}'
    + '#ypReport .yp-list{width:100%;border-collapse:collapse;table-layout:auto}#ypReport .yp-list.yp-hug{width:auto}'
    + '#ypReport .yp-t th,#ypReport .yp-t td,#ypReport .yp-list th,#ypReport .yp-list td{border:0.5px solid var(--line);padding:0 1px;text-align:center;font-size:var(--fs,7px);line-height:1.2;white-space:nowrap;overflow:hidden}'
    /* list spacing = the registers (checks and medicines): 1px #595959 rules, 3px 5px cells, shaded heading row */
    /* columns keep their words: no 1% squeeze, no mid-character break, nothing clipped. A long value wraps at a space. */
    + '#ypReport .yp-list td,#ypReport .yp-list th{text-align:left;white-space:normal;overflow-wrap:break-word;font-size:8px;line-height:1.25;padding:3px 5px;vertical-align:top;border:1px solid #595959;overflow:visible}'
    + '#ypReport .yp-list th{background:#ECEAE6}#ypReport .yp-list .yp-grow{width:auto}'
    + '#ypReport .yp-t tbody th,#ypReport .yp-t thead th:first-child{text-align:left;font-size:var(--nfs,8px);white-space:nowrap;overflow:hidden;text-overflow:clip;line-height:1.15;vertical-align:top}'
    + '#ypReport .yp-log{margin:2px 0 0;padding:0;list-style:none;font-size:7px;line-height:1.2}'
    + '#ypReport .yp-log li{display:inline;margin-right:6px;white-space:normal}'
    + '#ypReport td.m-tick{background:var(--ljr-5);color:var(--paper);font-weight:700}'
    + '#ypReport td.m-part{outline:1.5px solid var(--ljr-3);outline-offset:-1.5px;font-weight:700}'
    + '#ypReport td.m-concern{background:var(--ljr-3);color:var(--ink);font-weight:700}'
    + '#ypReport td.m-miss{outline:1.5px solid var(--ljr-2-text);outline-offset:-1.5px;font-weight:700}'
    + '#ypReport td.m-nn{color:var(--muted);font-size:.8em}'
    + '@media print{@page{size:A4 landscape;margin:8mm 8mm 12mm 8mm;'
    + '@bottom-center{content:"Page " counter(page) " of " counter(pages);font:8px system-ui,sans-serif}}'
    + 'html,body.yp-printing{background:none!important;margin:0!important;padding:0!important;height:auto!important;box-decoration-break:slice!important;-webkit-box-decoration-break:slice!important}'
    + 'body.yp-printing>*:not(#ypReport){display:none!important}body.yp-printing #ypReport{display:block;margin:0;padding:0}'
    + '#ypReport .yp-page{width:auto;height:auto;max-height:none;overflow:visible;margin:0 0 4mm;padding:0;break-after:auto;page-break-after:auto;break-inside:auto;page-break-inside:auto}'
    + '#ypReport .yp-stick{break-inside:avoid;page-break-inside:avoid;break-after:avoid;page-break-after:avoid}'
    + '#ypReport .yp-page:not([data-layout="list"]){break-inside:avoid;page-break-inside:avoid}'
    + '#ypReport .yp-t,#ypReport .yp-list{break-before:avoid;page-break-before:avoid}'
    + '#ypReport .yp-t thead,#ypReport .yp-list thead{display:table-header-group}'
    + '#ypReport .yp-t tr,#ypReport .yp-list tr{break-inside:avoid;page-break-inside:avoid}}';

  /** Grids are already one sheet tall. Chrome's print ignores zoom, so shrinking here turned each month into two sheets. */
  function fit(rep) {
    if (!rep || !rep.querySelectorAll) return;
    var nodes = rep.querySelectorAll('.yp-page');
    for (var i = 0; i < nodes.length; i++) nodes[i].style.zoom = '';
  }

  function choiceFrom(root) {
    var periodEl = root.querySelector('#ypPeriod');
    var boxes = root.querySelectorAll('input[name="ypType"]:checked');
    var ids = [];
    for (var i = 0; i < boxes.length; i++) ids.push(boxes[i].value);
    return {
      period: periodEl ? periodEl.value : 'month',
      year: parseInt((root.querySelector('#ypYear') || {}).value, 10),
      month: parseInt((root.querySelector('#ypMonth') || {}).value, 10),
      ids: ids
    };
  }

  return { missedFor: missedFor, emptyNeedOn: emptyNeedOn,
    MON: MON, PAGE_W: PAGE_W, PAGE_H: PAGE_H, MARK: MARK, LIST5: LIST5, CSS: CSS,
    layoutOf: layoutOf, monthsFor: monthsFor, zoomFor: zoomFor, gridMonth: gridMonth,
    catalogue: catalogue, coverage: coverage, build: build, gapsHtml: gapsHtml, toCsv: toCsv, fileName: fileName,
    screenHtml: screenHtml, presetIds: presetIds, fit: fit, choiceFrom: choiceFrom, entryCounts: entryCounts,
    clean: clean, who: who, london: london
  };
}));
