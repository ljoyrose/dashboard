/**
 * Owner-only tools. Run these by hand from the Apps Script editor (Run button).
 * They are NOT reachable from the web: doPost/doGet never call them.
 * Output appears in the "Execution log" at the bottom of the editor.
 */

/** 1. Run once. Makes the secret salt for staff codes. Safe to run again (does nothing if set). */
function adminSetup() {
  if (!prop_(BLD.PROP.SALT)) {
    setProp_(BLD.PROP.SALT, Utilities.getUuid() + Utilities.getUuid());
    Logger.log('Created the code salt.');
  } else {
    Logger.log('Code salt already exists. Nothing changed.');
  }
  Logger.log('Now set these Script Properties (Project Settings > Script Properties): BLD_FOLDER_ID, TENANT_ID, ADMIN_EMAILS.');
  Logger.log('Saving stays OFF until you set SAVE_ENABLED to true.');
}

/** 2. Edit NAME and ROLE, then Run. Prints a new staff code ONCE. Give it to that person; it cannot be shown again. */
function adminAddStaffCode() {
  var NAME = 'Example Name';      // <- change this
  var ROLE = 'STAFF';             // <- OWNER, STAFF, VET or TRAINER (see BLD-role.csv)
  if (ROLE_ALL.indexOf(ROLE) < 0) throw new Error('ROLE must be one of ' + ROLE_ALL.join(', '));
  var salt = prop_(BLD.PROP.SALT);
  if (!salt) throw new Error('Run adminSetup first.');
  var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), code = '';
  for (var i = 0; i < 10; i++) code += alphabet.charAt(parseInt(raw.substr(i * 2, 2), 16) % alphabet.length);
  var reg = registry_();
  reg[hashCode_(code, salt)] = { id: newCodeId_(), who: NAME, role: ROLE, active: true, added: londonIso_(new Date()) };
  setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));
  Logger.log('Staff code for ' + NAME + ' (' + ROLE + '): ' + code + '   (public id ' + reg[hashCode_(code, salt)].id + ' - use it in person:' + reg[hashCode_(code, salt)].id + ' permission rows)');
  Logger.log('Write it down for them now. It is stored only as a one-way hash, so it cannot be shown again.');
  return code;
}

/** 3. Lists who has a code (names and roles only, never the codes). */
function adminListStaff() {
  var reg = registry_(), n = 0;
  Object.keys(reg).forEach(function (h) {
    n++;
    Logger.log(reg[h].who + ' - ' + reg[h].role + ' - id ' + (reg[h].id || '(none: run adminAssignCodeIds)') + ' - ' + ((reg[h].active === false || reg[h].revoked_at) ? 'SWITCHED OFF' : 'active'));
  });
  if (!n) Logger.log('No staff codes yet.');
}

/** 4. Edit NAME, then Run. Switches that person\'s code off (kept in the list, but refused). */
function adminRevokeStaff() {
  var NAME = 'Example Name';      // <- change this
  var reg = registry_(), hit = 0;
  Object.keys(reg).forEach(function (h) { if (reg[h].who === NAME && !reg[h].revoked_at) { reg[h].active = false; reg[h].revoked_at = londonIso_(new Date()); reg[h].revoked_by = 'script editor'; hit++; } });
  setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));
  Logger.log(hit ? ('Switched off ' + hit + ' code(s) for ' + NAME + '.') : ('No one called ' + NAME + ' found.'));
}

/** 4b. Run once on a project that had codes BEFORE ids existed: gives each code without one a public id (sc-xxxxxx). Changes nothing else. */
function adminAssignCodeIds() {
  var reg = registry_(), n = 0;
  Object.keys(reg).forEach(function (h) { if (!reg[h].id && !reg[h].was_id) { reg[h].id = newCodeId_(); n++; } });   // was_id: an old code replaced by a new one (Codes.gs) keeps no id
  setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));
  Logger.log(n ? ('Gave ' + n + ' code(s) a public id. Run adminListStaff to see them.') : 'Every code already has an id. Nothing changed.');
}

/**
 * 4c. Run on go-live day: dog moves go to the approvals queue for 14 days counting today, then straight in.
 * It only sets the Script Property MOVES_QUEUE_UNTIL (a date). Run it again on a new day to start a new 14 days.
 */
function adminStartMovesQueue() {
  setProp_(BLD.PROP.MOVES_QUEUE_UNTIL, addDays_(todayLondon_(), BLD.LIMITS.MOVES_QUEUE_DAYS - 1));   // 14 days counting today
  Logger.log('Occupancy moves go straight in. MOVES_QUEUE_UNTIL was set to ' + prop_(BLD.PROP.MOVES_QUEUE_UNTIL) + ' but is ignored for moves.');
}

/**
 * 5. Creates EMPTY, header-only files - ONLY the ones listed, ONLY if they do not exist, and ONLY while
 * the Script Property ALLOW_CREATE is 'true'. This is the owner's decision (2): creating the temperature log
 * and the approvals queue on Drive. Set ALLOW_CREATE back to anything else afterwards.
 */
function adminCreateEmptyTables() {
  var TO_CREATE = [BLD.PENDING_FILE, 'BLD-area_reading.csv', 'BLD-occupancy_check.csv'];   // <- trim or extend, then Run
  if (prop_(BLD.PROP.ALLOW_CREATE) !== 'true') {
    Logger.log('Refused: set the Script Property ALLOW_CREATE to true first (and set it back afterwards).');
    return;
  }
  TO_CREATE.forEach(function (title) {
    var header = title === BLD.PENDING_FILE ? BLD.PENDING_COLUMNS : ((specFor_(title) || {}).columns || inspectHeader_(title) || codeRegisterHeader_(title));
    if (!header) { Logger.log('Skipped ' + title + ': not on the allow-list.'); return; }
    try { store_createEmpty_(title, header); Logger.log('Created ' + title + ' (header only).'); }
    catch (e) { Logger.log('Not created ' + title + ': ' + (e.userMessage || e)); }
  });
}

/** 6. Plain-English health check. Changes nothing. */
/** Columns the dog card, files and links saves need in a file (they check by name, not exact order), or null. */
function saveNeedFor_(title) {
  var out = null;
  var specs = [];
  if (typeof DOGCARD_ !== 'undefined') Object.keys(DOGCARD_).forEach(function (k) { specs.push(DOGCARD_[k]); });
  if (typeof LINKS_ !== 'undefined') specs.push(LINKS_);
  specs.forEach(function (sp) {
    if (!sp || sp.file !== title || !sp.need) return;
    out = out || [];
    sp.need.forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
  });
  return out;
}

