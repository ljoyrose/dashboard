/**
 * The save logic. Order of checks (cheapest and least revealing first):
 *   switch on? -> request shape -> who are you? -> which table? (allow-list) -> table switched on?
 *   -> may your role do this? -> repeat request? -> lock -> file + header -> lookups -> field checks
 *   -> duplicate guard -> route: appended now (direct) or queued for the owner (pending).
 * Corrections are ALWAYS queued, never written straight in.
 */

/* Save timings (17 Nov 2026: live saves took 17-127 s). Numbers only (milliseconds per step), never data or names.
 * Logged, returned with the save's answer, and the last one kept for ?status=1, so a slow save can be traced. */
var SAVE_TIMING_ = null;
function timing_(name, ms) {
  console.log('save timing: ' + name + ' ' + ms + ' ms');
  if (SAVE_TIMING_) SAVE_TIMING_[name] = (SAVE_TIMING_[name] || 0) + ms;
}

/* LOCK HELD TOO LONG (1.5.75, overseer; live 13 Dec 17:29:37-17:36:01Z: one run held the lock about 6 minutes, the
 * script's run limit, 9 saves were told "busy", and the run that held it left no timing because it never finished).
 * Apps Script cannot stop a Google call that hangs, so two things are done around the lock instead:
 *  - a list (add_many) checks how long it has held the lock before each item; past LIST_BUDGET_MS_ it writes nothing
 *    more and answers the rest TIMEOUT ("not saved yet"), which the phone keeps and sends again by itself (the request
 *    id is not kept, so nothing is lost and nothing is saved twice);
 *  - a note 'save:lock_held' (what: a table or step word, when, how long; numbers only) is written while the lock is
 *    held, and removed when it is let go, so a run that is killed leaves it on ?status=1 (lockHeld). Only the rare holders
 *    that create a Drive file or set up a table write it at the start; a list writes it once it has held the lock past
 *    LOCK_NOTE_AFTER_MS_. A normal single save and a normal list make no extra call. */
var LOCK_T0_ = 0, LOCK_NOTED_ = false, LOCK_HELD_KEY_ = 'save:lock_held', LIST_BUDGET_MS_ = 60000, LOCK_NOTE_AFTER_MS_ = 10000;
function lockNote_(what, heldMs) {
  try {
    CacheService.getScriptCache().put(LOCK_HELD_KEY_, JSON.stringify({ what: String(what), held_ms: heldMs || 0, ms_at: Date.now(),
      at: Utilities.formatDate(new Date(), BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX").slice(11, 19) }), 21600);
    LOCK_NOTED_ = true;
  } catch (e) { /* only a help */ }
}
/** True once this lock has been held longer than a list may hold it (and notes it, once, past LOCK_NOTE_AFTER_MS_). */
function lockOverBudget_(what) {
  if (!LOCK_T0_) return false;
  var held = Date.now() - LOCK_T0_;
  if (held > LOCK_NOTE_AFTER_MS_ && !LOCK_NOTED_) lockNote_(what, held);
  return held > LIST_BUDGET_MS_;
}
/** ?status=1 lockHeld: a run that held the lock and never let it go (killed), or null. Numbers and a step word only. */
function lockHeld_() {
  try {
    var o = JSON.parse(CacheService.getScriptCache().get(LOCK_HELD_KEY_) || 'null');
    if (!o) return null;
    o.age_min = Math.round((Date.now() - (o.ms_at || 0)) / 60000); delete o.ms_at;
    return o;
  } catch (e) { return null; }
}

var LOCK_DEPTH_ = 0;
function withLock_(fn, noteAs) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(BLD.LIMITS.LOCK_WAIT_MS); }
  catch (e) { throw err_('BUSY', 'Someone else is saving right now. Wait a moment and press save again.'); }
  // 1.5.69 (WRITE MARKS ON KEPT COPIES, Store.gs): the files written inside are marked again before the lock is released
  var wrote = WROTE_, puts = LOCK_PUTS_, t0 = LOCK_T0_, noted = LOCK_NOTED_, outer = !LOCK_DEPTH_++;
  WROTE_ = {}; LOCK_PUTS_ = {}; LOCK_T0_ = Date.now(); LOCK_NOTED_ = false;
  if (noteAs) lockNote_(noteAs, 0);
  try { return fn(); } finally {
    var tW = Date.now();
    try { store_marksAfterWrite_(); } catch (e) { /* the before-write mark stands */ }
    if (LOCK_NOTED_) { try { CacheService.getScriptCache().remove(LOCK_HELD_KEY_); } catch (e) { /* only a help */ } }
    if (outer && SAVE_TIMING_ && 'cor_mark' in SAVE_TIMING_) timing_('cor_marks', Date.now() - tW);   // 19 Dec 2026 (overseer): a correction's after-write marks
    WROTE_ = wrote; LOCK_PUTS_ = puts; LOCK_T0_ = t0; LOCK_NOTED_ = noted;
    if (outer) timingInLock_();   // 1.5.97 (Web.gs NO TIMING LOST): this save's timing place, while the lock is still held
    LOCK_DEPTH_--;
    lock.releaseLock();
  }
}
/** A list item not tried because the list held the lock too long: kept on the phone and sent again (TIMEOUT). */
function sinkTooLong_(rid) {
  return { request_id: rid, ok: false, code: 'TIMEOUT', message: 'Not saved yet: saving took too long. It is kept on this device and goes again by itself.' };
}

function tableOn_(spec) { return prop_(BLD.PROP.TABLE_ON_PREFIX + spec.key) === 'true'; }
/** The owner's Collected leaving (15 Dec 2026): she records one dog as sold with the licence label Collected.
 *  That row is written at once. A staff move off site, and any leaving row without that label, still waits. */
function ownerCollectedLeave_(spec, req, who) {
  if (!who || who.role !== 'OWNER' || !spec || spec.key !== 'occupancy_out' || !req || !req.fields) return false;
  var f = req.fields;
  return String(f.off_site_kind || '').toLowerCase() === 'sold' && /^collected$/i.test(String(f.classification || '').trim());
}
/** Collected status for one dog, owner only. Allowed even when TABLE_ON_subject_status is off, so recording a
 *  leaving does not wait on the wider status switch. Every other status word still needs that switch. */
function ownerCollectedStatus_(req, who, spec) {
  return !!(who && who.role === 'OWNER' && spec && spec.key === 'subject_status' && req && req.fields
    && /^collected$/i.test(String(req.fields.state || '').trim()));
}
/** A YYYY-MM-DD date plus n whole days (calendar arithmetic, so a clock change cannot shift it). */
function addDays_(ymd, n) {
  var p = ymd.split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return t.getUTCFullYear() + '-' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + t.getUTCDate()).slice(-2);
}

// TODAY WITHOUT A CALL OUT (4 Dec 2026, overseer; harness on 1.5.26: a list of 38 made ~1,900 Utilities.formatDate calls,
// most from the duplicate check's dupDay_, one per candidate row compared). The day is the first ten characters of the
// same London text store_isoOf_ gives (worked out in the script for Europe/London; any other zone still asks Utilities),
// so it is the same yyyy-MM-dd as before.
function todayLondon_(d) { return store_isoOf_(d || new Date()).slice(0, 10); }

/**
 * Where does a new row go? Order: an explicit MODE_<key> wins. Otherwise, for dog moves (spec.movesQueue) the date
 * decides: up to and including MOVES_QUEUE_UNTIL (London) a move goes to the approvals queue, after it straight in.
 * A missing or unreadable date means "queue" (the safe side). Everything else uses the table's own default.
 */
function modeFor_(spec, now) {
  // Report 12 Nov 2026: occupancy moves go straight in for every staff code. MOVES_QUEUE_UNTIL and MODE_occupancy are ignored for moves.
  if (spec && spec.key === 'occupancy') return 'direct';
  var m = prop_(BLD.PROP.MODE_PREFIX + spec.key);
  if (m === 'direct' || m === 'pending') return m;
  if (spec.movesQueue) {
    var until = prop_(BLD.PROP.MOVES_QUEUE_UNTIL);
    if (!isRealDate_(until)) return 'pending';
    return todayLondon_(now) > until ? 'direct' : 'pending';
  }
  return spec.defaultMode === 'direct' ? 'direct' : 'pending';   // nothing set = the table's own default
}
function saveEnabled_() { return prop_(BLD.PROP.SAVE_ENABLED) === 'true'; }

/** State of every pending item, folded from the append-only event log. */
function pendingState_(records) {
  var byId = {};
  records.forEach(function (r) {
    var s = byId[r.pending_id] || (byId[r.pending_id] = { pending_id: r.pending_id, events: [] });
    s.events.push(r);
    if (r.event === 'queued') s.queued = r;
    s.last = r;
  });
  Object.keys(byId).forEach(function (id) {
    var s = byId[id];
    s.waiting = !!s.queued && ['queued', 'approved', 'apply_failed'].indexOf(s.last.event) >= 0;
  });
  return byId;
}

function loadPending_() {
  var p = store_read_(BLD.PENDING_FILE, true);
  if (!sameHeader_(p.header, BLD.PENDING_COLUMNS)) {
    throw err_('HEADER_MISMATCH', BLD.PENDING_FILE + ' does not have the columns the save system expects, so nothing was saved.');
  }
  return p;
}

// LAST ROWS FOR AN EVENT (1.5.95, overseer; TEST drill on 1.5.87: an owner correction spent 4.5 s in delete_original,
// two of its parts reading the WHOLE approvals log, every payload, only to add one event row each, inside the lock). An
// event is appended through the log's last rows (a Sheet; a CSV log is still read whole), the same append checks as
// before. Timed: pending_event (every event of the save, summed).
function appendPendingEvent_(ev) {
  var t0 = Date.now();
  try {
  var p = store_readTail_(BLD.PENDING_FILE, BLD.LIMITS.SAVE_TAIL_ROWS, []);
  if (!sameHeader_(p.header, BLD.PENDING_COLUMNS)) {
    throw err_('HEADER_MISMATCH', BLD.PENDING_FILE + ' does not have the columns the save system expects, so nothing was saved.');
  }
  var full = {};
  BLD.PENDING_COLUMNS.forEach(function (c) { full[c] = ev[c] === undefined ? '' : ev[c]; });
  store_append_(BLD.PENDING_FILE, BLD.PENDING_COLUMNS, rowValues_(BLD.PENDING_COLUMNS, full), p);
  } finally { timing_('pending_event', Date.now() - t0); }
  // 6 Dec 2026: anything queued, approved or failed for the occupancy file may be a waiting room move, so the next
  // save runs the pass (Web.gs ROOM MOVES ONLY WHEN SOME WAIT). Clearing more often than needed only costs one pass.
  if (TABLES.occupancy && full.target_file === TABLES.occupancy.file && ['queued', 'approved', 'apply_failed'].indexOf(full.event) >= 0) {
    try { CacheService.getScriptCache().remove(MOVES_NONE_KEY_); } catch (e) { /* the 15-minute mark still runs out */ }
    // 1.5.103 R1: this write also changed the queue's write mark, which the 6-hour mark must match, so the next save
    // looks even if this remove is lost
  }
}

/** If the read-back check failed, record it in the approvals queue (append-only) so the owner can see it. */
function logWriteFailure_(e, spec, rowId, by, now, pendingId) {
  if (!e || e.code !== 'VERIFY_FAILED') return;
  try {
    appendPendingEvent_({
      event_id: newId_('evt', now), pending_id: pendingId || ('direct-' + rowId), event: 'write_check_failed',
      at: londonIso_(now), by: by, target_file: spec.file, row_id: rowId, note: e.userMessage,
      result: e.restored ? 'old text restored' : 'RESTORE NOT CONFIRMED'
    });
  } catch (x) { Logger.log('Could not log a write-check failure for ' + spec.file + ': ' + (x && x.message)); }
}

function waitingRows_(pendState, spec) {
  var out = [];
  Object.keys(pendState).forEach(function (id) {
    var s = pendState[id];
    if (!s.waiting || s.queued.target_file !== spec.file) return;
    try { out.push(JSON.parse(s.queued.payload_json)); } catch (e) { /* ignore unreadable payload */ }
  });
  return out;
}

/** The local day of a datetime, or '' when blank or unreadable. */
function dupDay_(v) {
  var t = Date.parse(String(v || ''));
  return isNaN(t) ? '' : todayLondon_(new Date(t));
}

/** Is key k the same on both rows? Text compared exactly; a column the table writes as a real date (sheetTypes datetime,
 *  area_reading only) compared as the same instant, so 08:00:00+00:00 read back from a date cell equals what was sent. */
function dupSame_(spec, k, a, b) {
  var x = a[k] || '', y = b[k] || '';
  if (x === y) return true;
  if (!(spec.sheetTypes && spec.sheetTypes[k] === 'datetime') || !x || !y) return false;
  var tx = Date.parse(x), ty = Date.parse(y);
  return !isNaN(tx) && tx === ty;
}

function findDuplicate_(spec, clean, rows, nowMs, today) {
  if (spec.dupSkip && spec.dupSkip(clean)) return null;          // e.g. a note added to a check already done
  if (spec.dupNewestBy) return newestDuplicate_(spec, clean, rows, nowMs);
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], same = true;
    if (spec.dupSkip && spec.dupSkip(r)) continue;
    for (var k = 0; k < spec.dupKey.length; k++) {
      if (!dupSame_(spec, spec.dupKey[k], r, clean)) { same = false; break; }
    }
    // dupDateCols: these datetimes must fall on the same local day to be a repeat (paper catch-up: a week of one job
    // for one room, typed in one go, is seven records, not one record and six duplicates; SOPJOBS S2, 14 Nov 2026)
    for (k = 0; same && spec.dupDateCols && k < spec.dupDateCols.length; k++) {
      if (dupDay_(r[spec.dupDateCols[k]]) !== dupDay_(clean[spec.dupDateCols[k]])) same = false;
    }
    if (!same) continue;
    // same calendar day (London): today, or the day the row itself names (an owner's dated occupancy stay, 1 Dec 2026)
    if (spec.dupDayCol) { if ((r[spec.dupDayCol] || '') === (clean[spec.dupDayCol] || today)) return r; continue; }
    if (!spec.dupTimeCol) return r;
    var t = Date.parse(r[spec.dupTimeCol]);
    if (!isNaN(t) && Math.abs(nowMs - t) < BLD.LIMITS.DUP_WINDOW_MIN * 60000) return r;
  }
  return null;
}

