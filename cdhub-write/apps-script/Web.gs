/**
 * Web entry points. Two deployments of this one project (see docs/SETUP.md):
 *   A) "Save" deployment  - runs as the owner, open to anyone WITH THE URL; every save still needs a staff code.
 *   B) "Approve" deployment - runs as the person using it, only the owner; shows the approvals queue.
 */

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function errorBody_(ex) {
  if (ex && ex.code) {
    var b = { ok: false, code: ex.code, message: ex.userMessage || ex.message };
    if (ex.fields) b.fields = ex.fields;
    if (ex.duplicate_of) b.duplicate_of = ex.duplicate_of;
    if (ex.conflicts_with) { b.conflicts_with = ex.conflicts_with; b.kind = ex.kind; }   // 1.5.90 LINK_CONFLICT: the open row to end first
    return b;
  }
  Logger.log('Unexpected error: ' + (ex && ex.stack ? ex.stack : ex));
  return {
    ok: false, code: 'UNEXPECTED',
    message: 'Something went wrong. It may or may not have saved, so check the list before trying again, and tell ' + ownerName_() + '.'
  };
}

/** POST = a save request or a read request (JSON body, sent as text/plain so the browser needs no pre-flight). */
function doPost(e) {
  SAVE_TIMING_ = {}; STORE_FILTER_SEEN_ = {}; AUTH_VIA_CODE_ = false; TIMING_T0_ = Date.now(); TIMING_KEY_ = null;   // each request checks each table it opens for a filter once (Store.gs)
  try {
    var body = (e && e.postData && e.postData.contents) || '';
    if (body.length > BLD.LIMITS.MAX_PHOTO_CHARS) throw err_('BAD_REQUEST', 'That request was too large.');
    // Only a dog photo or a stored file may be larger than a normal save. The bytes are base64, so the quoted action cannot appear inside them.
    var big = body.length > BLD.LIMITS.MAX_BODY_CHARS;
    if (big && body.indexOf('"dog_photo"') < 0 && body.indexOf('"file_add"') < 0 && body.indexOf('"file_add_link"') < 0) throw err_('BAD_REQUEST', 'That request was too large.');
    var req;
    try { req = JSON.parse(body); } catch (x) { throw err_('BAD_REQUEST', 'That request was not understood.'); }
    FIND_RIDS_ = req && typeof req === 'object' ? [String(req.request_id || '')].concat(Array.isArray(req.items) ? req.items.map(function (it) { return String((it && it.request_id) || ''); }) : []).filter(Boolean) : [];   // Store.gs TRUSTED FOR 10 MINUTES
    if (big && (!req || (req.action !== 'dog_photo' && req.action !== 'file_add' && req.action !== 'file_add_link'))) throw err_('BAD_REQUEST', 'That request was too large.');
    // 27 Nov 2026 (saves such as a gallery link_end took 19-60 s and left no timing): every action answered below,
    // before sinkHandle_, is timed too, under table 'action:<name>' (numbers and the action name only).
    var tEarly = 0;
    if (req && typeof req === 'object' && 'string' === typeof req.action && SINK_ACTIONS_.indexOf(req.action) < 0) {
      tEarly = TIMING_T0_ = Date.now(); SAVE_TIMING_.table = 'action:' + String(req.action).slice(0, 40);
    }
    try {
    if (req && typeof req === 'object' && req.action === 'dog_photo') return jsonOut_({ ok: true, result: sinkDogPhoto_(req) });
    if (req && typeof req === 'object' && req.action === 'read') return jsonOut_({ ok: true, result: sinkRead_(req) });
    if (req && typeof req === 'object' && req.action === 'inspect_photo') return jsonOut_({ ok: true, result: sinkInspectPhoto_(req) });   // an approved kept photo, inspector links only
    if (req && typeof req === 'object' && req.action === 'code_check') return jsonOut_({ ok: true, result: sinkCodeCheck_(req) });
    // owner-only admin actions from the hub (requireHubOwner_: Google sign-in only, never a staff code)
    if (req && typeof req === 'object' && req.action === 'pending_list') return jsonOut_({ ok: true, result: sinkHubPendingList_(req) });
    if (req && typeof req === 'object' && req.action === 'pending_decide') return jsonOut_({ ok: true, result: sinkHubDecide_(req) });   // codes vault: ok or no only
    if (req && typeof req === 'object' && req.action === 'grant_open') return jsonOut_({ ok: true, result: sinkVisitOpen_(req) });
    if (req && typeof req === 'object' && req.action === 'grant_review') return jsonOut_({ ok: true, result: sinkVisitReview_(req) });
    if (req && typeof req === 'object' && req.action === 'grant_record') return jsonOut_({ ok: true, result: sinkVisitRecord_(req) });
    // dog card saves (12 Nov 2026, draft; each OFF until TABLE_ON_weighing / TABLE_ON_vaccination is true)
    if (req && typeof req === 'object' && req.action === 'weighing') return jsonOut_({ ok: true, result: sinkWeighing_(req) });
    if (req && typeof req === 'object' && req.action === 'vaccination') return jsonOut_({ ok: true, result: sinkVaccination_(req) });
    if (req && typeof req === 'object' && req.action === 'vaccination_void') return jsonOut_({ ok: true, result: sinkVaccinationVoid_(req) });
    if (req && typeof req === 'object' && req.action === 'vaccination_delete') return jsonOut_({ ok: true, result: sinkVaccinationDelete_(req) });
    if (req && typeof req === 'object' && req.action === 'dog_details') return jsonOut_({ ok: true, result: sinkDogDetails_(req) });
    if (req && typeof req === 'object' && req.action === 'subject_create') return jsonOut_({ ok: true, result: sinkSubjectCreate_(req) });
    if (req && typeof req === 'object' && req.action === 'subject_link') return jsonOut_({ ok: true, result: sinkSubjectLink_(req) });
    if (req && typeof req === 'object' && req.action === 'subject_link_end') return jsonOut_({ ok: true, result: sinkSubjectLinkEnd_(req) });
    if (req && typeof req === 'object' && req.action === 'subject_video') return jsonOut_({ ok: true, result: sinkSubjectVideo_(req) });
    // visits (V9, Visit.gs; OWNER code, OFF until TABLE_ON_visit is true)
    if (req && typeof req === 'object' && req.action === 'grant_type_save') return jsonOut_({ ok: true, result: sinkVisitTypeSave_(req) });
    if (req && typeof req === 'object' && req.action === 'card_add') return jsonOut_({ ok: true, result: sinkCardAdd_(req) });
    if (req && typeof req === 'object' && req.action === 'grant_give') return jsonOut_({ ok: true, result: sinkVisitGive_(req) });
    if (req && typeof req === 'object' && req.action === 'grant_end') return jsonOut_({ ok: true, result: sinkVisitEnd_(req) });
    if (req && typeof req === 'object' && req.action === 'grant_extend') return jsonOut_({ ok: true, result: sinkVisitExtend_(req) });
    if (req && typeof req === 'object' && req.action === 'delegation_give') return jsonOut_({ ok: true, result: sinkDelegationGive_(req) });
    if (req && typeof req === 'object' && req.action === 'delegation_end') return jsonOut_({ ok: true, result: sinkDelegationEnd_(req) });
    if (req && typeof req === 'object' && req.action === 'file_add') return jsonOut_({ ok: true, result: sinkFileAdd_(req) });   // one file store (14 Nov 2026), OFF until TABLE_ON_files
    // record-to-record links (14 Nov 2026, the owner decision C; OFF until TABLE_ON_links is true)
    if (req && typeof req === 'object' && req.action === 'file_add_link') return jsonOut_({ ok: true, result: sinkFileAddLink_(req) });   // 1.5.93: a photo kept and linked in one call (Files.gs)
    if (req && typeof req === 'object' && req.action === 'link_add') return jsonOut_({ ok: true, result: sinkLinkAdd_(req) });
    if (req && typeof req === 'object' && req.action === 'link_end') return jsonOut_({ ok: true, result: sinkLinkEnd_(req) });
    // edit / archive / delete a saved row with a code, logged (Q1/Q2, 15 Nov 2026; Edit.gs). OFF until RECORD_EDIT_ON is true
    if (req && typeof req === 'object' && req.action === 'record_edit') return jsonOut_({ ok: true, result: sinkRecordEdit_(req) });
    if (req && typeof req === 'object' && req.action === 'record_archive') return jsonOut_({ ok: true, result: sinkRecordArchive_(req) });
    if (req && typeof req === 'object' && req.action === 'record_delete') return jsonOut_({ ok: true, result: sinkRecordDelete_(req) });
    // saved dated scores (15 Nov 2026, BB; OFF until TABLE_ON_score_assessment is true)
    if (req && typeof req === 'object' && req.action === 'score_save') return jsonOut_({ ok: true, result: sinkScoreSave_(req) });
    } finally { if (tEarly) lastTiming_(tEarly); }
    // 17 Nov 2026: the waiting-room-moves pass reads the whole approvals queue.
    // 6 Dec 2026 (TEST 1.5.33: room_moves 0.77 s on every save after a minute's quiet, though room moves go straight in
    // since 12 Nov and the queue almost never holds one): ROOM MOVES ONLY WHEN SOME WAIT. A pass that finds no waiting
    // room move leaves the mark MOVES_NONE_KEY_ for 15 minutes; saves skip the pass while it is there. A room move put
    // in the queue (Sink.gs appendPendingEvent_) removes the mark at once, so it lands on the very next save. A pass
    // that finds any waiting move (applied or not) leaves no mark, so the next save looks again. A lost cache, or a row
    // added to the queue by hand, is picked up within 15 minutes, when the mark runs out.
    // TIMED FROM BEFORE THE ROOM MOVES (1.5.103, 18 Dec 2026): the save's clock (tSave, the total on ?status=1) started
    // after this pass, so a first save that read the whole queue showed a total without it. It starts here now; the
    // pass keeps its own key (room_moves), and is inside the total.
    var tSave = TIMING_T0_ = Date.now();   // 1.5.97: TIMING_T0_ (no timing lost)
    // 1.5.103 R1 (18 Dec 2026; allowed by the owner 19 Dec 2026; Sink.gs MOVES_NONE_S_): the mark lasts 6 hours and holds the queue's
    // write mark; both come in ONE getAll (the cost of the one get before), and the pass is skipped only while they
    // match. The mark left is the write mark read BEFORE the pass, so a write to the queue during or after it is seen.
    var tMoves = tSave, movesCache = null, movesGot = null, movesGen = null;
    try { movesCache = CacheService.getScriptCache(); movesGot = movesCache.getAll([MOVES_NONE_KEY_, movesGenKey_()]) || {}; movesGen = movesGot[movesGenKey_()] || '0'; } catch (ex) { movesCache = null; movesGot = null; }
    if (!movesGot || movesGot[MOVES_NONE_KEY_] == null || movesGot[MOVES_NONE_KEY_] !== movesGen) {
      var movesOut = null;
      try { movesOut = applyWaitingOccupancyMoves_(); } catch (ex) { Logger.log('applyWaitingOccupancyMoves_: ' + (ex && ex.message)); }
      if (movesCache && movesGot && movesOut && movesOut.waiting === 0 && movesMarkDone_(movesGen)) { try { movesCache.put(MOVES_NONE_KEY_, movesGen, MOVES_NONE_S_); } catch (ex) { /* only a speed-up */ } }
      timing_('room_moves', Date.now() - tMoves);
    }
    try {
      READ_ONCE_ = {};   // lists the save only reads are opened once (Store.gs READ ONCE PER SAVE)
      PROP_MEMO_ = {};   // script properties asked once in this save (Auth.gs SCRIPT PROPERTIES READ ONCE PER SAVE)
      var tOpen = Date.now();
      store_cacheStart_();   // the cache keys every save needs, in one trip (Store.gs ONE CACHE TRIP, NOT THIRTY)
      timing_('save_open', Date.now() - tOpen);   // 1.5.67: the time outside before_lock, lock_wait and work, timed
      var saved = sinkHandle_(req);
      if (saved && typeof saved === 'object') { saved.timing = SAVE_TIMING_; if (AUTH_VIA_CODE_) saved.saved_via = 'code'; }
      visRepairOnce_();   // after a save that worked: the one-off permissions-file repair (Admin.gs); one property read once it has run; never throws
      return jsonOut_({ ok: true, result: saved });
    } finally { READ_ONCE_ = null; PROP_MEMO_ = null; TEMP_YOUNG_GEN_ = null; TEMP_YOUNG_FRESH_ = null; TEMP_YOUNG_SEEN_ = null; var tClose = Date.now(); store_cacheEnd_(); timing_('save_close', Date.now() - tClose); lastTiming_(tSave); }
  } catch (ex) {
    var errOut = errorBody_(ex);
    lastRefusal_(req, errOut);
    return jsonOut_(errOut);
  }
}