function adminCheckSetup() {
  var ok = true;
  function say(good, msg) { if (!good) ok = false; Logger.log((good ? 'OK   ' : 'FIX  ') + msg); }
  say(!!prop_(BLD.PROP.SALT), 'code salt (run adminSetup if not OK)');
  say(Object.keys(registry_()).length > 0, 'at least one staff code (run adminAddStaffCode)');
  say(!!prop_(BLD.PROP.TENANT_ID), 'TENANT_ID is set');
  say(!!prop_(BLD.PROP.ADMIN_EMAILS), 'ADMIN_EMAILS is set');
  try { store_folder_(); say(true, 'BLD folder can be opened'); } catch (e) { say(false, e.userMessage || String(e)); return; }
  allowedFiles_().forEach(function (title) {
    try {
      var r = store_read_(title, false);
      if (!r) { Logger.log('--   ' + title + ' does not exist yet (fine until you switch that table on)'); return; }
      var spec = specFor_(title), need = spec ? null : saveNeedFor_(title);
      if (need) { // dog card, files and links saves only need their columns present, in any order, so check the same way
        var miss = need.filter(function (c) { return r.header.indexOf(c) < 0; });
        say(!miss.length, title + ' exists with ' + r.records.length + ' row(s); ' + (miss.length ? 'header has no ' + miss.join(', ') : 'header has every column the save needs'));
        return;
      }
      var want = spec ? spec.columns : (inspectHeader_(title) || codeRegisterHeader_(title) || BLD.PENDING_COLUMNS);
      say(sameHeader_(r.header, want), title + ' exists with ' + r.records.length + ' row(s); header ' + (sameHeader_(r.header, want) ? 'matches' : 'DOES NOT MATCH'));
    } catch (e) { say(false, title + ': ' + (e.userMessage || e)); }
  });
  Object.keys(TABLES).forEach(function (k) {
    Logger.log('--   table ' + k + ': ' + (tableOn_(TABLES[k]) ? 'ON' : 'off') + ', mode ' + modeFor_(TABLES[k]));
  });
  Logger.log('--   dog moves: straight in (MOVES_QUEUE_UNTIL is ignored for occupancy)');
  var noId = Object.keys(registry_()).filter(function (h) { return !registry_()[h].id && !registry_()[h].was_id; }).length;
  if (noId) Logger.log('FIX  ' + noId + ' staff code(s) have no public id yet (run adminAssignCodeIds)');
  Logger.log('--   SAVE_ENABLED is ' + (saveEnabled_() ? 'TRUE (saving is ON)' : 'not true (saving is OFF)'));
  Logger.log('--   dog photos: ' + (prop_(BLD.PROP.DOG_PHOTOS_FOLDER) ? 'folder id is set in Script Properties' : 'not set (create a Shared Drive folder and set DOG_PHOTOS_FOLDER_ID)'));
  Logger.log('--   OWNER_EDIT_ENABLED is ' + (ownerEditEnabled_() ? 'TRUE (the owner page can overwrite an entry in place; no record of the old value is kept)' : 'not true (owner edit is OFF)'));
  Logger.log('--   READ_ENABLED is ' + (readEnabled_() ? 'TRUE (staff codes can read what the permissions file allows)' : 'not true (staff cannot read)'));
  Logger.log('--   Time zone: ' + (tzNotSet_() ? 'Time zone not set (BLD-locale has no time_zone in force; using the script setting ' + tzOn_() + ')' : tzOn_()));
  try {
    var pv = store_read_(BLD.VISIBILITY_FILE, false);
    Logger.log(pv ? ('OK   ' + BLD.VISIBILITY_FILE + ' found (' + pv.records.length + ' rows). The script only reads it.') : ('--   ' + BLD.VISIBILITY_FILE + ' not found: reading will refuse everything'));
  } catch (e) { say(false, BLD.VISIBILITY_FILE + ': ' + (e.userMessage || e)); }
  Logger.log(ok ? 'Everything checked is fine.' : 'Some things need fixing (lines starting FIX).');
}

/* ------------------------------------------------------------------------------------------------
 * OPTIONAL daily backup copy. Off unless the owner turns it on. It never deletes anything.
 * Copies each existing allow-listed file into a sub-folder BLD-backups, once a day, named
 * <file>.pre-daily-<YYYY-MM-DD>.bak (the pattern in the naming protocol, N-14). The copies are .bak
 * files in a sub-folder, so CD Hub (which reads .csv files in the main folder) never loads them.
 * After each run, older <file>.pre-daily-<date>.bak copies go to Drive TRASH (setTrashed, never deleted for ever):
 * the newest copy of each file is kept. Only that exact pattern is touched; BACKUP_*, BAK_*, *.pre-cdhub-core-* and
 * anything else in BLD-backups are left alone (15 Nov 2026, card answer A).
 * ---------------------------------------------------------------------------------------------- */

var BACKUP_FOLDER_NAME = 'BLD-backups';

/** The daily job. Does nothing unless the Script Property BACKUP_ON is 'true'. */
function adminDailyBackup() {
  if (prop_(BLD.PROP.BACKUP_ON) !== 'true') { Logger.log('Backup is off (BACKUP_ON is not true). Nothing copied.'); return; }
  var folder = store_folder_();
  var it = folder.getFoldersByName(BACKUP_FOLDER_NAME);
  var dest = it.hasNext() ? it.next() : folder.createFolder(BACKUP_FOLDER_NAME);
  var day = Utilities.formatDate(new Date(), BLD.TZ, 'yyyy-MM-dd');
  allowedFiles_().forEach(function (title) {
    var file = store_findOne_(title);
    if (!file) return;
    var name = title + '.pre-daily-' + day + '.bak';
    if (dest.getFilesByName(name).hasNext()) { Logger.log('Already copied today: ' + name); return; }
    file.makeCopy(name, dest);
    Logger.log('Copied ' + title + ' to ' + BACKUP_FOLDER_NAME + '/' + name);
  });
  backupTrashOld_(dest);
  visRepairOnce_();   // after today's copies: the one-off permissions-file repair (below), if it has not run yet
}

var PRE_DAILY_RE = /^(.+)\.pre-daily-(\d{4}-\d{2}-\d{2})\.bak$/;

/**
 * Moves older daily copies to Drive TRASH, keeping the newest copy of each live file. Exact pattern only.
 * Returns { trashed: [names], kept: [names] }. A file whose copy could not be trashed is logged and kept.
 */
function backupTrashOld_(dest) {
  var newest = {}, all = [], it = dest.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed && f.isTrashed()) continue;
    var m = PRE_DAILY_RE.exec(f.getName());
    if (!m) continue;
    all.push({ file: f, name: f.getName(), base: m[1], day: m[2] });
    if (!newest[m[1]] || m[2] > newest[m[1]]) newest[m[1]] = m[2];
  }
  var out = { trashed: [], kept: [] };
  all.forEach(function (c) {
    if (c.day === newest[c.base]) { out.kept.push(c.name); return; }
    try { c.file.setTrashed(true); out.trashed.push(c.name); }
    catch (e) { out.kept.push(c.name); Logger.log('Could not move to trash (kept): ' + c.name); }
  });
  out.trashed.sort(); out.kept.sort();
  Logger.log('Older daily copies moved to trash: ' + out.trashed.length + '. Kept: ' + out.kept.length + ' (' + out.kept.join(', ') + ').');
  return out;
}