/**
 * dupNewestBy (15 Nov 2026, TEMPS round toggle): a tap is a repeat only of the NEWEST record for the same thing
 * (the dupNewestBy columns, same dupDateCols day) inside the window, and only when that newest record matches the
 * whole dupKey. So present, not here, present saves three records; present, present is one record and a repeat.
 */
function newestDuplicate_(spec, clean, rows, nowMs) {
  var best = null, bestT = -Infinity, k;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], same = true;
    if (spec.dupSkip && spec.dupSkip(r)) continue;
    for (k = 0; same && k < spec.dupNewestBy.length; k++) {
      if ((r[spec.dupNewestBy[k]] || '') !== (clean[spec.dupNewestBy[k]] || '')) same = false;
    }
    for (k = 0; same && spec.dupDateCols && k < spec.dupDateCols.length; k++) {
      if (dupDay_(r[spec.dupDateCols[k]]) !== dupDay_(clean[spec.dupDateCols[k]])) same = false;
    }
    if (!same) continue;
    var t = Date.parse(r[spec.dupTimeCol]);
    if (isNaN(t) || Math.abs(nowMs - t) >= BLD.LIMITS.DUP_WINDOW_MIN * 60000) continue;
    if (t >= bestT) { best = r; bestT = t; }                     // ties: the later row in the file is newer
  }
  if (!best) return null;
  for (k = 0; k < spec.dupKey.length; k++) {
    if (!dupSame_(spec, spec.dupKey[k], best, clean)) return null;
  }
  return best;
}

/**
 * Readings (11 Nov 2026): no 7-day limit for any role. A table with ageCap takes a period_start back as far as
 * its section's records are kept. Returns { oldestMs, keepYears, field } for those tables, else null (the 7-day rule).
 * The kept years are the retention row in force on the record's own date (12 Nov 2026), else today's.
 */
function ageCap_(spec, tenant, nowMs, fields) {
  var cap = spec.ageCap;
  if (!cap) return null;
  var own = String((fields && fields[cap.field]) || '').slice(0, 10);
  var day = /^\d{4}-\d{2}-\d{2}$/.test(own) ? own : Utilities.formatDate(new Date(nowMs), BLD.TZ, 'yyyy-MM-dd');
  var years = retentionYears_(cap.retentionSection, tenant, day), oldest = new Date(nowMs);
  oldest.setUTCFullYear(oldest.getUTCFullYear() - years);   // the same date and time, that many years ago
  return { oldestMs: oldest.getTime(), keepYears: years, field: cap.field };
}

/**
 * Rows in force on a day (12 Nov 2026: every limit is a dated, editable row; a past record is judged by the row
 * in force on its own date). The start is fromKey (default from_date); a blank or missing start = in force from
 * always, a blank or missing to_date = no end. Both ends count (inclusive), compared as YYYY-MM-DD, so a missing
 * column is safe before the header has it. The same reading as BLDCapacity.inForce in cdhub/staff/lib/capacity.js.
 */
function rowsInForce_(rows, ymd, fromKey) {
  var day = String(ymd || '').slice(0, 10), fk = fromKey || 'from_date';
  function d(v) { v = String(v || '').trim().slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
  return (rows || []).filter(function (r) {
    var f = d(r[fk]), t = d(r.to_date);
    return (!f || f <= day) && (!t || day <= t);
  });
}

/** Of the rows in force, the one that started last (a row with no start ranks lowest; a tie goes to the later row). */
function latestInForce_(rows, ymd, fromKey) {
  var fk = fromKey || 'from_date', best = null;
  rowsInForce_(rows, ymd, fk).forEach(function (r) {
    if (!best || String(r[fk] || '').slice(0, 10) >= String(best[fk] || '').slice(0, 10)) best = r;
  });
  return best;
}

/** Years a section's records are kept: its BLD-retention_setting row in force on the day, else the Config.gs default. */
function retentionYears_(section, tenant, ymd) {
  var r = store_readSmall_(BLD.RETENTION_FILE);
  if (!r) return BLD.LIMITS.RETENTION_DEFAULT_YEARS;
  var ok = r.records.filter(function (x) {
    return (!x.tenant_id || x.tenant_id === tenant) && String(x.section || '').trim() === section &&
      /^\d{1,2}$/.test(String(x.keep_years || '').trim()) && parseInt(x.keep_years, 10) > 0;
  });
  var row = latestInForce_(ok, ymd || Utilities.formatDate(new Date(), BLD.TZ, 'yyyy-MM-dd'));
  return row ? parseInt(row.keep_years, 10) : BLD.LIMITS.RETENTION_DEFAULT_YEARS;
}

/** A reading typed in more than 7 days late may never fill a slot already filled: the same room, thermometer (blank = none named) and period_start at any time is a repeat. */
function sameSlot_(late, clean, rows, nowMs) {
  if (!clean[late.field] || Date.parse(clean[late.field]) >= nowMs - BLD.LIMITS.PERIOD_MAX_AGE_HOURS * 3600000) return null;
  // the slot is compared as the same instant (16 Nov 2026): 07:00Z and 08:00+01:00 are one slot
  var want = Date.parse(clean[late.field]);
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r.area_id !== clean.area_id || (r.thermometer_id || '') !== (clean.thermometer_id || '')) continue;
    if (r[late.field] === clean[late.field] || (!isNaN(want) && Date.parse(r[late.field]) === want)) return r;
  }
  return null;
}

/**
 * READ BEFORE THE LOCK (2 Dec 2026: a cold whole-site save held the save lock for 45 s, most of it reading settings and
 * lookup lists, and two other staff saves were refused BUSY meanwhile). The same read-only calls the save makes inside
 * the lock are made here first, so inside the lock they come from this request's reads (READ_ONCE_) or the script cache.
 * Only the duplicate checks, the append and the read-back stay inside the lock. A list read from the target table itself
 * is left for inside the lock (its fresh re-read must stay fresh). Errors are ignored: the locked save checks everything.
 */
function sinkPrefetch_(spec, req, nowMs) {
  var t0 = Date.now();
  try {
    var tenant = prop_(BLD.PROP.TENANT_ID);
    if (!tenant || !spec) return;
    var f = (req && req.fields && typeof req.fields === 'object') ? req.fields : {};
    // 1.5.77 (A COLD SAVE RENEWS ITS FILES WITH ONE LISTING, Store.gs): every file this save will look up, renewed together
    try {
      var need = [spec.file].concat((spec.lookups || []).map(function (lk) { return lk.file; }));
      if (spec.key === 'check_log') need = need.concat([TABLES.check_type.file, 'BLD-check_setting.csv'].concat(TABLES.check_field ? [TABLES.check_field.file] : []));
      if (spec.judgeRow) need = need.concat([TEMP_BAND_FILE_].concat(TEMP_YOUNG_FILES_));
      if (spec.ageCap) need.push(BLD.RETENTION_FILE);
      store_trustRenewLapsed_(need);
    } catch (e) { /* only a speed-up: each file is checked on its own, as before */ }
    var tStep = Date.now();
    // 3 Dec 2026 (live 15:28: a check save spent 13.4 s here and the named reads added up to 3.9 s): each part is timed.
    var step = function (name) { var n = Date.now(); timing_(name, n - tStep); tStep = n; };
    if (spec.key === 'check_log') {
      var setTitles = [TABLES.check_type.file, 'BLD-check_setting.csv'].concat(TABLES.check_field ? [TABLES.check_field.file] : []);
      store_cachePrefetchFor_(setTitles, [], tenant);   // their remembered copies in one trip
      // ONE CHANGE-TIME SEARCH (7 Dec 2026, overseer; live 1.5.37: in_updated 0.9-1.8 s on every save, about 0.4 s the one
      // search for the lookup lists and 0.6-1.3 s asking each settings sheet on its own once its 10-minute trust had run
      // out). The settings sheets and this save's lookup lists are asked in the same single Drive search. Same freshness:
      // every file is still asked on every save once its trust has run out, only in one call instead of several.
      store_changeTimesFor_(setTitles.concat((spec.lookups || []).filter(function (lk) {
        return lk.file !== spec.file && !(lk.onlyIfField && !String(f[lk.onlyIfField] || '').trim());
      }).map(function (lk) { return lk.file; })));
      store_readSetting_(TABLES.check_type.file, false);
      store_readSetting_('BLD-check_setting.csv', false);
      if (TABLES.check_field) store_readSetting_(TABLES.check_field.file, false);
      // 6 Dec 2026 (live: 4 of 5 whole-site ticks read the whole room list here, 0.9-2.4 s before the lock, then saved as
      // an ordinary add that never used it): rooms are read ahead only when siteMode_ says the save will use them. Only
      // a speed-up: if this guesses wrong, the locked save reads the rooms itself (sinkSiteProcess_ site_rooms).
      if (req.action === 'add_site' || req.action === 'add_session') {
        var ct = store_readSetting_(TABLES.check_type.file, false), cid = String(f.check_type_id || '');
        var ty = ct && ct.records ? ct.records.filter(function (r) { return r.id === cid && r.tenant_id === tenant; })[0] : null;
        var need = false; try { need = !!ty && siteMode_(ty, Utilities.formatDate(new Date(nowMs), BLD.TZ, 'yyyy-MM-dd'), req.action).rooms; } catch (e) { need = false; }   // a refused tap: the save says why
        if (need) store_readOnce_(TABLES.occupancy.file, false);   // who is in which room (site_rooms)
      }
      step('pf_settings');
    }
    var pre = Object.create(spec);
    pre.lookups = (spec.lookups || []).filter(function (lk) { return lk.file !== spec.file; });
    // 8 Dec 2026 (live 1.5.43: a room reading asked Drive for the band file's change time on its own, about 0.2 s, beside
    // the one search for its lookup lists): the band file and the three files the rooms' dogs are counted from are asked
    // in the same one search (TEMP YOUNG BY CHANGE TIME, Specs.gs). Same freshness, one call.
    // 8 Dec 2026 (TEST drill on 1.5.45: every room reading still asked BLD-retention_setting.csv's change time on its
    // own, 170-210 ms, through the age cap's retention years): that list joins the same one search when the table has
    // an age cap (room and visitor readings). Same freshness: still asked every save, inside the search that runs anyway.
    var ahead = (spec.judgeRow ? [TEMP_BAND_FILE_].concat(TEMP_YOUNG_FILES_) : []).concat(spec.ageCap ? [BLD.RETENTION_FILE] : []);
    if (ahead.length) store_changeTimesFor_(ahead.concat(pre.lookups.filter(function (lk) {
      return !(lk.onlyIfField && !String(f[lk.onlyIfField] || '').trim());
    }).map(function (lk) { return lk.file; })));
    if (pre.lookups.length) { store_lookups_(pre, tenant, f); step('pf_lookups'); }
    if (spec.ageCap) { ageCap_(spec, tenant, nowMs, f); step('pf_age_cap'); }
    // 3 Dec 2026: the band rows and the rooms' dogs a reading is judged against, read before the lock
    if (spec.judgeRow) {
      tempYoungNote_();   // MOVED WHILE WAITING (Specs.gs): the marks the dogs below are read under
      store_readSetting_(TEMP_BAND_FILE_, false);
      var ps = Date.parse(f.period_start || '');
      tempYoungest_(tenant, store_isoOf_(isNaN(ps) ? new Date(nowMs) : new Date(ps)).slice(0, 10));
      step('pf_judge');
    }
  } catch (e) { /* only a speed-up: the save inside the lock reads what it needs */ }
  timing_('prefetch', Date.now() - t0);
}

/** Main entry for a save. Returns a result object or throws err_. */
/** A breeding_rule row that sets a species word (species.<id>.<column>): only these refresh the staff words. */
function wordsRule_(f) { return /^species\./.test(String((f && f.rule_key) || '')); }

