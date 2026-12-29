/*!
 * BLDDue - when each job was last done and when it is next due, from BLD-check_type and BLD-check_log rows.
 * Works everything out from rows the owner entered: nothing here names a job. No screen, no saving, no data.
 *
 * Reads two check_type columns that are NOT on the sheet yet. Until they are, every job is simply "as needed":
 *   every_days  whole number of days between jobs; blank means as needed
 *   includes    type_keys this job also covers, separated by | (a full groom can restart nails and ears;
 *               a whole-site clean can restart each room's daily clean, except rooms in its not_in_areas)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./presence.js'));
  else root.BLDDue = factory(root.BLDPresence);
}(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  var DAY = 86400000;
  var londonFmt = null, londonTz = '', londonHr = {}, londonHrN = 0;

  /* 17 Dec 2026 (Compliance opened slowly: this ran for every log row of every dog, room and litter, 55% of the jobs-due
     count). Every time zone is a whole number of quarter hours from UTC, so each quarter hour's date is worked out once. */
  function londonDate(value) {
    var d = new Date(value), t = d.getTime();
    if (isNaN(t)) return '';
    var tz = (typeof self !== 'undefined' && self.BLD_TZ) || 'Europe/London';
    if (!londonFmt || londonTz !== tz) {
      londonTz = tz; londonHr = {}; londonHrN = 0;
      londonFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    var h = Math.floor(t / 900000), out = londonHr[h];
    if (out === undefined) { if (++londonHrN > 40000) { londonHr = {}; londonHrN = 1; } out = londonHr[h] = londonFmt.format(d); }
    return out;
  }
  function addDays(date, n) { return new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10); }
  function daysBetween(from, to) { return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY); }
  function isOff(v) { return String(v).toLowerCase() === 'false'; }
  function flagOn(v) { var s = String(v == null ? '' : v).trim().toLowerCase(); return s === 'true' || s === 'on' || s === 'yes' || s === '1'; }
  function ymd(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  /* a real day: not empty and not the epoch (a blank date read as 0) */
  function realDay(v) { var s = ymd(v); return s && s > '1970-01-01' ? s : ''; }
  var GONE_STATE = { sold: 1, collected: 1, deceased: 1 };
  var OCCUPIED_KEY = { isolation_clean: 1, iso_clean: 1 };   // room jobs that need a dog there that day
  var ROOM_ONLY_KEY = { daily_clean: 1, deep_clean: 1, room_disinfected: 1, full_clean: 1, room_emptied: 1 };
  var OWN_TABLE = { weight: 'weight', weighing: 'weight', weights: 'weight', weight_condition: 'weight', 'weight and condition': 'weight', medicine: 'dispense', medicines: 'dispense', meds: 'dispense', dispense: 'dispense', parasites: 'parasites', parasite: 'parasites', vaccination: 'vaccination', vaccinations: 'vaccination', vaccine: 'vaccination', microchip: 'microchip', microchips: 'microchip' };

  function ruleRow(rules, key, day) {
    var best = null;
    (rules || []).forEach(function (r) {
      if (r.rule_key !== key || !r.effective_from || r.effective_from > day || (r.to_date && r.to_date < day)) return;
      if (!best || r.effective_from >= best.effective_from) best = r;   // a tie: the later row (same-day change, 4 Dec 2026)
    });
    return best;
  }
  function ruleOn(rules, key, day) { var row = ruleRow(rules, key, day); return !!(row && flagOn(row.value)); }
  /** All-subject checks can leave juveniles out. No row and no setting = include them. */
  function excludeJuvenile(rules, typeKey, day, settings) {
    var best = null;
    (settings || []).forEach(function (r) {
      if (r.type_key !== typeKey || !r.from_date || r.from_date > day || (r.to_date && r.to_date < day)) return;
      if (!best || String(r.from_date) >= String(best.from_date)) best = r;
    });
    if (best && flagOn(best.exclude_juvenile)) return true;
    return ruleOn(rules, 'job.exclude_juvenile.' + typeKey, day) || ruleOn(rules, 'job.exclude_juvenile', day);
  }
  /* ADULTS ONLY (owner decision 4 Dec 2026, per job): a check_type row with adults_only on leaves young dogs
     (isJuvenile: pups not yet grown) out of that job, for dog jobs and per-dog site jobs alike: lists, due and late
     counts, the dog card. The row in force decides (versioned as usual). No column, or off: as before, so health checks,
     parasites, vaccination and medicine keep every dog. The older switch (check_setting exclude_juvenile, rule
     job.exclude_juvenile) still works for site jobs. */
  function adultsOnly(job) { return !!job && flagOn(job.adults_only); }
  function leavePupsOut(job, rules, day, settings) { return adultsOnly(job) || excludeJuvenile(rules, job.type_key, day, settings); }
  function adultMonths(rules, day) {
    var row = ruleRow(rules, 'dog.adult_from_months', day);
    var n = row ? parseInt(row.value, 10) : 6;
    return n > 0 ? n : 6;
  }
  function ageMonths(dob, day) {
    dob = ymd(dob); day = ymd(day);
    if (!dob || !day) return null;
    var m = (Number(day.slice(0, 4)) - Number(dob.slice(0, 4))) * 12 + (Number(day.slice(5, 7)) - Number(dob.slice(5, 7)));
    if (Number(day.slice(8, 10)) < Number(dob.slice(8, 10))) m--;
    return m < 0 ? null : m;
  }
  function isJuvenile(subject, day, rules) {
    if (!subject) return false;
    var kind = String(subject.kind || '').trim().toLowerCase();
    if (kind.indexOf('pup') === 0) return true;
    if (kind === 'adult') return false;
    var age = ageMonths(subject.dob, day);
    if (age == null) return false;
    return age < adultMonths(rules, day);
  }
  function recordOn(rows, subjectId, day) {
    var best = null, bestKey = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i];
      if (r.subject_id !== subjectId) continue;
      var mi = ymd(r.moved_in);
      if (mi && day && mi > day) continue;
      var key = mi || '';
      if (best === null || key > bestKey || (key === bestKey && i >= bestIdx)) { best = r; bestKey = key; bestIdx = i; }
    }
    return best;
  }
  function placedOn(rows, subjectId, day) {
    var best = recordOn(rows, subjectId, day);
    if (!best) return null;
    var mo = ymd(best.moved_out);
    if (mo && day && mo < day) return null;
    if (!best.area_id) return null;
    var kind = String(best.off_site_kind || '').toLowerCase();
    if (kind === 'sold' || kind === 'owned_by_family' || kind === 'deceased' || kind === 'temporary') return null;
    var cls = String(best.classification || '').toLowerCase();
    if (cls === 'collected' || cls === 'deceased') return null;
    return best;
  }
  function statusOn(rows, subjectId, day) {
    var best = null, bestFrom = '', bestIdx = -1;
    for (var i = 0; i < (rows || []).length; i++) {
      var s = rows[i];
      if (s.subject_id !== subjectId) continue;
      var from = ymd(s.from_date), to = ymd(s.to_date);
      if (from && day && from > day) continue;
      if (to && day && to < day) continue;
      if (best === null || from > bestFrom || (from === bestFrom && i >= bestIdx)) { best = s; bestFrom = from; bestIdx = i; }
    }
    return best;
  }
  /** On site that day: a placement in force, and a status that is not sold, collected or deceased. No occupancy list = the caller already chose.
      site.on_site_from (owner rule, value = a date): from that date a dog with a status in force that is not gone counts as on site
      even with no room in force that day (room history before rooms were recorded, or after a whelping stay ends). A litter
      puppy still needs its stay: it is only here while placed (the owner 1 Dec 2026: all 27 adults on site from 9 Apr 2025). */
  function onSite(subject, occupancy, statuses, day, rules) {
    if (!subject || !subject.id) return false;
    if (!occupancy) return true;
    day = ymd(day);
    var st = statusOn(statuses || [], subject.id, day);
    if (st && GONE_STATE[String(st.state || '').toLowerCase()]) return false;
    if (P && P.goneOn({ subject_status: statuses || [], occupancy: occupancy }, subject.id, day, { subject: subject })) return false;
    if (placedOn(occupancy, subject.id, day)) return true;
    var from = ymd(ruleValue(rules, 'site.on_site_from', day));
    if (!st || !from || !day || from > day) return false;
    if ((subject.birth_litter_id || subject.birthLitter) && isJuvenile(subject, day, rules)) return false;
    return true;
  }
  function jobToken(job) { return (String(job.type_key || '') + ' ' + String(job.label || '')).toLowerCase().replace(/[_-]+/g, ' '); }
  function occupiedOnly(job) {
    if (perDogRoom(job)) return true;
    if (OCCUPIED_KEY[String(job.type_key || '')]) return true;
    var t = jobToken(job);
    return t.indexOf('isolation clean') >= 0 || t.indexOf('iso clean') >= 0;
  }
  function roomOnlyJob(job) {
    if (ROOM_ONLY_KEY[String(job.type_key || '')]) return true;
    var t = jobToken(job);
    return t.indexOf('deep clean') >= 0 || t.indexOf('room disinfected') >= 0 || t.indexOf('full clean') >= 0 || t.indexOf('room emptied') >= 0;
  }
  function nonRoomKind(v) {
    var k = String(v || '').toLowerCase().replace(/[\s_-]+/g, '');
    return k === 'field' || k === 'fields' || k === 'corridor' || k === 'corridors';
  }
  /* a row in the weights table is a done for weight_condition ("Weight and condition") too (the owner 2 Dec 2026) */
  function ownKey(job) {
    var k = String(job.type_key || '').trim().toLowerCase();
    if (OWN_TABLE[k]) return OWN_TABLE[k];
    var lab = String(job.label || '').trim().toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    return OWN_TABLE[lab] || '';
  }
  /* A job kept in BLD-dispense (3 Dec 2026): the medicine job counts every live dose; the parasites job the doses of a wormer,
     flea or tick product (BLDMedRows.parasiteProduct, when the page has it). Not counted: a dose replaced by an Amend (another
     row's corrects_id), a Remove (end_reason), a course dose not given, and a job record's copy (note or source names a clg- id:
     the job record counts). Other tables pass through. */
  var COPY_RE = /\bclg-(?=[a-z0-9-]*\d)[a-z0-9-]+/i;
  function copyLinks(links) {
    var m = {};
    (links || []).forEach(function (l) {
      if (!l || l.from_table !== 'dispense' || l.role !== 'copy_of' || l.to_table !== 'check_log' || String(l.to_date || '').trim()) return;
      var f = String(l.from_id || '').trim(), t = String(l.to_id || '').trim();
      if (f && t) (m[f] = m[f] || []).push(t);
    });
    return m;
  }
  function ownRows(records, table) {
    records = records || {};
    if (table !== 'dispense' && table !== 'parasites') return records[table] || [];
    var all = records.dispense || [], gone = {}, MR = typeof BLDMedRows !== 'undefined' ? BLDMedRows : null, paired = copyLinks(records.links);
    var byId = {};
    all.forEach(function (r) {
      if (!r) return;
      if (String(r.corrects_id || '').trim()) gone[String(r.corrects_id).trim()] = 1;
      if (String(r.id || '').trim()) byId[String(r.id).trim()] = r;
    });
    function isCopy(r) {
      for (var n = 0, x = r; x && n < 50; n++) {
        if (paired[String(x.id || '').trim()] || COPY_RE.test(x.note + ' ' + x.source)) return true;
        var up = String(x.corrects_id || '').trim();
        x = up ? byId[up] : null;
      }
      return false;
    }
    return all.filter(function (r) {
      if (!r || gone[String(r.id || '').trim()] || String(r.end_reason || '').trim() || String(r.outcome || '').trim() === 'not_given') return false;
      if (isCopy(r)) return false;
      return table === 'dispense' || !!(MR && MR.parasiteProduct && MR.parasiteProduct(r.product));
    });
  }
  function isVaccineDose(r) { return (String(r.event_kind || '').trim() || 'vaccination') === 'vaccination'; }
  function vaccineStates(rows, today, opt) {
    opt = opt || {};
    var alias = opt.sameDisease || {}, every = +opt.everyDays || 0, by = {}, known = {};
    function day(v) { var s = ymd(String(v || '').trim()), n = s ? Date.parse(s + 'T00:00:00Z') : NaN; return n === n && new Date(n).toISOString().slice(0, 10) === s ? s : ''; }
    function product(r) { return String(r.product_shorthand || r.product || '').trim().toLowerCase(); }
    function codes(r) { return String(r.diseases_covered || '').split(';').map(function (c) { c = c.trim(); return alias[c] || c; }).filter(Boolean); }
    var live = (rows || []).filter(function (r) { return r && !String(r.voided_on || '').trim() && !(day(r.given_on) > today); });
    var doses = live.filter(isVaccineDose), not = live.filter(function (r) { return String(r.event_kind || '').trim() === 'next_dose_not_needed'; });
    doses.forEach(function (r) {
      var c = codes(r), p = product(r), on = day(r.given_on);
      if (c.length && (!known[p] || on >= known[p].on)) known[p] = { on: on, codes: c };
    });
    doses.forEach(function (r) {
      var c = codes(r), p = product(r), on = day(r.given_on);
      if (!c.length) c = known[p] ? known[p].codes : ['product:' + p];
      c.forEach(function (k) {
        if (!by[k] || on > by[k].on) by[k] = { on: on, rows: [r] };
        else if (on === by[k].on) by[k].rows.push(r);
      });
    });
    return Object.keys(by).sort().map(function (k) {
      var last = by[k].on, open = by[k].rows.filter(function (r) {
        return !not.some(function (n) {
          var only = codes(n), named = day(n.next_due_on_card), card = day(r.next_due_on_card);
          return product(n) === product(r) && day(n.given_on) >= last && (!only.length || only.indexOf(k) >= 0) && (!named || !card || named === card);
        });
      });
      if (!open.length) return { disease: k, last: last, due: '', state: 'not_needed' };
      var due = open.map(function (r) { return day(r.next_due_on_card); }).filter(Boolean).sort()[0] || (every && last ? addDays(last, every) : '');
      return { disease: k, last: last, due: due, state: !due ? 'no_date' : due < today ? 'overdue' : 'ok' };
    });
  }
  function ownDate(table, row) {
    if (!row || ymd(row.voided_on)) return '';
    if (table === 'weight') return ymd(row.performed_on || row.on || row.taken_at);
    if (table === 'vaccination' && !isVaccineDose(row)) return '';
    if (table === 'dispense' || table === 'parasites' || table === 'vaccination') return ymd(row.given_on || row.performed_on);
    if (table === 'microchip') return ymd(row.fitted_on || row.implanted_on || row.chipped_on || row.registered_on || row.performed_on || row.given_on || row.from_date);
    return '';
  }

  /** The day a dog came to the site: dob for a puppy born here (birth_litter_id), else its earliest stay in a room
      (occupancy moved_in, not an off-site row). '' when not known. */
  function arrivedOn(subject, occupancy) {
    if (!subject || !subject.id) return '';
    if ((subject.birth_litter_id || subject.birthLitter) && ymd(subject.dob)) return ymd(subject.dob);
    var best = '';
    (occupancy || []).forEach(function (r) {
      if (!r || r.subject_id !== subject.id || !r.area_id) return;
      var kind = String(r.off_site_kind || '').toLowerCase();
      if (kind === 'sold' || kind === 'owned_by_family' || kind === 'deceased' || kind === 'temporary') return;
      var mi = ymd(r.moved_in);
      if (mi && (!best || mi < best)) best = mi;
    });
    return best;
  }
  /** When a job started: the effective_from of the row in force; for a check with several type_keys (a family of copies),
      the earliest effective_from in the family. */
  function startsOf(types) {
    var m = {};
    families(types).forEach(function (g) {
      var keys = {}, first = '';
      g.forEach(function (r) { keys[canonKey(r.type_key) || r.id] = 1; var f = ymd(r.effective_from); if (f && (!first || f < first)) first = f; });
      if (Object.keys(keys).length < 2 || !first) return;
      g.forEach(function (r) { if (r.type_key) m[r.type_key] = first; });
    });
    return m;
  }

  /** A whole number of days above zero, or null for as needed. */
  function everyDays(v) {
    var s = String(v == null ? '' : v).trim();
    if (!/^[0-9]+$/.test(s)) return null;
    var n = parseInt(s, 10);
    return n > 0 ? n : null;
  }
  function includesOf(row) {
    return String(row.includes || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  /**
   * What a saved row covers (3 Dec 2026, the owner: one site tap covers the per-dog and room jobs it includes). The
   * includes of the row of the same type_key in force on the day it was done (newest effective_from on or before it),
   * so a later row dated back fills past days; with none in force then, the saved row's own includes.
   */
  function includesOn(types, version, date) {
    var best = null, key = version && version.type_key;
    if (key) (types || []).forEach(function (t) {
      if (!t || t.type_key !== key || !t.effective_from || String(t.effective_from).slice(0, 10) > date) return;
      if (!best || String(t.effective_from) >= String(best.effective_from)) best = t;   // the same date: the later row wins
    });
    return includesOf(best || version || {});
  }
  /** A row for the whole site: no dog, room or litter, and no list of dogs. */
  function siteWide(log) {
    return !log.subject_id && !log.area_id && !log.litter_id && !String(log.covered_ids || '').trim() && !String(log.exceptions || '').trim();
  }
  /** Days a dog was marked not here (an exception word not_here on any row): a site row never covers it then. */
  function notHereDays(logs, dogId) {
    var out = {};
    if (!dogId) return out;
    (logs || []).forEach(function (l) {
      String(l.exceptions || '').split('|').forEach(function (p) {
        var b = String(p).split(':');
        if (String(b[0] || '').trim() === dogId && String(b[1] || '').trim() === 'not_here') { var d = londonDate(l.happened_at || l.taken_at); if (d) out[d] = 1; }
      });
    });
    return out;
  }

  /** type_key with dots and underscores ignored, so round.presence and round_presence are one check. */
  function canonKey(typeKey) { return String(typeKey || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  /** cty-water_bowls-2 and cty-water_bowls-1 share cty-water_bowls. A random id has no base. */
  function baseId(id) { var m = /^(cty-.+)-\d+$/.exec(String(id || '').trim()); return m ? m[1] : ''; }
  function normLabel(s) { return String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  /** 0 = the original (no trailing number, or -1). 2, 3… = a later copy such as cty-water_bowls-2. */
  function copyRank(id) { var m = /-(\d+)$/.exec(String(id || '')); if (!m) return 0; var n = parseInt(m[1], 10); return n <= 1 ? 0 : n; }

  /**
   * Rows that are the same check: the same type_key (punctuation ignored), the same base id
   * (cty-water_bowls-1 and cty-water_bowls-2), or the same label on the same target.
   * A real version change keeps one type_key and a later effective_from; that stays one group.
   */
  function families(types) {
    var rows = (types || []).filter(function (r) { return r && (r.id || r.type_key); });
    var parent = [];
    function find(i) { if (parent[i] == null) parent[i] = i; if (parent[i] !== i) parent[i] = find(parent[i]); return parent[i]; }
    function unite(a, b) { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); }
    var byKey = {}, byBase = {}, byLabel = {};
    rows.forEach(function (r, i) {
      var k = canonKey(r.type_key), b = baseId(r.id), lab = normLabel(r.label);
      if (k) { if (byKey[k] != null) unite(byKey[k], i); byKey[k] = find(i); }
      if (b) { if (byBase[b] != null) unite(byBase[b], i); byBase[b] = find(i); }
      if (lab.length > 2) { var lk = lab + '\n' + String(r.target || ''); if (byLabel[lk] != null) unite(byLabel[lk], i); byLabel[lk] = find(i); }
    });
    var groups = {};
    rows.forEach(function (r, i) { var g = find(i); (groups[g] = groups[g] || []).push(r); });
    return Object.keys(groups).map(function (k) { return groups[k]; });
  }

  /**
   * The row a new save should name. One type_key: the newest row in force (a real change of frequency or wording).
   * Several type_keys that are the same check: the original, not the later copy.
   */
  function mainOf(group, today) {
    var day = String(today || '9999-12-31').slice(0, 10);
    var live = (group || []).filter(function (r) { return !isOff(r.active) && (!r.effective_from || String(r.effective_from).slice(0, 10) <= day); });
    if (!live.length) return null;
    var byKey = {};
    live.forEach(function (r) {
      var k = canonKey(r.type_key) || r.id, cur = byKey[k];
      if (!cur || String(r.effective_from || '') > String(cur.effective_from || '')) byKey[k] = r;
    });
    var reps = Object.keys(byKey).map(function (k) { return byKey[k]; });
    reps.sort(function (a, b) { var d = copyRank(a.id) - copyRank(b.id); return d || String(a.effective_from || '').localeCompare(String(b.effective_from || '')); });
    return reps[0];
  }

  /** check_type id -> the type_key new saves and calendars use for that family. */
  function familyKeyOf(types, today) {
    var map = {};
    families(types).forEach(function (g) {
      var main = mainOf(g, today) || g[0], key = main && main.type_key;
      g.forEach(function (r) { if (r.id && key) map[r.id] = key; });
    });
    return map;
  }

  /** Every check_type id in the same family as this id or type_key. */
  function familyIds(types, keyOrId) {
    var want = String(keyOrId || ''), hit = null;
    families(types).forEach(function (g) {
      if (g.some(function (r) { return r.id === want || r.type_key === want || canonKey(r.type_key) === canonKey(want); })) hit = g;
    });
    return hit ? hit.map(function (r) { return r.id; }) : (want ? [want] : []);
  }

  /** A job of The round (Present, round.*): written by The round, daily, though its row has no every_days. */
  function isRound(typeKey) { return String(typeKey || '').indexOf('round.') === 0 || canonKey(typeKey) === 'roundpresence'; }
  function roundFamily(g) {
    return g.some(function (r) { return isRound(r.type_key); });
  }

  /** For each check, the row in force today. A later copy of the same check (same name or base id) is not a second job.
   *  A job whose latest row of that type_key is switched off is left out. */
  function jobsInForce(types, today) {
    var best = {};
    (types || []).forEach(function (r) {
      if (!r.type_key || !r.effective_from || r.effective_from > today) return;
      if (!best[r.type_key] || r.effective_from > best[r.type_key].effective_from) best[r.type_key] = r;
    });
    var list = Object.keys(best).map(function (k) { return best[k]; }).filter(function (r) { return !isOff(r.active) && r.target !== 'item'; });
    var out = [];
    families(list).forEach(function (g) {
      if (roundFamily(g)) return;   // Present and the rest of the round are written by The round, never a job
      var main = mainOf(g, today);
      if (main && best[main.type_key]) out.push(best[main.type_key]);
    });
    return out;
  }

  /** Log rows that still stand: a corrected row gives way to the row that corrects it. */
  function standing(logs) {
    var replaced = {};
    (logs || []).forEach(function (r) { if (r.corrects_id) replaced[r.corrects_id] = true; if (r.outcome === 'needed') replaced[r.id] = replaced[r.note_for_id || r.id] = true; });   // 1.5.89
    return (logs || []).filter(function (r) { return !replaced[r.id]; });
  }

  /* a room job about dogs: one room tap saves one line for each dog ticked */
  function perDogRoom(job) { return job.target === 'area' && job.site_scope === 'per_dog'; }
  /* only_in_areas: room ids by |, the only rooms a room job belongs to (isolation jobs); blank = every room */
  /* iso: the isolation rooms' ids; an iso_ / isolation_ job with no list is theirs alone (14 Dec 2026) */
  function inRooms(job, areaId, iso) {
    var only = listOf(job.only_in_areas);
    if (!only.length && /^iso(lation)?_/.test(job.type_key)) only = (iso || []).concat('-');   /* rooms not known: none */
    return !only.length || only.indexOf(areaId || '') >= 0;
  }
  function isoRooms(a) { return a && a.filter(function (x) { return /^\s*isolation\b/i.test(x.use); }).map(function (x) { return x.id; }); }
  /* a whole-site job about dogs (health check): each dog as they go, or all at once; one line per dog either way */
  function perDogSite(job) { return job.target === 'none' && job.site_scope === 'per_dog'; }
  /* the dogs such a job covers here: target.dogs ([{id, area_id}]) less those in rooms it never covers (isolation) */
  function dogsFor(job, target) {
    var never = listOf(job.not_in_areas);
    return (target.dogs || []).filter(function (x) { return never.indexOf(x.area_id || '') < 0 && inGroups(job, x.groups); });
  }
  /** Subjects a whole-site job covers on one day: on site then, born, and juveniles only when the check still includes them. */
  function subjectsFor(job, subjects, day, opts) {
    opts = opts || {};
    day = ymd(day);
    var list = subjects || [];
    if (opts.occupancy) list = list.filter(function (d) { return onSite(d, opts.occupancy, opts.statuses, day, opts.rules); });
    list = list.filter(function (d) { return !d.dob || ymd(d.dob) <= day; });
    list = dogsFor(job, { dogs: list });
    if (perDogSite(job) && leavePupsOut(job, opts.rules, day, opts.settings)) list = list.filter(function (d) { return !isJuvenile(d, day, opts.rules); });
    return list;
  }
  /* only_groups: group keys by |, the only dogs a dog job belongs to (e.g. breeding dogs); blank = every dog. An owner row, dated by
     effective_from like the rest of the job. groups = that dog's groups on the day (groupsOf); not given = the caller does not know, so the job shows */
  function inGroups(job, groups) {
    var only = listOf(job.only_groups);
    if (!only.length || !groups) return true;
    return only.some(function (k) { return groups.indexOf(k) >= 0; });
  }
  /** A dog's groups on `day`: BLD-links rows role member_of from the dog (subject/subjects) to a group, open on that day. */
  function groupsOf(links, subjectId, day) {
    return (links || []).filter(function (k) {
      return k.role === 'member_of' && (k.from_table === 'subject' || k.from_table === 'subjects') && k.from_id === subjectId && k.to_table === 'group'
        && (!k.from_date || k.from_date <= day) && (!k.to_date || k.to_date >= day);
    }).map(function (k) { return k.to_id; });
  }
  function appliesTo(job, target, iso) {
    var t = job.target;
    iso = iso || target.areaUse != null && isoRooms([{ id: target.area_id, use: target.areaUse }]);
    if (target.litter_id) return t === 'litter';
    if (perDogSite(job) && target.dogs) return dogsFor(job, target).length > 0;
    if (target.subject_id) return (t === 'dog' || t === 'either' || (!!target.everyDog && perDogRoom(job) && inRooms(job, target.dogArea, iso))) && inGroups(job, target.groups);
    /* a room job saved per dog needs a dog there: with roomDogIds given and none in the room, it is not due (the owner 20 Nov 2026:
       isolation checks only when someone is in there) */
    if (target.area_id && perDogRoom(job) && Array.isArray(target.roomDogIds) && !target.roomDogIds.length) return false;
    /* a room job saved per dog, and the isolation clean, need someone there that day when roomDogIds is given */
    if (target.area_id && occupiedOnly(job) && Array.isArray(target.roomDogIds) && !target.roomDogIds.length) return false;
    /* a room marked empty (room.empty, BLDOccupancy.emptyOn) owes no room jobs while it is empty */
    if (target.area_id && target.areaEmpty) return false;
    if (target.area_id && roomOnlyJob(job) && (target.areaRetired || target.areaNoDogs || nonRoomKind(target.areaKind) || nonRoomKind(target.areaUse) || nonRoomKind(target.areaGroup))) return false;
    if (target.area_id) return (t === 'area' || t === 'either') && inRooms(job, target.area_id, iso);
    return t === 'none';
  }
  function listOf(v) { return String(v || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean); }
  /* a whole-site job (target none) that includes room jobs restarts them in every room, except the rooms it never covers (isolation) */
  function siteCoversRoom(version, target) {
    return !!target.area_id && !target.subject_id && version.target === 'none' && includesOf(version).length > 0 &&
      listOf(version.not_in_areas).indexOf(target.area_id) < 0;
  }
  function sameTarget(row, target, version) {
    if (perDogRoom(version)) return target.subject_id ? row.subject_id === target.subject_id : (row.area_id || '') === (target.area_id || '');
    if (version.target === 'litter') return (row.litter_id || '') === (target.litter_id || '');
    return (row.subject_id || '') === (target.subject_id || '') && (row.area_id || '') === (target.area_id || '');
  }

  /* a visitor's record (taken_by visit:<link id>) is kept separate: it counts only when its counts_due stamp says true or, with no stamp,
     when that visit's BLD-inspect_link row lists the job in record_counts */
  function visitCounts(visits) {
    var m = {};
    (visits || []).forEach(function (v) { if (v && v.id) m[v.id] = listOf(v.record_counts); });
    return m;
  }
  /** The visit a record was saved under: taken_by 'visit:<link id>' (or its visit_id / grant_id column); '' for staff. */
  function visitOf(log) {
    var by = String(log.taken_by || '');
    return log.visit_id || log.grant_id || (by.indexOf('visit:') === 0 ? by.slice(6) : '');   // grant_id: the planned name for visit_id (schema Q-N2)
  }
  function counts(log, version, vm) {
    var visit = visitOf(log);
    if (!visit) return true;
    var stamp = String(log.counts_due || '').toLowerCase();   // stamped on the row when it was saved: what the visit granted then
    if (stamp === 'true' || stamp === 'false') return stamp === 'true';
    var keys = vm[visit];
    return !!keys && keys.indexOf(version.type_key) >= 0;
  }
  /**
   * Every job for one dog ({subject_id}; add everyDog: true, and dogArea: the dog's room, to count that dog on room jobs saved per dog), one room ({area_id}),
   * Room: add roomDogIds: [dog ids in the room] so a room job saved per dog is due only with a dog there, and counted per dog.
   * Add dogs: [{id, area_id}] (the dogs on site here) to show a whole-site job about dogs on a dog or room too, done once each of those dogs has a line.
   * one litter ({litter_id}: jobs with target litter) or the whole site ({}).
   * Status: late, today, ok, never (a daily job with no record yet) or as_needed.
   * A job done every few days with no record yet counts from the later of its start (effective_from; a family's earliest)
   * and when the target came: target.since (a dog: arrivedOn), else a litter's born, else a dog's dob, else the start.
   * It is then late, today or ok like a done job, with never: true and last_done '' (the owner 2 Dec 2026).
   * visits: BLD-inspect_link rows (optional). A visitor's record counts only if stamped counts_due true or, unstamped, if its visit lists the job in record_counts;
   * with no visits given, every visitor record is left out.
   * reset_by is the type_key of the bigger job that last restarted this one, if it did.
   */
  /** Birth day as YYYY-MM-DD, or '' when none was given. */
  function oneBirth(x) {
    if (x == null) return '';
    if (typeof x !== 'object') {
      var s = String(x);
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      return londonDate(s) || '';
    }
    return oneBirth(x.dob || x.born || x.born_on || x.birth_date || '');
  }
  /** Birth days in scope, or null when the caller did not name anyone. '' is a missing birth date. */
  function listedBirths(scope) {
    if (scope == null) return null;
    if (Array.isArray(scope)) return scope.length ? scope.map(oneBirth) : null;
    if (Array.isArray(scope.births)) return scope.births.length ? scope.births.map(oneBirth) : null;
    var list = [];
    (scope.subjects || []).forEach(function (s) { list.push(oneBirth(s)); });
    (scope.dogs || []).forEach(function (s) { list.push(oneBirth(s)); });
    (scope.litters || []).forEach(function (s) { list.push(oneBirth(s)); });
    if (!list.length && (scope.dob || scope.born || scope.born_on)) list.push(oneBirth(scope));
    return list.length ? list : null;
  }
  /** Birth days for one due target. A litter uses its birth date. One dog uses that dog. Several dogs: each of them. */
  function scopeBirths(target) {
    if (!target) return null;
    if (target.litter_id) return [oneBirth(target.born || target.dob || '')];
    if (target.subject_id) {
      var own = oneBirth(target.dob || target.born || '');
      if (!own && target.dogs) {
        for (var i = 0; i < target.dogs.length; i++) if (target.dogs[i] && target.dogs[i].id === target.subject_id) { own = oneBirth(target.dogs[i]); break; }
      }
      return [own];
    }
    if (target.dogs && target.dogs.length) {
      var list = target.dogs.map(oneBirth);
      (target.litters || []).forEach(function (l) { list.push(oneBirth(l)); });
      return list;
    }
    if (target.roomDogs && target.roomDogs.length) return target.roomDogs.map(oneBirth);
    if (target.litters && target.litters.length) return target.litters.map(oneBirth);
    return null;
  }
  /** "from-to:n|from-:n" -> [{from, to, n}]. Blank end age is open. Bad parts are skipped. */
  function mealBands(value) {
    var out = [];
    String(value || '').split('|').forEach(function (part) {
      if (!String(part || '').trim()) return;
      var m = /^\s*(\d+)\s*-\s*(\d*)\s*:\s*(\d+)\s*$/.exec(part);
      if (!m) return;
      var from = parseInt(m[1], 10), to = m[2] === '' ? null : parseInt(m[2], 10), n = parseInt(m[3], 10);
      if (!(n > 0) || (to != null && to < from)) return;
      out.push({ from: from, to: to, n: n });
    });
    return out;
  }
  function mealBandText(rows) {
    var parts = [];
    (rows || []).forEach(function (r) {
      var from = String(r.from == null ? '' : r.from).trim();
      var to = String(r.to == null ? '' : r.to).trim();
      var n = String(r.n == null ? '' : r.n).trim();
      if (!from && !to && !n) return;
      parts.push(String(parseInt(from, 10)) + '-' + (to === '' ? '' : String(parseInt(to, 10))) + ':' + String(parseInt(n, 10)));
    });
    return parts.join('|');
  }
  /** '' when every row is empty or complete. A half-filled row is an error. An empty list writes nothing. */
  function checkMealRows(rows) {
    var bad = '';
    (rows || []).forEach(function (r) {
      if (bad) return;
      var from = String(r.from == null ? '' : r.from).trim();
      var to = String(r.to == null ? '' : r.to).trim();
      var n = String(r.n == null ? '' : r.n).trim();
      if (!from && !to && !n) return;
      if (!/^\d+$/.test(from) || !/^\d+$/.test(n) || (to !== '' && !/^\d+$/.test(to))) bad = 'Each age band needs whole days and meals a day.';
      else if (to !== '' && parseInt(to, 10) < parseInt(from, 10)) bad = 'The end age cannot be before the start age.';
      else if (!(parseInt(n, 10) > 0)) bad = 'Meals a day must be at least 1.';
    });
    return bad;
  }
  /**
   * Rule rows to add for a daily check. Empty times and an empty band table add nothing.
   * Feeding bands are one job.times_per_day.feeding.by_age row. Incomplete bands are an error and add nothing.
   */
  function timesRules(typeKey, timesRaw, bandRows) {
    var times = String(timesRaw == null ? '' : timesRaw).trim();
    var rules = [], error = '';
    if (times) {
      if (!/^\d+$/.test(times) || !(parseInt(times, 10) > 0)) error = 'Times a day must be a whole number.';
      else rules.push({ rule_key: 'job.times_per_day.' + typeKey, value: String(parseInt(times, 10)) });
    }
    if (typeKey === 'feeding') {
      var bandError = checkMealRows(bandRows || []);
      if (bandError) error = error || bandError;
      else {
        var text = mealBandText(bandRows || []);
        if (text) rules.push({ rule_key: 'job.times_per_day.feeding.by_age', value: text });
      }
    }
    return { error: error, rules: error ? [] : rules };
  }
  function ruleValue(rules, key, day) {
    var row = ruleRow(rules, key, day);
    return row ? String(row.value == null ? '' : row.value) : '';
  }
  function feedingLive(types, day) {
    if (!types) return true;
    var best = null;
    types.forEach(function (r) {
      if (!r || String(r.type_key || '') !== 'feeding') return;
      if (!r.effective_from || r.effective_from > day) return;
      if (!best || r.effective_from > best.effective_from) best = r;
    });
    return !!(best && !isOff(best.active));
  }
  /**
   * Times a day a daily job must be done. The row in force on that day wins (newest effective_from; a later row never
   * edits an older one). job.times_per_day.<type_key>.by_age is "from-to:n|from-:n" (whole days from birth, inclusive).
   * Each dog or litter in scope uses the band for its age; the highest count wins. Feeding is the only banded check.
   * No matching band, no bands, or no birth date: job.times_per_day.<type_key>, else job.times_per_day, else 1.
   * food_bowls uses Feeding's count when that check is in force; otherwise its own row or 1.
   * scope may be omitted.
   */
  function timesPerDay(rules, typeKey, day, scope) {
    day = ymd(day) || String(day || '').slice(0, 10);
    if (typeKey === 'food_bowls' && feedingLive(scope && scope.types, day)) return timesPerDay(rules, 'feeding', day, scope);
    function flat(key) {
      var row = ruleRow(rules, 'job.times_per_day.' + key, day);
      var n = row ? parseInt(row.value, 10) : NaN;
      if (!(n > 0)) { row = ruleRow(rules, 'job.times_per_day', day); n = row ? parseInt(row.value, 10) : NaN; }
      return n > 0 ? n : 1;
    }
    var fb = flat(typeKey);
    var bands = typeKey === 'feeding' ? mealBands(ruleValue(rules, 'job.times_per_day.feeding.by_age', day)) : [];
    var births = listedBirths(scope);
    if (!bands.length || !births) return fb;
    var max = 0;
    births.forEach(function (born) {
      var c = fb;
      if (born) {
        var age = daysBetween(born, day);
        if (age >= 0) {
          var hit = 0;
          bands.forEach(function (b) { if (age >= b.from && (b.to == null || age <= b.to) && b.n > hit) hit = b.n; });
          if (hit > 0) c = hit;
        }
      }
      if (c > max) max = c;
    });
    return max > 0 ? max : fb;
  }
  /**
   * Due by age (the owner 22 Nov 2026, puppy weights): owner rule row job.by_age.<type_key>, the row in force on `day` (newest
   * effective_from wins). Its value lists ages in days from birth, split by |: "a-b:n" = every n days from age a to age b,
   * "a" = once at age a. E.g. "0-6:1|7-27:7|42|70" = daily in week 1, weekly in weeks 2 to 4, at 6 and 10 weeks.
   * Returns the due dates for a litter born on `born`, oldest first; [] with no row or no birth date.
   */
  function ageDates(rules, typeKey, day, born) {
    born = /^\d{4}-\d{2}-\d{2}/.test(born || '') ? String(born).slice(0, 10) : londonDate(born);
    if (!born) return [];
    var best = null, k = 'job.by_age.' + typeKey;
    (rules || []).forEach(function (r) { if (String(r.rule_key || '').trim() === k && r.effective_from && r.effective_from <= day && (!r.to_date || r.to_date >= day) && (!best || r.effective_from >= best.effective_from)) best = r; });
    if (!best) return [];
    var ages = {};
    String(best.value || '').split('|').forEach(function (part) {
      var m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*:\s*(\d+))?\s*$/.exec(part);
      if (!m) return;
      var a = +m[1], b = m[2] == null ? a : +m[2], n = m[3] == null ? 1 : +m[3];
      if (!(n > 0) || b < a) return;
      for (var x = a; x <= b; x += n) ages[x] = true;
    });
    return Object.keys(ages).map(Number).sort(function (x, y) { return x - y; }).map(function (x) { return addDays(born, x); });
  }
  /* the check_setting row in force today for a job, and the job as one tap is stored today (a blank site_scope keeps its own) */
  function scoper(settings, today) {
    function settingNow(typeKey) {
      var best = null;
      settings.forEach(function (r) {
        if (r.type_key !== typeKey || !r.from_date || r.from_date > today || (r.to_date && r.to_date < today)) return;
        if (!best || r.from_date >= best.from_date) best = r;
      });
      return best;
    }
    function scoped(job) {
      var s = settingNow(job.type_key), scope = s && String(s.site_scope || '').trim();
      return scope ? Object.assign({}, job, { site_scope: scope }) : job;
    }
    return { settingNow: settingNow, scoped: scoped };
  }
  /* 17 Dec 2026 (Compliance opened slowly: forTarget read every log row again for each of about 94 dogs, rooms and litters).
     prepare() reads the log once for one set of rows: corrections, each row's date, its job, what it includes, the session
     row in use, the not_here days. It also files each row under what it can change: its dog, its room, its litter, the dogs
     on a session row, whole-site rows. forTarget with opts.prep then reads only that target's rows, in log order, and judges
     each exactly as before. A prep made from other arrays (or a log that has grown) is not used: every row is read. */
  function prepare(types, logs, today, visits, opts) {
    var settings = (opts && opts.settings) || [], byId = {}, vm = visitCounts(visits), alias = familyKeyOf(types, today), sc = scoper(settings, today);
    (types || []).forEach(function (r) { byId[r.id] = r; });
    function aliasType(typeKey) {
      var found = typeKey;
      (types || []).some(function (t) { if (t.type_key === typeKey && alias[t.id]) { found = alias[t.id]; return true; } });
      return found;
    }
    function bucket(m, k, i) { (m[k] = m[k] || []).push(i); }
    function map() { return Object.create(null); }
    var st = standing(logs), sessionUse = {}, sessionAt = {}, away = map(), rows = [], incMemo = {};
    var ix = { dogs: [], siteRoom: [], site: [], cov: map(), pdrS: map(), pdrA: map(), lit: map(), sa: map() };
    st.forEach(function (log) {
      String(log.exceptions || '').split('|').forEach(function (p) {
        var b = String(p).split(':'), id = String(b[0] || '').trim();
        if (id && String(b[1] || '').trim() === 'not_here') { var d = londonDate(log.happened_at || log.taken_at); if (d) (away[id] = away[id] || {})[d] = 1; }
      });
      if (log.outcome === 'not_needed' || !String(log.covered_ids || '').trim() && !String(log.exceptions || '').trim()) return;
      var date = londonDate(log.happened_at || log.taken_at);
      if (!date) return;
      var slot = log.check_type_id + '|' + date + '|' + (log.area_id || ''), at = String(log.taken_at || log.happened_at || '');
      if (!sessionAt[slot] || at >= sessionAt[slot]) { sessionAt[slot] = at; sessionUse[slot] = log.id; }
    });
    st.forEach(function (log) {
      var version = byId[log.check_type_id];
      if (!version || log.outcome === 'not_done' || log.outcome === 'note' || log.outcome === 'part_done') return;   // a note, or part done, is never a done
      if (String(log.item || '').indexOf('[activity] ') === 0) return;   // a plan activity is extra detail; the daily or weekly tick is unchanged
      version = sc.scoped(version);
      if (!counts(log, version, vm)) return;
      var date = londonDate(log.happened_at || log.taken_at);
      if (!date || date > today) return;
      var cov = String(log.covered_ids || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean), exm = {};
      String(log.exceptions || '').split('|').forEach(function (p) { var id = String(p.split(':')[0] || '').trim(); if (id) exm[id] = 1; });
      var sess = !!(cov.length || String(log.exceptions || '').trim()), chosen = sess && sessionUse[log.check_type_id + '|' + date + '|' + (log.area_id || '')] === log.id;
      var nn = log.outcome === 'not_needed'; if (nn && sess) chosen = true;   // 1.5.89
      if (sess && !chosen && !log.subject_id) return;   // an older session row for that day
      var ik = log.check_type_id + '|' + date, inc = nn ? [] : incMemo[ik] || (incMemo[ik] = includesOn(types, version, date).map(aliasType));
      var i = rows.length, e = { log: log, version: version, date: date, cov: cov, exm: exm, chosen: chosen, nn: nn, key: alias[log.check_type_id] || version.type_key || '', inc: inc };
      rows.push(e);
      if (perDogSite(version)) ix.dogs.push(i);
      if (version.target === 'none' && includesOf(version).length) ix.siteRoom.push(i);
      if (chosen) { cov.forEach(function (id) { bucket(ix.cov, id, i); }); return; }
      if (version.target === 'none' && siteWide(log)) ix.site.push(i);
      if (perDogRoom(version)) { bucket(ix.pdrS, log.subject_id, i); bucket(ix.pdrA, log.area_id || '', i); }
      if (version.target === 'litter') bucket(ix.lit, log.litter_id || '', i);
      bucket(ix.sa, (log.subject_id || '') + '\u0001' + (log.area_id || ''), i);
    });
    return { types: types, logs: logs, sig: sigOf(types, logs, visits, settings), today: today, visits: visits, settings: settings, rows: rows, ix: ix, away: away,
      starts: startsOf(types), jobs: jobsInForce(types, today) };
  }
  function sameList(a, b) { return a === b || (!(a && a.length) && !(b && b.length)); }
  function sigOf(types, logs, visits, settings) { return [types, logs, visits, settings].map(function (a) { return (a || []).length; }).join(); }
  /* the rows that can change this target, in log order: a superset; each is still judged in full */
  function rowsFor(P, target) {
    var ix = P.ix, s = target.subject_id, a = target.area_id, lists = [ix.lit[target.litter_id || ''], ix.sa[(s || '') + '\u0001' + (a || '')]], seen = {}, out = [];
    if (target.dogs) lists.push(ix.dogs);
    if (a && !s) lists.push(ix.siteRoom);
    if (s) lists.push(ix.cov[s], ix.site, ix.pdrS[s]);
    else lists.push(ix.pdrA[a || '']);
    lists.forEach(function (l) { (l || []).forEach(function (i) { if (!seen[i]) { seen[i] = 1; out.push(i); } }); });
    return out.sort(function (x, y) { return x - y; }).map(function (i) { return P.rows[i]; });
  }
  /* opts.rules: the owner's rule rows (optional), for times_per_day and by-age jobs. A litter target may carry born (its birth date).
     opts.records: weight, dispense, vaccination, microchip rows, used for those jobs' last date.
     opts.prep: prepare() of the same types, logs, today, visits and settings, for many targets in a row. */
  function forTarget(types, logs, target, today, visits, opts) {
    var rules = (opts && opts.rules) || [], settings = (opts && opts.settings) || [], records = (opts && opts.records) || {}, todayCount = {}, dogToday = {}, iso = isoRooms(opts && opts.areas);
    var P = opts && opts.prep, all = !(P && P.types === types && P.logs === logs && P.today === today && P.sig === sigOf(types, logs, visits, settings) && sameList(P.visits, visits) && sameList(P.settings, settings));
    if (all) P = prepare(types, logs, today, visits, opts);
    var starts = P.starts, sc = scoper(settings, today), settingNow = sc.settingNow, scoped = sc.scoped;
    var done = {};              // type_key -> { date, by }
    var dogDone = {}, dnn = {};   // per-dog whole-site job: type_key -> { dog id -> last date }; dnn: not needed
    function dmark(key, id, date, nn) { var m = dogDone[key] = dogDone[key] || {}; if (!m[id] || date > m[id]) { m[id] = date; dnn[key + id] = nn; } else if (date === m[id] && !nn) dnn[key + id] = 0; }
    function mark(key, date, by, nn) { if (!done[key] || date > done[key].date) done[key] = { date: date, by: by, nn: nn }; else if (date === done[key].date) { if (!by) done[key].by = ''; if (!nn) done[key].nn = 0; } }
    var away = (typeof target.subject_id === 'string' && target.subject_id && P.away[target.subject_id]) || {}, since = realDay(target.since || '');
    (all ? P.rows : rowsFor(P, target)).forEach(function (e) {
      var log = e.log, version = e.version, date = e.date, cov = e.cov, exm = e.exm, key = e.key;
      function incs() { e.inc.forEach(function (k) { mark(k, date, key); }); }
      if (e.chosen) {
        if (perDogSite(version) && target.dogs) {
          cov.forEach(function (id) { if (!exm[id]) dmark(key, id, date, e.nn); });
        }
        if (target.subject_id && cov.indexOf(target.subject_id) >= 0 && !exm[target.subject_id]) {
          mark(key, date, '', e.nn);
          incs();
        }
        if (siteCoversRoom(version, target)) incs();
        return;   // the dogs are on the list; a blank subject_id is not its own done
      }
      if (siteCoversRoom(version, target)) { incs(); return; }
      /* a whole-site row covers each dog's included jobs that day, unless the dog was not here or had not come yet */
      if (target.subject_id && version.target === 'none' && siteWide(log)) {
        if (!away[date] && !(since && date < since)) incs();
        if (!sameTarget(log, target, version)) return;
      }
      if (perDogSite(version) && target.dogs) {
        if (log.subject_id) dmark(key, log.subject_id, date, e.nn);
        return;
      }
      if (!sameTarget(log, target, version)) return;
      if (date === today) {
        todayCount[key] = (todayCount[key] || 0) + 1;
        if (perDogRoom(version) && !target.subject_id && log.subject_id) {   // a room tap writes a line per dog: count times per dog
          var c = dogToday[key] = dogToday[key] || {};
          c[log.subject_id] = (c[log.subject_id] || 0) + 1;
        }
      }
      mark(key, date, '', e.nn);
      incs();   // the row in force when the job was done
    });
    function liveDogs(j) {
      var dogs = dogsFor(j, target);
      if (perDogSite(j) && leavePupsOut(j, rules, today, settings)) dogs = dogs.filter(function (x) { return !isJuvenile(x, today, rules); });
      return dogs;
    }
    /* done once every subject it covers here has a line: the date is the oldest one's last line */
    function allDogs(j) {
      var m = dogDone[j.type_key] || {}, dogs = liveDogs(j), date = '', nn = 0;
      for (var i = 0; i < dogs.length; i++) { var x = m[dogs[i].id]; if (!x) return undefined; if (!date || x < date) date = x; nn = nn || dnn[j.type_key + dogs[i].id]; }
      return date ? { date: date, by: '', nn: nn } : undefined;
    }
    /* never recorded: the day the count starts. A whole-site job about dogs: the oldest of each dog's last line or start.
       The owner rule site.on_site_from is the floor: no count starts before it (no arrival and no dob: it starts there),
       and an empty date or the epoch is never a start (the owner 2 Dec 2026). No rules given: as before. */
    var floor = realDay(ruleValue(rules, 'site.on_site_from', today));
    function fromDay(start, since) {
      start = realDay(start); since = realDay(since);
      var base = since && since > start ? since : start;
      return base && floor && floor > base ? floor : base;
    }
    function countFrom(j) {
      var start = starts[j.type_key] || ymd(j.effective_from);
      if (perDogSite(j) && target.dogs) {
        var m = dogDone[j.type_key] || {}, date = '';
        liveDogs(j).forEach(function (x) { var y = m[x.id] || fromDay(start, x.since || x.dob); if (y && (!date || y < date)) date = y; });
        return date || fromDay(start, '');
      }
      return fromDay(start, target.since || (target.litter_id ? target.born : '') || (target.subject_id ? target.dob : ''));
    }
    function foldOwn(j) {
      var table = ownKey(j), rows = ownRows(records, table);
      if (!table || !rows.length) return;
      if (perDogSite(j) && target.dogs) {
        var m = dogDone[j.type_key] = dogDone[j.type_key] || {};
        liveDogs(j).forEach(function (one) {
          var n = 0;
          rows.forEach(function (r) {
            if (r.subject_id !== one.id) return;
            var date = ownDate(table, r);
            if (!date || date > today) return;
            if (!m[one.id] || date > m[one.id]) m[one.id] = date;
            if (date === today) n++;
          });
          if (n) {
            var c = dogToday[j.type_key] = dogToday[j.type_key] || {};
            c[one.id] = Math.max(c[one.id] || 0, n);
          }
        });
        return;
      }
      var best = '', nToday = 0, sid = target.subject_id || '';
      rows.forEach(function (r) {
        if (sid && r.subject_id && r.subject_id !== sid) return;
        var date = ownDate(table, r);
        if (!date || date > today) return;
        if (date > best) best = date;
        if (date === today) nToday++;
      });
      if (best) mark(j.type_key, best, '');
      if (nToday) todayCount[j.type_key] = Math.max(todayCount[j.type_key] || 0, nToday);
    }
    function vaccineNext(id, every, tick) {
      var list = vaccineStates((records.vaccination || []).filter(function (r) { return r && (!r.subject_id || r.subject_id === id); }), today, { sameDisease: opts && opts.sameDisease, everyDays: every });
      if (!list.length) return null;
      var open = list.filter(function (s) { return s.state !== 'not_needed'; });
      if (!open.length) return list.some(function (s) { return s.last >= tick; }) ? { nn: 1, next: '' } : null;
      var due = open.map(function (s) { return tick > s.last ? addDays(tick, every) : s.due; }).filter(Boolean).sort()[0];
      return due ? { nn: 0, next: due } : null;
    }
    function vaccineDue(j, every, ticks) {
      if (!every || ownKey(j) !== 'vaccination') return null;
      if (target.subject_id) return vaccineNext(target.subject_id, every, ticks.date);
      if (!(perDogSite(j) && target.dogs)) return null;
      var start = starts[j.type_key] || ymd(j.effective_from), found = false, open = false, next = '';
      liveDogs(j).forEach(function (x) {
        var v = vaccineNext(x.id, every, ticks.dogs[x.id] || '');
        if (v) found = true;
        if (v && v.nn) return;
        open = true;
        var from = v ? '' : (dogDone[j.type_key] || {})[x.id] || fromDay(start, x.since || x.dob), due = v ? v.next : from ? addDays(from, every) : '';
        if (due && (!next || due < next)) next = due;
      });
      return !found ? null : !open ? { nn: 1, next: '' } : next ? { nn: 0, next: next } : null;
    }
    function everyNow(j) {
      var best = settingNow(j.type_key);
      if (best && String(best.every_days || '').trim() !== '') return everyDays(best.every_days);
      return everyDays(j.every_days);
    }
    return P.jobs.filter(function (j) {
      var s = scoped(j);
      if (!appliesTo(s, target, iso)) return false;
      if (target.area_id && ruleOn(rules, 'job.when_occupied.' + s.type_key, today) && !occupiedOnly(s) && Array.isArray(target.roomDogIds) && !target.roomDogIds.length) return false;
      if (perDogSite(s) && target.dogs && leavePupsOut(s, rules, today, settings) && !liveDogs(s).length) return false;
      if (target.subject_id && adultsOnly(s) && isJuvenile({ kind: target.kind || '', dob: target.dob || '' }, today, rules)) return false;   // a dog job for adults only
      return true;
    }).map(function (j) {
      j = scoped(j);
      var ticks = { date: (done[j.type_key] || {}).date || '', dogs: Object.assign({}, dogDone[j.type_key]) };
      foldOwn(j);
      var every = everyNow(j), vax = vaccineDue(j, every, ticks), d = perDogSite(j) && target.dogs ? allDogs(j) : done[j.type_key], never = !!every && !d;
      var from = d ? d.date : every > 1 ? countFrom(j) : '';
      /* a room that was marked empty: its jobs count from the last empty day (target.areaEmptyTo), never from before it */
      var emptyTo = target.area_id && !target.subject_id ? realDay(target.areaEmptyTo || '') : '';
      if (emptyTo && (!from || from < emptyTo)) from = emptyTo;
      var next = vax ? vax.next : from && every ? addDays(from, every) : '';
      if (vax && d) d = { date: d.date, by: d.by, nn: vax.nn };
      var status = !every ? 'as_needed' : vax && vax.nn ? 'ok' : !next ? 'never' : next < today ? 'late' : next === today ? 'today' : 'ok';
      var times = every === 1 ? timesPerDay(rules, j.type_key, today, { births: scopeBirths(target), types: types }) : 1, doneToday = todayCount[j.type_key] || 0;
      if (perDogRoom(j) && target.area_id && !target.subject_id && dogToday[j.type_key]) {
        /* a room job saved per dog: done as many times as its least-checked dog here (the dogs in the room if given) */
        var per = dogToday[j.type_key], ids = Array.isArray(target.roomDogIds) ? target.roomDogIds : Object.keys(per);
        doneToday = ids.length ? Math.min.apply(null, ids.map(function (id) { return per[id] || 0; })) : 0;
      }
      if (times > 1 && d && d.date === today && doneToday < 1) status = 'today';
      var ages = target.litter_id && target.born ? ageDates(rules, j.type_key, today, target.born) : [];
      if (ages.length) {
        /* due by the litter's age: the latest age date up to today needs a record on or after it */
        var past = ages.filter(function (x) { return x <= today; }), last = past[past.length - 1], coming = ages.filter(function (x) { return x > today; })[0] || '';
        every = null;
        status = !last ? 'ok' : d && d.date >= last ? 'ok' : last === today ? 'today' : 'late';
        next = status === 'ok' ? coming : last;
        return { type_key: j.type_key, label: j.label, group: j.group || '', every_days: null, last_done: d ? d.date : '', nn: d && d.nn, next_due: next,
          days_late: status === 'late' ? daysBetween(last, today) : 0, status: status, reset_by: d ? d.by : '', times_per_day: 1, done_today: doneToday, by_age: true, never: !d };
      }
      return { type_key: j.type_key, label: j.label, group: j.group || '', every_days: every, last_done: d ? d.date : '', nn: d && d.nn,
        next_due: status === 'today' && times > 1 ? today : next, days_late: status === 'late' ? daysBetween(next, today) : 0, status: status, reset_by: d ? d.by : '',
        times_per_day: times, done_today: doneToday, never: never };
    });
  }

  /* More than LATE_CAP days late shows the day it became late, not a count that only grows (the owner 2 Dec 2026).
     days_late, sorting and counts keep the true number; only the words change. */
  var LATE_CAP = 60, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayWords(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m && MON[+m[2] - 1] ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : ''; }
  /** A late job over LATE_CAP days: "Late since 4 Aug 2026", or "Never recorded, due since 4 Aug 2026" when never recorded
      (the date is its next_due, the day it became late). '' when not late, or LATE_CAP days late or fewer. */
  function lateSince(job, today) {
    if (!job || job.status !== 'late') return '';
    var n = job.days_late != null ? +job.days_late : (job.next_due && ymd(today) ? daysBetween(ymd(job.next_due), ymd(today)) : 0), d = dayWords(job.next_due);
    if (!(n > LATE_CAP) || !d) return '';
    return (job.never ? 'Never recorded, due since ' : 'Late since ') + d;
  }
  /** The words for a late job: "Late by 12 days" (1 day), or past LATE_CAP days lateSince. '' when not late. */
  function lateText(job, today) {
    if (!job || job.status !== 'late') return '';
    var cap = lateSince(job, today), n = +job.days_late || 0;
    return cap || ('Late by ' + n + ' day' + (n === 1 ? '' : 's'));
  }

  var OPEN_RANK = { late: 0, never: 1, today: 2 };
  /** A status that still needs a record: late, due today, or never recorded. */
  function isOpen(status) { return OPEN_RANK[status] != null; }
  /* the site_scope a check_setting row gives a job today (blank keeps the job's own), as forTarget reads it */
  function scopeToday(job, settings, today) {
    var best = null;
    (settings || []).forEach(function (r) {
      if (r.type_key !== job.type_key || !r.from_date || r.from_date > today || (r.to_date && r.to_date < today)) return;
      if (!best || r.from_date >= best.from_date) best = r;
    });
    var s = best && String(best.site_scope || '').trim();
    return s ? Object.assign({}, job, { site_scope: s }) : job;
  }
  /**
   * The Board's site list of jobs done every few days (the owner 1 Dec 2026: grooming, deep clean and the rest never showed
   * without a scan). Every job in force with every_days above 1 whose target is dog, area (not one saved per dog) or litter,
   * with each dog, room or litter it applies to today, judged by forTarget exactly as that one's own screen judges it.
   *   targets.dogs    [{id, area_id, groups?, dob?, since?}]   the dogs on site (groups: groupsOf; not given = not known, so a group job shows;
   *                   since: the day it came (arrivedOn); not given, with opts.occupancy, it is worked out here)
   *   targets.areas   [{id, dogIds?, kind?, use?, group?, retired?, noDogs?, empty?, emptyTo?}]   rooms; dogIds = the dogs in it today;
   *                   empty = marked empty today; emptyTo = its last empty day when that has ended (BLDOccupancy.emptyEnded)
   *   targets.litters [{id, born?}]                     the current litters
   *   opts            {rules, settings, records, visits, occupancy, statuses}: occupancy given = dogs not on site that day are left out
   * Returns only jobs with at least one open target: [{type_key, label, target, every_days, open, late, items:
   * [{id, status, days_late, next_due, last_done, open, never}]}], items open first (late, never, today), then the rest in the order given.
   */
  function dueTargets(types, logs, targets, today, opts) {
    opts = opts || {};
    targets = targets || {};
    var day = ymd(today), fo = { rules: opts.rules || [], settings: opts.settings || [], records: opts.records || {}, areas: opts.areas || targets.areas || null };
    fo.prep = prepare(types, logs, day, opts.visits, fo);   // the log read once for every dog, room and litter
    var jobs = {};
    jobsInForce(types, day).forEach(function (j) {
      var s = scopeToday(j, fo.settings, day);
      if ((s.target === 'dog' || s.target === 'litter' || s.target === 'area') && !perDogRoom(s) && !perDogSite(s)) jobs[s.type_key] = s;
    });
    var out = {}, order = [];
    function add(kind, id, list) {
      list.forEach(function (j) {
        var job = jobs[j.type_key];
        if (!job || job.target !== kind || !(j.every_days > 1)) return;
        var row = out[j.type_key];
        if (!row) { row = out[j.type_key] = { type_key: j.type_key, label: j.label, target: kind, every_days: j.every_days, open: 0, late: 0, items: [] }; order.push(j.type_key); }
        var open = isOpen(j.status);
        if (open) row.open++;
        if (j.status === 'late') row.late++;
        row.items.push({ id: id, status: j.status, days_late: j.days_late || 0, next_due: j.next_due || '', last_done: j.last_done || '', open: open, never: !!j.never });
      });
    }
    var dogs = (targets.dogs || []).filter(function (d) { return d && d.id; });
    if (opts.occupancy) dogs = dogs.filter(function (d) { return onSite(d, opts.occupancy, opts.statuses, day, fo.rules); });
    dogs.forEach(function (d) {
      var t = { subject_id: d.id, dob: d.dob || '' }, since = d.since || (opts.occupancy ? arrivedOn(d, opts.occupancy) : '');
      if (since) t.since = since;
      if (d.groups) t.groups = d.groups;
      add('dog', d.id, forTarget(types, logs, t, day, opts.visits, fo));
    });
    (targets.areas || []).forEach(function (a) {
      if (!a || !a.id) return;
      var t = { area_id: a.id, areaKind: a.kind || '', areaUse: a.use || '', areaGroup: a.group || '', areaRetired: !!a.retired, areaNoDogs: !!a.noDogs, areaEmpty: !!a.empty, areaEmptyTo: a.emptyTo || '' };
      if (Array.isArray(a.dogIds)) t.roomDogIds = a.dogIds;
      add('area', a.id, forTarget(types, logs, t, day, opts.visits, fo));
    });
    (targets.litters || []).forEach(function (l) {
      if (!l || !l.id) return;
      add('litter', l.id, forTarget(types, logs, { litter_id: l.id, born: l.born || '' }, day, opts.visits, fo));
    });
    return order.map(function (k) { return out[k]; }).filter(function (r) { return r.open > 0; }).map(function (r) {
      var at = {};
      r.items.forEach(function (x, i) { at[x.id] = i; });
      r.items.sort(function (a, b) {
        var ra = a.open ? OPEN_RANK[a.status] : 9, rb = b.open ? OPEN_RANK[b.status] : 9;
        return (ra - rb) || (b.days_late - a.days_late) || (at[a.id] - at[b.id]);
      });
      return r;
    });
  }

  return { forTarget: forTarget, vaccineStates: vaccineStates, prepare: prepare, dueTargets: dueTargets, timesPerDay: timesPerDay, ageDates: ageDates, groupsOf: groupsOf, visitOf: visitOf, perDogRoom: perDogRoom, perDogSite: perDogSite, dogsFor: dogsFor, subjectsFor: subjectsFor, onSite: onSite, excludeJuvenile: excludeJuvenile, adultsOnly: adultsOnly, leavePupsOut: leavePupsOut, isJuvenile: isJuvenile, ownKey: ownKey, ownRows: ownRows, ownDate: ownDate, arrivedOn: arrivedOn, lateText: lateText, lateSince: lateSince, LATE_CAP: LATE_CAP, jobsInForce: jobsInForce, everyDays: everyDays, londonDate: londonDate, mealBands: mealBands, mealBandText: mealBandText, checkMealRows: checkMealRows, timesRules: timesRules, ruleValue: ruleValue, families: families, mainOf: mainOf, familyKeyOf: familyKeyOf, familyIds: familyIds, canonKey: canonKey, isRound: isRound, includesOn: includesOn, siteWide: siteWide, notHereDays: notHereDays };
}));