/** Run once by hand: the same tidy as after each nightly run, without copying anything. */
function adminTrashOldDailyBackups() {
  var it = store_folder_().getFoldersByName(BACKUP_FOLDER_NAME);
  if (!it.hasNext()) { Logger.log('No ' + BACKUP_FOLDER_NAME + ' folder. Nothing to tidy.'); return { trashed: [], kept: [] }; }
  return backupTrashOld_(it.next());
}

/** Run once to have the backup run every night about 03:00. Also set BACKUP_ON to true. */
function adminInstallDailyBackup() {
  var existing = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'adminDailyBackup'; });
  if (existing.length) { Logger.log('The daily backup is already scheduled. Nothing changed.'); return; }
  ScriptApp.newTrigger('adminDailyBackup').timeBased().everyDays(1).atHour(3).create();
  Logger.log('Daily backup scheduled for about 03:00. It only copies while BACKUP_ON is true.');
}

/**
 * 9. Save warm-up (2 Dec 2026: the first save of the morning took 21.8 s, 6.9 s of it reading lookup lists, because the
 * remembered lookup sets last 6 hours and nobody had saved for 12). Every 4 hours, each lookup a save uses is kept
 * warm: a remembered set that is current is kept another 6 hours; a missing or out-of-date one is read now. Reads only;
 * it never writes a record. ?status=1 shows the last run (lastWarm: when, how many kept, read, missing, failed, ms).
 * Run adminInstallSaveWarmup once to schedule it; adminRemoveSaveWarmup stops it.
 */
var WARM_KEY_ = 'save:warm', WARM_EVERY_H_ = 4;
/** 6 Dec 2026: missing_names lists which files the warm-up could not find, so a missing count can be acted on. At most
 *  20. Shown in the run's own log (Executions) and the editor's return value only: ?status=1 lastWarm stays counts only
 *  (no file names on the public status), so it is taken out before the run is remembered. */
function warmMissing_(out, title) {
  out.missing_names = out.missing_names || [];
  if (out.missing_names.length < 20 && out.missing_names.indexOf(title) < 0) out.missing_names.push(title);
}
function adminSaveWarmup() {
  var t0 = Date.now(), out = { at: new Date().toISOString(), kept: 0, read: 0, missing: 0, failed: 0, ms: 0 };
  if (WARM_DEPLOY_) out.deploy = 1;   // 1.5.91: this run followed a publish (WARM AFTER A PUBLISH)
  var tenant = prop_(BLD.PROP.TENANT_ID), cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
  if (!tenant || !cache) { out.failed = -1; return out; }
  var seen = {};
  // 8 Dec 2026 (overseer; live 12:03Z run took 119 s, twice the usual, and ?status could not say which part): each part
  // of the run is timed, numbers only (lists_ms, settings_ms, files_ms; with words_ms and young_ms below).
  // ONE LISTING FIRST (1.5.61, 9 Dec 2026, overseer; live 12:03Z: lists_ms 29.2 s, about 220 Drive calls, each of 32 lookup
  // sets checking its file with Drive twice and asking its change time once). The warm-up still checks every file with
  // Drive, now in one listing (Store.gs ONE LISTING RENEWS EVERY TRUST), which also gives each file's change time for this
  // run (LKAT_). A file the listing cannot vouch for took the full single-file check there. The parts below then use the
  // trust just renewed and those change times: same files, same change times, same keep-or-read rule, no per-file call.
  var tList = Date.now(), wasAt = LKAT_, wasAbsent = FIND_ABSENT_;
  FIND_ABSENT_ = {};   // 1.5.66: a title the listing finds absent is not searched again in this run
  LKAT_ = {};
  var tPart = Date.now();
  try {
  var lr = store_trustRenewAll_(trustTitles_());
  out.listed = lr.listed; out.files_fallback = lr.fallback; out.failed += lr.failed;
  out.list_ms = Date.now() - tList;
  out.list_search_ms = lr.search_ms; out.list_fallback_ms = lr.fallback_ms;   // 1.5.64: the listing's two parts, numbers only
  // ONE CACHE TRIP, NOT A HUNDRED (1.5.64, 9 Dec 2026, overseer yes; live 1.5.62 20:03Z: lists_ms 30.4 s and files_ms 7.6 s
  // with no Drive call at all, about 5 single cache trips per lookup set and 2 per file, 75-190 ms each). The lists and
  // files parts now run under the same cache memo a save uses (Store.gs ONE CACHE TRIP, NOT THIRTY): every file's id,
  // trust and write mark in one getAll, every kept set in one more, the keep-puts in the end-of-part putAll. Same keys, same
  // values, same keep-or-read rule; the listing's change times are kept for the run.
  var memo = !CMEMO_, at = LKAT_;
  if (memo) {
    store_cacheStart_();
    LKAT_ = at;
    var lkAll = [];
    warmLookups_().forEach(function (lk) { lkAll.push(lk); });
    try { store_cachePrefetchFor_([], lkAll, tenant); } catch (e) { /* read one by one, as before */ }
  }
  var mc = store_cache_() || cache;
  tPart = Date.now();
  try {
  // 1.5.70 (overseer; live 12:03Z lists_ms 17.5 s, the largest part): each kept set is timed. lastWarm shows the slowest
  // set's time and its place in warmLookups_() (lists_slowest_at: a number, so lastWarm stays numbers only; the list it
  // names is read off the code), how many took over 1 s, and how many were read.
  out.lists_set_max_ms = 0; out.lists_sets_over_1s = 0; out.lists_read = 0; out.lists_slowest_at = -1;
  warmLookups_().forEach(function (lk, at) {
    var id = lk.file + '|' + lk.idCol + '|' + (lk.valCol || '');
    if (seen[id]) return; seen[id] = true;
    var tSet = Date.now();
    try {
      if (!store_findOne_(lk.file)) { out.missing++; warmMissing_(out, lk.file); return; }   // a list this tenant does not have: nothing to keep
      var hit = store_lookupCached_(mc, lk, tenant);
      if (hit.set && hit.key) { var kv = JSON.stringify({ at: hit.at, set: hit.set }); if (mc.later) mc.later(hit.key, kv, 21600); else mc.put(hit.key, kv, 21600); out.kept++; return; }
      store_lookups_({ lookups: [lk] }, tenant, null);   // reads the list and remembers its set
      out.read++; out.lists_read++;
    } catch (e) { out.failed++; }
    finally {
      var ms = Date.now() - tSet;
      if (ms > 1000) out.lists_sets_over_1s++;
      if (ms > out.lists_set_max_ms || out.lists_slowest_at < 0) { out.lists_set_max_ms = Math.max(ms, out.lists_set_max_ms); out.lists_slowest_at = at; }
    }
  });
  out.lists_ms = Date.now() - tPart; tPart = Date.now();
  // 2 Dec 2026 (a cold whole-site save spent 6.7 s on its settings and 3.8 s on its form): the settings tables too
  warmSmallTitles_().forEach(function (title) {
    if (!title || seen['small|' + title]) return; seen['small|' + title] = true;
    try { var st = store_warmSmall_(title); out[st === 'kept' ? 'kept' : st === 'read' ? 'read' : 'missing']++; if (st !== 'kept' && st !== 'read') warmMissing_(out, title); } catch (e) { out.failed++; }
  });
  out.settings_ms = Date.now() - tPart; tPart = Date.now();
  // 3 Dec 2026 (live 1.5.2: the first check_log save of the afternoon searched the folder for 6 files, 7.6 s, though the
  // warm-up had run 2.7 h before): the files saves WRITE to were never looked up here, only the lists they check against.
  // Every table's own file and the approvals queue are now found too, so their ids stay remembered between saves.
  // 9 Dec 2026 (1.5.60/1.5.61): checked with Drive in the one listing above; here each is only counted (no Drive call)
  Object.keys(TABLES).map(function (k) { return TABLES[k].file; }).concat([BLD.PENDING_FILE]).forEach(function (title) {
    if (!title || seen['file|' + title]) return; seen['file|' + title] = true;
    try { if (store_findOne_(title)) out.files = (out.files || 0) + 1; } catch (e) { out.failed++; }
  });
  out.files_ms = Date.now() - tPart;
  } finally {
    if (memo) { var keepAt = LKAT_; store_cacheEnd_(); LKAT_ = keepAt; }   // the kept sets go in one putAll here
  }
  warmMovesLook_(out);   // 1.5.103 R2 (allowed by the owner 19 Dec 2026): the queue looked at, nothing applied (Sink.gs movesLook_)
  // 8 Dec 2026 (live 1.5.43: the first room reading of the morning spent 5.2 s counting the rooms' dogs): today's count is
  // made here, under the three files' change times, so that reading finds it (Specs.gs TEMP YOUNG BY CHANGE TIME).
  var tYoung = Date.now();
  // YOUNG BY PARTS (1.5.81, overseer; live 15 Dec 00:03Z: young_ms 23.4 s at the new-day recount, ~10x the usual, for three
  // files of 51-169 rows, and nothing said which step took it): the steps the count already times inside (finding each
  // file, change times, opening and reading its rows, date columns) are kept for this part alone and shown in lastWarm
  // as young_<step>, numbers only. Only the warm-up does this: a save is unchanged (no call, no work added).
  var savedTiming = SAVE_TIMING_;
  SAVE_TIMING_ = {};
  try { tempYoungest_(tenant, todayLondon_(new Date()), true); out.young = 1; } catch (e) { out.young = 0; out.failed++; }
  finally {
    var yt = SAVE_TIMING_ || {};
    SAVE_TIMING_ = savedTiming;
    Object.keys(yt).forEach(function (k) { if (typeof yt[k] === 'number' && /^[a-z0-9_]+$/.test(k)) out['young_' + k] = yt[k]; });
  }
  out.young_ms = Date.now() - tYoung;
  var tWords = Date.now();
  WORDS_TIMING_ = {};   // 1.5.70: the step's parts and the two copies' sizes, numbers only
  try { out.words = wordsRefresh_(tenant) ? 1 : 0; }   // STAFF WORDS: kept for every read (Read.gs)
  finally { Object.keys(WORDS_TIMING_).forEach(function (k) { out[k] = WORDS_TIMING_[k]; }); WORDS_TIMING_ = null; }
  out.words_ms = Date.now() - tWords;   // 6 Dec 2026: this step's own time on ?status=1 lastWarm (a number only)
  try { store_warmHeads_(out); } catch (e) { out.failed++; }   // 1.5.103 (overseer 18 Dec 2026): the job log's kept header and filter mark (Store.gs)
  } finally { LKAT_ = wasAt; FIND_ABSENT_ = wasAbsent; }
  out.ms = Date.now() - t0;
  if (out.missing_names) Logger.log('Save warm-up could not find: ' + out.missing_names.join(', '));
  var kept = {}; Object.keys(out).forEach(function (k) { if (k !== 'missing_names') kept[k] = out[k]; });
  try { cache.put(WARM_KEY_, JSON.stringify(kept), 21600); } catch (e) { /* only a help */ }
  return out;
}
/** Every lookup set the warm-up keeps: each table's lookups, and (1.5.66, overseer yes; live 04:03Z words_ms 9.0 s) the
 *  staff words' dog-to-species set (Read.gs WORDS_SPECIES_LK_). That set was only ever read by the words step, which
 *  never re-puts a set it finds, so it lapsed 6 hours after its last read and the whole dog list was read again every
 *  second warm-up (every 8 hours). Kept here like the others, it is re-put every run. */