function sinkHandle_(req) {
  var now = new Date(), nowMs = now.getTime();
  if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off.');
  if (!req || typeof req !== 'object') throw err_('BAD_REQUEST', 'That request was not understood.');
  if (req.action === 'add_many') return sinkHandleMany_(req, now, nowMs);
  if (req.action !== 'add' && req.action !== 'correct' && req.action !== 'add_site' && req.action !== 'add_session') throw err_('BAD_REQUEST', 'Unknown action.');
  var rid = String(req.request_id || '');
  if (!/^[A-Za-z0-9_\-]{8,64}$/.test(rid)) throw err_('BAD_REQUEST', 'The request had no valid reference.');

  var tAuth = Date.now();
  var who = authSaver_(req);
  timing_('sign_in', Date.now() - tAuth);
  if (who.role === ROLE_INSPECTOR) throw err_('NOT_ALLOWED', 'An inspector link can only look. It cannot save anything.');
  var spec = sinkSpecFor_(req, who);

  var cache = CacheService.getScriptCache();
  var cached = cache.get('rid:' + rid);
  if (cached) { var again = JSON.parse(cached); again.repeat = true; return again; }

  sinkPrefetch_(spec, req, nowMs);
  // 17 Nov 2026: live saves took 17-127 s. Each save logs where its time went (no data, no names): before the lock,
  // waiting for the lock, and the work inside it, so a slow save can be traced in Executions.
  var tLock = Date.now(), tIn = 0;
  var result = withLock_(function () {
    tIn = Date.now();
    // 20 Nov 2026: a resend that arrived while the first try was still saving waited here; it gets the first answer.
    // 1.5.68: the rooms' dogs' write marks ride this one trip (MOVED WHILE WAITING, Specs.gs)
    var mk = tempYoungMarkKeys_(), inGot = null, inLock = null;
    if (mk.length) { try { inGot = cache.getAll(['rid:' + rid].concat(mk)) || {}; } catch (e) { inGot = null; } }
    inLock = inGot ? (inGot['rid:' + rid] || null) : cache.get('rid:' + rid);
    tempYoungSeen_(inGot);
    if (inLock) { var dup = JSON.parse(inLock); dup.repeat = true; return dup; }
    // 19 Dec 2026 (overseer): a correction's untimed steps get cor_ keys (numbers only)
    // 20 Dec 2026 (overseer): TEMPORARY DIAGNOSTICS. The cor_ keys here, the auth_ keys (Auth.gs) and in_last_row_r/_c (Store.gs)
    // are kept only until the untimed part of a correction (about 2.7 s live, 19 Dec 2026) is found; then they are removed.
    var cor = req.action === 'correct', tM = Date.now();
    if (cor) timing_('cor_rid', tM - tIn);
    if (req.action === 'correct') sinkLockedNote_(spec, req, tIn - tLock);   // kept before the work, so a run that never finishes still shows
    if (cor) timing_('cor_mark', Date.now() - tM);
    var r = (req.action === 'add_site' || req.action === 'add_session') ? sinkSiteProcess_(spec, req, who, now, nowMs) : sinkProcess_(spec, req, who, now, nowMs);
    store_lockedPut_('rid:' + rid, JSON.stringify(r), BLD.LIMITS.REQUEST_CACHE_SEC);   // 1.5.69: in the after-write trip
    return r;
  });
  timing_('before_lock', tLock - nowMs); timing_('lock_wait', tIn - tLock); timing_('work', Date.now() - tIn);
  if (SAVE_TIMING_) SAVE_TIMING_.table = spec.key;
  if (tempYoungTouched_(spec.key)) tempYoungestForget_(todayLondon_(now));   // a room move or a dog's details: the next reading counts the rooms' dogs again
  if (spec.key === 'breeding_rule' && wordsRule_(req.fields)) wordsRefresh_(prop_(BLD.PROP.TENANT_ID), now);   // STAFF WORDS (rare saves only)
  return result;
}

/** The table a save asks for, checked: allowed, switched on, and this role may do this action. */
function sinkSpecFor_(req, who) {
  var asked = String(req.table || req.file || '');
  var spec = specFor_(asked);
  if (!spec || (req.table && req.file && specFor_(String(req.file)) !== spec)) {
    throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  }
  if (!tableOn_(spec) && !ownerCollectedStatus_(req, who, spec)) throw err_('TABLE_OFF', 'Saving to ' + spec.file + ' is switched off.');
  if (req.action === 'correct' && spec.noCorrect) {
    throw err_('CORRECT_NOT_SUPPORTED', 'This list has no way to point at an earlier row. Fix a wrong room by moving the dog again.');
  }
  if ((req.action === 'add_site' || req.action === 'add_session') && spec.key !== 'check_log') throw err_('BAD_REQUEST', 'A whole-site tap only applies to staff checks.');
  // 29 Nov 2026 (save audit, owner decision): the hub sends a correction as fields.corrects_id on an add or add_session.
  // It is a correction: the correct permission applies (OWNER only) and the row it points at is checked like any correction.
  var fc = req.fields && typeof req.fields === 'object' ? String(req.fields.corrects_id || '').trim() : '';
  if (fc && (req.action === 'add' || req.action === 'add_session') && spec.ownerCorrectDirect) {
    delete req.fields.corrects_id; req.corrects_id = fc;
    if (req.action === 'add') req.action = 'correct'; else req.correctSession = true;
  }
  // One permission check. A correction sent as an add_session (correctSession) needs the correct permission, not add.
  var permAction = req.correctSession ? 'correct' : (req.action === 'add_site' || req.action === 'add_session') ? 'add' : req.action;
  if (!spec.perms[permAction] || spec.perms[permAction].indexOf(who.role) < 0) throw err_('NOT_ALLOWED', 'Your role is not allowed to do this. Ask ' + ownerName_() + '.');
  return spec;
}

/**
 * MANY ADDS IN ONE REQUEST (OV12 20 Nov 2026: a round of 36 readings was 36 requests, each paying sign-in, the room-moves
 * pass and its own wait for the lock). {action:'add_many', code, items:[{request_id, table, fields, action?}]}: signed in once,
 * one lock, each item checked and saved exactly as a single add (its own repeat checks, its own request id, remembered
 * for 6 hours like a single save, so any later resend of one item gets its first answer). One item refused does not stop
 * the rest. Returns {items:[{request_id, ok, result} or {request_id, ok:false, code, message, fields}]} in the order sent.
 */
/** The saved-request notes for a list, in one cache trip (each key 'rid:' + id). If the batch read fails, each id is
 *  read on its own, as before: a resend must still be found. */
function sinkRidGetAll_(cache, rids, extra) {
  var keys = rids.map(function (r) { return 'rid:' + r; });
  if (!keys.length) return {};
  try { var got = cache.getAll(keys.concat(extra || [])) || {}; tempYoungSeen_(extra && extra.length ? got : null); return got; }
  catch (e) { var o = {}; keys.forEach(function (k) { var v = cache.get(k); if (v) o[k] = v; }); return o; }
}
function sinkHandleMany_(req, now, nowMs) {
  var items = req.items;
  if (!Array.isArray(items) || !items.length || items.length > BLD.LIMITS.MAX_BATCH_ITEMS) {
    throw err_('BAD_REQUEST', 'A list save needs 1 to ' + BLD.LIMITS.MAX_BATCH_ITEMS + ' entries.');
  }
  var tAuth = Date.now();
  var who = authSaver_(req);
  timing_('sign_in', Date.now() - tAuth);
  if (who.role === ROLE_INSPECTOR) throw err_('NOT_ALLOWED', 'An inspector link can only look. It cannot save anything.');
  var cache = CacheService.getScriptCache(), out = [], todo = [], manyTables = [];
  // 4 Dec 2026 (drill: 0.2-0.4 s of work per item; two single cache trips per item): the saved-request check is one
  // getAll before the lock and one inside it. An id sent twice in one list is answered from its first item (repeat),
  // never processed twice.
  var valid = [], firstOf = {}, follow = {};
  items.forEach(function (it, i) {
    var rid = String((it && it.request_id) || '');
    if (!it || typeof it !== 'object' || !/^[A-Za-z0-9_\-]{8,64}$/.test(rid)) { out[i] = { request_id: rid, ok: false, code: 'BAD_REQUEST', message: 'The entry had no valid reference.' }; return; }
    if (Object.prototype.hasOwnProperty.call(firstOf, rid)) { follow[i] = firstOf[rid]; return; }
    firstOf[rid] = i; valid.push(i);
  });
  var tRid = Date.now();
  var knownPre = sinkRidGetAll_(cache, valid.map(function (i) { return String(items[i].request_id); }));
  valid.forEach(function (i) {
    var rid = String(items[i].request_id), known = knownPre['rid:' + rid];
    if (known) { var a = JSON.parse(known); a.repeat = true; out[i] = { request_id: rid, ok: true, result: a }; return; }
    todo.push(i);
  });
  timing_('rid_check', Date.now() - tRid);
  // read before the lock for each table this list saves to (sinkPrefetch_), at most once per table
  var pre = {};
  todo.forEach(function (i) {
    var it = items[i]; if (!it || !it.table || pre[it.table]) return; pre[it.table] = true;
    try { var one = { v: 1, action: it.action === 'add_site' ? 'add_site' : 'add', table: it.table, fields: it.fields && typeof it.fields === 'object' ? it.fields : {} };
          sinkPrefetch_(sinkSpecFor_(one, who), one, nowMs); } catch (e) { /* the locked save says what is wrong */ }
  });
  var tLock = Date.now(), tIn = 0;
  if (todo.length) withLock_(function () {
    tIn = Date.now();
    // One read for the whole list (25 Nov 2026: 16 Present taps each read all 4,972 job-log rows). Plain adds to the
    // same table are checked against the rows already accepted in this list, then written in one append. A form, a
    // QR or a different table is written on its own, after any staged rows, so a later check still sees them.
    var held = { read: null, defer: [], extra: [] };
    function flushStaged_() {
      if (!held.defer.length) return;
      var groups = {};
      held.defer.forEach(function (s) {
        (groups[s.spec.file] = groups[s.spec.file] || { spec: s.spec, target: s.target, items: [] }).items.push(s);
      });
      Object.keys(groups).forEach(function (file) {
        var g = groups[file];
        try {
          var tWrite = Date.now();
          store_appendMany_(g.spec.file, g.spec.columns, g.items.map(function (s) { return s.written; }), g.target);
          timing_('write', Date.now() - tWrite);
          g.items.forEach(function (s) {
            store_lockedPut_('rid:' + s.rid, JSON.stringify(s.result), BLD.LIMITS.REQUEST_CACHE_SEC);   // 1.5.69: in the after-write trip
            out[s.i] = { request_id: s.rid, ok: true, result: s.result };
          });
        } catch (e) {
          g.items.forEach(function (s) {
            logWriteFailure_(e, g.spec, s.result.id, who.who, now);
            var b = errorBody_(e); b.request_id = s.rid; out[s.i] = b;
          });
        }
      });
      held.defer = []; held.extra = []; held.read = null;
    }
    function sameRead_(spec, one) {
      if (!held.read || held.read.file !== spec.file) return false;
      var fast = !!spec.fastAppend && one.action === 'add' && !spec.checkAgainst;
      var tailWanted = fast && !!spec.dupTimeCol && !lateSlot_(spec, one.fields, nowMs);
      return held.read.fast === fast && held.read.tailWanted === tailWanted;
    }
    var tRidIn = Date.now();
    var knownIn = sinkRidGetAll_(cache, todo.map(function (i) { return String(items[i].request_id); }), tempYoungMarkKeys_());   // saved by another save while this one waited
    timing_('rid_check', Date.now() - tRidIn);
    var stopped = false;
    function stopList_() {   // 1.5.75: write nothing more; staged rows not yet written are tried again too
      stopped = true;
      held.defer.forEach(function (s) { out[s.i] = sinkTooLong_(s.rid); });
      held.defer = []; held.extra = []; held.read = null;
      if (SAVE_TIMING_) SAVE_TIMING_.lock_budget_stop = 1;
    }
    todo.forEach(function (i) {
      var it = items[i], rid = String(it.request_id);
      if (stopped || lockOverBudget_('add_many')) { if (!stopped) stopList_(); out[i] = sinkTooLong_(rid); return; }
      try {
        var known = knownIn['rid:' + rid];
        if (known) { var a = JSON.parse(known); a.repeat = true; out[i] = { request_id: rid, ok: true, result: a }; return; }
        // 29 Nov 2026 (the owner's daily records import, one whole-site save per row at 17-37 s each): an item may be a
        // whole-site tap (add_site) too. It is checked and written exactly as a single add_site, on its own (never staged),
        // after any rows already accepted in this list, and it keeps its own request id.
        var act = it.action === 'add_site' ? 'add_site' : 'add';
        var one = { v: 1, request_id: rid, action: act, table: it.table, fields: it.fields && typeof it.fields === 'object' ? it.fields : {} };
        if (act === 'add' && it.values && typeof it.values === 'object') one.values = it.values;   // a check's form answers go with their item (22 Nov 2026)
        var tSpec = Date.now();
        var spec = sinkSpecFor_(one, who);
        timing_('item_spec', Date.now() - tSpec);
        if (spec && spec.key && manyTables.indexOf(spec.key) < 0) manyTables.push(spec.key);
        if (act === 'add_site') {
          if (held.defer.length) flushStaged_();
          var rs = sinkSiteProcess_(spec, one, who, now, nowMs);
          store_lockedPut_('rid:' + rid, JSON.stringify(rs), BLD.LIMITS.REQUEST_CACHE_SEC);   // 1.5.69: in the after-write trip
          out[i] = { request_id: rid, ok: true, result: rs };
          held.read = null; held.extra = [];   // the log moved: the next item reads it again
          return;
        }
        var stage = one.action === 'add' && !one.values && !spec.qrKind;
        if (held.defer.length && (!stage || !sameRead_(spec, one))) flushStaged_();
        var n0 = held.defer.length;
        var r = sinkProcess_(spec, one, who, now, nowMs, stage ? held : null);
        if (held.defer.length > n0) held.defer[held.defer.length - 1].i = i;
        else {
          store_lockedPut_('rid:' + rid, JSON.stringify(r), BLD.LIMITS.REQUEST_CACHE_SEC);   // 1.5.69: in the after-write trip
          out[i] = { request_id: rid, ok: true, result: r };
          // This item was not staged. Write any rows already accepted, then drop the read: the sheet moved,
          // or this item was queued and the next one must not trust a read from before that decision.
          if (n0) flushStaged_(); else { held.read = null; held.extra = []; }
        }
      } catch (e) {
        var b = errorBody_(e); b.request_id = rid; out[i] = b;
      }
    });
    if (!stopped && held.defer.length && lockOverBudget_('add_many')) stopList_();
    flushStaged_();
  });
  timing_('before_lock', tLock - nowMs); timing_('lock_wait', tIn ? tIn - tLock : 0); timing_('work', tIn ? Date.now() - tIn : 0);
  Object.keys(follow).forEach(function (k) {   // the same id again in this list: the first item's answer, as a repeat
    var o = out[follow[k]], rid = String(items[k].request_id);
    if (o && o.ok) { var a = JSON.parse(JSON.stringify(o.result || {})); a.repeat = true; out[k] = { request_id: rid, ok: true, result: a }; }
    else { var b = JSON.parse(JSON.stringify(o || { ok: false, code: 'BAD_REQUEST', message: 'The entry had no valid reference.' })); b.request_id = rid; out[k] = b; }
  });
  if (todo.some(function (i) { return items[i] && tempYoungTouched_(items[i].table); })) tempYoungestForget_(todayLondon_(now));   // room moves, dogs' details: count again
  if (todo.some(function (i) { return items[i] && items[i].table === 'breeding_rule' && wordsRule_(items[i].fields); })) wordsRefresh_(prop_(BLD.PROP.TENANT_ID), now);   // STAFF WORDS
  // 1 Dec 2026 (live: a 25.6 s list save showed table 'add_many' and no write, so nobody could tell which table or how
  // long the one append took): the list keeps table 'add_many' and also names the tables its items went to.
  if (SAVE_TIMING_) { SAVE_TIMING_.table = 'add_many'; SAVE_TIMING_.items = items.length; if (manyTables.length) SAVE_TIMING_.item_tables = manyTables.join(','); }
  // 4 Dec 2026 (live 05:22: a list of 2 check items wrote nothing and ?status=1 could not say why): each item turned
  // down is listed with the refusals, and the list's timing counts saved, repeated and refused items (numbers only).
  // 5 Dec 2026 (test copy 1.5.28: a list of 38 refusals spent ~4.7 s here, untimed): all of them in one cache read and write.
  var nSaved = 0, nRepeat = 0, nRefused = 0, refused = [], tRef = Date.now();
  out.forEach(function (o, i) {
    if (o && o.ok) { if (o.result && o.result.repeat) nRepeat++; else nSaved++; return; }
    nRefused++;
    var it = items[i] || {};
    refused.push({ req: { action: 'add_many:' + (it.action || 'add'), table: it.table, fields: it.fields, request_id: it.request_id }, out: o });
  });
  lastRefusalsMany_(refused);
  timing_('refusals_log', Date.now() - tRef);
  if (SAVE_TIMING_) { SAVE_TIMING_.items_saved = nSaved; SAVE_TIMING_.items_repeat = nRepeat; SAVE_TIMING_.items_refused = nRefused; }
  return { status: 'many', items: out };
}

