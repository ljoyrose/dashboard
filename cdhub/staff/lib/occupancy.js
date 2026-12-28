/*!
 * BLDOccupancy - who is on site and which room each dog was last recorded in.
 *
 * Pure functions, no network, no Drive. Works in a browser (window.BLDOccupancy) and in Node.
 * It mirrors the rule in apps-script/Specs.gs (occupancyLatest_): occupancy rows are NEVER edited, a move
 * adds a new row, and the current room is the row with the latest moved_in (a row with no moved_in ranks
 * below any dated row; a tie goes to the later row in the file).
 *
 * Input tables use design names:  { area:[], subject:[], subject_status:[], occupancy:[] }
 * (BLDLookups.fromTables maps the BLD-*.csv names to these).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./needs.js'), require('./presence.js'));
  else root.BLDOccupancy = factory(root.BLDNeeds, root.BLDPresence);
}(typeof self !== 'undefined' ? self : this, function (N, P) {
  'use strict';
  // needs.js missing on a page: every room counts as in use (never hides a room by mistake)
  N = N || { coversDay: function () { return true; }, today: function () { return new Date().toLocaleDateString('en-CA', { timeZone: ((typeof self !== 'undefined' && self.BLD_TZ) || 'Europe/London') }); } };

  // Permanently not on site (the owner 16 Oct, S02-7): sold, owned_by_family, Collected, deceased. Never asked to move.
  var GONE_KIND = { sold: true, owned_by_family: true, deceased: true };
  var GONE_STATE = { sold: true, collected: true, deceased: true };
  // Temporarily off site (vets, groomers...): status off_site_temp. Shown as "Away", keeps its room, not asked to move.
  var AWAY_STATE = 'off_site_temp';

  /**
   * Is room `a` in use on `day`? From BLD-requirement rows (need_type room.in_use, target_table area): a room with no
   * rows is in use; one with rows only on days a row covers. Rows are never deleted; a retired
   * room is hidden after its last day and still shows in History.
   */
  function inUse(a, day, reqRows) { return !!a && N.coversDay(reqRows, 'room.in_use', 'area', a.id, day || N.today()); }
  /**
   * Can dogs be placed in room `a` on `day`? A place such as a corridor is marked by a BLD-requirement row with need_type
   * room.no_dogs (target_table area), dated like every need row (a row, never a word in code).
   * No such row = dogs can be placed. The place still shows for temperatures; only the dog pickers leave it out.
   */
  function takesDogs(a, day, reqRows) { return !!a && !N.coversDay(reqRows, 'room.no_dogs', 'area', a.id, day || N.today(), { absentIs: false }); }
  /**
   * Is room `areaId` empty all day on `day`? A BLD-requirement row with need_type room.empty (target_table area), dated
   * like every need row ("mark h2 (iso) as empty since 01/01/25 ... temps can stay in records just
   * hide them"). No such row = not marked empty. Not the same as room.no_dogs: a corridor takes no dogs but its
   * temperatures still show. From the day rule room.empty.reading = newest_row is in force (`rules`), the newest row decides
   * (BLDNeeds.latestSays), so a later copy with a to_date ends an open one, and with occRows given a day any subject is
   * placed there is never empty. Before that day, or with no such rule, any row covering the day marks it empty.
   */
  function emptyOn(areaId, day, reqRows, occRows, rules) {
    day = day || N.today();
    if (!areaId) return false;
    if (!(N.newestReading && N.newestReading(rules, day))) return N.coversDay(reqRows, 'room.empty', 'area', areaId, day, { absentIs: false });
    if (!N.latestSays || !N.latestSays(reqRows, 'room.empty', 'area', areaId, day)) return false;
    return !(occRows && occupied(occRows, areaId, day));
  }
  /** True when the occupancy rows put any subject in room `areaId` on `day` (only subjects ever placed there are checked). */
  function occupied(rows, areaId, day) {
    var seen = {};
    return (rows || []).some(function (r) {
      if (!r || r.area_id !== areaId || !r.subject_id || seen[r.subject_id]) return false;
      seen[r.subject_id] = 1;
      var on = rowOn(rows, r.subject_id, day);
      return !!on && on.area_id === areaId;
    });
  }
  /**
   * The last empty day of room `areaId` before `day`, when it was marked empty and no longer is: the to_date of the row in
   * force, or the day before the first subject placed there after its from_date. '' when it is still empty or never was.
   */
  function emptyEnded(areaId, day, reqRows, occRows) {
    day = String(day || N.today()).slice(0, 10);
    var r = areaId && N.latestRow ? N.latestRow(reqRows, 'room.empty', 'area', areaId, day) : null;
    if (!r) return '';
    var from = String(r.from_date || '').slice(0, 10), to = String(r.to_date || '').slice(0, 10), first = '';
    (occRows || []).forEach(function (o) {
      var mi = String((o && o.area_id === areaId && o.moved_in) || '').slice(0, 10);
      if (mi && (!from || mi >= from) && mi <= day && (!first || mi < first)) first = mi;
    });
    var end = first ? addDay(first, -1) : '';
    if (to && to < day && (!end || to < end)) end = to;
    return end && (!from || end >= from) && end < day ? end : '';
  }
  function addDay(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /**
   * The readings as the screens show them: a reading on a day its room is marked empty (room.empty) keeps its row but
   * shows as Room empty with no temperatures. The records are never changed. dayOf(r) gives a reading's London day
   * (default: the first 10 characters of period_start, else taken_at).
   */
  function hideEmpty(readings, reqRows, dayOf, rules) {
    var has = (reqRows || []).some(function (r) { return r && r.need_type === 'room.empty'; });
    if (!has) return readings || [];
    dayOf = dayOf || function (r) { return String(r.period_start || r.taken_at || '').slice(0, 10); };
    return (readings || []).map(function (r) {
      if (!r || !emptyOn(r.area_id, dayOf(r), reqRows, null, rules)) return r;
      var c = {}; Object.keys(r).forEach(function (k) { c[k] = r[k]; });
      c.min_c = ''; c.max_c = ''; c.spot_c = ''; c.mitigation_note = ''; c.room_empty = 'yes'; c.empty_by_rule = 'yes';
      return c;
    });
  }
  /**
   * Overnight cabin (The round, overnight picker)? A day pen is marked by a BLD-requirement row with need_type
   * room.no_overnight (target_table area), dated like every need row. No such row = overnight placement is allowed
   * (if takesDogs is also true). Need type is a row value, never a room name in code.
   */
  function takesOvernight(a, day, reqRows) {
    return takesDogs(a, day, reqRows) && !N.coversDay(reqRows, 'room.no_overnight', 'area', a.id, day || N.today(), { absentIs: false });
  }
  /**
   * Occupancy record in force on `day` (includes a leave row): the latest moved_in on or before that day
   * (a row with no moved_in ranks below any dated row; a tie goes to the later row in the file).
   * Future moved_in is ignored. rowOn() then drops a stay whose moved_out is before the day, a leave, or a temporary off-site.
   * dailyList uses recordOn so a future leave cannot hide a dog who is still here today.
   */
  function recordOn(rows, subjectId, day) {
    day = String(day || '').slice(0, 10);
    var best = null, bestKey = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i];
      if (r.subject_id !== subjectId) continue;
      var mi = String(r.moved_in || '').slice(0, 10);
      if (mi && day && mi > day) continue;
      var key = mi || '';
      if (best === null || key > bestKey || (key === bestKey && i >= bestIdx)) { best = r; bestKey = key; bestIdx = i; }
    }
    return best;
  }
  function rowOn(rows, subjectId, day) {
    var best = recordOn(rows, subjectId, day);
    if (!best) return null;
    var mo = String(best.moved_out || '').slice(0, 10);
    if (mo && day && mo < day) return null;
    if (!best.area_id || offSite(best)) return null;
    if (String(best.off_site_kind || '').toLowerCase() === 'temporary') return null;
    return best;
  }
  /** Subject ids recorded in `areaId` on `day` (dated occupancy, including dogs who have since left). */
  function inArea(rows, areaId, day) {
    var seen = {}, ids = [];
    (rows || []).forEach(function (r) {
      if (!r.subject_id || seen[r.subject_id]) return;
      seen[r.subject_id] = 1;
      var row = rowOn(rows, r.subject_id, day);
      if (row && row.area_id === areaId) ids.push(r.subject_id);
    });
    return ids;
  }
  /** Latest occupancy row for one dog, or null. */
  function latestRow(rows, subjectId) {
    var best = null, bestKey = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i];
      if (r.subject_id !== subjectId) continue;
      var key = r.moved_in || '';
      if (best === null || key > bestKey || (key === bestKey && i >= bestIdx)) { best = r; bestKey = key; bestIdx = i; }
    }
    return best;
  }

  /** Is a dog off site according to its latest row? */
  function offSite(row) {
    if (!row) return false;
    if (P) { var says = P.rowSays(row); return !!says && says.state === 'gone'; }
    var cls = String(row.classification || '').toLowerCase();
    return !!GONE_KIND[String(row.off_site_kind || '').toLowerCase()] || cls === 'collected' || cls === 'deceased';
  }

  /**
   * The daily list: every dog on site, with the room it was last recorded in.
   * A dog is NOT listed when its latest occupancy row says sold / owned_by_family / collected / deceased, or when
   * its status says Sold / Collected / Deceased. A dog whose status is off_site_temp IS listed, flagged `away: true`
   * (as is one whose latest occupancy row has off_site_kind temporary, also flagged `out: true`, shown as Off-site):
   * it keeps its room and is not asked to move. A dog with no occupancy row at all is listed (room not recorded)
   * only when a status row says it is not sold or collected; otherwise it is counted in `skipped`.
   * @return {{dogs:Array<{id,label,areaId,areaLabel,known,lastMovedIn,away}>, skipped:number, areas:Array}}
   */
  /** One room name everywhere: the code, without a retired room's ZZ_ mark, and "Isolation" after the
   *  isolation room (its use starts with "Isolation", e.g. H2). Matching is by id, never by this text. */
  function roomName(a) {
    var c = String((a && (a.code || a.id)) || '').replace(/^ZZ_/, '');
    return /^\s*isolation\b/i.test(String((a && a.use) || '')) && !/isolation|\biso\b/i.test(c) ? c + ' Isolation' : c;
  }
  /** Room order: the area's own group_sort first, then its code in natural order (3B.4/5 before 3B.9/10).
   *  No list in code: a new group or room sorts by its row. A room with no group_sort goes last. */
  function byPlace(a, b) {
    var x = a.sort || Infinity, y = b.sort || Infinity;
    if (x !== y) return x < y ? -1 : 1;
    return String(a.label).localeCompare(String(b.label), 'en', { numeric: true, sensitivity: 'base' });
  }
  function dailyList(T, day) {
    T = T || {};
    day = day || N.today();
    var areas = (T.area || []).filter(function (a) { return inUse(a, day, T.requirement); }).map(function (a) {
      return { id: a.id, label: roomName(a), group: a.grouping || '', sort: parseFloat(a.group_sort) || 0, dogs: takesDogs(a, day, T.requirement) };
    }).sort(byPlace);
    var areaById = {};
    areas.forEach(function (a) { areaById[a.id] = a; });
    var state = {};
    if (!P) (T.subject_status || []).forEach(function (s) { state[s.subject_id] = String(s.state || ''); });
    var dogs = [], skipped = 0;
    (T.subject || []).forEach(function (s) {
      var st, row, out, away;
      if (P) {
        var here = P.subjectOn(T, s.id, day, { subject: s });
        if (here.state === 'gone') return;
        row = here.latest;
        var mo2 = row ? String(row.moved_out || '').slice(0, 10) : '';
        if (mo2 && day && mo2 < day) row = null;   // stay has ended and no later row
        st = here.status ? String(here.status.state || '').toLowerCase() : null;
        if (!row && st === null) { skipped++; return; }
        out = here.state === 'away' && here.reason !== AWAY_STATE;   // in-force row says Off-site: no room
        away = here.state === 'away';
        if (!here.row) row = out ? row : (row && row.area_id ? row : null);
      } else {
        st = state[s.id] !== undefined ? state[s.id].toLowerCase() : null;
        if (st !== null && GONE_STATE[st]) return;
        row = recordOn(T.occupancy, s.id, day);
        if (offSite(row)) return;
        var mo = row ? String(row.moved_out || '').slice(0, 10) : '';
        if (mo && day && mo < day) row = null;   // stay has ended and no later row
        if (!row && st === null) { skipped++; return; }
        out = !!row && String(row.off_site_kind || '').toLowerCase() === 'temporary';   // in-force row says Off-site: no room
        away = st === AWAY_STATE || out;
      }
      var a = row && row.area_id && !out ? areaById[row.area_id] : null;
      dogs.push({
        id: s.id, label: s.name || s.id,
        areaId: a ? a.id : '', areaLabel: a ? a.label : '', known: !!a,
        lastMovedIn: row ? (row.moved_in || '') : '',
        away: away, out: out
      });
    });
    // dogs whose room is not recorded come first (they need a person to pick), then by room, then name; Away dogs last
    dogs.sort(function (x, y) {
      if (!!x.away !== !!y.away) return x.away ? 1 : -1;
      if (x.known !== y.known) return x.known ? 1 : -1;
      var ax = x.known ? areaById[x.areaId].sort : 0, ay = y.known ? areaById[y.areaId].sort : 0;
      if (ax !== ay) return ax - ay;
      if (x.areaLabel !== y.areaLabel) return x.areaLabel < y.areaLabel ? -1 : 1;
      return x.label < y.label ? -1 : x.label > y.label ? 1 : 0;
    });
    return { dogs: dogs, skipped: skipped, areas: areas };
  }

  /**
   * Load the daily list through the script with the staff code (no Google sign-in), as far as the owner has allowed.
   * @param {Object} save a BLDSave instance
   * @return {Promise<{ok:true, lookups:{areas,dogs,subjects,dogsSkipped}} | {ok:false, message}>}
   */
  function loadViaScript(save) {
    return save.readMany(['area', 'subject', 'occupancy', 'subject_status', 'requirement'], ['requirement']).then(function (r) {
      if (!r.ok) return { ok: false, message: r.message || 'Could not load the ' + (save.w ? String(save.w('p', String(save.w('n', 'dog')).toLowerCase() + 's')).toLowerCase() : 'dogs') + '.' };
      var t = r.tables, d = dailyList({ area: t.area, subject: t.subject, subject_status: t.subject_status, occupancy: t.occupancy, requirement: t.requirement });
      return { ok: true, lookups: {
        areas: d.areas, dogs: d.dogs, dogsSkipped: d.skipped,
        subjects: (t.subject || []).map(function (x) { return { id: x.id, label: x.name || x.id }; })
      } };
    });
  }

  return { roomName: roomName, latestRow: latestRow, recordOn: recordOn, rowOn: rowOn, inArea: inArea, offSite: offSite, inUse: inUse, takesDogs: takesDogs, emptyOn: emptyOn, emptyEnded: emptyEnded, occupied: occupied, hideEmpty: hideEmpty, takesOvernight: takesOvernight, dailyList: dailyList, loadViaScript: loadViaScript };
}));