// 1.5.71 (overseer; live 16:03Z: the slowest kept set, 5.4 s of lists_ms 9.9 s, was check_log_outcome, built from the
// whole check log, which every check save makes stale; the live log has 12,783 rows and not one note in it): sets that
// only a rarely used field needs, and that are built from a log written on every check save, are not kept ahead. The
// lookup itself, its checks and its refusals are unchanged: a note save reads it as before. check_log_item (item
// readings, built from the whole check log the same way) is skipped too: no live readings save in 7 days.
var WARM_SKIP_LOOKUPS_ = { check_log_outcome: true, check_log_item: true, check_log_job: true, check_log_area: true, check_log_dog: true, check_log_litter: true, check_log_thing: true };   // the Undo's job checks (Bugbot on #1458) read the job log too: only on a save that sends note_for_id   // 1.5.71: check_log_item too (readings; 0 live readings saves in 7 days)
function warmLookups_() {
  var out = [];
  Object.keys(TABLES).forEach(function (name) { (TABLES[name].lookups || []).forEach(function (lk) { if (!WARM_SKIP_LOOKUPS_[lk.name]) out.push(lk); }); });
  if (typeof WORDS_SPECIES_LK_ !== 'undefined') out.push(WORDS_SPECIES_LK_);
  return out;
}
/** The settings tables the warm-up keeps (and whose files the hourly check renews). */
function warmSmallTitles_() {
  return [TABLES.check_type && TABLES.check_type.file, 'BLD-check_setting.csv', TABLES.check_field && TABLES.check_field.file, BLD.RETENTION_FILE, TEMP_BAND_FILE_,
    SPECIES_FILE_, TABLES.breeding_rule && TABLES.breeding_rule.file];   // 1.5.70: the staff words read these (Read.gs WORDS FROM KEPT COPIES)
}
/**
 * WARM AFTER A PUBLISH (1.5.91, 17 Dec 2026, overseer; TEST drill on 1.5.86: the first save after the publish took 23.6 s,
 * find_file 5.7 s and pf_judge 5.0 s, against 4.1-4.3 s warm). The publish tool asks ?warm=deploy once VERSION is live.
 * The first ask for a VERSION notes it and sets a one-off timer for the same warm-up, run on its own: the ask answers at
 * once, no save lock is taken, a later ask for the same VERSION starts nothing, and a timer that cannot be set is only
 * reported ('not_started'). lastWarm then shows deploy: 1. Numbers and a code only.
 */