/**
 * One whole-site tap on a staff check. A job about a place (bowls) stays one line. A job about dogs (site_scope per_dog)
 * writes one line per dog named in fields.dog_ids, in one append: all of them or none. A dog is left out, and counted in
 * the answer, if it is in a room the check's not_in_areas lists, has no known room (so it cannot be shown not to be in
 * isolation), is off site, or already has this check inside the repeat-tap window.
 * A room job about dogs (target area, site_scope per_dog) works the same way for the dogs ticked in that room; a dog
 * whose latest room is another room is left out, so a tap can only cover dogs the records place there.
 */
/** The three checks that may be stored as one session row. Anything else stays one line per dog. */
var SESSION_TYPE_ = { 'round.presence': 1, 'round_presence': 1, 'health_check_all': 1, 'exercise_all': 1 };

/** The owner's check_setting row in force on a day, or null when none has been set (today's behaviour). */
function checkSettingFor_(typeKey, day) {
  var read = store_readSetting_('BLD-check_setting.csv', false);
  if (!read || !read.records) return null;
  var rows = read.records.filter(function (r) { return String(r.type_key || '') === String(typeKey || ''); });
  return latestInForce_(rows, day, 'from_date');
}

/** Print sheet only means the paper is the record. Logged and Both still write a check_log row. No setting = logged. */
function assertCheckMayLog_(type, day) {
  if (!type) return;
  var s = checkSettingFor_(type.type_key, day);
  if (s && String(s.record_as || '') === 'print') {
    throw err_('INVALID', 'This check is print sheet only, so it is not saved in the log.', { fields: { check_type_id: 'Print sheet only. Change it in Settings if it should be logged.' } });
  }
}

/** One session row for Present, Health check all, and Exercise all, unless Settings says off. add_session while off is refused. */
function sessionWanted_(type, day, action) {
  var on = !!(type && SESSION_TYPE_[type.type_key]);
  if (on) {
    var s = checkSettingFor_(type.type_key, day);
    if (s && String(s.session_row || '').toLowerCase() === 'false') on = false;
  }
  if (action === 'add_session' && !on) {
    throw err_('INVALID', 'This check is saved one line per dog.', { fields: { check_type_id: 'One line for the round is off in Settings.' } });
  }
  return on;
}

/** How a whole-site tap is saved (6 Dec 2026, shared with sinkPrefetch_): a session row, per dog, in one room, and
 *  whether it reads who is in which room (only a session row or a per-dog tap does; a plain tap is an ordinary add). */
function siteMode_(type, day, action) {
  var session = sessionWanted_(type, day, action);
  var scopeSet = checkSettingFor_(type.type_key, day);
  var scope = (scopeSet && String(scopeSet.site_scope || '').trim()) || type.site_scope;   // no setting: the check's own site_scope, which is today's behaviour
  return { session: session, scope: scope, room: type.target === 'area' && scope === 'per_dog', rooms: !!session || scope === 'per_dog' };
}

function sinkSiteProcess_(spec, req, who, now, nowMs) {
  var tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
  var f = req.fields && typeof req.fields === 'object' ? req.fields : {};
  if (req.values !== undefined && req.values !== null) throw err_('BAD_REQUEST', 'A whole-site tap has no form. Record it on its own to answer the questions.');
  var tSite = Date.now();
  var typeRead = store_readSetting_(TABLES.check_type.file, true);
  var type = typeRead.records.filter(function (r) { return r.id === String(f.check_type_id || '') && r.tenant_id === tenant; })[0];
  if (!type) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: { check_type_id: 'That check was not found.' } });
  var today0 = Utilities.formatDate(now, BLD.TZ, 'yyyy-MM-dd');
  assertCheckMayLog_(type, today0);
  var mode = siteMode_(type, today0, req.action), session = mode.session, scope = mode.scope, room = mode.room;
  if (type.target !== 'none' && !room && !session) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: { check_type_id: 'That check is not a whole-site check.' } });
  if (room && !f.area_id) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: { area_id: 'Say which room.' } });

  var fields = { check_type_id: f.check_type_id, item: f.item, amount: f.amount, outcome: f.outcome, note: f.note, happened_at: f.happened_at, photo: f.photo, how_recorded: f.how_recorded || ((room && !session) ? '' : 'site_tap') };
  if (f.confirm_unusual) fields.confirm_unusual = f.confirm_unusual;   // Import (PR #770) sends this for a date 7 days or older; it is not a column
  ['time_given', 'note_for_id', 'litter_id', 'item_id'].forEach(function (k) { if (f[k] !== undefined && f[k] !== null && f[k] !== '') fields[k] = f[k]; });   // 29 Nov 2026: were dropped here; validated like any check_log field
  if (room || (session && f.area_id)) fields.area_id = f.area_id;
  timing_('site_type_settings', Date.now() - tSite);
  if (req.correctSession && !session) throw err_('BAD_REQUEST', 'Only a whole-site session row can be corrected this way. Correct each dog on its own.');
  if (!session && scope !== 'per_dog') { req.fields = fields; req.action = 'add'; return sinkProcess_(spec, req, who, now, nowMs); }

  var tSiteLook = Date.now();
  var lookups = store_lookups_(spec, tenant, req.fields);
  var v = validateInput_(spec, fields, lookups, nowMs);
  var dogs = validateInput_({ input: { dog_ids: { type: 'idlist', lookup: 'subject', required: true } } }, { dog_ids: f.dog_ids }, lookups, nowMs);
  var errors = v.errors;
  if (dogs.errors.dog_ids) errors.dog_ids = dogs.errors.dog_ids;
  if (Object.keys(errors).length) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: errors });

  var never = {};
  String(type.not_in_areas || '').split('|').forEach(function (a) { a = a.trim(); if (a) never[a] = true; });
  timing_('site_lookups', Date.now() - tSiteLook);
  var tOcc = Date.now();
  var occ = store_readOnce_(TABLES.occupancy.file, true).records.filter(function (r) { return r.tenant_id === tenant; });
  timing_('site_rooms', Date.now() - tOcc);
  var today = todayLondon_(now);
  var ids = {}, rows = [], made = [], kept = [], left = { isolation: 0, no_room: 0, off_site: 0, repeat: 0 };
  // A session row is one ordinary add (it reads the log itself). A per-dog tap reads the tail, not every column.
  var read = null, pool = null;
  if (!session) {
    read = appendRead_(spec, { action: 'add', fields: fields }, nowMs);
    if (!sameHeader_(read.target.header, spec.columns)) {
      store_headSuspect_(read.target);   // 1.5.103
      throw err_('HEADER_MISMATCH', spec.file + ' does not have the columns the save system expects, so nothing was saved. ' + OwnerName_() + ' needs to check the file header.');
    }
    pool = dupRows_(read);
    fillIds_(read, ids);
  }
  // each dog by its stay on the record's own day, the rule the page lists use (16 Dec 2026: a dated go-home or leave row
  // no longer drops a dog from an earlier day's save)
  var onDay = /^\d{4}-\d{2}-\d{2}/.test(String(v.clean.happened_at || '')) ? todayLondon_(new Date(v.clean.happened_at)) : today, occBy = {};
  occ.forEach(function (r) { (occBy[r.subject_id] = occBy[r.subject_id] || []).push(r); });
  dogs.clean.dog_ids.split('|').forEach(function (dog) {
    var at = occupancyStayOn_(occBy[dog] || [], onDay);
    if (at && (String(at.off_site_kind || '') !== '' || permanentlyGone_(at))) { left.off_site++; return; }
    if (!at || !at.area_id) { left.no_room++; return; }
    if (room && at.area_id !== v.clean.area_id) { left.no_room++; return; }
    if (never[at.area_id]) { left.isolation++; return; }
    if (session) { kept.push(dog); return; }
    var clean = {}; for (var k in v.clean) if (Object.prototype.hasOwnProperty.call(v.clean, k)) clean[k] = v.clean[k];
    clean.subject_id = dog;
    if (findDuplicate_(spec, clean, pool, nowMs, today)) { left.repeat++; return; }
    var rowId = newId_(spec.idPrefix, read.idsPartial === true);
    while (ids[rowId]) rowId = newId_(spec.idPrefix, read.idsPartial === true);
    ids[rowId] = true;
    var row = buildRow_(spec, clean, { rowId: rowId, tenantId: tenant, nowIso: londonIso_(now), today: today, who: who.who, whoId: who.id || '', role: who.role, correctsId: '' });
    made.push(row); rows.push(rowValues_(spec.columns, row));
  });
  if (session) {
    var exIds = {}, exRaw = String(f.exceptions || '').trim();
    exRaw.split('|').forEach(function (p) { var id = p.split(':')[0].trim(); if (id) exIds[id] = 1; });
    var covered = kept.filter(function (id) { return !exIds[id]; });
    if (!covered.length && !exRaw) {
      throw err_('INVALID', room ? 'None of those dogs are shown in this room.' : 'None of those dogs can be covered by a whole-site tap.', { fields: { dog_ids: 'Record these dogs one at a time.' } });
    }
    fields.covered_ids = covered.join('|');
    fields.exceptions = exRaw;
    fields.outcome = fields.outcome || 'recorded';
    fields.subject_id = '';
    req.fields = fields; req.action = req.correctSession ? 'correct' : 'add';
    var one = sinkProcess_(spec, req, who, now, nowMs);
    one.saved = 1; one.covered = covered.length; one.covered_ids = fields.covered_ids; one.exceptions = fields.exceptions || ''; one.left_out = left; one.session = true;
    return one;
  }
  if (!rows.length) {
    if (left.repeat) throw err_('DUPLICATE', 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.', { duplicate_of: '' });
    throw err_('INVALID', room ? 'None of those dogs are shown in this room.' : 'None of those dogs can be covered by a whole-site tap.', { fields: { dog_ids: 'Record these dogs one at a time.' } });
  }
  try { store_appendMany_(spec.file, spec.columns, rows, read.target); }
  catch (e) { logWriteFailure_(e, spec, made[0].id, who.who, now); throw e; }
  return { status: 'saved', table: spec.key, file: spec.file, id: made[0].id, ids: made.map(function (r) { return r.id; }), saved: made.length, left_out: left, at: made[0].taken_at, who: who.who };
}