/**
 * GET = status check (no data) or the owner's approval page.
 * ?status=1 is the side-effect-free status (15 Nov 2026): it only reads Script Properties. It does NOT apply waiting
 * room moves, reads no file and writes nothing, and it also lists every other save switch by NAME (on/off, or set/not
 * set for a folder id). Never a property value. A plain GET keeps its old behaviour (it applies waiting room moves).
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.page === 'approve') return approvePage_();
  if (p.probe === 'change_search') return jsonOut_(probeChangeSearch_());   // TEST copy only: refused on live (Store.gs CHANGE SEARCH PROBE)
  if (p.probe === 'add_fields') return jsonOut_(probeAddFields_(p.key));   // TEST copy only: refused on live (Switches.gs ADD NEW FIELDS DRILL)
  if (p.warm === 'deploy') return jsonOut_(warmAfterDeploy_());   // 1.5.91: the publish tool's ask (Admin.gs WARM AFTER A PUBLISH)
  if (p.status === '1') {
    var body = statusBody_();
    body.sideEffectFree = true;
    body.switches = switchesStatus_();
    body.lastSaveTimings = lastTimings_();   // numbers only: how long the last saves' steps took (no data, no names)
    body.lastReadTimings = lastTimings_('save:read_timings');
    body.slowestSave = slowestSave_();   // 1.5.74: the slowest save of the last 6 hours, numbers only
    body.lockHeld = lockHeld_();   // 1.5.75: a run that held the lock and was never let go of it (killed), numbers only
    try { body.lastWarm = JSON.parse(CacheService.getScriptCache().get('save:warm') || 'null'); } catch (e) { body.lastWarm = null; }   // the save warm-up's last run (Admin.gs 9): counts and ms only   // the same for the last reads, kept apart so reads never push saves out (1 Dec 2026)
    body.lastTriggerRefresh = lastTriggerRefresh_();   // 19 Dec 2026: timed jobs re-created after a publish (Admin.gs): numbers, version, time
    try { body.lastTrustRenew = JSON.parse(CacheService.getScriptCache().get('save:trustrenew') || 'null'); } catch (e) { body.lastTrustRenew = null; }   // the hourly file check's last run (Admin.gs 10): numbers and a skip code only
    body.lastRefusals = lastRefusals_();     // why the last saves were turned down: reason, table, room, slot (no codes, no names)
    body.visibilityGaps = visGapsStatus_();   // staff-needed check_log columns no field_visibility row shows (names only; null = not known yet)
    body.sheetWarnings = sheetFilterWarnings_().concat(fileMovedWarnings_(), linkCopyWarnings_(), triggerRefreshWarnings_());   // tables seen with a filter on, which slows every save (1 Dec 2026)
    return jsonOut_(body);
  }
  // GET NEVER WRITES (2 Dec 2026, staff-codes audit: a plain GET on the /exec address, from a link preview, a browser or a
  // crawler, applied waiting room moves and took the save lock). A plain GET now only answers the status; waiting room
  // moves are applied by the next save (doPost, at most once a minute), which needs a code or an owner sign-in.
  return jsonOut_(statusBody_());
}

/** The actions sinkHandle_ answers (it times them itself). Every other action is timed in doPost. */
var SINK_ACTIONS_ = ['add', 'correct', 'add_site', 'add_session', 'add_many'];