var WARM_DEPLOY_KEY_ = 'WARM_DEPLOY_VERSION', WARM_ONCE_FN_ = 'adminSaveWarmupOnce', WARM_DEPLOY_ = false;
function warmAfterDeploy_() {
  var out = { ok: true, version: BLD.VERSION, warm: 'started' };
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(WARM_DEPLOY_KEY_) === BLD.VERSION) { out.warm = 'done_before'; return out; }
    ScriptApp.newTrigger(WARM_ONCE_FN_).timeBased().after(1000).create();
    props.setProperty(WARM_DEPLOY_KEY_, BLD.VERSION);   // only once the timer is set, so a failed start can be asked again
  } catch (e) { out.warm = 'not_started'; }
  return out;
}
function adminSaveWarmupOnce() {
  try { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === WARM_ONCE_FN_) ScriptApp.deleteTrigger(t); }); } catch (e) { /* the next run clears it */ }
  try { refreshTimedJobs_(); } catch (e) { /* recorded inside; the warm-up still runs */ }
  WARM_DEPLOY_ = true;
  try { return adminSaveWarmup(); } finally { WARM_DEPLOY_ = false; }
}
/*
 * TIMED JOBS FOLLOW A PUBLISH (19 Dec 2026, overseer; live 18-19 Dec on 1.5.100 and 1.5.101: the hourly file check kept
 * running the code it was created with, skipping on the old 55-minute rule after each publish, while this one-off timer,
 * made after the publish, ran the new code). Once per VERSION, this run re-creates each timed job that is on: the new
 * trigger is made FIRST and only then the old ones are deleted, so a job that is on never ends off. A job that is off stays
 * off. A job whose new trigger cannot be made keeps its old trigger (it still runs, on the old code) and ?status=1
 * sheetWarnings says so until a later run succeeds. Kept in Script Properties: numbers, the version and a time only.
 * 20 Dec 2026 (review on #1542): only this one-off timer runs the new code, and it clears itself first, so a failed run
 * was never tried again for that VERSION. A run with a job not re-created, or a spare old trigger it could not delete, now
 * sets one more one-off timer 15 minutes on (retry: 1), at most TRIGGER_REFRESH_TRIES_ runs per VERSION (tries).
 */
// 20 Dec 2026 (second review on #1542): the retry is its own timer (TRIGGER_RETRY_FN_), never the publish's one-off timer,
// and it runs the code it was made with, so it does nothing (and clears itself) once a newer VERSION has been published:
// it never deletes the new version's timer, and never re-creates the jobs on older code.
var TRIGGER_REFRESH_KEY_ = 'TRIGGER_REFRESH_LAST', TRIGGER_REFRESH_TRIES_ = 3, TRIGGER_RETRY_MS_ = 15 * 60000, TRIGGER_RETRY_FN_ = 'adminTriggerRefreshRetry';
/** a, b as '1.5.104': -1, 0 or 1 (a part missing or not a number counts as 0; any text after the numbers is later). */
function versionCmp_(a, b) {
  var pa = String(a || '').split(/[.-]/), pb = String(b || '').split(/[.-]/);
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
    var x = pa[i] === undefined ? -1 : (/^\d+$/.test(pa[i]) ? Number(pa[i]) : Infinity), y = pb[i] === undefined ? -1 : (/^\d+$/.test(pb[i]) ? Number(pb[i]) : Infinity);
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
/** True when a VERSION later than this code's has been published (its warm-up ask or its refresh is on record). */
function newerVersionLive_() {
  try {
    var props = PropertiesService.getScriptProperties(), last = null;
    try { last = JSON.parse(props.getProperty(TRIGGER_REFRESH_KEY_) || 'null'); } catch (e) { last = null; }
    var seen = [props.getProperty(WARM_DEPLOY_KEY_), last && last.version];
    return seen.some(function (v) { return v && versionCmp_(v, BLD.VERSION) > 0; });
  } catch (e) { return false; }
}
// 20 Dec 2026 (third review on #1542): a stale retry removes only the timer that started it (the event's triggerUid), so a
// newer version's own retry is never removed by older code; a current retry also clears any spare retry timers.
function adminTriggerRefreshRetry(e) {
  var uid = e && e.triggerUid ? String(e.triggerUid) : '', stale = newerVersionLive_();
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() !== TRIGGER_RETRY_FN_) return;
      if (stale && triggerId_(t) !== uid) return;   // not ours to remove
      ScriptApp.deleteTrigger(t);
    });
  } catch (x) { /* the next run clears it */ }
  if (stale) return { skipped: 'newer' };
  return refreshTimedJobs_();
}
var TRIGGER_JOBS_ = [
  { key: 'trust', fn: 'adminTrustRenew', make: function (b) { return b.everyHours(1); } },
  { key: 'warm', fn: 'adminSaveWarmup', make: function (b) { return b.everyHours(WARM_EVERY_H_); } },
  { key: 'backup', fn: 'adminDailyBackup', make: function (b) { return b.everyDays(1).atHour(3); } }
];
function triggerId_(t) { try { return t.getUniqueId(); } catch (e) { return null; } }
function refreshTimedJobs_() {
  var props = PropertiesService.getScriptProperties(), last = null;
  try { last = JSON.parse(props.getProperty(TRIGGER_REFRESH_KEY_) || 'null'); } catch (e) { last = null; }
  if (newerVersionLive_()) return { skipped: 'newer' };   // older code never re-creates the newer version's jobs
  var same = !!(last && last.version === BLD.VERSION);
  if (same && !last.failed && !last.kept_old) return last;   // once per VERSION (a failed or unfinished run tries again)
  if (same && (last.tries || 1) >= TRIGGER_REFRESH_TRIES_) return last;   // 3 tries per VERSION; the warning stays
  var out = { at: new Date().toISOString(), version: BLD.VERSION, refreshed: 0, kept_old: 0, failed: 0, count: {}, tries: (same ? (last.tries || 1) : 0) + 1, retry: 0 };
  var done = function () {
    // not finished: one retry timer, made by this (the new) code; it runs only this refresh, never the warm-up
    if ((out.failed || out.kept_old) && out.tries < TRIGGER_REFRESH_TRIES_) {
      try { ScriptApp.newTrigger(TRIGGER_RETRY_FN_).timeBased().after(TRIGGER_RETRY_MS_).create(); out.retry = 1; } catch (e) { /* the warning stays */ }
    }
    props.setProperty(TRIGGER_REFRESH_KEY_, JSON.stringify(out));
    return out;
  };
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { out.failed = TRIGGER_JOBS_.length; return done(); }
  try {
    TRIGGER_JOBS_.forEach(function (j) {
      var mine = function () { return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === j.fn; }); };
      var old = mine();
      if (!old.length) { out.count[j.key] = 0; return; }   // off stays off
      var fresh;
      try { fresh = j.make(ScriptApp.newTrigger(j.fn).timeBased()).create(); }
      catch (e) { out.failed++; out.count[j.key] = old.length; return; }   // the old ones stay: the job stays on (not spares)
      var fid = triggerId_(fresh);
      mine().forEach(function (t) {
        if (fid !== null && triggerId_(t) === fid) return;
        try { ScriptApp.deleteTrigger(t); } catch (e) { out.kept_old++; }   // a spare left: the next run removes it
      });
      out.refreshed++;
      out.count[j.key] = mine().length;
    });
  } finally { try { lock.releaseLock(); } catch (e) { /* released with the run */ } }
  return done();
}
function lastTriggerRefresh_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(TRIGGER_REFRESH_KEY_) || 'null'); } catch (e) { return null; }
}
function triggerRefreshWarnings_() {
  var r = lastTriggerRefresh_();
  if (!r || (!r.failed && !r.kept_old)) return [];
  // 20 Dec 2026 (review on #1542): an install step does nothing while a trigger exists, so the remove step comes first
  var fix = ' In the editor run adminRemoveTrustRenew then adminInstallTrustRenew (the same pair for SaveWarmup and DailyBackup), or switch the hourly file check off and on in Features.';
  var out = [];
  if (r.failed) out.push({ file: 'timed jobs', at: r.at, message: 'After the ' + r.version + ' publish, ' + r.failed + ' timed job(s) could not be re-created on the new code; they still run, on the old code.' + (r.retry ? ' Tried again in 15 minutes.' : '') + fix });
  if (r.kept_old) out.push({ file: 'timed jobs', at: r.at, message: 'After the ' + r.version + ' publish, ' + r.kept_old + ' spare old trigger(s) could not be removed, so a timed job may run twice.' + (r.retry ? ' Tried again in 15 minutes.' : '') + fix });
  return out;
}
function adminInstallSaveWarmup() {
  var existing = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'adminSaveWarmup'; });
  if (existing.length) { Logger.log('The save warm-up is already scheduled. Nothing changed.'); return; }
  ScriptApp.newTrigger('adminSaveWarmup').timeBased().everyHours(WARM_EVERY_H_).create();
  Logger.log('Save warm-up scheduled every ' + WARM_EVERY_H_ + ' hours. It only reads.');
}
function adminRemoveSaveWarmup() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'adminSaveWarmup') { ScriptApp.deleteTrigger(t); n++; } });
  Logger.log(n ? 'Stopped the save warm-up.' : 'No save warm-up was scheduled.');
}