/** The optional columns a table may have after its own, in order: request_id first when it has one, then moreColumns. */
function optionalCols_(spec) { return (spec.requestIdCol ? [spec.requestIdCol] : []).concat(spec.moreColumns || []); }

/**
 * Read a table before an append. fastAppend tables (room temperatures, and the job log) do not read every column of
 * every row. The last SAVE_TAIL_ROWS rows are read in full. Every other row contributes only its id and its time,
 * and only when every row inside the repeat window sits in that tail (rows are appended, so a normal save does).
 * If a row inside the window sits higher up, the columns the repeat check compares are read for every row: still
 * not the whole sheet. A correction, or a table without fastAppend, reads every row as before.
 * Returns {target, tailOnly, fast, tailWanted, file}. Nothing is written.
 */
// 3 Dec 2026 (live 1.5.3: an owner correction on the 31,285-row temperature log read the whole sheet four times inside the
// save lock, ran for minutes and 13 other saves got BUSY): a correction on a fastAppend table reads the last rows plus
// only id, tenant_id and corrects_id of every row, which is all its checks need.
var CORRECT_COLS_ = ['id', 'tenant_id', 'corrects_id'];
// 1.5.103 (Store.gs HEADER KEPT 6 HOURS): an add to a table whose header is kept reads it from the kept copy
function appendRead_(spec, req, nowMs, noLate) {
  var was = HEAD_KEEP_;
  HEAD_KEEP_ = !!(spec && req && req.action === 'add' && store_headKeepTitles_().indexOf(spec.file) >= 0);
  try { return appendReadParts_(spec, req, nowMs, noLate); } finally { HEAD_KEEP_ = was; }
}
function appendReadParts_(spec, req, nowMs, noLate) {
  if (spec.fastAppend && req && req.action === 'correct' && !spec.checkAgainst) {
    // CORRECTION, LAST ROWS FIRST (1.5.84, overseer; live 16 Dec 14:44-14:48Z: re-ticking a site as dogs came back is a
    // correction of the earlier tick, and each read id, tenant and corrects_id of all 13,700 rows, in_full_cols 4-5.4 s).
    // A row correcting another is appended after it, so when the row corrected is in the last rows and their taken_at
    // run in order (burstInOrder_), the last rows answer both checks (found; not already corrected). Otherwise every
    // row's three columns are read, as before. Same checks, same refusals.
    var cid = String(req.corrects_id || '').trim();
    if (cid && spec.dupTimeCol) {
      var last = store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, []);
      if (last && last.records && burstInOrder_(spec, last.records) && last.records.some(function (r) { return r && r.id === cid; })) {
        if (SAVE_TIMING_) SAVE_TIMING_.correct_tail = 1;
        return { target: last, tailOnly: true, fast: true, tailWanted: false, file: spec.file, idsPartial: !!(last.tail && !last.complete) };
      }
    }
    return { target: store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, CORRECT_COLS_), tailOnly: false, fast: true, tailWanted: false, file: spec.file, idsPartial: false };
  }
  var fast = !!spec.fastAppend && req && req.action === 'add' && !spec.checkAgainst;
  var fields = req && req.fields;
  var tailWanted = fast && !!spec.dupTimeCol && !lateSlot_(spec, fields, nowMs);
  var tailOnly = tailWanted;
  var lateArea = noLate ? '' : lateArea_(spec, req, fast, tailWanted, nowMs);   // 20 Dec 2026 (overseer): see lateRead_
  if (lateArea) { var lr = lateRead_(spec, lateArea, store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, []), null); if (lr) return lr; }
  // TAIL ONLY (1 Dec 2026: a reading save read every row's id and taken_at, 62,000 cells, 23 s on 31,000 rows). Rows are
  // appended in taken_at order (the script writes taken_at under the lock), so when the first of the last rows is older
  // than the repeat window, no row above it can be inside it. New ids are 12 characters, so they are not checked
  // against every old id. Only when the window reaches the first of the last rows (a very busy half hour) are the
  // checked columns read for every row, as before.
  var target = fast ? store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, tailOnly ? [] : fastCols_(spec)) : store_read_(spec.file, true);
  if (tailOnly && target.tail && !target.complete && windowReachesTail_(spec, target, nowMs)) {
    // A BURST GROWS THE TAIL (1.5.73, overseer; live 11 Dec 00:39-00:40Z: a phone's kept lists, 226 check rows in six
    // minutes, made every later list read the repeat columns of all 13,054 rows inside the lock, in_full_cols 9.6 s,
    // lists of 10-15 s). The last rows are read again in bigger blocks (1,000, then 2,000, then 4,000) until the oldest
    // timed row of the block is outside the repeat window. That block then holds every row the window can reach, the
    // same rule as the last 200 rows above. A block whose times go backwards, or a burst past 4,000 rows, takes the
    // whole-sheet path below, as before.
    var grown = burstTail_(spec, nowMs);
    if (grown) target = grown;
    else {
      tailOnly = false;
      target = store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, fastCols_(spec));
    }
  }
  // idsPartial: not every old id was read, so the new id is the long kind (12 characters)
  return { target: target, tailOnly: tailOnly, fast: fast, tailWanted: tailWanted, file: spec.file, idsPartial: !!(tailOnly && target.tail && !target.complete) };
}
/** Rows a duplicate check must see: the last rows in full, or every row's checked columns when the window sits higher up. */
function dupRows_(read) {
  return read.target.tail && !read.tailOnly ? fastRecords_(read.target) : read.target.records;
}
/** Ids already used. A tail read still carries every id, so a new id cannot collide with an old row. */
function fillIds_(read, ids) {
  dupRows_(read).forEach(function (r) { if (r && r.id) ids[r.id] = true; });
  if (read.tailOnly && read.target.full && read.target.full.id) read.target.full.id.forEach(function (id) { if (id) ids[id] = true; });
}

/** The columns a fast append reads for every row: id and whatever the repeat checks compare (sameSlot_ included). */
function fastCols_(spec) {
  var c = ['id'].concat(spec.dupKey || [], spec.dupNewestBy || [], spec.dupDateCols || []);
  if (spec.dupTimeCol) c.push(spec.dupTimeCol);
  if (spec.dupDayCol) c.push(spec.dupDayCol);
  if (spec.ageCap) c.push('area_id', 'thermometer_id', spec.ageCap.field);
  return c.filter(function (x, i) { return c.indexOf(x) === i; });
}

/** A reading for a slot more than PERIOD_MAX_AGE_HOURS old (or one that cannot be read as a time): sameSlot_ then
 *  checks every row, so the save reads every row. One hour of margin keeps this on the safe side of sameSlot_. */
function lateSlot_(spec, fields, nowMs) {
  if (!spec.ageCap) return false;
  var v = String((fields && fields[spec.ageCap.field]) || '').trim();
  if (!v) return false;   // no slot sent: the server stamps now
  var t = Date.parse(v);
  return isNaN(t) || t < nowMs - BLD.LIMITS.PERIOD_MAX_AGE_HOURS * 3600000 + 3600000;
}

/* 20 Dec 2026 (overseer): late-slot targeted check (live 20 Dec 01:12-01:35Z: back-filled November readings, lists of 6,
 * took 20-45 s each, most of it reading the checked columns of all ~31,900 rows). Both repeat checks of a late reading
 * (findDuplicate_ and sameSlot_) only ever match a row of the same room, so a late add reads only that room's rows:
 * found by a search of area_id (Store.gs store_findRowsCols_) and read as the same checked columns, so the checks
 * themselves are unchanged. Any failed search, mismatch or surprise reads every row as before (late_fallback).
 * Timings: late_find (ms), late_rows (rows checked). New ids are the long kind, as after a tail read. */
function lateArea_(spec, req, fast, tailWanted, nowMs) {
  if (!fast || tailWanted || !spec.dupTimeCol || !spec.ageCap || !req || req.action !== 'add') return '';
  if ((spec.dupKey || []).indexOf('area_id') < 0 || spec.dupNewestBy || spec.dupSkip || spec.dupDayCol || spec.requestIdCol) return '';
  if (!lateSlot_(spec, req.fields, nowMs)) return '';
  var a = req.fields && req.fields.area_id != null ? String(req.fields.area_id).trim() : '';
  return ID_RE_.test(a) ? a : '';
}
/** The late read for one room against a tail read (memo: the rooms already searched in this list). null: read every row. */
function lateRead_(spec, area, tail, memo) {
  memo = memo || {};
  if (memo[area]) return memo[area];
  var t0 = Date.now(), out = null;
  try {
    if (tail && (tail.complete || !tail.tail)) {   // the whole table is in the last rows: every row in full, as before
      out = { target: tail, tailOnly: true, fast: true, tailWanted: false, file: spec.file, idsPartial: false };
      timing_('late_rows', (tail.records || []).length);
    } else {
      var got = store_findRowsCols_(tail, 'area_id', area, fastCols_(spec)), t = {};
      for (var k in tail) if (Object.prototype.hasOwnProperty.call(tail, k)) t[k] = tail[k];
      t.full = got.full;
      timing_('late_rows', got.rows);
      out = { target: t, tailOnly: false, fast: true, tailWanted: false, file: spec.file, idsPartial: true, lateArea: area, lateTail: tail, lateMemo: memo };
      memo[area] = out;
    }
  } catch (e) { timing_('late_fallback', 1); out = null; }
  timing_('late_find', Date.now() - t0);
  return out;
}

var BURST_TAIL_ROWS_ = [1000, 2000, 4000];
/** A BURST GROWS THE TAIL (see appendRead_): the smallest block whose oldest timed row is outside the repeat window and
 *  whose times never go backwards, or the whole sheet when the block reaches its first row. null: take the whole-sheet
 *  path (times out of order, no time to go by, or a burst past the largest block). */
function burstTail_(spec, nowMs) {
  var t0 = Date.now();
  try {
    for (var i = 0; i < BURST_TAIL_ROWS_.length; i++) {
      var b = store_readTail_(spec.file, BURST_TAIL_ROWS_[i], []);
      timing_('tail_grow_rows', BURST_TAIL_ROWS_[i]);
      if (!b || !b.records) return null;
      if (!burstInOrder_(spec, b.records)) return null;
      if (b.complete || !b.tail) return b;   // the whole sheet, every row in full
      if (!windowReachesTail_(spec, b, nowMs)) return b;
    }
    return null;
  } catch (e) { return null; } finally { timing_('in_tail_grow', Date.now() - t0); }
}
/** The block's timed rows never go back in time (blank times are skipped, as the repeat check skips them). */
function burstInOrder_(spec, recs) {
  var last = -Infinity;
  for (var i = 0; i < recs.length; i++) {
    var t = Date.parse(recs[i][spec.dupTimeCol]);
    if (isNaN(t)) continue;
    if (t < last) return false;
    last = t;
  }
  return true;
}
/** Could a row above the last rows be inside the repeat window? Rows are appended in taken_at order, so only if the
 *  FIRST of the last rows is itself inside it, or its time cannot be read (then the full check runs, as before). */
function windowReachesTail_(spec, read, nowMs) {
  // 4 Dec 2026 (live: every check_log save read the whole id and repeat columns, in_full_cols 10-12 s): 197 of the last
  // 200 rows had a blank taken_at (an earlier backfill of whole-site taps), so the FIRST tail row never parsed and the
  // window was taken to reach the tail. A blank time is never a repeat (newestDuplicate_ skips it), and every row above
  // the tail that has a time was written before the tail's rows that have one. So the oldest tail row WITH a time
  // decides; a tail with no time at all still reads everything, as before.
  var recs = read.records || [], t = NaN;
  for (var i = 0; i < recs.length && isNaN(t); i++) t = Date.parse(recs[i][spec.dupTimeCol]);
  return isNaN(t) || Math.abs(nowMs - t) < BLD.LIMITS.DUP_WINDOW_MIN * 60000;
}