/** Keep the timings of the last 10 saves (numbers and the table name only) in the script cache for ?status=1. */
function lastTiming_(t0) {
  try {
    if (!SAVE_TIMING_ || !SAVE_TIMING_.table) return;
    // 1 Dec 2026: ten reads in a row pushed every save out of the one list, so saves and reads keep a list each
    var key = READ_ONLY_TIMED_.indexOf(SAVE_TIMING_.table) >= 0 ? 'save:read_timings' : 'save:timings';
    var c = CacheService.getScriptCache();
    var t = {}; for (var k in SAVE_TIMING_) if (Object.prototype.hasOwnProperty.call(SAVE_TIMING_, k)) t[k] = SAVE_TIMING_[k];
    t.total = Date.now() - t0; t.at = Utilities.formatDate(new Date(), BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX").slice(11, 19);
    t.ms_at = Date.now();
    if (key === 'save:timings' && TIMING_KEY_) { c.put(TIMING_KEY_, JSON.stringify(t), 21600); return; }   // its place was taken inside the lock
    if (key !== 'save:timings') {
      var rl = JSON.parse(c.get(key) || '[]'); rl.unshift(t); c.put(key, JSON.stringify(rl.slice(0, 10)), 21600);
      return;
    }
    // SLOWEST SAVE IN 6 HOURS (1.5.74, overseer; 11 Dec: the round's cold first save had dropped out of the last ten
    // before anyone read it). Beside the last ten, the slowest save of the last 6 hours is kept: the same timing keys
    // and numbers as a list entry, nothing else. It rides the same cache trip as the list (one getAll, one putAll in
    // place of one get and one put), so a save makes no extra trip.
    key = TIMINGS_FREE_KEY_;   // never took the lock (refused before it, or BUSY): kept apart from the locked saves' entries
    var got = c.getAll([key, SLOWEST_FREE_KEY_]) || {}, list = JSON.parse(got[key] || '[]');
    var nowMs = Date.now(), entry = {};
    for (var k2 in t) if (Object.prototype.hasOwnProperty.call(t, k2)) entry[k2] = t[k2];
    entry.ms_at = nowMs;
    var slow = slowestAdd_(slowestKept_(got[SLOWEST_FREE_KEY_], nowMs), entry);
    list.unshift(t);
    var o = {}; o[key] = JSON.stringify(list.slice(0, 10)); o[SLOWEST_FREE_KEY_] = JSON.stringify(slow);
    c.putAll(o, 21600);
  } catch (e) { /* timings are only a help */ }
}
/** 3 Dec 2026 (LIVECHECK: an owner correction held the lock for minutes and, never finishing, logged nothing): a
 *  correction notes that it has the lock before it starts work, so a run that hits the time limit is still on ?status=1.
 *  Numbers and the table name only. The finished save's own entry follows it as usual. */
function sinkLockedNote_(spec, req, lockWaitMs) {
  try {
    var c = CacheService.getScriptCache(), k = timingSlot_(c);   // inside the lock: the index is never written by two at once
    c.put(k, JSON.stringify({ table: spec.key, action: 'correct', started: 'lock taken', lock_wait: lockWaitMs, ms_at: Date.now(),
      at: Utilities.formatDate(new Date(), BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX").slice(11, 19) }), 21600);
  } catch (e) { /* timings are only a help */ }
}
/* NO TIMING LOST (1.5.97, 17 Dec 2026, overseer; live 1.5.88 18:20Z: an owner correction and its resend finished 0.1 s
 * apart and the second's write of the ten-entry list replaced the first's entry, so the 23 s correction left no numbers).
 * A save that takes the lock gets its own cache key, named in an index that is only written INSIDE the lock, so two saves
 * never write it at once; the save then writes its numbers to its own key after the lock (no read-modify-write). Its
 * slowest-save check runs inside the lock too, on the time so far. Saves that never take the lock (refused before it, or
 * BUSY) keep the old list and slowest under their own keys. ?status=1 shows the newest ten of both, by time. */
var TIMINGS_IDX_KEY_ = 'save:timings_idx', TIMINGS_FREE_KEY_ = 'save:timings', SLOWEST_FREE_KEY_ = 'save:slowest_free', TIMING_T0_ = 0, TIMING_KEY_ = null;
function timingSlot_(c) {
  var k = 'save:tm:' + Date.now() + '-' + Math.floor(Math.random() * 1e6), idx = JSON.parse(c.get(TIMINGS_IDX_KEY_) || '[]');
  idx.unshift(k); c.put(TIMINGS_IDX_KEY_, JSON.stringify(idx.slice(0, 10)), 21600);
  return k;
}
/** Inside the lock, just before it is let go: this save's own key, and the slowest-save check on its time so far. */
function timingInLock_() {
  try {
    if (!SAVE_TIMING_ || !SAVE_TIMING_.table || !TIMING_T0_ || TIMING_KEY_ || READ_ONLY_TIMED_.indexOf(SAVE_TIMING_.table) >= 0) return;
    var c = CacheService.getScriptCache(), nowMs = Date.now(), entry = {}, got = c.getAll([TIMINGS_IDX_KEY_, SLOWEST_KEY_]) || {}, o = {};
    var key = 'save:tm:' + nowMs + '-' + Math.floor(Math.random() * 1e6), idx = JSON.parse(got[TIMINGS_IDX_KEY_] || '[]');
    for (var k in SAVE_TIMING_) if (Object.prototype.hasOwnProperty.call(SAVE_TIMING_, k)) entry[k] = SAVE_TIMING_[k];
    entry.total = nowMs - TIMING_T0_; entry.ms_at = nowMs;
    idx.unshift(key); o[TIMINGS_IDX_KEY_] = JSON.stringify(idx.slice(0, 10));
    o[SLOWEST_KEY_] = JSON.stringify(slowestAdd_(slowestKept_(got[SLOWEST_KEY_], nowMs), entry));
    c.putAll(o, 21600); TIMING_KEY_ = key;   // one cache read and one write inside the lock, as the list cost before
  } catch (e) { TIMING_KEY_ = null; /* timings are only a help */ }
}
var SLOWEST_KEY_ = 'save:slowest', SLOWEST_KEEP_MS_ = 6 * 3600000, SLOWEST_MAX_ = 4;
/* SLOWEST, THEN THE SLOWEST SINCE (1.5.76, overseer; LIVECHECK 14 Dec 00:10Z: the kept 9.3 s save passed 6 hours with no
 * save since, so ?status=1 showed no slowest save although two saves of 3.1 and 3.5 s were inside the 6 hours). The value
 * holds a short list, oldest first, each entry slower than every one after it: the slowest save, then the slowest since
 * that one, and so on (at most SLOWEST_MAX_). A new save drops every kept entry it is at least as slow as, then goes last;
 * an entry past 6 hours drops off the front. So the first entry is always the slowest save of the last 6 hours. It is
 * written in the same putAll as the last ten (no extra trip); the 1.5.74 single entry is read as a list of one. */
function slowestKept_(raw, nowMs) {
  var a = null;
  try { a = JSON.parse(raw || 'null'); } catch (e) { a = null; }
  if (a && !Array.isArray(a)) a = a.ms_at ? [a] : [];
  return (a || []).filter(function (x) { return x && x.ms_at && nowMs - x.ms_at <= SLOWEST_KEEP_MS_; });
}
function slowestAdd_(kept, entry) {
  var a = kept.filter(function (x) { return (x.total || 0) > (entry.total || 0); });
  a.push(entry);
  while (a.length > SLOWEST_MAX_) a.splice(1, 1);   // the slowest stays first; the newest stays last
  return a;
}
/** The slowest save of the last 6 hours (?status=1 slowestSave), or null. Numbers and the table key only. */
function slowestSave_() {
  try {
    var nowMs = Date.now(), c = CacheService.getScriptCache(), s = slowestKept_(c.get(SLOWEST_KEY_), nowMs).concat(slowestKept_(c.get(SLOWEST_FREE_KEY_), nowMs))
      .sort(function (x, y) { return (y.total || 0) - (x.total || 0); })[0];
    if (!s) return null;
    var out = {}; for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k) && k !== 'ms_at') out[k] = s[k];
    out.age_min = Math.round((nowMs - s.ms_at) / 60000);
    return out;
  } catch (e) { return null; }
}
function lastTimings_(key) {
  try {
    var c = CacheService.getScriptCache();
    if (key) return JSON.parse(c.get(key) || '[]');
    var idx = JSON.parse(c.get(TIMINGS_IDX_KEY_) || '[]'), got = idx.length ? (c.getAll(idx) || {}) : {}, all = JSON.parse(c.get(TIMINGS_FREE_KEY_) || '[]');
    idx.forEach(function (k) { try { if (got[k]) all.push(JSON.parse(got[k])); } catch (e) { /* skip */ } });
    return all.sort(function (x, y) { return (y.ms_at || 0) - (x.ms_at || 0); }).slice(0, 10).map(function (t) {
      var o = {}; for (var k2 in t) if (Object.prototype.hasOwnProperty.call(t, k2) && k2 !== 'ms_at') o[k2] = t[k2]; return o; });
  } catch (e) { return []; }
}
/** Actions that only read: timed in their own list (lastReadTimings), never in place of a save's timing. */
var READ_ONLY_TIMED_ = ['action:read', 'action:inspect_photo', 'action:code_check'];

/**
 * Report 17 Nov 2026: readings were turned down and nobody could see why. Keep the last 20 refusals for 24 hours in the
 * script cache for ?status=1: when, the reason code and message, which table, which room and slot, and the names of the
 * fields that need fixing. Never the staff code, the Google token, who it was, or any other field's value.
 */
/** One refusal as its ?status=1 entry (null when the answer was not a refusal). `at` is the London time, to the second. */
function refusalEntry_(req, out, at) {
  if (!out || out.ok !== false) return null;
  var r = (req && typeof req === 'object') ? req : {}, f = (r.fields && typeof r.fields === 'object') ? r.fields : {};
  var keep = function (v, n) { v = String(v == null ? '' : v); return /@/.test(v) ? '' : v.slice(0, n); };
  var x = {
    at: at,
    code: keep(out.code, 40), message: keep(out.message, 200),
    action: keep(r.action, 30), table: keep(r.table, 40),
    room: keep(f.area_id, 60), slot: keep(f.reading_type, 30), period: keep(f.period_start, 30),
    request_id: /^[A-Za-z0-9_\-]{8,64}$/.test(String(r.request_id || '')) ? String(r.request_id) : ''   // 3 Dec 2026: to match a refusal to its save
  };
  if (out.fields && typeof out.fields === 'object') x.fix = Object.keys(out.fields).map(function (k) { return keep(k, 40) + ': ' + keep(out.fields[k], 120); });
  if (out.duplicate_of) x.duplicate_of = keep(out.duplicate_of, 60);
  // 1.5.80 (overseer; 14 Dec 16:00Z: one session refused 4 times "more than 7 days ago" and nothing showed whether the
  // date was wrong or an old item was resent): the entry's own day (date only), how many dogs or items it carried, and,
  // in the two list functions below, whether this request was refused before (resend). Numbers and a date only.
  var day = String(f.happened_at || f.period_start || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) x.happened_on = day;
  var ids = f.dog_ids != null ? f.dog_ids : (f.subject_ids != null ? f.subject_ids : null);
  if (ids != null) x.n_items = Array.isArray(ids) ? ids.length : String(ids).split(',').filter(function (v) { return String(v).trim(); }).length;
  return x;
}
/** 1.5.80: marks an entry whose request was refused before (already in the list, or earlier in this batch): resend 1. */
function refusalResend_(x, list) {
  if (!x || !x.request_id) return x;
  if ((list || []).some(function (y) { return y && y.request_id === x.request_id; })) x.resend = 1;
  return x;
}
function refusalNow_() { return Utilities.formatDate(new Date(), BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX").slice(0, 19); }
function lastRefusal_(req, out) {
  try {
    if (!out || out.ok !== false) return;
    var x = refusalEntry_(req, out, refusalNow_());
    var c = CacheService.getScriptCache(), list = JSON.parse(c.get('save:refusals') || '[]');
    refusalResend_(x, list);
    list.unshift(x); c.put('save:refusals', JSON.stringify(list.slice(0, 20)), 86400);
  } catch (e) { /* only a help */ }
}
/** A list save's refusals in ONE cache read and ONE write (5 Dec 2026, overseer; test copy 1.5.28: a list of 38 refusals
 *  spent ~4.7 s after the lock, three slow calls per item: the time, a cache read and a cache write). Same entries, newest
 *  first exactly as one lastRefusal_ per item in turn would leave them, newest 20 kept. Never throws: only a help. */
function lastRefusalsMany_(pairs) {
  try {
    if (!pairs || !pairs.length) return;
    var at = refusalNow_(), add = [];
    pairs.forEach(function (p) { var x = refusalEntry_(p.req, p.out, at); if (x) add.unshift(x); });
    if (!add.length) return;
    var c = CacheService.getScriptCache(), list = JSON.parse(c.get('save:refusals') || '[]');
    add.slice().reverse().forEach(function (x, i, inOrder) { refusalResend_(x, list.concat(inOrder.slice(0, i))); });
    c.put('save:refusals', JSON.stringify(add.concat(list).slice(0, 20)), 86400);
  } catch (e) { /* only a help */ }
}
function lastRefusals_() {
  try { return JSON.parse(CacheService.getScriptCache().get('save:refusals') || '[]'); } catch (e) { return []; }
}

/** The status every GET has always returned: version, the two master switches, each table's switch and mode. Reads properties only. */
function statusBody_() {
  var tables = Object.keys(TABLES).map(function (k) {
    return { key: k, file: TABLES[k].file, on: tableOn_(TABLES[k]), mode: modeFor_(TABLES[k]) };
  });
  return { ok: true, version: BLD.VERSION, saveEnabled: saveEnabled_(), readEnabled: readEnabled_(), tables: tables, proposed: Object.keys(PROPOSED_TABLES), timeZone: tzOn_() };   // timeZone: not secret; phones show times in it. doGet wraps this once.
}

/**
 * Every other switch the code reads, by name. `on` for a 'true' switch; `set` (true/false) for a folder id or address,
 * whose value is never shown. Built from the specs, so a new dog card action shows up here without a change.
 */
function switchesStatus_() {
  var out = [], seen = {};
  var on = function (name) { return prop_(name) === 'true'; };
  var set = function (name) { return String(prop_(name) || '').trim() !== ''; };
  var add = function (o) { if (!seen[o.name + '|' + o.action]) { seen[o.name + '|' + o.action] = 1; out.push(o); } };
  var actions = { weighing: 'weighing', vaccination: 'vaccination, vaccination_void, vaccination_delete', dog_details: 'dog_details', subject_create: 'subject_create',
    subject_link: 'subject_link, subject_link_end', files: 'file_add, file_add_link' };
  Object.keys(DOGCARD_).forEach(function (k) {
    var n = BLD.PROP.TABLE_ON_PREFIX + DOGCARD_[k].on;
    add({ name: n, action: actions[k] || k, file: DOGCARD_[k].file, on: on(n) });
  });
  add({ name: BLD.PROP.TABLE_ON_PREFIX + LINKS_.on, action: 'link_add, link_end', file: LINKS_.file, on: linksOn_() });
  add({ name: BLD.PROP.TABLE_ON_PREFIX + SCORES_.on, action: 'score_save', file: SCORES_.file + ' + ' + SCORES_.lineFile, on: scoresOn_() });
  add({ name: BLD.PROP.TABLE_ON_PREFIX + CODE_REG.ON, action: 'owner page: code admin mirror', file: CODE_REG.FILE, on: codeRegisterOn_() });
  Object.keys(PROPOSED_TABLES).forEach(function (k) {
    var n = BLD.PROP.TABLE_ON_PREFIX + PROPOSED_TABLES[k].key;
    add({ name: n, action: k + ' (proposed: refused whatever this says)', file: PROPOSED_TABLES[k].file, on: on(n) });
  });
  add({ name: BLD.PROP.DOG_PHOTOS_FOLDER, action: 'dog_photo (no switch of its own: SAVE_ENABLED and this folder id)', file: SUBJECT_FILE_, set: set(BLD.PROP.DOG_PHOTOS_FOLDER) });
  add({ name: BLD.PROP.FILES_FOLDER, action: 'file_add of a photo or upload', file: '', set: set(BLD.PROP.FILES_FOLDER) });
  add({ name: BLD.PROP.OWNER_EDIT_ENABLED, action: 'owner page: edit an entry in place', file: '', on: ownerEditEnabled_() });
  add({ name: EDIT_.PROP, action: 'record_edit, record_archive, record_delete (logged)', file: EDIT_.AUDIT_FILE, on: editOn_() });
  add({ name: BLD.PROP.BACKUP_ON, action: 'nightly backup copy', file: '', on: on(BLD.PROP.BACKUP_ON) });
  add({ name: BLD.PROP.ALLOW_CREATE, action: 'adminCreateEmptyTables', file: '', on: on(BLD.PROP.ALLOW_CREATE) });
  add({ name: BLD.PROP.INSPECT_PAGE_URL, action: 'inspector links (address only)', file: '', set: set(BLD.PROP.INSPECT_PAGE_URL) });
  return out;
}

function approvePage_() {
  if (!isAdminSession_()) {
    return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;padding:24px">This page is for the kennel owner. ' +
      'Open it while signed in to the owner\'s Google account.</p>');
  }
  return HtmlService.createHtmlOutputFromFile('ApprovePage').setTitle('Approvals queue');
}

function requireAdmin_() {
  if (!isAdminSession_()) throw err_('NOT_OWNER', 'Only the kennel owner can do this.');
}

/** The approvals queue for the hub: the same list as the approval page, owner Google sign-in only. */
function sinkHubPendingList_(req) {
  requireHubOwner_(req);
  return { items: sinkPendingList_() };
}

/** Approve or reject one queued item from the hub. by = display name and public id (go-xxxxxx), never an email. */
function sinkHubDecide_(req) {
  var who = requireHubOwner_(req);
  var id = String((req && req.pending_id) || '').trim(), decision = String((req && req.decision) || '');
  if (!ID_RE_.test(id)) throw err_('BAD_REQUEST', 'Choose an item.');
  if (decision !== 'approve' && decision !== 'reject') throw err_('BAD_REQUEST', 'Choose approve or reject.');
  return sinkDecide_(id, decision, req.note, who.who + ' (' + who.id + ')');
}

/** Called from the approval page (google.script.run). */
function ui_pending() {
  try { requireAdmin_(); return { ok: true, items: sinkPendingList_() }; }
  catch (ex) { return errorBody_(ex); }
}

/** Called from the approval page. decision = 'approve' | 'reject'. */
function ui_decide(pendingId, decision, note) {
  try {
    requireAdmin_();
    return { ok: true, result: sinkDecide_(String(pendingId), String(decision), note, adminEmail_()) };
  } catch (ex) { return errorBody_(ex); }
}

/** Called from the approval page. Owner-only: who has a staff code (names, roles, ids; never a code). */
function ui_staffList() {
  try { requireAdmin_(); return { ok: true, result: { staff: sinkStaffList_() } }; }
  catch (ex) { return errorBody_(ex); }
}

/** Called from the approval page. Owner-only: switch a staff code off (kept in the list, refused from now on). */
function ui_revokeCode(codeId) {
  try { requireAdmin_(); return { ok: true, result: sinkRevokeCode_(String(codeId), adminEmail_()) }; }
  catch (ex) { return errorBody_(ex); }
}

/** Code admin (Codes.gs). Owner-only. Issue and reset return the new code ONCE, for this page to show; never logged. */
function ui_issueCode(who, role) {
  try { requireAdmin_(); return { ok: true, result: sinkIssueCode_(who, role, adminEmail_()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_renameCode(codeId, who) {
  try { requireAdmin_(); return { ok: true, result: sinkRenameCode_(String(codeId), who, adminEmail_()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_resetCode(codeId) {
  try { requireAdmin_(); return { ok: true, result: sinkResetCode_(String(codeId), adminEmail_()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_codeRegisterSync() {
  try { requireAdmin_(); return { ok: true, result: sinkCodeRegisterSync_() }; }
  catch (ex) { return errorBody_(ex); }
}

/** Inspector links (Inspect.gs). Owner-only. Make returns the code ONCE for the page to show; it is never logged. */
function ui_inspectChoices() {
  try { requireAdmin_(); return { ok: true, result: sinkInspectChoices_() }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_inspectMake(spec) {
  try { requireAdmin_(); return { ok: true, result: sinkInspectMake_(spec, adminEmail_()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_inspectLinks() {
  try { requireAdmin_(); return { ok: true, result: { links: sinkInspectLinks_() } }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_inspectStop(linkId, reason) {
  try { requireAdmin_(); return { ok: true, result: sinkInspectStop_(String(linkId), adminEmail_(), reason) }; }
  catch (ex) { return errorBody_(ex); }
}

/** Called from the approval page. Owner-only: lists the newest entries of one table so one can be picked. */
function ui_editList(table) {
  try { requireAdmin_(); return { ok: true, result: sinkOwnerEditList_(String(table)) }; }
  catch (ex) { return errorBody_(ex); }
}

/**
 * Called from the approval page. Owner-only (a signed-in Google account in ADMIN_EMAILS, never a staff code).
 * Overwrites the entry in place. No record of the old value is kept by this script.
 */
function ui_edit(table, rowId, fields) {
  try {
    requireAdmin_();
    return { ok: true, result: sinkOwnerEdit_(String(table), String(rowId), fields, adminEmail_()) };
  } catch (ex) { return errorBody_(ex); }
}