/**
 * 10. Hourly file check (1.5.59, 9 Dec 2026, overseer yes; live: the first save after 65+ quiet minutes spent 2.8 s in
 * in_find_file, because a checked file is trusted 65 min (Store.gs FIND_TRUST_S_) but the warm-up runs every 4 hours).
 * Every hour this asks Drive once for each file a save finds (lists, settings, tables, approvals queue) and renews its
 * trusted window. Nothing else: no list is read, no kept copy is written, no record is touched, no script lock is taken.
 * It skips when the warm-up ran under 5 minutes ago (that run already renewed every file), and a cache flag stops two
 * runs overlapping. ?status=1 lastTrustRenew: at, ms, listed, renewed, fallback, missing, failed, skipped ('' | 'warm' | 'busy').
 * 1.5.97 (17 Dec 2026, overseer yes): the skip was 55 minutes; a file is trusted 65, so after each warm-up a run skipped
 * and the next came about 85 minutes after the warm-up, leaving about 20 minutes when a first save found its files again.
 * (shipped as 1.5.99)
 * 1.5.60: one Drive listing for every file, not one check each (Store.gs ONE LISTING RENEWS EVERY TRUST).
 * The owner turns it on or off on the owner page (Features on/off); adminInstallTrustRenew / adminRemoveTrustRenew are the
 * same from the editor (docs/SETUP.md). Either way it never touches the warm-up's or the backup's schedule.
 */
var TRUST_RENEW_FN_ = 'adminTrustRenew', TRUST_RENEW_KEY_ = 'save:trustrenew', TRUST_RENEW_RUN_ = 'trustrenew:run', TRUST_RENEW_SKIP_MS_ = 5 * 60000;
/** Every file title a save may find, once each: the lists, the settings tables, each table's own file, the queue. */
function trustTitles_() {
  var seen = {}, out = [];
  var add = function (t) { if (t && !seen[t]) { seen[t] = 1; out.push(t); } };
  Object.keys(TABLES).forEach(function (name) { (TABLES[name].lookups || []).forEach(function (lk) { add(lk.file); }); });
  warmSmallTitles_().forEach(add);
  Object.keys(TABLES).forEach(function (k) { add(TABLES[k].file); });
  add(BLD.PENDING_FILE);
  add(typeof SPECIES_FILE_ !== 'undefined' ? SPECIES_FILE_ : '');   // 1.5.66: the staff words' species list (Read.gs)
  return out;
}
function adminTrustRenew() {
  var t0 = Date.now(), out = { at: new Date(t0).toISOString(), ms: 0, listed: 0, renewed: 0, fallback: 0, missing: 0, failed: 0, skipped: '' };
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
  if (!cache) { out.failed = -1; return out; }
  try {
    var w = JSON.parse(cache.get(WARM_KEY_) || 'null');
    if (w && w.at && t0 - Date.parse(w.at) < TRUST_RENEW_SKIP_MS_) out.skipped = 'warm';
  } catch (e) { /* no warm-up record: check now */ }
  if (!out.skipped && cache.get(TRUST_RENEW_RUN_)) out.skipped = 'busy';
  if (!out.skipped) {
    try { cache.put(TRUST_RENEW_RUN_, '1', 600); } catch (e) { /* the flag only stops an overlap */ }
    // 1.5.99 (18 Dec 2026, overseer; live 03:28Z: 20.8 s, fallback 4): as in the warm-up (1.5.66), a title the listing
    // finds absent is not searched for again in this run; the list is put back after, whatever happens
    var wasAbsent = FIND_ABSENT_;
    FIND_ABSENT_ = {};
    try {
      // 1.5.60: one Drive listing renews every file that is where it was; the rest get the full single-file check
      var r = store_trustRenewAll_(trustTitles_());
      out.listed = r.listed; out.renewed = r.renewed; out.fallback = r.fallback; out.missing = r.missing; out.failed = r.failed;
      out.search_ms = r.search_ms; out.fallback_ms = r.fallback_ms;   // 18 Dec 2026: the listing and the single-file checks apart, numbers only
      warmMovesLook_(out);   // 1.5.103 R2 (allowed by the owner 19 Dec 2026): the queue looked at, nothing applied (Sink.gs movesLook_)
    } finally {
      FIND_ABSENT_ = wasAbsent;
      try { cache.remove(TRUST_RENEW_RUN_); } catch (e) { /* it lapses in 10 min */ }
    }
  }
  out.ms = Date.now() - t0;
  try { cache.put(TRUST_RENEW_KEY_, JSON.stringify(out), 21600); } catch (e) { /* only a help */ }
  return out;
}
/** 1.5.103 R2: the queue look of the warm-up and the hourly check, numbers only on their ?status=1 record:
 *  moves_waiting (room moves waiting; -1 = could not look), moves_read (1 = the queue was read), moves_ms. */