/** Every row of a fast read, as records holding only the columns read for every row. */
function fastRecords_(read) {
  var cols = Object.keys(read.full), n = cols.length ? read.full[cols[0]].length : 0, out = [];
  for (var i = 0; i < n; i++) {
    var o = {}, blank = true;
    for (var k = 0; k < cols.length; k++) { o[cols[k]] = read.full[cols[k]][i]; if (o[cols[k]] !== '') blank = false; }
    if (!blank) out.push(o);
  }
  return out;
}

function sinkProcess_(spec, req, who, now, nowMs, held) {
  var tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');

  // fastAppend (16 Nov 2026, saves took ~25 s on ~31,000 rows): an add reads the last rows in full and, for the rest,
  // only id and time when the repeat window is inside that tail. The job log uses the same read (25 Nov 2026): a
  // Present tap was reading every column of every row. A correction still reads the whole row it points at.
  // A list save passes `held` so the next item in the same lock reuses this read instead of reading the sheet again.
  var tRead = Date.now();
  var fast = !!spec.fastAppend && req.action === 'add' && !spec.checkAgainst;
  var tailWanted = fast && !!spec.dupTimeCol && !lateSlot_(spec, req.fields, nowMs);
  var read, tailOnly, target;
  if (held && held.read && held.read.file === spec.file && held.read.fast === fast && held.read.tailWanted === tailWanted && req.action !== 'correct') {
    read = held.read;
    // 20 Dec 2026 (overseer): a late read holds one room's rows; another room searches the same last rows (nothing written since)
    var lateArea = lateArea_(spec, req, fast, tailWanted, nowMs);
    if (read.lateArea && read.lateArea !== lateArea) { read = (lateArea && lateRead_(spec, lateArea, read.lateTail, read.lateMemo)) || appendRead_(spec, req, nowMs, true); held.read = read; }
    tailOnly = read.tailOnly; target = read.target;
  } else {
    read = appendRead_(spec, req, nowMs);
    tailOnly = read.tailOnly; target = read.target; fast = read.fast;
    if (held) held.read = read;
  }
  timing_(fast ? (tailOnly ? 'read_tail' : 'read_fast') : 'read', Date.now() - tRead);
  // requestIdCol (1 Dec 2026, dispense): when the sheet has that extra last column, each row keeps the request id it was
  // saved with, so a resend at any age is found and answered as saved (the request cache lasts 6 hours). Without the
  // column the table saves exactly as before.
  var cols = spec.columns;
  // 1 Dec 2026 (medicines build): more optional columns may follow request_id (spec.moreColumns), the header stopping after
  // any one. 1.5.54: a table with moreColumns and no requestIdCol (med_course) gets the same rule (optionalCols_).
  var more = optionalCols_(spec);
  for (var mc = more.length; mc >= 1; mc--) {
    if (sameHeader_(target.header, spec.columns.concat(more.slice(0, mc)))) { cols = spec.columns.concat(more.slice(0, mc)); break; }
  }
  var hasReq = !!spec.requestIdCol && cols.indexOf(spec.requestIdCol) >= 0;
  if (!sameHeader_(target.header, cols)) {
    store_headSuspect_(target);   // 1.5.103: a kept header is dropped with the refusal
    throw err_('HEADER_MISMATCH', spec.file + ' does not have the columns the save system expects, so nothing was saved. ' + OwnerName_() + ' needs to check the file header.');
  }
  var tRows = Date.now(), all = target.tail && !tailOnly ? fastRecords_(target) : target.records;   // every row (only the checked columns after a fast read), or the last rows in full
  if (req.action === 'correct') timing_('cor_rows', Date.now() - tRows);   // 19 Dec 2026 (overseer)
  var tLook = Date.now();
  var lookups = store_lookups_(spec, tenant, req.fields);
  var late = ageCap_(spec, tenant, nowMs, req.fields);
  timing_('lookups_rules', Date.now() - tLook);
  var tVal = Date.now();
  // ownerOnlyInput (1 Dec 2026, occupancy moved_in / moved_out): fields only an OWNER may send. Anyone else is refused
  // outright, with its own code, rather than having the field quietly ignored.
  (spec.ownerOnlyInput || []).forEach(function (k) {
    var f = req.fields && typeof req.fields === 'object' ? req.fields[k] : null;
    if (who.role !== 'OWNER' && f != null && String(f).trim() !== '') {
      throw err_('OWNER_ONLY_FIELD', 'Only ' + ownerName_() + ' can send ' + k.replace(/_/g, ' ') + '. Nothing was saved.', { fields: (function (o) { o[k] = 'Only the owner can set this.'; return o; }({})) });
    }
  });
  // ownerOnlyValues (1.5.54, how_recorded 'import'): a value only an OWNER may send, so a staff save cannot mark rows as
  // imported (an imported course's earlier slots are not shown as missed)
  Object.keys(spec.ownerOnlyValues || {}).forEach(function (k) {
    var f = req.fields && typeof req.fields === 'object' ? String(req.fields[k] == null ? '' : req.fields[k]).trim() : '';
    if (who.role !== 'OWNER' && spec.ownerOnlyValues[k].indexOf(f) >= 0) {
      throw err_('OWNER_ONLY_FIELD', 'Only ' + ownerName_() + ' can send ' + k.replace(/_/g, ' ') + ' ' + f + '. Nothing was saved.', { fields: (function (o) { o[k] = 'Only the owner can set this.'; return o; }({})) });
    }
  });
  var v = validateInput_(spec, req.fields, lookups, nowMs, late);
  var errors = v.errors;
  (spec.moreColumns || []).forEach(function (c) {
    if (v.clean[c] && cols.indexOf(c) < 0 && !errors[c]) errors[c] = 'This list has no place for ' + fieldWords_(c) + ' yet, so this cannot be saved. ' + OwnerName_() + ' can add it: owner page, Features on/off, Add new fields.';
  });
  var today = todayLondon_(now);
  if (spec.key === 'check_log' && req.action === 'add') {
    var logTypeId = String((req.fields && req.fields.check_type_id) || '');
    var logKey = lookups.check_type_key && lookups.check_type_key[logTypeId];
    if (typeof logKey === 'string') assertCheckMayLog_({ type_key: logKey }, today);
  }
  timing_('validate_settings', Date.now() - tVal);

  var tPend = Date.now();
  var pendingRead = null, pendState = {};
  // 29 Nov 2026 (owner): an OWNER correction saves at once. Script property OWNER_CORRECT_DIRECT = false sends it to approval again.
  var ownerDirect = req.action === 'correct' && !!spec.ownerCorrectDirect && who.role === 'OWNER' && String(prop_('OWNER_CORRECT_DIRECT') || '').toLowerCase() !== 'false';
  var ownerLeave = ownerCollectedLeave_(spec, req, who);
  var needPending = (req.action === 'correct' && !ownerDirect) || (!ownerLeave && (spec.alwaysPending || modeFor_(spec) !== 'direct'));
  if (needPending) { pendingRead = loadPending_(); pendState = pendingState_(pendingRead.records); }
  timing_('approvals_queue', Date.now() - tPend);
  var waiting = waitingRows_(pendState, spec);
  // the rows already accepted earlier in the same list save count too (1 Dec 2026: a dated stay is checked against them)
  var extra = (held && held.extra) || [];
  if (spec.checkAgainst && req.action === 'add') spec.checkAgainst(v.clean, target.records.concat(waiting, extra), errors, { role: who.role, today: today });

  var correctsId = '', reason = '';
  if (req.action === 'correct') {
    correctsId = String(req.corrects_id || '').trim();
    reason = String(req.reason || '').trim();
    if (!ID_RE_.test(correctsId)) {
      errors.corrects_id = 'Say which saved row this corrects.';
    } else {
      var tF = Date.now(), orig = all.filter(function (r) { return r.id === correctsId && r.tenant_id === tenant; })[0];
      timing_('cor_find', Date.now() - tF); tF = Date.now();   // 19 Dec 2026 (overseer)
      if (!orig) errors.corrects_id = 'That row was not found in ' + spec.file + '.';
      else if (all.some(function (r) { return r.corrects_id === correctsId; }) ||
               waiting.some(function (r) { return r.corrects_id === correctsId; })) {
        errors.corrects_id = 'That row already has a correction saved or waiting. Correct the newer one instead.';
      }
      timing_('cor_already', Date.now() - tF);
    }
    // A reason is optional on every correction (the owner 17 Dec 2026: "save is done without a reason"); one given is checked.
    if (reason !== '' && (reason.length > BLD.LIMITS.MAX_TEXT_CHARS || CONTROL_RE_.test(reason))) {
      errors.reason = 'Keep the reason to one line of at most 500 characters.';
    }
  }

  var tForm = Date.now();
  var form = spec.key === 'check_log' ? formAnswers_(req, v.clean, tenant, today, needPending, errors) : null;
  timing_('form', Date.now() - tForm);

  if (Object.keys(errors).length) {
    throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: errors });
  }

  var tDup = Date.now();
  var reqId = String(req.request_id || '');
  if (req.action === 'add' && hasReq && reqId) {
    var again = all.filter(function (r) { return r && r[spec.requestIdCol] === reqId; })[0];
    if (again) return { status: 'saved', table: spec.key, file: spec.file, id: again.id || '', at: '', who: who.who, repeat: true };
  }
  if (req.action === 'add' && read.lateArea && read.lateArea !== v.clean.area_id) {   // 20 Dec 2026 (overseer): never the wrong room's rows
    timing_('late_fallback', 1);
    read = appendRead_(spec, req, nowMs, true); target = read.target; tailOnly = read.tailOnly; if (held) held.read = read;
    all = target.tail && !tailOnly ? fastRecords_(target) : target.records;
  }
  if (req.action === 'add') {
    var dup = findDuplicate_(spec, v.clean, all.concat(waiting, extra), nowMs, today) || (late ? sameSlot_(late, v.clean, all.concat(waiting, extra), nowMs) : null);
    // a repeat of a setting already in force (dupRepeat): answered as saved, nothing written (4 Dec 2026)
    if (dup && spec.dupRepeat) return { status: 'saved', table: spec.key, file: spec.file, id: dup.id || '', at: '', who: who.who, repeat: true };
    if (dup) {
      throw err_('DUPLICATE', 'This looks like the same entry as one already saved' + (dup.id ? ' (' + dup.id + ')' : '') +
        '. If that one is wrong, tell the owner.', { duplicate_of: dup.id || '' });
    }
  }

  var ids = {};
  fillIds_(read, ids);   // a new id is still checked against every row, including rows above the tail
  extra.forEach(function (r) { if (r && r.id) ids[r.id] = true; });
  var rowId = newId_(spec.idPrefix, read.idsPartial === true);
  while (ids[rowId]) rowId = newId_(spec.idPrefix, read.idsPartial === true);
  timing_('dup_ids', Date.now() - tDup);

  var row = buildRow_(spec, v.clean, {
    rowId: rowId, tenantId: tenant, nowIso: londonIso_(now), today: today, who: who.who, whoId: who.id || '', role: who.role, correctsId: correctsId
  });
  if (spec.judgeRow) { var tJudge = Date.now(); spec.judgeRow(row, { tenant: tenant }); timing_('judge', Date.now() - tJudge); }

  if (!needPending) {
    // a form's answers go in first: if the check_log row then fails, the answers point at no record and are never
    // shown; a record is never saved with half its answers
    if (form && form.answers.length) {
      var vSpec = TABLES.check_value, vIds = {};
      form.read.records.forEach(function (r) { vIds[r.id] = true; });
      var vRows = form.answers.map(function (a) {
        var vid = newId_(vSpec.idPrefix, now);
        while (vIds[vid]) vid = newId_(vSpec.idPrefix, now);
        vIds[vid] = true;
        return rowValues_(vSpec.columns, { id: vid, tenant_id: tenant, check_log_id: rowId, check_field_id: a.field.id, field_key: a.field.field_key, value: a.value });
      });
      try { store_appendMany_(vSpec.file, vSpec.columns, vRows, form.read); }
      catch (e) { logWriteFailure_(e, vSpec, rowId, who.who, now); throw e; }
    }
    if (hasReq) row[spec.requestIdCol] = reqId;
    var written = rowValues_(cols, row);
    // A list of plain adds is written once, after every item in the list has been checked. The rows accepted
    // earlier in this list are already in `extra`, so a second tap of the same dog is still a repeat.
    if (held && held.defer && !(form && form.answers.length) && !spec.qrKind && cols === spec.columns) {
      held.extra.push(row);
      var staged = { status: 'saved', table: spec.key, file: spec.file, id: rowId, at: row.taken_at || row.confirmed_at || row.moved_in || '', who: who.who };
      held.defer.push({ spec: spec, written: written, target: target, result: staged, rid: String(req.request_id || '') });
      return staged;
    }
    var tWrite = Date.now();
    try {
      store_append_(spec.file, cols, written, target);
    } catch (e) { logWriteFailure_(e, spec, rowId, who.who, now); throw e; }
    timing_('write', Date.now() - tWrite);
    var original = '';
    if (ownerDirect && spec.deleteOnCorrect) {
      var tD = Date.now();
      original = deleteCorrected_(spec, { corrects_id: correctsId }, row, tenant,
        { pending_id: '', target_file: spec.file, kind: 'correction', row_id: rowId, corrects_id: correctsId, note: reason }, who.who, now);
      timing_('cor_delete', Date.now() - tD);   // 19 Dec 2026 (overseer)
    }
    // 15 Nov 2026 (print job, Addendum 2): a new item's QR code in the same save, when the owner's qr.on_add rule says yes.
    // Only a first row: a correction row (corrects_id) is the same item and keeps its code.
    var qr = spec.qrKind && req.action === 'add' && !row.corrects_id ? qrOnAdd_(spec.qrKind, rowId, spec.qrSub ? String(row[spec.qrSub] || '') : '', who, now) : null;
    var out = { status: 'saved', table: spec.key, file: spec.file, id: rowId, at: row.taken_at || row.confirmed_at || row.moved_in || '', who: who.who };  // who: the tick on the item says who did it (the owner: every save shows a tick)
    if (form) out.answers = form.answers.length;
    if (qr) out.qr = qr.qr;
    if (ownerDirect) { out.corrects_id = correctsId; if (original) out.original = original; }
    var tL = Date.now();
    if (ownerDirect && correctsId) out.links_copied = linkCopyOnCorrect_(spec.key, correctsId, rowId, who, now);   // 1.5.98
    if (ownerDirect && correctsId) timing_('cor_links', Date.now() - tL);   // 19 Dec 2026 (overseer)
    if (out.links_copied < 0) out.photo_note = LINK_COPY_NOTE_;   // never silent (19 Dec 2026)
    return out;
  }

  var pid = newId_('pnd', now), tQ = Date.now();
  appendPendingEvent_({
    event_id: newId_('evt', now), pending_id: pid, event: 'queued', at: londonIso_(now),
    by: who.who, role: who.role, target_file: spec.file,
    kind: req.action === 'correct' ? 'correction' : 'new',
    row_id: rowId, corrects_id: correctsId, note: reason, payload_json: JSON.stringify(row), result: ''
  });
  if (correctsId) timing_('cor_queue', Date.now() - tQ);   // 19 Dec 2026 (overseer): a queued correction
  return { status: 'queued', table: spec.key, file: spec.file, id: rowId, pending_id: pid, who: who.who };
}

