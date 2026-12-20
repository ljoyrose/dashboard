/*!
 * BLDGapsImport - "Import missing records" on Compliance. The owner fills a template sheet with five tabs and imports one
 * tab at a time as CSV. The tab is known by its heading row (in the first 5 rows; a line above it is left out):
 *   Daily jobs      date, job, room, dog, litter, outcome, note, job_key, room_id, dog_id, litter_id (item, item_id for an item job)
 *   Item jobs       date, job, item, outcome, note, job_key, item_id (read as Daily jobs: the same check)
 *   Non-daily jobs  done_on (or date), job, room, dog, litter, outcome, note, last_done, due_from, every_days, job_key, target_kind, target_id
 *   Presence        date, room, dog, present, note, dog_id, room_id
 *   Temperatures    date, room, thermometer, slot, min, max, room_empty, note, room_id, thermometer_id
 *   Location        date, dog, room, note, last_known_room, dog_id, room_id
 * Every row is checked and sorted: ready to import, already on file, not filled in, or a problem with the reason.
 * Nothing is saved here; the page saves the ready rows on the owner's press. Ids win over names.
 * Reuses: whole-site jobs go through the daily records import (job-calendar.js parseImport / importFields); temperatures
 * through readings-import.js (BLDTempImport parse / fields / requestId). Room, dog, litter and item jobs and Present are one
 * check_log add each, marked how_recorded import. An item job (any kind) names its item by item_id, number or name, and the
 * item must be the job's item_kind: the save script's own rule. Location (dog_id or subject_id, room_id or area_id win over the names):
 * one occupancy add each, only when the save script is version LOCATION_MIN or later (it takes the owner's moved_in /
 * moved_out); an older script imports nothing. A day the dog's stays already cover in that room is already on file. A
 * day before the dog's latest move is a past stay (moved_in = moved_out = that day: it never changes the dog's room);
 * a day after it is a move (moved_in only: it becomes the dog's room). Occupancy has no how_recorded column, so none is
 * sent. Rows are checked, and saved, oldest first.
 * Loaded only when the owner chooses a file or presses a Download a template button (template(kind)).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./staff/lib/due.js'), require('./job-calendar.js'));
  else root.BLDGapsImport = factory(root.BLDDue, root.BLDJobCal);
}(typeof self !== 'undefined' ? self : this, function (Due, Cal) {
  'use strict';
  /* species words from the hub page (spW, spMany in index.html); neutral words without them */
  function sp() { var o = (typeof spW === 'function' ? spW('common_name', 'animal') : 'animal').toLowerCase(), m = typeof spMany === 'function' ? spMany() : 'Animals';
    return { one: o, a: (/^[aeiou]/.test(o) ? 'an ' : 'a ') + o, many: m.toLowerCase(), Many: m }; }
  var PREVIEW_ROWS = 50, PROBLEM_ROWS = 200;
  var NAMES = { daily: 'Daily jobs', nondaily: 'Non-daily jobs', itemjobs: 'Item jobs', presence: 'Presence', temps: 'Temperatures', location: 'Location' };
  var OUTCOME = { done: 'ok', ok: 'ok', concern: 'concern', 'not done': 'not_done', not_done: 'not_done' };
  var WORD = { ok: 'done', concern: 'concern', not_done: 'not done' };
  var LOCATION_OFF = 'Location import needs a save script change; nothing was imported.';
  var LOCATION_MIN = '1.5.0';   // the save script version that takes a dated occupancy stay (Specs.gs occupancyDated_)
  /** Is version a (e.g. '1.5.0') at least b? A blank or unreadable version is not. */
  function atLeast(a, b) {
    var x = String(a || '').split('.').map(Number), y = String(b).split('.').map(Number);
    if (!a || x.some(isNaN)) return false;
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return true;
  }

  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function has(a, k) { return a.indexOf(k) >= 0; }
  function kindOf(h) {
    if (has(h, 'date') && has(h, 'thermometer') && has(h, 'slot')) return 'temps';
    if (has(h, 'date') && has(h, 'present') && has(h, 'dog')) return 'presence';
    // Non-daily jobs: the record date is done_on (date is still read when done_on is missing)
    if (has(h, 'job') && (has(h, 'done_on') || (has(h, 'date') && (has(h, 'every_days') || has(h, 'due_from') || has(h, 'last_done') || has(h, 'target_kind'))))) return 'nondaily';
    if (has(h, 'date') && has(h, 'job')) return 'daily';
    if (has(h, 'date') && has(h, 'dog') && (has(h, 'last_known_room') || has(h, 'room'))) return 'location';
    return '';
  }
  /** The tab: {kind, cols {name: index}, heads (heading names), rows (data rows), first (the sheet row number of the first data row)}.
      force (optional) is a kind the owner picked after detection failed: the heading row must still match that kind. */
  function detect(text, force) {
    var rows = Cal.csvRows(text);
    for (var h = 0; h < Math.min(rows.length, 5); h++) {
      var names = rows[h].map(low), k = kindOf(names);
      if (force) {
        if (k !== force && !(force === 'itemjobs' && k === 'daily') && !(force === 'daily' && k === 'daily')) continue;
        if (force === 'itemjobs' && k === 'daily') k = 'daily';
        else if (k !== force) continue;
      } else if (!k) continue;
      var cols = {}; names.forEach(function (n, i) { if (n && cols[n] == null) cols[n] = i; });
      /* the template's example rows (first cell starts EXAMPLE) are never saved: left out, their rows named in the preview */
      var data = [], lines = [], examples = [];
      var listed = 0;
      rows.slice(h + 1).forEach(function (r, i) {
        var c0 = String(r[0] == null ? '' : r[0]).trim();
        if (/^EXAMPLE\b/.test(c0)) examples.push(h + 2 + i);
        else if (/^NAMES\b/.test(c0)) listed++;   // the template's list of names on file: never imported
        else { data.push(r); lines.push(h + 2 + i); }
      });
      return { kind: k, cols: cols, heads: names.filter(Boolean), rows: data, lines: lines, examples: examples, listed: listed, first: h + 2 };
    }
    return { kind: '', rows: rows, heads: [] };
  }
  function cellsOf(tab, r) {
    var o = {}, c = tab.cols || {};
    Object.keys(c).forEach(function (k) { o[k] = String(r[c[k]] == null ? '' : r[c[k]]).trim(); });
    return o;
  }
  function daysOld(v, iso) { return (Date.parse(v.today + 'T00:00:00Z') - Date.parse(iso + 'T00:00:00Z')) / 864e5; }
  function q(s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; }

  /* ---- who and where: an id wins over a name; a name that fits two is a problem, never a guess */
  function finder(list, names) {
    var byId = {}, byName = {};
    (list || []).forEach(function (x) {
      if (x.id) byId[low(x.id)] = x;
      names(x).forEach(function (n) { n = low(n); if (!n) return; (byName[n] = byName[n] || []).indexOf(x) < 0 && byName[n].push(x); });
    });
    return function (id, name) {
      if (id) return byId[low(id)] ? { hit: byId[low(id)] } : { why: 'id ' + id + ' not found' };
      if (!name) return {};
      var m = byName[low(name)] || byId[low(name)] && [byId[low(name)]] || [];
      return m.length === 1 ? { hit: m[0] } : m.length ? { why: m.length + ' have the name ' + name + ': fill in the id' } : { why: name + ' not found' };
    };
  }
  /** Items as the hub shows them: one per first row id (a later row with corrects_id changes what it shows). */
  function currentItems(list) {
    var first = {}, out = [];
    (list || []).forEach(function (r) {
      var key = String(r.corrects_id || '').trim() || r.id, h = first[key];
      if (!h) { first[key] = h = { id: key, row: r, kind: r.kind_key }; out.push(h); }
      else if (r.corrects_id) h.row = r;
      if (!r.corrects_id) h.kind = r.kind_key;
    });
    return out.map(function (h) { return { id: h.id, item_no: h.row.item_no, name: h.row.name, kind_key: h.kind }; });
  }
  function finders(v) {
    return {
      room: finder(v.rooms, function (a) { return [a.code, a.cabin, a.name]; }),
      dog: finder(v.subjects, function (d) { return [d.name]; }),
      litter: finder(v.litterList, function (l) { return [l.name]; }),
      item: finder(currentItems(v.items), function (x) { return [x.item_no, x.name]; })
    };
  }

  /* ---- jobs: the job by key or name, then the version in force on the row's own day */
  /** The family's earliest row that is not switched off (a row with no effective_from first), or null. */
  function earliest(g) {
    var live = (g || []).filter(function (r) { return low(r.active) !== 'false'; });
    live.sort(function (a, b) { return String(a.effective_from || '').localeCompare(String(b.effective_from || '')); });
    return live[0] || null;
  }
  /** That row, only for a day before it starts: a day after an end date, or in a gap between rows, is still refused. */
  function beforeStart(r, iso) { return r && String(r.effective_from || '').slice(0, 10) > iso ? r : null; }
  /* The owner's historical import (v.ownerImport, set by the More > Import and export page only): a day before the job's
     first row is filled from the family's earliest row, so records older than the job's start can be imported. The rows
     and their effective_from are not changed. Anywhere else, such a day is still refused. */
  function jobIndex(v) {
    var groups = Due.families(v.types || []), byKey = {}, byLabel = {}, famOf = {};
    groups.forEach(function (g, i) {
      g.forEach(function (r) {
        famOf[r.id] = i;
        if (r.type_key) byKey[Due.canonKey(r.type_key)] = g;
        var l = low(r.label); if (l) (byLabel[l] = byLabel[l] || []).indexOf(g) < 0 && byLabel[l].push(g);
      });
    });
    return { famOf: famOf, find: function (key, label, iso) {
      var g = key ? byKey[Due.canonKey(key)] : null;
      if (!g && label) { var m = byLabel[low(label)] || byKey[Due.canonKey(label)] && [byKey[Due.canonKey(label)]] || []; if (m.length > 1) return { why: 'two jobs have that name: fill in job_key' }; g = m[0]; }
      if (!g) return { why: 'job not found: use its name or key' };
      var t = Due.mainOf(g, iso) || (v.ownerImport ? beforeStart(earliest(g), iso) : null);
      return t ? { t: t } : { why: 'that job was not in force on that day' };
    } };
  }
  /** "family|day|room|dog|litter|item" for every record that stands (not corrected, not a note); a round row counts its dogs. */
  function onFile(v, famOf) {
    var replaced = {}, have = {};
    (v.logs || []).forEach(function (l) { if (l.corrects_id) replaced[l.corrects_id] = 1; });
    (v.logs || []).forEach(function (l) {
      var f = famOf[l.check_type_id];
      if (f == null || replaced[l.id] || l.outcome === 'note') return;
      var d = Due.londonDate(l.happened_at || l.taken_at); if (!d) return;
      have[[f, d, l.area_id || '', l.subject_id || '', l.litter_id || '', l.item_id || ''].join('|')] = 1;
      String(l.covered_ids || '').split('|').forEach(function (id) { id = id.trim(); if (id) { have[[f, d, '', id, '', ''].join('|')] = 1; have[[f, d, l.area_id || '', id, '', ''].join('|')] = 1; } });
    });
    return have;
  }
  var TARGET_KIND = { area: 'room', room: 'room', dog: 'dog', subject: 'dog', litter: 'litter', item: 'item', items: 'item' };

  function jobRows(v, tab, nondaily) {
    var J = jobIndex(v), F = finders(v), have = onFile(v, J.famOf), out = [], site = [], seen = {};
    var c = tab.cols, get = function (r, k) { return c[k] == null ? '' : String(r[c[k]] == null ? '' : r[c[k]]).trim(); };
    tab.rows.forEach(function (r, i) {
      var x = { line: tab.lines ? tab.lines[i] : tab.first + i, date: (nondaily && get(r, 'done_on')) || get(r, 'date'), what: get(r, 'job') || get(r, 'job_key'), who: '', word: get(r, 'outcome'), state: 'bad', why: '', cells: cellsOf(tab, r) };
      var ids = { room: get(r, 'room_id'), dog: get(r, 'dog_id'), litter: get(r, 'litter_id'), item: get(r, 'item_id') };
      if (nondaily) { var tk = TARGET_KIND[low(get(r, 'target_kind'))]; if (tk && get(r, 'target_id')) ids[tk] = get(r, 'target_id'); }
      out.push(x);
      if (!x.date || !x.word) { x.state = 'blank'; x.why = 'not filled in'; return; }
      var iso = x.iso = Cal.isoOf(x.date), oc = OUTCOME[low(x.word)], note = get(r, 'note');
      if (!iso) { x.why = 'date not understood (use 2026-11-17 or 17/11/2026)'; return; }
      if (iso > v.today) { x.why = 'a future date'; return; }
      if (!oc) { x.why = 'outcome not understood (done, concern or not done)'; return; }
      if (oc !== 'ok' && !note) { x.why = 'a concern or not done needs a note'; return; }
      var j = J.find(get(r, 'job_key'), get(r, 'job'), iso);
      if (!j.t) { x.why = j.why; return; }
      var t = j.t; x.what = t.label || t.type_key;
      var room = F.room(ids.room, get(r, 'room')), dog = F.dog(ids.dog, get(r, 'dog')), lit = F.litter(ids.litter, get(r, 'litter')), it = F.item(ids.item, get(r, 'item'));
      var miss = [room, dog, lit, it].filter(function (p) { return p.why; })[0];
      if (miss) { x.why = miss.why; return; }
      if (t.target === 'none') { site.push({ x: x, job: t.type_key, outcome: x.word, note: note }); return; }
      var f = { check_type_id: t.id, outcome: oc, how_recorded: 'import', happened_at: Cal.noonOrNow(v, iso) };
      if (t.target === 'area' || t.target === 'either' || t.target === 'optional') { if (room.hit) f.area_id = room.hit.id; }
      if (t.target === 'dog' || t.target === 'either' || t.target === 'optional' || Due.perDogRoom(t)) { if (dog.hit) f.subject_id = dog.hit.id; }
      if (t.target === 'litter' || t.target === 'optional') { if (lit.hit) f.litter_id = lit.hit.id; }
      if (t.target === 'item') {   // the save script's rule: an item test names its item, and the item is the job's kind
        if (!it.hit) { x.why = 'say which item'; return; }
        if (t.item_kind && it.hit.kind_key !== t.item_kind) { x.why = 'this job is not for that kind of item'; return; }
        f.item_id = it.hit.id;
      }
      if (t.target === 'area' && !f.area_id) { x.why = 'say which room'; return; }
      if (t.target === 'dog' && !f.subject_id) { x.why = 'say which ' + sp().one; return; }
      if (t.target === 'litter' && !f.litter_id) { x.why = 'say which litter'; return; }
      if (t.target === 'either' && !f.area_id && !f.subject_id) { x.why = 'say which room or ' + sp().one; return; }
      if (note) f.note = note;
      if (daysOld(v, iso) >= 7) f.confirm_unusual = 'yes';
      x.who = [room.hit && (room.hit.code || room.hit.cabin), dog.hit && dog.hit.name, lit.hit && lit.hit.name, f.item_id && (it.hit.name || it.hit.item_no)].filter(Boolean).join(', ');
      var key = [J.famOf[t.id], iso, f.area_id || '', f.subject_id || '', f.litter_id || '', f.item_id || ''].join('|');
      if (have[key]) { x.state = 'have'; x.why = 'already on file'; return; }
      if (seen[key]) { x.why = 'repeated in this file'; return; }
      seen[key] = 1; x.state = 'ready'; x.table = 'check_log'; x.action = 'add'; x.fields = f;
    });
    // whole-site jobs: the daily records import checks and builds them, as on the calendar
    if (site.length) {
      var text = 'date,job,outcome,note\r\n' + site.map(function (s) { return [q(s.x.iso), q(s.job), q(s.outcome), q(s.note)].join(','); }).join('\r\n') + '\r\n';
      Cal.parseImport(v, text).forEach(function (p, k) {
        var x = site[k] && site[k].x; if (!x) return;
        if (p.ok) { var f = Cal.importFields(v, p); if (f) { x.state = 'ready'; x.table = 'check_log'; x.action = 'add_site'; x.fields = f; x.who = 'Whole site'; } else x.why = 'job not found'; }
        else if (p.why === 'already recorded') { x.state = 'have'; x.why = 'already on file'; }
        else x.why = p.why;
      });
    }
    return out;
  }

  function presenceRows(v, tab) {
    var F = finders(v), out = [], seen = {};
    var c = tab.cols, get = function (r, k) { return c[k] == null ? '' : String(r[c[k]] == null ? '' : r[c[k]]).trim(); };
    tab.rows.forEach(function (r, i) {
      var x = { line: tab.lines ? tab.lines[i] : tab.first + i, date: get(r, 'date'), what: 'Present', who: get(r, 'dog'), word: get(r, 'present'), state: 'bad', why: '', cells: cellsOf(tab, r) };
      out.push(x);
      if (!x.date || !x.word) { x.state = 'blank'; x.why = 'not filled in'; return; }
      var iso = x.iso = Cal.isoOf(x.date), w = low(x.word), note = get(r, 'note');
      if (!iso) { x.why = 'date not understood (use 2026-11-17 or 17/11/2026)'; return; }
      if (iso > v.today) { x.why = 'a future date'; return; }
      if (w !== 'present' && w !== 'not here') { x.why = 'present not understood (present or not here)'; return; }
      if (w === 'not here' && !note) { x.why = 'not here needs a note'; return; }
      var dog = F.dog(get(r, 'dog_id'), get(r, 'dog')), room = F.room(get(r, 'room_id'), get(r, 'room'));
      if (dog.why || room.why) { x.why = dog.why || room.why; return; }
      if (!dog.hit) { x.why = 'say which ' + sp().one; return; }
      x.who = dog.hit.name || dog.hit.id;
      var pt = v.presenceType(iso) || (v.ownerImport && v.presenceFirst ? beforeStart(v.presenceFirst(), iso) : null);
      if (!pt) { x.why = 'Present is not set up for that day'; return; }
      var f = { check_type_id: pt.id, subject_id: dog.hit.id, item: w, outcome: 'recorded', happened_at: Cal.noonOrNow(v, iso), how_recorded: 'import' };
      if (room.hit) f.area_id = room.hit.id;
      if (note) f.note = note;
      if (daysOld(v, iso) >= 7) f.confirm_unusual = 'yes';
      if (v.presenceOn(iso, dog.hit.id)) { x.state = 'have'; x.why = 'already on file'; return; }
      if (seen[iso + '|' + dog.hit.id]) { x.why = 'repeated in this file'; return; }
      seen[iso + '|' + dog.hit.id] = 1; x.state = 'ready'; x.table = 'check_log'; x.action = 'add'; x.fields = f;
    });
    return out;
  }

  /** The hour now in London (0-23): a slot later today is a future slot. The page may pass v.nowHour instead (tests). */
  function londonHour() { return new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' })).getHours(); }
  /** Temperatures: readings-import.js checks each row (slot already read, both or neither, room empty). An id is used as the name. */
  function tempRows(v, tab) {
    var I = v.tempImport, out = [], sent = [];
    var c = tab.cols, get = function (r, k) { return c[k] == null ? '' : String(r[c[k]] == null ? '' : r[c[k]]).trim(); };
    var lines = ['date,room,thermometer,slot,min,max,room_empty,note'];
    tab.rows.forEach(function (r, i) {
      var x = { line: tab.lines ? tab.lines[i] : tab.first + i, date: get(r, 'date'), what: get(r, 'thermometer') || 'Room', who: get(r, 'room'), word: get(r, 'slot'), state: 'bad', why: '', cells: cellsOf(tab, r), temps: 1 };
      out.push(x);
      if (!x.date || (!get(r, 'min') && !get(r, 'max') && !get(r, 'room_empty'))) { x.state = 'blank'; x.why = 'not filled in'; return; }
      sent.push(x);
      lines.push([get(r, 'date'), get(r, 'room_id') || get(r, 'room'), get(r, 'thermometer_id') || get(r, 'thermometer'), get(r, 'slot'), get(r, 'min'), get(r, 'max'), get(r, 'room_empty'), get(r, 'note')].map(q).join(','));
    });
    if (!sent.length) { out.forEach(function (x) { x.thermoShow = thermoShown(v, x); }); return out; }
    I.parse({ today: v.today, nowHour: v.nowHour != null ? v.nowHour : londonHour(), areas: v.tempAreas, thermos: v.thermos, readings: v.readings, londonIso: v.isoAt }, lines.join('\r\n') + '\r\n').forEach(function (p, k) {
      var x = sent[k]; if (!x) return;
      x.iso = p.iso;
      if (p.roomCode) x.who = p.roomCode; if (p.thermoName) x.what = p.thermoName;
      if (p.hh) x.word = p.hh === '00' ? 'Overnight' : 'Day';
      if (p.ok) { x.state = 'ready'; x.table = 'area_reading'; x.action = 'add'; x.fields = I.fields(p); x.rid = I.requestId(p); }
      else if (/^already recorded/.test(p.why)) { x.state = 'have'; x.why = 'already on file'; }
      else x.why = p.why;
    });
    out.forEach(function (x) { x.thermoShow = thermoShown(v, x); });
    return out;
  }

  /* ---- Location: the same reading of the occupancy rows as the hub and the save script. The row in force on a day is
     the latest moved_in on or before it (no moved_in ranks lowest; a tie goes to the later row) unless its moved_out
     is before the day; it counts as a stay when it names a room, an off-site kind, or collected / deceased. */
  function ymd(v) { return String(v == null ? '' : v).slice(0, 10); }
  function gone(r) {
    var k = low(r && r.off_site_kind), c = low(r && r.classification);
    return k === 'sold' || k === 'owned_by_family' || k === 'deceased' || c === 'collected' || c === 'deceased';
  }
  function known(r) { return !!(r && (r.area_id || r.off_site_kind || gone(r))); }
  function stayOn(rows, day) {
    var best = null, bk = '';
    rows.forEach(function (r) { var mi = ymd(r.moved_in); if (mi && mi > day) return; if (best === null || mi >= bk) { best = r; bk = mi; } });
    if (!best || (ymd(best.moved_out) && ymd(best.moved_out) < day)) return null;
    return known(best) ? best : null;
  }
  function latestOf(rows) { var best = null, bk = ''; rows.forEach(function (r) { var mi = ymd(r.moved_in); if (best === null || mi >= bk) { best = r; bk = mi; } }); return best; }

  function locationRows(v, tab) {
    var F = finders(v), out = [], todo = [];
    var c = tab.cols, get = function (r, k) { return c[k] == null ? '' : String(r[c[k]] == null ? '' : r[c[k]]).trim(); };
    var roomName = {}; (v.rooms || []).forEach(function (a) { roomName[a.id] = a.code || a.cabin || a.name || a.id; });
    var where = function (r) { return r.area_id ? (roomName[r.area_id] || r.area_id) : r.off_site_kind ? 'off site (' + String(r.off_site_kind).replace(/_/g, ' ') + ')' : 'off site'; };
    tab.rows.forEach(function (r, i) {
      var dogId = get(r, 'dog_id') || get(r, 'subject_id'), roomId = get(r, 'room_id') || get(r, 'area_id');
      var x = { line: tab.lines ? tab.lines[i] : tab.first + i, date: get(r, 'date'), what: get(r, 'room') || roomId, who: get(r, 'dog') || dogId, word: '', state: 'bad', why: '', cells: cellsOf(tab, r) };
      out.push(x);
      if (!x.date || !(get(r, 'dog') || dogId) || !(get(r, 'room') || roomId)) { x.state = 'blank'; x.why = 'not filled in'; return; }
      var iso = x.iso = Cal.isoOf(x.date);
      if (!iso) { x.why = 'date not understood (use 2026-11-17 or 17/11/2026)'; return; }
      if (iso > v.today) { x.why = 'a future date'; return; }
      var dog = F.dog(dogId, get(r, 'dog')), room = F.room(roomId, get(r, 'room'));
      if (dog.why || room.why) { x.why = dog.why || room.why; return; }
      x.who = dog.hit.name || dog.hit.id; x.what = roomName[room.hit.id] || room.hit.id;
      todo.push({ x: x, iso: iso, dog: dog.hit.id, room: room.hit.id });
    });
    // oldest first, so a later move is judged after the earlier ones in the file (and saved in the same order)
    todo.sort(function (a, b) { return a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : a.x.line - b.x.line; });
    var sim = (v.occupancy || []).map(function (r) { return { subject_id: r.subject_id, area_id: r.area_id || '', moved_in: ymd(r.moved_in), moved_out: ymd(r.moved_out), off_site_kind: r.off_site_kind || '', classification: r.classification || '' }; });
    var seen = {}, seq = 0;
    todo.forEach(function (t) {
      var x = t.x, key = t.iso + '|' + t.dog;
      if (seen[key]) { x.why = 'repeated in this file (row ' + seen[key] + ')'; return; }
      seen[key] = x.line;
      var mine = sim.filter(function (r) { return r.subject_id === t.dog; }), cur = stayOn(mine, t.iso), last = latestOf(mine), lastIn = last ? last.moved_in : '';
      if (cur && cur.area_id === t.room) { x.state = 'have'; x.why = cur.line ? 'covered by row ' + cur.line + ' in this file' : 'already on file'; return; }
      if (last && !lastIn) { x.why = 'the room on file for this ' + sp().one + ' has no date'; return; }
      var f = { subject_id: t.dog, area_id: t.room, moved_in: t.iso };
      if (!last || t.iso > lastIn) {
        if (gone(last)) { x.why = 'this ' + sp().one + ' is recorded as no longer on site'; return; }
        var shut = mine.filter(function (r) { return r.moved_out && r.moved_out >= t.iso && known(r); })[0];
        if (shut) { x.why = 'on file in ' + where(shut) + ' until ' + shut.moved_out; return; }
        x.word = 'move';
      } else if (t.iso < lastIn) {
        if (cur) { x.why = 'on file in ' + where(cur) + ' that day'; return; }
        f.moved_out = t.iso; x.word = 'past stay';
      } else { x.why = 'the ' + sp().one + ' moved to ' + where(last) + ' that day'; return; }
      sim.push({ subject_id: t.dog, area_id: t.room, moved_in: t.iso, moved_out: f.moved_out || '', off_site_kind: '', classification: '', line: x.line });
      x.state = 'ready'; x.table = 'occupancy'; x.action = 'add'; x.fields = f; x.seq = ++seq;
    });
    return out;
  }

  /** {kind, name, rows, off, error}. v: the page's jobsV() plus rooms, subjects, litterList, presenceType, presenceOn,
      tempImport, tempAreas, thermos, readings, isoAt, nowHour (else London now), occupancy (BLD-occupancy rows), scriptVersion,
      ownerImport (the owner's historical import: a day before a job's first row uses its earliest row) and presenceFirst
      (the earliest Present row, for that import). */
  function plan(v, text, kind) {
    var tab = detect(text, kind);
    if (!tab.kind) return { kind: '', rows: [], error: 'The heading row was not found. A Temperatures file starts with date, room, thermometer, slot, min, max. Other missing-record files start with date and job (Daily jobs), done_on and job (Non-daily jobs), or the heading row from the Presence or Location template. Location may use last_known_room in place of room.' };
    var p = { kind: tab.kind, name: NAMES[tab.kind], rows: [], examples: tab.examples || [], listed: tab.listed || 0 };
    if (tab.kind === 'location') { if (!atLeast(v.scriptVersion, LOCATION_MIN)) p.off = LOCATION_OFF; else p.rows = locationRows(v, tab); return p; }
    if (tab.kind === 'temps' && !v.tempImport) return { kind: tab.kind, name: p.name, rows: [], error: 'The temperature import could not load. Check the connection and try again.' };
    p.rows = tab.kind === 'daily' ? jobRows(v, tab, false) : tab.kind === 'nondaily' ? jobRows(v, tab, true) : tab.kind === 'presence' ? presenceRows(v, tab) : tempRows(v, tab);
    return p;
  }
  function counts(p) {
    var n = { ready: 0, have: 0, blank: 0, bad: 0, saved: 0, kept: 0 }, why = {};
    (p.rows || []).forEach(function (x) { n[x.state]++; if (x.state === 'bad') why[x.why] = (why[x.why] || 0) + 1; });
    n.why = why; return n;
  }
  /* Preview columns follow the detected type, so the owner checks the file's own values before Import. Save fields are unchanged. */
  var PREVIEW_COLS = {
    temps: ['date', 'room', 'thermometer', 'slot', 'min', 'max', 'room_empty', 'note'],
    daily: ['date', 'job', 'room', 'dog', 'litter', 'item', 'outcome', 'note'],
    nondaily: ['done_on', 'job', 'room', 'dog', 'litter', 'item', 'outcome', 'note'],
    presence: ['date', 'room', 'dog', 'present', 'note'],
    location: ['date', 'dog', 'room', 'note']
  };
  function previewCols(p) {
    var want = PREVIEW_COLS[p.kind] || [], seen = {};
    (p.rows || []).forEach(function (x) { Object.keys(x.cells || {}).forEach(function (k) { seen[k] = 1; }); });
    if (p.kind === 'temps') return want;
    if (p.kind === 'nondaily' && !seen.done_on && seen.date) want = ['date'].concat(want.filter(function (c) { return c !== 'done_on'; }));
    if (p.kind === 'nondaily' && (seen.target_kind || seen.target_id)) want = want.concat(['target_kind', 'target_id']);
    return want.filter(function (c) {
      if (seen[c] || c === 'date' || c === 'done_on' || c === 'job') return true;
      return (p.rows || []).some(function (x) { return !!cellText({}, x, c); });
    });
  }
  var ID_OF = { job: ['job_key'], room: ['room_id', 'area_id'], dog: ['dog_id', 'subject_id'], litter: ['litter_id'], item: ['item_id'], thermometer: ['thermometer_id'] };
  var TARGET_COL = { room: 'room', area: 'room', dog: 'dog', subject: 'dog', litter: 'litter', item: 'item', items: 'item' };
  /* A room's only thermometer is left blank: its code would repeat the room (owner, 20 Dec 2026). An unknown one, or one of several, stays. */
  function thermoShown(v, x) {
    var th = x.cells ? (x.cells.thermometer_id || x.cells.thermometer || '') : '';
    if (!th) return '';
    var room = x.cells ? (x.cells.room_id || x.cells.room || '') : '';
    var a = (v.tempAreas || []).filter(function (a) { return [a.code, a.label, a.id].some(function (k) { return k && low(k) === low(room); }); })[0];
    var mine = a ? (v.thermos || []).filter(function (h) { return h.area_id === a.id; }) : [];
    if (mine.length === 1 && (low(mine[0].name) === low(th) || low(mine[0].id) === low(th))) return '';
    return th;
  }
  function cellText(v, x, col) {
    var raw = x.cells && x.cells[col] != null ? x.cells[col] : '';
    if (x.temps && col === 'thermometer') return x.thermoShow != null ? x.thermoShow : (x.cells && (x.cells.thermometer_id || x.cells.thermometer)) || '';
    if (!raw && ID_OF[col] && x.cells) ID_OF[col].some(function (k) { if (x.cells[k]) { raw = x.cells[k]; return true; } return false; });
    if (!raw && x.cells && x.cells.target_id && TARGET_COL[low(x.cells.target_kind)] === col) raw = x.cells.target_id;
    if ((col === 'date' || col === 'done_on') && x.iso) return v.dmy ? v.dmy(x.iso) : x.iso;
    return raw;
  }
  /** The example rows left out, by row: "Row 3 is the template's example: not imported." */
  function exampleText(ex, listed) {
    return [!ex || !ex.length ? '' : (ex.length === 1 ? 'Row ' + ex[0] + ' is' : 'Rows ' + ex.join(', ') + ' are') + " the template's example: not imported.",
      listed ? listed + ' NAMES row' + (listed === 1 ? ' is' : 's are') + " the template's list of names: not imported." : ''].filter(Boolean).join(' ');
  }
  function previewHtml(v, p) {
    var e = v.esc, exN = exampleText(p.examples, p.listed), exP = exN ? '<p class="mut" data-gaps-example>' + e(exN) + '</p>' : '';
    if (p.error) return '<p class="msg warn" data-gaps-error>' + e(p.error) + '</p>';
    if (p.off) return '<p data-gaps-kind="' + p.kind + '"><b>' + e(p.name) + '</b></p><p class="msg warn" data-gaps-off>' + e(p.off) + '</p>';
    var n = counts(p), rows = p.rows;
    if (!rows.length) return exP + '<p class="msg warn" data-gaps-error>No rows found under the heading row' + (exN ? ' apart from the example and the names. Add your own rows' : '') + '.</p>';
    var shown = rows.slice(0, PREVIEW_ROWS).concat(rows.slice(PREVIEW_ROWS).filter(function (x) { return x.state === 'bad'; }).slice(0, PROBLEM_ROWS));
    var why = Object.keys(n.why).map(function (k) { return k + ' ' + n.why[k]; }).join(' · ');
    var cols = previewCols(p);
    return '<p data-gaps-kind="' + p.kind + '"><b>' + e(p.name) + '</b> · ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' checked. Nothing is saved until you press Import.</p>' + exP
      + '<ul class="gaps-n" data-gaps-counts><li data-n="ready">To import: <b>' + n.ready + '</b></li><li data-n="have">Already on file: <b>' + n.have + '</b></li>'
      + '<li data-n="blank">Not filled in: <b>' + n.blank + '</b></li><li data-n="bad">Problem: <b>' + n.bad + '</b>' + (why ? ' <span class="mut" data-gaps-why>(' + e(why) + ')</span>' : '') + '</li></ul>'
      + '<style>@media(max-width:899.98px){.gaps-t thead{display:none}.gaps-t tr{display:flex;flex-wrap:wrap;gap:2px 10px;padding:6px 0;border-top:1px solid var(--line)}.gaps-t td{padding:0;overflow-wrap:anywhere}.gaps-t td:first-child::before{content:"Row "}.gaps-t td[data-col]::before{content:attr(data-col) " ";color:var(--mut,inherit)}}</style>'
      + '<div class="scroll"><table class="jcal-imp-t gaps-t"><thead><tr><th>Row</th>' + cols.map(function (c) { return '<th>' + e(c) + '</th>'; }).join('') + '<th>status</th></tr></thead><tbody>'
      + shown.map(function (x) {
        var st = x.state === 'ready' ? 'ready' + (x.fields && x.fields.confirm_unusual ? ' (older than 7 days)' : '') : x.state === 'have' ? (x.why || 'already on file') : x.state === 'blank' ? 'not filled in' : x.state === 'saved' ? 'saved' : x.state === 'waits' ? 'waiting for your approval' : x.state === 'kept' ? 'not sent yet (kept on this device)' : '<span class="warn">' + e(x.why) + '</span>';
        return '<tr data-state="' + x.state + '"><td>' + x.line + '</td>' + cols.map(function (c) { return '<td data-col="' + e(c) + '">' + e(cellText(v, x, c)) + '</td>'; }).join('') + '<td data-col="status">' + (x.state === 'bad' ? st : e(st)) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      + (shown.length < rows.length ? '<p data-gaps-more>' + (rows.length - shown.length) + ' more rows checked and not shown.</p>' : '')
      + '<p class="gaps-go">' + (n.ready ? '<button class="btn" type="button" data-gaps-go>Import ' + n.ready + ' row' + (n.ready === 1 ? '' : 's') + '</button> ' : '')
      + '<button class="btn quiet" type="button" data-gaps-cancel>Cancel</button></p>';
  }

  /* ---- Download a template: line 1 a plain rule (detect() leaves it out), line 2 the heading row, then example rows whose
     first cell starts EXAMPLE (20 Dec 2026, owner): they show what a filled-in row looks like and are never saved. */
  var DATES = 'date as 17/11/2026 or 2026-11-17';
  var TEMPLATES = {
    daily: { head: 'date,job,room,dog,litter,outcome,note,job_key,room_id,dog_id,litter_id',
      ex: [['EXAMPLE 17/11/2026', 'Room clean', 'Room 1', '', '', 'done']],
      rule: 'Daily jobs: one row per job and day. Needed: ' + DATES + '; job (its name or job_key); outcome (done, concern or not done - concern and not done need a note). Add room, dog or litter when the job is for one. Ids win over names.' },
    nondaily: { head: 'done_on,job,room,dog,litter,outcome,note,last_done,due_from,every_days,job_key,target_kind,target_id',
      ex: [['EXAMPLE 17/11/2026', 'Nail trim', '', 'ANIMAL_A', '', 'concern', 'Split nail, checked']],
      rule: 'Non-daily jobs: one row per job done. Needed: done_on (' + DATES + '); job (its name or job_key); outcome (done, concern or not done - concern and not done need a note). Add room, dog or litter when the job is for one, or target_kind (room, dog or litter) and target_id. Ids win over names.' },
    itemjobs: { head: 'date,job,item,outcome,note,job_key,item_id',
      ex: [['EXAMPLE 17/11/2026', 'Bed wash', '12', 'done']],
      rule: 'Item jobs: one row per job, item and day. Needed: ' + DATES + '; job (its name or job_key); item (its number or name, or item_id); outcome (done, concern or not done - concern and not done need a note). The item must be the kind the job is for. Ids win over names.' },
    presence: { head: 'date,room,dog,present,note,dog_id,room_id',
      ex: [['EXAMPLE 17/11/2026', 'Room 1', 'ANIMAL_A', 'not here', 'At the vet']],
      rule: 'Presence: one row per dog and day. Needed: ' + DATES + '; dog; present (present or not here - not here needs a note). Ids win over names.' },
    temps: { head: 'date,room,thermometer,slot,min,max,room_empty,note,room_id,thermometer_id',
      ex: [['EXAMPLE 17/11/2026', 'Room 1', '', 'day', '16.5', '21.0'], ['EXAMPLE 17/11/2026', 'Room 2', '', 'overnight', '', '', 'yes']],
      rule: 'Temperatures: one row per room, thermometer and slot. Needed: ' + DATES + '; room (its code); slot (overnight or day); min and max in degrees C (e.g. 18.5), or room_empty yes. Name the thermometer when the room has more than one. Ids win over names.' },
    location: { head: 'date,dog,room,note,last_known_room,dog_id,room_id',
      ex: [['EXAMPLE 17/11/2026', 'ANIMAL_A', 'Room 1']],
      rule: 'Location: one row per dog and day it was in a room. Needed: ' + DATES + '; dog; room. Ids win over names.' }
  };
  /* The names on file today, one list per column, filled down under its heading in rows starting NAMES (20 Dec 2026, owner):
     staff copy a name exactly instead of guessing it. Built from the hub's records at the press; nothing is stored. */
  var NAMES_MAX = 400;
  function nameLists(kind, v) {
    if (!v) return null;
    var uniq = function (a) { return a.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(function (x, i, all) { return x && all.indexOf(x) === i; }).sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); }); };
    var rooms = uniq((v.areas || v.rooms || []).filter(function (a) { return !a.retired; }).map(function (a) { return a.code || a.cabin || a.name; }));
    var jobs = uniq((v.types || []).filter(function (t) { return String(t.active) !== 'false' && !/^round\./.test(t.type_key || ''); }).map(function (t) { return t.label; }));
    var dogs = uniq((v.dogs || v.subjects || []).map(function (d) { return d.name; }));
    var litters = uniq((v.litterList || []).map(function (l) { return l.name; }));
    var items = uniq(currentItems(v.items).map(function (x) { return x.item_no || x.name; }));
    var byRoom = function () {   // Temperatures: each room with its thermometers' names on the same row
      return (v.tempAreas || []).map(function (a) {
        return [a.code || a.label, (v.thermos || []).filter(function (h) { return h.area_id === a.id; }).map(function (h) { return h.name; }).filter(Boolean).join(' | ')];
      }).filter(function (r) { return r[0] && rooms.indexOf(r[0]) >= 0; }).sort(function (a, b) { return a[0].localeCompare(b[0], 'en', { numeric: true }); });
    };
    return { daily: { job: jobs, room: rooms, dog: dogs, litter: litters }, nondaily: { job: jobs, room: rooms, dog: dogs, litter: litters },
      itemjobs: { job: jobs, item: items }, presence: { room: rooms, dog: dogs }, location: { dog: dogs, room: rooms },
      temps: { pairs: byRoom() } }[kind] || null;
  }
  function nameRows(t, kind, v) {
    var L = nameLists(kind, v); if (!L) return [];
    var head = t.head.split(','), out = [];
    if (L.pairs) L.pairs.slice(0, NAMES_MAX).forEach(function (p) { var r = head.map(function () { return ''; }); r[0] = 'NAMES'; r[head.indexOf('room')] = p[0]; r[head.indexOf('thermometer')] = p[1]; out.push(r); });
    else {
      var n = Math.min(NAMES_MAX, Math.max.apply(null, Object.keys(L).map(function (c) { return L[c].length; }).concat([0])));
      for (var i = 0; i < n; i++) { var r = head.map(function (c) { return L[c] && L[c][i] || ''; }); r[0] = 'NAMES'; out.push(r); }
    }
    return out.map(function (r) { while (r.length > 1 && r[r.length - 1] === '') r.pop(); return r; });
  }
  /** {name, file, text} for one tab's template (by kind, or by its button's name), or null. Built only when the owner presses.
      v (optional): the hub's records, for the NAMES rows. */
  function template(kind, v) {
    for (var k in NAMES) if (NAMES[k] === kind) kind = k;
    var t = TEMPLATES[kind]; if (!t) return null;
    var one = sp().one.replace(/^./, function (c) { return c.toUpperCase(); });   // the example's placeholder name, in the hub's species word
    return { name: NAMES[kind], file: 'import-' + NAMES[kind].toLowerCase().replace(/[^a-z]+/g, '-') + '.csv', text: q(t.rule) + '\r\n' + t.head + '\r\n' + (t.ex || []).concat(nameRows(t, kind, v)).map(function (r) { return r.map(function (c) { return q(c === 'ANIMAL_A' ? one + ' A' : c); }).join(','); }).join('\r\n') + '\r\n' };
  }

  /** The page's Download a template buttons: saves the CSV made here (nothing fetched or kept) and says what was saved. */
  function download(name, v) {
    var t = template(name, v); if (!t) return 'No template for ' + name + '.';
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t.text], { type: 'text/csv' })); a.download = t.file;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return 'Downloaded ' + t.file + '.';
  }

  /** One row's answer from the script: sets x.state (and x.why) and returns it. failText(r) says why a row was refused. */
  /* 17 Dec 2026 (owner rule): Saved only when the script said saved; queued = waits for approval; DUPLICATE = already on file */
  function mark(x, r, failText) {
    var st = r && r.ok && r.result && r.result.status;
    if (r && r.kept) x.state = 'kept';
    else if (r && r.code === 'DUPLICATE') { x.state = 'have'; x.why = 'already on file'; }
    else if (st === 'queued' || st === 'pending') x.state = 'waits';
    else if (st === 'saved') x.state = 'saved';
    else { x.state = 'bad'; x.why = 'not saved: ' + failText(r || {}); }
    return x.state;
  }

  /** The finish line: {text, k}. c counts each state mark() gave, of n ready rows; bad lists 'row N (why)'. The style k follows
   *  the counts, not the first word. */
  function outcome(c, n, bad) {
    var s = c.saved || 0, w = c.waits || 0, d = c.have || 0, kept = c.kept || 0, left = n - s - w - d - kept - bad.length;
    return { k: bad.length ? 'bad' : w || kept || left > 0 ? 'wait' : s ? 'good' : '',
      text: 'Saved ' + s + (w ? ', waiting for your approval ' + w : '') + (d ? ', already on file ' + d : '') + ', not saved ' + bad.length +
        (kept ? ', not sent yet ' + kept + ' (kept on this device, sent by itself)' : '') + (left > 0 ? '. Stopped: ' + left + ' not sent' : '') + '.' +
        (bad.length ? ' ' + bad.slice(0, 20).join('; ') + (bad.length > 20 ? '; and ' + (bad.length - 20) + ' more' : '') + '.' : '') };
  }

  return { exampleText: exampleText, detect: detect, plan: plan, counts: counts, previewHtml: previewHtml, template: template, download: download, mark: mark, outcome: outcome, KINDS: Object.keys(TEMPLATES), LOCATION_OFF: LOCATION_OFF, LOCATION_MIN: LOCATION_MIN, atLeast: atLeast };
}));