function warmMovesLook_(out) {
  var t = Date.now(), r = null;
  try { r = movesLook_(); } catch (e) { r = null; }
  out.moves_waiting = r ? r.waiting : -1; out.moves_read = r ? r.read : 0; out.moves_ms = Date.now() - t;
}
/** True when the hourly file check is scheduled. Read from the project's real schedule, never a stored flag. */
function trustRenewOn_() {
  return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === TRUST_RENEW_FN_; });
}
/** Schedules the hourly file check. A second run adds no second schedule. Returns true when it added one. */
function adminInstallTrustRenew() {
  if (trustRenewOn_()) { Logger.log('The hourly file check is already scheduled. Nothing changed.'); return false; }
  ScriptApp.newTrigger(TRUST_RENEW_FN_).timeBased().everyHours(1).create();
  Logger.log('Hourly file check scheduled. It only asks Drive where each file is.');
  return true;
}
/** Stops the hourly file check only; every other schedule (warm-up, backup) is left as it is. Returns how many it removed. */
function adminRemoveTrustRenew() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === TRUST_RENEW_FN_) { ScriptApp.deleteTrigger(t); n++; } });
  Logger.log(n ? 'Stopped the hourly file check.' : 'No hourly file check was scheduled.');
  return n;
}

/** Run to stop the nightly backup. Leaves every copy already made exactly where it is. */
function adminRemoveDailyBackup() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'adminDailyBackup') { ScriptApp.deleteTrigger(t); n++; } });
  Logger.log(n ? 'Stopped the nightly backup. Existing copies were not touched.' : 'No nightly backup was scheduled.');
}

/**
 * 8. Photos removed from a gallery (29 Nov 2026, owner request: "delete the removed ones from the back end").
 * Removing a photo only ends its gallery link; the picture stays in Drive. This moves those pictures to the Drive bin
 * (the bin keeps them 30 days; this never empties the bin and never deletes a table row).
 *   adminTrashRemovedPhotos()      DRY RUN: logs how many and the first 25. Changes nothing.
 *   adminTrashRemovedPhotos(true)  renames each ZZ_DELETE_<date>_<name>, then moves it to the bin, up to 300 per run (run again for the rest).
 * It acts on the picture itself (by its Drive id), never on a copy, and makes no copy.
 * A picture is moved only when it is an EDITED COPY whose original is still kept as its own file, EVERY link to it was ended
 * with the reason 'Removed from gallery', no link to it is open, and no dog's photo cell holds it. Imported or uploaded
 * originals are never moved (they may be the only copy). Anything else (edited copies, near-identical frames, still in use) is left alone.
 */
var REMOVED_PHOTO_REASON_ = 'Removed from gallery';

/** Pure: the files rows that are safe to bin, from the links, files and subject rows. */
function removedPhotoCandidates_(links, files, subjects) {
  var byFile = {}, byId = {}, cell = {}, driveUse = {}, out = [];
  (links || []).forEach(function (l) {
    var t = String(l.to_table || '');
    if (t !== 'files' && t !== 'file') return;
    (byFile[l.to_id] = byFile[l.to_id] || []).push(l);
  });
  (subjects || []).forEach(function (r) { var v = String(r[PHOTO_HEADER_] || '').trim(); if (v) cell[v] = true; });
  (files || []).forEach(function (f) { byId[f.id] = f; var d = String(f.drive_file_id || '').trim(); if (d) driveUse[d] = (driveUse[d] || 0) + 1; });
  (files || []).forEach(function (f) {
    var d = String(f.drive_file_id || '').trim(), ls = byFile[f.id] || [];
    if (!d || cell[d] || driveUse[d] !== 1 || String(f.kind || '') !== 'photo' || !ls.length) return;
    /* only an EDITED COPY whose original is still a files row with its own Drive file: the original is the copy that stays.
       A picture with no such original (an imported or uploaded original) may be the only copy, so it is never chosen. */
    var m = /^Edited copy of (\S+)$/.exec(String(f.source || '').trim()), orig = m ? byId[m[1]] : null;
    if (!orig || orig.id === f.id || !String(orig.drive_file_id || '').trim() || String(orig.drive_file_id).trim() === d) return;
    var every = ls.every(function (l) { return String(l.to_date || '') && String(l.end_reason || '') === REMOVED_PHOTO_REASON_; });
    if (every) out.push({ id: f.id, drive_file_id: d });
  });
  return out;
}

function adminTrashRemovedPhotos(confirm) {
  var links = store_read_('BLD-links.csv', true).records, files = store_read_('BLD-files.csv', true).records;
  var subjects = (store_read_(SUBJECT_FILE_, false) || { records: [] }).records;
  var list = removedPhotoCandidates_(links, files, subjects);
  if (confirm !== true) {
    Logger.log('DRY RUN: ' + list.length + ' removed photos would be moved to the Drive bin. Nothing changed. First 25: ' +
      list.slice(0, 25).map(function (x) { return x.id; }).join(', ') + '. Run adminTrashRemovedPhotos(true) to move up to 300.');
    return { would_trash: list.length, trashed: 0 };
  }
  var started = Date.now(), done = 0, failed = [], i;
  for (i = 0; i < list.length && done + failed.length < 300 && Date.now() - started < 270000; i++) {
    try {
      /* the house delete protocol: rename ZZ_DELETE_<date>_ first, then bin. If the bin is ever restored from, the file is plainly marked. */
      var file = DriveApp.getFileById(list[i].drive_file_id), nm = String(file.getName() || '');
      if (nm.indexOf('ZZ_DELETE_') !== 0) file.setName('ZZ_DELETE_' + Utilities.formatDate(new Date(), BLD.TZ, 'yyyy-MM-dd') + '_' + nm);
      file.setTrashed(true); done++;
    }
    catch (e) { failed.push(list[i].id + ': ' + String(e && e.message || e).slice(0, 80)); }
  }
  Logger.log('Moved ' + done + ' removed photos to the Drive bin (kept 30 days). ' + failed.length + ' could not be moved. ' +
    (list.length - i) + ' not yet tried: run again.' + (failed.length ? ' Failed: ' + failed.slice(0, 10).join(' | ') : ''));
  return { trashed: done, failed: failed.length, remaining: list.length - i };
}

/**
 * 7. Dry run (15 Nov 2026): how many rows are waiting in the approvals queue (BLD-_pending.csv), per file and per state.
 * Changes nothing: it reads the queue file only. It does not apply waiting room moves (doPost and a plain GET do that).
 * Rows waiting on a phone (not yet sent) are not in this file and cannot be counted from here.
 */