/**
 * A check's form answers (SOP jobs, 12 Nov 2026), sent as req.values {field_key: value} with a check_log add.
 * Checked against the check's questions in force today (BLD-check_field: the latest row per field_key with
 * effective_from on or before today, and active). Any problem goes into errors, so the whole save is refused.
 * Returns null when there is nothing to save, else {read, answers: [{field, value}]} (blank answers are not saved).
 * While check_value is switched off, answers are refused and no question is required.
 */
function formAnswers_(req, clean, tenant, today, needPending, errors) {
  var given = req.values !== undefined && req.values !== null;
  if (given && (typeof req.values !== 'object' || Array.isArray(req.values))) { errors.values = 'The answers were not understood.'; return null; }
  if (!tableOn_(TABLES.check_value)) {
    if (given && Object.keys(req.values).length) throw err_('TABLE_OFF', 'Saving form answers is switched off.');
    return null;
  }
  if (errors.check_type_id) return null;
  var type = store_readSetting_(TABLES.check_type.file, true).records.filter(function (r) { return r.id === clean.check_type_id && r.tenant_id === tenant; })[0];
  var fRead = store_readSetting_(TABLES.check_field.file, false);
  // the questions in force on the record's own day (an Earlier entry is judged by the form and limits of its day, 14 Nov 2026)
  var happened = String(clean.happened_at || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(happened) && happened < today) today = happened;
  var now = {};
  if (type && fRead) fRead.records.forEach(function (r) {
    if (r.tenant_id !== tenant || r.type_key !== type.type_key || !r.effective_from || r.effective_from > today) return;
    if (!now[r.field_key] || r.effective_from > now[r.field_key].effective_from) now[r.field_key] = r;
  });
  var fields = Object.keys(now).map(function (k) { return now[k]; }).filter(function (r) { return r.active !== 'false'; });
  var vals = given ? req.values : {};
  if (!fields.length && !Object.keys(vals).length) return null;
  if (Object.keys(vals).length > 60) { errors.values = 'Too many answers.'; return null; }
  var known = {}, answers = [], ferr = {};
  fields.forEach(function (f) { known[f.field_key] = f; });
  Object.keys(vals).forEach(function (k) { if (!known[k]) ferr['values.' + k] = 'This question is not on the form.'; });
  fields.forEach(function (f) {
    var raw = vals[f.field_key], v = raw === undefined || raw === null ? '' : String(raw).trim(), bad = '';
    if (v === '') { if (f.required === 'true') ferr['values.' + f.field_key] = 'This is needed.'; return; }
    if (f.kind === 'number') { if (!/^-?\d{1,7}(\.\d{1,3})?$/.test(v)) bad = 'Type a number, e.g. 12.5.'; }
    else if (f.kind === 'date') { if (!isRealDate_(v)) bad = 'Use a real date as YYYY-MM-DD.'; }
    else if (f.kind === 'yesno') { if (v !== 'yes' && v !== 'no') bad = 'Choose yes or no.'; }
    else if (f.kind === 'choice') { if (String(f.choices || '').split('|').indexOf(v) < 0) bad = 'Not one of: ' + String(f.choices || '').split('|').join(', ') + '.'; }
    else if (v.length > BLD.LIMITS.MAX_TEXT_CHARS) bad = 'Too long (keep it under ' + BLD.LIMITS.MAX_TEXT_CHARS + ' characters).';
    else if (CONTROL_RE_.test(v)) bad = 'Please use plain text on one line.';
    else if (/^[=+\-@\t]/.test(v)) bad = 'Please do not start with = + - or @ (spreadsheets would treat it as a formula).';
    if (bad) ferr['values.' + f.field_key] = bad; else answers.push({ field: f, value: v });
  });
  if (!answers.length && !Object.keys(ferr).length) return null;
  // the approval queue holds one row, so a form is only saved straight in, with a new record
  if (req.action !== 'add' || needPending) { errors.values = 'Form answers can only be saved straight in, with a new record.'; return null; }
  for (var k in ferr) if (Object.prototype.hasOwnProperty.call(ferr, k)) errors[k] = ferr[k];
  if (!answers.length) return null;
  var read = store_read_(TABLES.check_value.file, true);
  if (!sameHeader_(read.header, TABLES.check_value.columns)) {
    throw err_('HEADER_MISMATCH', TABLES.check_value.file + ' does not have the columns the save system expects, so nothing was saved. ' + OwnerName_() + ' needs to check the file header.');
  }
  return { read: read, answers: answers };
}

/** Queued items, newest last, for the approval page. */
function sinkPendingList_() {
  var p = loadPending_(), st = pendingState_(p.records), out = [];
  Object.keys(st).forEach(function (id) {
    var s = st[id];
    if (!s.waiting) return;
    var row = {};
    try { row = JSON.parse(s.queued.payload_json); } catch (e) { row = {}; }
    out.push({
      pending_id: id, kind: s.queued.kind, target_file: s.queued.target_file, by: s.queued.by,
      at: s.queued.at, row_id: s.queued.row_id, corrects_id: s.queued.corrects_id,
      reason: s.queued.note, row: row, state: s.last.event, last_note: s.last.note
    });
  });
  return out;
}


/** Apply waiting occupancy moves (not corrections, not occupancy_out) so queued room changes land without an approval step.
 *  Safe to call often: already-applied items are skipped; a row already in the table is marked applied. */
// waiting: how many room moves the pass found waiting (0 lets doPost skip the pass for MOVES_NONE_S_), or null when it
// could not look (saving off, the table off, the queue unreadable), so no skip mark is left. A move dated later (moved_in
// in the future) is applied by the same pass, as before: there is no due time, so it never waits behind the mark.
// 19 Dec 2026 (owner): allowed: a hand-typed approvals-queue row may be applied up to 6 h late; app-queued moves are seen on the next save.
// 1.5.103 R1 (18 Dec 2026; allowed by the owner 19 Dec 2026): the mark lasts 6 hours (was 900 s) and its value is the approvals
// queue's write mark ('lkgen:' + BLD.PENDING_FILE) as it was before the pass read the queue. A save skips the pass only
// while the two match (Web.gs), so any write by this script to the queue (every write sets that mark, Store.gs WRITE
// MARKS) makes the next save look. A row added to the queue BY HAND changes no mark: it is picked up within 6 hours
// (was 15 minutes) of the last look, or on the next save after any script write to the queue.
var MOVES_NONE_KEY_ = 'moves:none', MOVES_NONE_S_ = 21600;
function movesGenKey_() { return 'lkgen:' + BLD.PENDING_FILE; }
// 1.5.103 (review 19 Dec 2026): a write mark is set before a write and again ('w' first) once it is done, before the lock
// is released. A look that read a before-write mark may have read the queue before the row landed, so it leaves no mark.
function movesMarkDone_(gen) { return gen === '0' || String(gen).charAt(0) === 'w'; }
function applyWaitingOccupancyMoves_() {
  if (!saveEnabled_()) return { applied: 0, waiting: null };
  var spec = TABLES.occupancy;
  if (!spec || !tableOn_(spec)) return { applied: 0, waiting: null };
  var p;
  try { p = loadPending_(); } catch (e) { return { applied: 0, waiting: null }; }
  if (!p || !p.records) return { applied: 0, waiting: null };
  var ids = waitingMoveIds_(p, spec), n = 0;
  ids.forEach(function (id) {
    try { sinkDecide_(id, 'approve', '', 'script:apply-direct-occupancy'); n++; }
    catch (e) { Logger.log('applyWaitingOccupancyMoves_ skipped ' + id + ': ' + (e.userMessage || e.message || e)); }
  });
  return { applied: n, waiting: ids.length };
}
/** The pending ids of the room moves waiting in the queue `p` that the pass applies (none is applied here). */
function waitingMoveIds_(p, spec) {
  var st = pendingState_(p.records), ids = [], k;
  for (k in st) if (Object.prototype.hasOwnProperty.call(st, k)) {
    var s = st[k];
    if (!s.waiting || !s.queued) continue;
    if (s.queued.kind === 'correction' || s.queued.corrects_id) continue;
    if (s.queued.target_file !== spec.file) continue;
    // 15 Nov 2026 (J2 R2): occupancy_out shares the file. A move out (sold, deceased, off site) has no room and an
    // off_site_kind; it always waits for the owner's approval and is never applied here.
    var row = null;
    try { row = JSON.parse(s.queued.payload_json || '{}'); } catch (e) { row = null; }
    if (!row || String(row.off_site_kind || '') || !String(row.area_id || '')) continue;
    ids.push(k);
  }
  return ids;
}
/* 1.5.103 R2 (18 Dec 2026; allowed by the owner 19 Dec 2026): the warm-up (Admin.gs 9) and the hourly file check (Admin.gs 10) look at
 * the queue WITHOUT applying anything (no lock, no write) and leave the 6-hour nothing-waits mark, holding the queue's
 * write mark as it was before the look, when no room move waits; so the first save of the morning skips the pass. When
 * the mark is there and current it is left alone and the queue is not read (it is never renewed without a read, so a row
 * added by hand still waits at most 6 hours). A waiting move is left for the next save's pass, which applies it.
 * Returns { waiting, read } (numbers only), or null when it could not look (saving off, the table off, no queue). */
function movesLook_() {
  var c = CacheService.getScriptCache(), gk = movesGenKey_();
  var got = c.getAll([MOVES_NONE_KEY_, gk]) || {}, gen = got[gk] || '0';
  if (got[MOVES_NONE_KEY_] != null && got[MOVES_NONE_KEY_] === gen) return { waiting: 0, read: 0 };
  if (!saveEnabled_()) return null;
  var spec = TABLES.occupancy;
  if (!spec || !tableOn_(spec)) return null;
  var p;
  try { p = loadPending_(); } catch (e) { return null; }
  if (!p || !p.records) return null;
  var ids = waitingMoveIds_(p, spec);
  if (!ids.length && movesMarkDone_(gen)) c.put(MOVES_NONE_KEY_, gen, MOVES_NONE_S_);
  return { waiting: ids.length, read: 1 };
}