function adminCountQueued() {
  var p;
  try { p = loadPending_(); }
  catch (e) { Logger.log('Could not read ' + BLD.PENDING_FILE + ': ' + (e.userMessage || e)); return { total: 0, byFile: {}, byState: {} }; }
  var st = pendingState_(p.records), out = { total: 0, byFile: {}, byState: {}, moves: 0 };
  Object.keys(st).forEach(function (id) {
    var s = st[id];
    if (!s.waiting) return;
    var file = s.queued.target_file || '(none)', state = s.last.event;
    out.total++;
    out.byFile[file] = (out.byFile[file] || 0) + 1;
    out.byState[state] = (out.byState[state] || 0) + 1;
    if (file === TABLES.occupancy.file && s.queued.kind !== 'correction' && !s.queued.corrects_id && isRoomMove_(s.queued)) out.moves++;
  });
  Logger.log('Waiting in ' + BLD.PENDING_FILE + ': ' + out.total + ' (nothing was changed).');
  Object.keys(out.byFile).sort().forEach(function (f) { Logger.log('--   ' + f + ': ' + out.byFile[f]); });
  Object.keys(out.byState).sort().forEach(function (s) { Logger.log('--   state ' + s + ': ' + out.byState[s]); });
  Logger.log('--   room moves a plain GET or a save would apply now (while TABLE_ON_occupancy is true): ' + out.moves);
  return out;
}

// A room move (area set, not off site): the only queued occupancy rows applyWaitingOccupancyMoves_ applies.
function isRoomMove_(queued) {
  var row = null;
  try { row = JSON.parse(queued.payload_json || '{}'); } catch (e) { row = null; }
  return !!row && !String(row.off_site_kind || '') && !!String(row.area_id || '');
}

/* ---------------------------------------------------------------- one-off repair of the permissions file
 * Overseer ruling A (4 Dec 2026). The live BLD-field_visibility.csv is a plain CSV that no connector can edit, so the
 * script repairs it ONCE, by itself (on the next save, or the daily backup), under the save lock:
 *  - runs only while the Script Property VIS_REPAIR_DONE is empty AND the header is exactly the live 13 cells
 *    (… set_on, reason, then 2 blank cells): a header that already has row_id … source is never touched again;
 *  - 8 rows (fv-demo245 … fv-demo252) had their reason, which holds commas, written unquoted, so it spilled into the 2
 *    blank cells. Exactly those rows are rewritten with the reason joined back and properly quoted; the 2 cells stay blank;
 *  - the header gains row_id, role_code, from_date, to_date, source after the 2 blank cells (master 20.1 Q3);
 *  - every other byte of the file is kept exactly as it was (each other row is copied, not re-written);
 *  - first a copy BAK_RR_BLD-field_visibility_<date>_pre-repair in BLD-backups; no copy, no repair;
 *  - written once, read back; a mismatch puts the old text back. Anything unexpected changes nothing and is noted in
 *    VIS_REPAIR_DONE ("skipped: …") so it is not retried on every save. Delete that property to let it try again.
 */
var VIS_REPAIR_ = {
  PROP: 'VIS_REPAIR_DONE',
  OLD_HEADER: ['id', 'tenant_id', 'table_name', 'field_name', 'audience_id', 'visible', 'condition', 'redaction', 'set_by', 'set_on', 'reason', '', ''],
  ADD: ['row_id', 'role_code', 'from_date', 'to_date', 'source'],
  SPILLED: ['fv-demo245', 'fv-demo246', 'fv-demo247', 'fv-demo248', 'fv-demo249', 'fv-demo250', 'fv-demo251', 'fv-demo252']
};

/** Cheap when done: one property read. Never throws (a save must not fail because of it). */
function visRepairOnce_() {
  try {
    if (prop_(VIS_REPAIR_.PROP)) return 'done before';
    return withLock_(visRepair_);
  } catch (e) { Logger.log('Permissions file repair did not run: ' + (e.userMessage || e)); return 'not run'; }
}

function visRepair_() {
  if (prop_(VIS_REPAIR_.PROP)) return 'done before';
  var title = BLD.VISIBILITY_FILE, day = todayLondon_();
  var skip = function (why) { setProp_(VIS_REPAIR_.PROP, 'skipped ' + day + ': ' + why); Logger.log('Permissions file repair skipped: ' + why); return 'skipped: ' + why; };
  var file = store_findOne_(title);
  if (!file) return skip('the file was not found');
  if (store_isSheet_(file)) return skip('the file is a Google Sheet, not a CSV');
  var text = file.getBlob().getDataAsString('UTF-8');
  var rows = csvParse_(text).filter(function (r) { return !(r.length === 1 && r[0] === ''); });
  var spans = csvSpans_(text);
  if (!rows.length || rows.length !== spans.length) return skip('the file could not be read safely');
  var head = rows[0], want = VIS_REPAIR_.OLD_HEADER;
  if (head.join('\u0001') === want.concat(VIS_REPAIR_.ADD).join('\u0001')) return skip('the header already has row_id to source');
  if (head.join('\u0001') !== want.join('\u0001')) return skip('the header is not the expected 13 cells');
  var spilled = [], targets = {};
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (r.length > want.length) return skip('a row has more cells than the header');
    if (r.length > 11 && (r[11] || r[12])) { spilled.push(r[0]); targets[i] = r; }
  }
  if (spilled.slice().sort().join(',') !== VIS_REPAIR_.SPILLED.join(',')) return skip('the spilled rows are not exactly ' + VIS_REPAIR_.SPILLED[0] + ' to ' + VIS_REPAIR_.SPILLED[VIS_REPAIR_.SPILLED.length - 1]);

  /* the new text: the header and the 8 rows rebuilt; every other byte copied as it is */
  var out = '', at = 0;
  spans.forEach(function (s, k) {
    var line = null;
    if (k === 0) line = csvLine_(want.concat(VIS_REPAIR_.ADD));
    else if (targets[k]) { var r = targets[k]; line = csvLine_(r.slice(0, 10).concat([r.slice(10, 13).join(','), '', ''])); }
    if (line === null) return;
    out += text.slice(at, s.start) + line; at = s.end;
  });
  var next = out + text.slice(at);

  /* a copy first */
  var folder = store_folder_(), it = folder.getFoldersByName(BACKUP_FOLDER_NAME);
  var dest = it.hasNext() ? it.next() : folder.createFolder(BACKUP_FOLDER_NAME);
  var bak = 'BAK_RR_BLD-field_visibility_' + day + '_pre-repair';
  if (!dest.getFilesByName(bak).hasNext()) file.makeCopy(bak, dest);
  if (!dest.getFilesByName(bak).hasNext()) return 'not run: the copy could not be made';

  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== textHash_(text)) return 'not run: the file changed while reading';
  store_lookupForget_(title);   // 1.5.63: every write path marks its table
  file.setContent(next);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== textHash_(next)) {
    file.setContent(text);
    var back = textHash_(file.getBlob().getDataAsString('UTF-8')) === textHash_(text);
    return skip('the written file did not read back the same; the old text was ' + (back ? 'put back' : 'NOT put back, restore from ' + bak));
  }
  setProp_(VIS_REPAIR_.PROP, 'repaired ' + day + ': header + ' + spilled.length + ' rows, copy ' + bak);
  Logger.log('Permissions file repaired: header + ' + spilled.length + ' rows. Copy: ' + BACKUP_FOLDER_NAME + '/' + bak);
  return 'repaired';
}