/** Approve or reject one queued item. Approval writes the row to the real table. */
function sinkDecide_(pendingId, decision, note, adminEmail) {
  return withLock_(function () {
    var now = new Date();
    var p = loadPending_(), st = pendingState_(p.records)[pendingId];
    if (!st || !st.queued) throw err_('NOT_FOUND', 'That queued item was not found.');
    if (!st.waiting) throw err_('ALREADY_DECIDED', 'That item has already been decided (' + st.last.event + ').');
    var q = st.queued;
    note = String(note || '').trim().slice(0, BLD.LIMITS.MAX_TEXT_CHARS);

    if (decision === 'reject') {
      appendPendingEvent_({
        event_id: newId_('evt', now), pending_id: pendingId, event: 'rejected', at: londonIso_(now),
        by: adminEmail, role: 'OWNER', target_file: q.target_file, kind: q.kind, row_id: q.row_id,
        corrects_id: q.corrects_id, note: note, result: 'not written'
      });
      return { status: 'rejected', pending_id: pendingId };
    }
    if (decision !== 'approve') throw err_('BAD_REQUEST', 'Choose approve or reject.');

    var spec = specFor_(q.target_file);
    if (!spec) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
    // 15 Nov 2026 (J2 R5): an approval writes, so the same switches apply as to a save
    if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off, so nothing was written.');
    var fileOn = Object.keys(TABLES).some(function (key) { return TABLES[key].file === q.target_file && tableOn_(TABLES[key]); });
    if (!fileOn) throw err_('TABLE_OFF', 'Saving to ' + q.target_file + ' is switched off, so nothing was written.');
    var tenant = prop_(BLD.PROP.TENANT_ID);
    var row;
    try { row = JSON.parse(q.payload_json); } catch (e) { throw err_('BAD_PAYLOAD', 'The queued item could not be read.'); }
    if (row.tenant_id !== tenant || row.id !== q.row_id) throw err_('BAD_PAYLOAD', 'The queued item does not match this kennel.');

    // 3 Dec 2026: a big table (fastAppend) is read fast here too: the last rows, and id for every row
    var target = spec.fastAppend ? store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, ['id']) : store_read_(spec.file, true);
    var every = target.tail ? fastRecords_(target) : target.records;
    if (!sameHeader_(target.header, spec.columns)) {
      throw err_('HEADER_MISMATCH', spec.file + ' does not have the columns the save system expects, so nothing was written.');
    }
    var lookups = store_lookups_(spec, tenant), name;
    for (name in spec.input) {
      var def = spec.input[name];
      if (def.type === 'ref' && row[name]) {
        if (!lookups[def.lookup] || !lookups[def.lookup][row[name]]) {
          throw err_('INVALID', 'The ' + name + ' (' + row[name] + ') is no longer in the ' + def.lookup + ' list, so this cannot be approved. Reject it.');
        }
      }
    }
    if (q.kind === 'correction' && !every.some(function (r) { return r.id === q.corrects_id; })) {
      throw err_('INVALID', 'The row this corrects (' + q.corrects_id + ') is no longer in ' + spec.file + '.');
    }

    var base = { pending_id: pendingId, target_file: q.target_file, kind: q.kind, row_id: q.row_id, corrects_id: q.corrects_id };
    var alreadyThere = every.some(function (r) { return r.id === row.id; });
    if (!alreadyThere) {
      appendPendingEvent_(merge_(base, { event_id: newId_('evt', now), event: 'approved', at: londonIso_(now), by: adminEmail, role: 'OWNER', note: note }));
      try {
        store_append_(spec.file, spec.columns, rowValues_(spec.columns, row), target);
      } catch (e) {
        appendPendingEvent_(merge_(base, { event_id: newId_('evt', now), event: 'apply_failed', at: londonIso_(now), by: adminEmail, role: 'OWNER', note: e.userMessage || String(e),
          result: e.code === 'VERIFY_FAILED' ? (e.restored ? 'old text restored' : 'RESTORE NOT CONFIRMED') : 'not written' }));
        throw e;
      }
    }
    appendPendingEvent_(merge_(base, { event_id: newId_('evt', now), event: 'applied', at: londonIso_(now), by: adminEmail, role: 'OWNER', note: note, result: alreadyThere ? 'already present' : 'written' }));
    var out = { status: 'applied', pending_id: pendingId, id: row.id, file: spec.file };
    if (q.kind === 'correction' && spec.deleteOnCorrect) out.original = deleteCorrected_(spec, q, row, tenant, base, adminEmail, now);
    if (q.kind === 'correction' && q.corrects_id) out.links_copied = linkCopyOnCorrect_(spec.key, q.corrects_id, row.id, { who: adminEmail, id: adminEmail }, now);   // 1.5.98
    if (out.links_copied < 0) out.photo_note = LINK_COPY_NOTE_;
    return out;
  });
}

/**
 * Owner 27 Nov 2026: a temperature correction replaces the reading it corrects, so once the correction is APPROVED and
 * WRITTEN, the original row is deleted. Safeguards: the table is read again and the correction row must be in it (so a
 * failed append never deletes anything); only the one row whose id is corrects_id AND whose tenant is this kennel goes;
 * a copy of that row is put in the approvals log first (event original_copy, payload_json); store_deleteRow_ keeps every
 * other row byte-identical and restores on a bad read-back. A failed delete is logged and the correction stays saved:
 * the pages already show the correction in its place. Returns 'deleted' | 'not found' | 'failed'.
 */
function deleteCorrected_(spec, q, row, tenant, base, by, now) {
  var ev = function (event, extra) {
    try { appendPendingEvent_(merge_(base, merge_({ event_id: newId_('evt', now), event: event, at: londonIso_(now), by: by, role: 'OWNER' }, extra || {}))); } catch (e) { /* the log is best effort here */ }
  };
  if (spec.fastAppend) {
    var tDel = Date.now(), got;
    try {
      got = store_deleteRowById_(spec.file, spec.columns, q.corrects_id, tenant, row.id, function (orig) {
        ev('original_copy', { payload_json: JSON.stringify(orig), note: 'Copy of the corrected reading, kept before it is deleted.', result: 'copied' });
      });
    } catch (e) { ev('original_delete_failed', { note: e.userMessage || String(e), result: e.restored === false ? 'RESTORE NOT CONFIRMED' : 'not deleted' }); timing_('delete_original', Date.now() - tDel); return 'failed'; }
    timing_('delete_original', Date.now() - tDel);
    if (got === 'no correction') { ev('original_delete_failed', { note: 'The correction is not in ' + spec.file + ', so the original was kept.', result: 'not deleted' }); return 'failed'; }
    if (got === 'not found') { ev('original_not_found', { note: 'No row ' + q.corrects_id + ' for this kennel in ' + spec.file + '.', result: 'nothing deleted' }); return 'not found'; }
    ev('original_deleted', { result: 'deleted' });
    return 'deleted';
  }
  var read;
  try { read = store_read_(spec.file, true); } catch (e) { ev('original_delete_failed', { note: e.userMessage || String(e), result: 'not deleted' }); return 'failed'; }
  if (!read.records.some(function (r) { return r.id === row.id && r.tenant_id === tenant; })) {
    ev('original_delete_failed', { note: 'The correction is not in ' + spec.file + ', so the original was kept.', result: 'not deleted' });
    return 'failed';
  }
  var idx = -1;
  read.records.forEach(function (r, i) { if (idx < 0 && r.id === q.corrects_id && r.tenant_id === tenant) idx = i; });
  if (idx < 0) { ev('original_not_found', { note: 'No row ' + q.corrects_id + ' for this kennel in ' + spec.file + '.', result: 'nothing deleted' }); return 'not found'; }
  ev('original_copy', { payload_json: JSON.stringify(read.records[idx]), note: 'Copy of the corrected reading, kept before it is deleted.', result: 'copied' });
  try { store_deleteRow_(spec.file, spec.columns, idx, read); }
  catch (e) { ev('original_delete_failed', { note: e.userMessage || String(e), result: e.restored === false ? 'RESTORE NOT CONFIRMED' : 'not deleted' }); return 'failed'; }
  ev('original_deleted', { result: 'deleted' });
  return 'deleted';
}

function merge_(a, b) {
  var o = {}, k;
  for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k];
  for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k];
  return o;
}

/* ------------------------------------------------------------------------------------------------
 * OWNER EDIT. the owner only, from the owner-only approval page (her own signed-in Google account).
 * It overwrites a wrong entry IN PLACE. No copy of the old value and no log of the change is kept by
 * this script (Drive's own file history is the only trace, and the optional daily backup if it is on).
 * Staff can NEVER edit or delete: a staff code has no way to reach this, sinkHandle_ only knows add and
 * correct. Everything else about the write is as careful as an append: the lock, an exact header,
 * the whole-file hash check before writing, a read-back by hash, exact restore on failure.
 * ---------------------------------------------------------------------------------------------- */

function ownerEditEnabled_() { return prop_(BLD.PROP.OWNER_EDIT_ENABLED) === 'true'; }

function ownerEditDefs_(spec) {
  var d = {}, k;
  for (k in spec.input) if (Object.prototype.hasOwnProperty.call(spec.input, k)) d[k] = spec.input[k];
  if (spec.ownerEdit) for (k in spec.ownerEdit) if (Object.prototype.hasOwnProperty.call(spec.ownerEdit, k)) d[k] = spec.ownerEdit[k];
  return d;
}

function ownerEditSpec_(tableKey) {
  if (!ownerEditEnabled_()) throw err_('EDIT_OFF', 'Editing an entry in place is switched off.');
  var spec = specFor_(String(tableKey || ''));
  // only the lists the owner edit is built for: never the approvals queue, the daily check log or anything else
  if (!spec || spec.file === BLD.PENDING_FILE || appendOnly_(spec.file) || spec.ownerEditable !== true) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  return spec;
}

/** The newest entries of one table, for the owner to pick from. */
function sinkOwnerEditList_(tableKey) {
  var spec = ownerEditSpec_(tableKey), tenant = prop_(BLD.PROP.TENANT_ID);
  var t = store_read_(spec.file, true);
  if (!sameHeader_(t.header, spec.columns)) throw err_('HEADER_MISMATCH', spec.file + ' does not have the columns the save system expects.');
  var defs = ownerEditDefs_(spec);
  var rows = t.records.filter(function (r) { return r.tenant_id === tenant; }).slice(-60).reverse();
  return { table: spec.key, file: spec.file, editable: Object.keys(defs), rows: rows };
}

/**
 * Replace the editable fields of ONE row. `fields` holds the values wanted; a field equal to what is already
 * there is left alone (and not re-checked), so an old row can be fixed without tripping "more than 7 days ago".
 */
function sinkOwnerEdit_(tableKey, rowId, fields, adminEmail) {
  var spec = ownerEditSpec_(tableKey);
  return withLock_(function () {
    var now = new Date(), nowMs = now.getTime(), tenant = prop_(BLD.PROP.TENANT_ID);
    if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
    if (!ID_RE_.test(String(rowId || ''))) throw err_('INVALID', 'Say which entry to edit.');
    var t = store_read_(spec.file, true);
    if (!sameHeader_(t.header, spec.columns)) {
      throw err_('HEADER_MISMATCH', spec.file + ' does not have the columns the save system expects, so nothing was changed.');
    }
    var idx = -1;
    for (var i = 0; i < t.records.length; i++) if (t.records[i].id === rowId && t.records[i].tenant_id === tenant) { idx = i; break; }
    if (idx < 0) throw err_('NOT_FOUND', 'That entry was not found in ' + spec.file + '.');
    var cur = t.records[idx], defs = ownerEditDefs_(spec), errors = {}, changedDefs = {}, changedVals = {}, name;
    fields = fields || {};
    for (name in fields) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) continue;
      if (!Object.prototype.hasOwnProperty.call(defs, name)) { errors[name] = 'This is not a field the owner edit can change.'; continue; }
      var want = fields[name] === null || fields[name] === undefined ? '' : String(fields[name]).trim();
      if (want === String(cur[name] || '')) continue;
      changedDefs[name] = defs[name]; changedVals[name] = want;
    }
    var editLookups = store_lookups_({ lookups: spec.lookups }, tenant);
    var v = validateInput_({ input: changedDefs, checkRow: null }, changedVals, editLookups, nowMs, ageCap_(spec, tenant, nowMs, Object.prototype.hasOwnProperty.call(changedVals, (spec.ageCap || {}).field) ? changedVals : cur));
    for (name in v.errors) if (Object.prototype.hasOwnProperty.call(v.errors, name)) errors[name] = v.errors[name];
    var next = {}, c;
    for (c in cur) if (Object.prototype.hasOwnProperty.call(cur, c)) next[c] = cur[c];
    var changed = [];
    for (name in v.clean) {
      if (!Object.prototype.hasOwnProperty.call(v.clean, name) || !changedDefs[name]) continue;
      if (v.clean[name] === String(cur[name] || '')) continue;       // "22" typed over "22.00" is not a change
      next[name] = v.clean[name]; changed.push(name);
    }
    if (spec.checkRow) spec.checkRow(next, errors, editLookups);
    if (Object.keys(errors).length) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: errors });
    if (!changed.length) throw err_('NOTHING_CHANGED', 'Nothing was different from what is already there, so nothing was changed.');
    try {
      store_replaceRow_(spec.file, spec.columns, idx, rowValues_(spec.columns, next), t);
    } catch (e) { logWriteFailure_(e, spec, rowId, adminEmail, now); throw e; }
    return { status: 'edited', table: spec.key, file: spec.file, id: rowId, changed: changed };
  });
}
