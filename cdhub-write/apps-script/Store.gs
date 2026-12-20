/**
 * Drive access. The ONLY place that touches files.
 *
 * Append-only rule, in plain words: a save adds one line to the end of a file.
 * Google Drive has no real "append", so the script reads the whole file, adds one
 * line, and writes it back. To make that safe it:
 *   1. refuses unless the file header is exactly what the sink expects,
 *   2. refuses if the file changed while it was working (compared by a hash of the text, not just its size),
 *   3. checks afterwards that every old byte is still there and only one line was added,
 *   4. if that check fails, puts the exact old text back and says so.
 * It never truncates, never edits a line, never deletes. Drive keeps the previous
 * version in the file's version history as a second safety net.
 */

function store_folder_() {
  var id = prop_(BLD.PROP.FOLDER_ID);
  if (!id) throw err_('NOT_CONFIGURED', 'The BLD folder has not been set up in the script (BLD_FOLDER_ID).');
  try { return DriveApp.getFolderById(id); }
  catch (e) { throw err_('FOLDER_UNREACHABLE', 'The script cannot open the BLD folder. Check BLD_FOLDER_ID and sharing.'); }
}

// ONE SETTINGS FILE, TWO NAMES (8 Dec 2026, the owner: "rename"; about 130 settings, 3 on breeding, the app is for any
// business). The code and every remembered key keep ONE name, BLD-breeding_rule.csv, so nothing splits between two keys;
// only where Drive is asked by name is either name accepted: BLD-setting.csv preferred. A rename keeps the Drive id, so a
// remembered file stays good. Both in the folder = refused ("two settings files: keep one"); never merged, never both written.
var SETTINGS_FILE_ = 'BLD-breeding_rule.csv', SETTINGS_NEW_ = 'BLD-setting.csv';
/** The Drive names a code title may have: the settings file has two, every other file one. */
function store_names_(title) { return title === SETTINGS_FILE_ ? [SETTINGS_NEW_, SETTINGS_FILE_] : [title]; }
/** The code title for a Drive name (the settings file's new name maps back to the one code name). */
function store_codeTitle_(name) { return name === SETTINGS_NEW_ ? SETTINGS_FILE_ : name; }
/** Find exactly one file by exact title. null if none. Two with the same title = refuse (like CD Hub). */
function store_findOne_(title) {
  // INSIDE THE STEPS (1 Dec 2026: the first save after a quiet evening took 25.6 s, 13.0 s of it in read_tail and 8.1 s in
  // lookups_rules, and nothing said whether finding files, opening sheets or reading rows took it). in_find_file and
  // in_open_sheet are totals for the whole request and sit INSIDE the steps above (never add them to those);
  // files_searched counts folder searches (the remembered id was missing or stale) and sheets_opened counts opens.
  var t0 = Date.now();
  try { return store_findOne0_(title); } finally { timing_('in_find_file', Date.now() - t0); }
}
function store_findOne0_(title) {
  // 17 Nov 2026 (saves took 17-127 s): a save looks up several files by name, and each search of the folder is slow.
  // The id found is remembered. A remembered id is used only if that file still has this exact name and is not in the
  // bin; otherwise the folder is searched again, with the two-files-one-name check, as before.
  // 2 Dec 2026 (live V31: finding files still took 1.5-3 s of every reading save, and 15.7 s with 10 folder searches on a
  // cold job-log save): the id is now kept for 6 hours (the 4-hourly warm-up keeps it current), and within one save a file
  // is checked once however many steps ask for it. A title with no file is NOT remembered across saves: a file added by
  // hand must work on the next save.
  // 5 Dec 2026 (test copy, a second file with the same title: a list of 38 searched the folder 79 times, 34 s, before
  // refusing every item): a two-files-one-name refusal is kept for the rest of the save too, so each later step gets the
  // same refusal without searching again. Only that refusal; any other error is not kept, and a found file or no file
  // is kept exactly as before.
  if (FIND_ABSENT_ && FIND_ABSENT_[title]) return null;   // 1.5.66: found absent by this warm-up's listing (store_trustRenewAll_)
  var once = READ_ONCE_ ? 'find\u0000' + title : '';
  if (once && Object.prototype.hasOwnProperty.call(READ_ONCE_, once)) {
    var kept = READ_ONCE_[once];
    if (kept && kept.findRefusal) throw kept.findRefusal;
    return kept;
  }
  var f;
  try { f = store_findOne1_(title); }
  catch (e) {
    if (once && e && e.code === 'DUPLICATE_TITLE') READ_ONCE_[once] = { findRefusal: e };
    throw e;
  }
  if (once) READ_ONCE_[once] = f;
  return f;
}
var FIND_KEEP_S_ = 21600;
// TRUSTED FOR 10 MINUTES (3 Dec 2026, owner yes via the overseer; live V32: warm saves searched no folder, yet finding files
// still took 1.7-2.7 s, the name-and-bin check on each remembered file). A file that passed that check is trusted for
// FIND_TRUST_S_ without asking Drive again: a light stand-in knows its id, name and type and fetches the file only when a
// step needs more. If the next full check finds the file renamed, binned or gone, a warning names the table and lists the
// saves that used it while trusted (?status=1 sheetWarnings), so they can be found and moved. The warm-up always checks.
// 4 Dec 2026, owner: about an hour, matches the hourly warm-up (65 min, so a trust never lapses just before the warm-up
// renews it; live: the first save after 10 quiet minutes re-checked every file with Drive, several seconds). After a
// planned change to a table by hand, run adminSaveWarmup once: it checks every file with Drive and renews the trust.
var FIND_TRUST_S_ = 3900, FIND_FULL_CHECK_ = false, FIND_RIDS_ = [];
// 1.5.66: titles one warm-up run's listing found absent (no file, no remembered id); null outside that run, so a save
// never uses it and a list added by hand works on the next save, as before
var FIND_ABSENT_ = null;
// ONE CACHE TRIP, NOT THIRTY (4 Dec 2026, live: a check save spent 9.3 s in cache reads and much of 12.2 s finding files;
// each remembered file cost 3 separate cache reads and a write, each lookup 2 more, each settings list 1, a dozen or more
// round trips of 0.1-0.4 s). While a save runs (CMEMO_ set by doPost, like READ_ONCE_), the keys every save needs are
// fetched in ONE getAll at the start, a lookup's sets in one more, and the per-file use notes are written in ONE putAll at
// the end. Same keys, same values, same expiry: nothing new is stored. Outside a save nothing changes.
var CMEMO_ = null, CMEMO_LATER_ = null;
function store_cache_() {
  var raw = null;
  try { raw = CacheService.getScriptCache(); } catch (e) { return null; }
  if (!CMEMO_) return raw;
  var has = function (k) { return Object.prototype.hasOwnProperty.call(CMEMO_, k); };
  return {
    get: function (k) { if (has(k)) return CMEMO_[k]; var v = raw.get(k); CMEMO_[k] = v; return v; },
    put: function (k, v, t) { CMEMO_[k] = String(v); if (CMEMO_LATER_) delete CMEMO_LATER_[k]; raw.put(k, v, t); },
    remove: function (k) { CMEMO_[k] = null; if (CMEMO_LATER_) delete CMEMO_LATER_[k]; raw.remove(k); },
    later: function (k, v, t) { CMEMO_[k] = String(v); if (CMEMO_LATER_) CMEMO_LATER_[k] = { v: String(v), t: t }; else raw.put(k, v, t); }
  };
}
/** Fetch the keys not yet known in this save in ONE round trip (a key the cache does not hold is known as null). */
function store_cachePrefetch_(keys) {
  if (!CMEMO_ || !keys || !keys.length) return;
  var miss = keys.filter(function (k, i) { return k && keys.indexOf(k) === i && !Object.prototype.hasOwnProperty.call(CMEMO_, k); });
  if (!miss.length) return;
  var t0 = Date.now(), got = {};
  try { got = CacheService.getScriptCache().getAll(miss) || {}; } catch (e) { return; }   // unknown keys are read one by one, as before
  miss.forEach(function (k) { CMEMO_[k] = Object.prototype.hasOwnProperty.call(got, k) ? got[k] : null; });
  timing_('in_cache_batch', Date.now() - t0);
}
// WRITE MARKS ON KEPT COPIES (1.5.69, overseer; TEST 10 Dec 2026: two room moves 19 s apart, the second row in the
// sheet, and Drive's change time still showed the first move 32 s later). A kept copy checked only against Drive's change
// time can outlive a write: a save that read the rows just before another save wrote them could put its copy back after
// the writer cleared it, under a change time Drive had not moved. Kept copies (the whole-records copies 'small:' and the
// rooms' youngest dogs 'tempyoung:') now also carry each file's write mark (lkgen) as it was BEFORE the rows were read,
// and are used only while the mark is unchanged. Every write by this script sets the mark before the row is written
// (store_lookupForget_) and again after it, before the lock is released (store_marksAfterWrite_), so a read made while
// the write was under way never matches. The marks come from the save's opening cache trip: no trip and no Drive call.
var WROTE_ = null, LOCK_PUTS_ = null;
/** Settings files kept as whole-records copies that are not save tables (their marks join the opening trip). */
function SMALL_MARK_TITLES_() {
  return ['BLD-check_setting.csv', TEMP_BAND_FILE_, BLD.RETENTION_FILE, 'BLD-breeding_rule.csv', SPECIES_FILE_];
}
/** This file's write mark now ('0' when never written). From the save's opening trip; one cache read outside a save. */
function store_markOf_(title) {
  var k = 'lkgen:' + title;
  if (CMEMO_ && Object.prototype.hasOwnProperty.call(CMEMO_, k)) return CMEMO_[k] || '0';
  var v = null, t0 = Date.now();
  try { v = CacheService.getScriptCache().get(k); } catch (e) { return null; }   // unknown: the copy is not used
  if (CMEMO_) { CMEMO_[k] = v; timing_('in_mark_get', Date.now() - t0); }
  return v || '0';
}
/** Inside the lock: a note this save puts anyway, carried in the same trip as the after-write marks (same 6-hour life). */
function store_lockedPut_(k, v, ttl) {
  if (LOCK_PUTS_ && ttl === 21600) { LOCK_PUTS_[k] = v; return; }
  CacheService.getScriptCache().put(k, v, ttl);
}
/** Before the lock is released: each file this save wrote gets a new mark, with any held notes, in one putAll. */
function store_marksAfterWrite_() {
  var o = {}, n = 0;
  Object.keys(WROTE_ || {}).forEach(function (t) { o['lkgen:' + t] = 'w' + String(new Date().getTime()) + Math.random(); n++; });
  Object.keys(LOCK_PUTS_ || {}).forEach(function (k) { o[k] = LOCK_PUTS_[k]; n++; });
  if (!n) return;
  try { CacheService.getScriptCache().putAll(o, 21600); } catch (e) {
    // the marks are the safety: if the batch fails, each is put on its own
    // 1.5.103 (review 19 Dec 2026): a write mark that cannot be put is NOT removed (a missing mark reads as '0' and could
    // match a copy kept while the mark had lapsed): the before-write mark stands, which no look stores as nothing-waits
    // (Sink.gs movesMarkDone_). For the approvals queue the nothing-waits mark is also removed.
    Object.keys(o).forEach(function (k) { try { CacheService.getScriptCache().put(k, o[k], 21600); } catch (e2) {
      if (k === movesGenKey_()) { try { CacheService.getScriptCache().remove(MOVES_NONE_KEY_); } catch (e4) { /* it lapses in 6 hours */ } }
    } });
  }
  if (CMEMO_) Object.keys(o).forEach(function (k) { if (/^lkgen:/.test(k)) CMEMO_[k] = o[k]; });
}
/** Start of a save: every table's remembered file, trust, use note and lookup generation in one trip. */
function store_cacheStart_() {
  CMEMO_ = {}; CMEMO_LATER_ = {}; LKAT_ = {}; PARSED_ = {};
  var titles = [];
  var add = function (t) { if (t && titles.indexOf(t) < 0) titles.push(t); };
  try { Object.keys(TABLES).forEach(function (k) { var sp = TABLES[k]; if (!sp) return; add(sp.file); (sp.lookups || []).forEach(function (lk) { add(lk.file); }); }); } catch (e) { /* none known */ }   // the lists saves look ids up in (rooms, dogs, litters) too
  try { if (BLD.PENDING_FILE && titles.indexOf(BLD.PENDING_FILE) < 0) titles.push(BLD.PENDING_FILE); } catch (e) { /* none */ }
  var keys = [];
  titles.forEach(function (t) { keys.push('fileid:' + t, 'filetrust:' + t, 'filetrustlog:' + t, 'lkgen:' + t, 'filterseen:' + t); });
  try { keys.push(store_chgKey_()); } catch (e) { /* no folder: nothing shared */ }   // 1.5.63: the shared change times, same trip
  try { store_headKeepTitles_().forEach(function (t) { keys.push(store_headKey_(t)); }); } catch (e) { /* asked on its own */ }   // 1.5.103: the kept header, same trip
  keys.push(TRUST_LIST_KEY_);   // 1.5.79: the last listing's speed, same trip (no extra call)
  // 1.5.69: the write marks of the settings files kept as whole-records copies that are not tables (same trip)
  try { SMALL_MARK_TITLES_().forEach(function (t) { if (titles.indexOf(t) < 0) keys.push('lkgen:' + t); }); } catch (e) { /* asked one by one */ }
  store_cachePrefetch_(keys);
}
/** End of a save: the notes kept for later go in one putAll per expiry, then the memo is dropped. */
function store_cacheEnd_() {
  var later = CMEMO_LATER_; CMEMO_ = null; CMEMO_LATER_ = null; LKAT_ = null; PARSED_ = null;
  if (!later) return;
  var byT = {};
  Object.keys(later).forEach(function (k) { var x = later[k]; (byT[x.t] = byT[x.t] || {})[k] = x.v; });
  Object.keys(byT).forEach(function (t) { try { CacheService.getScriptCache().putAll(byT[t], Number(t)); } catch (e) { /* only notes */ } });
}
// ONE SEARCH FOR THE CHANGE TIMES (4 Dec 2026, overseer; drill on 1.5.19: in_updated stayed 1.3-2.1 s on every check
// save, flat whatever the list size: each lookup file (job types, rooms, dogs, litters, items) was fetched from Drive once
// to ask its change time, about 0.3 s each). While a save runs (LKAT_ set by store_cacheStart_), the change times of the
// lookup files it needs come from ONE Drive search of the BLD folder. A time is used only for the file this script already
// trusts under that name (same id); anything the search does not give back is asked of the file itself, as before.
// The same change time as before is compared, so nothing is fresher or staler than it was.
var LKAT_ = null;
function store_changeTimesFor_(titles) {
  if (!LKAT_) return;
  var want = (titles || []).filter(function (t, i) {
    return t && titles.indexOf(t) === i && !Object.prototype.hasOwnProperty.call(LKAT_, t) && /^[A-Za-z0-9 ._()\-]+$/.test(t);
  });
  if (want.length < 2) return;   // one file: asking it directly is the same one call
  var ids = {}, ask = [];
  want.forEach(function (t) { try { var f = store_findOne_(t); if (f) { ids[t] = f.getId(); ask.push(t); } } catch (e) { /* asked one by one */ } });
  // SHARED FOR 60 SECONDS (1.5.63): a time another save got from its search less than a minute ago is used without asking
  var c = null, stamp = null, now = Date.now();
  try { c = store_cache_(); stamp = c ? JSON.parse(c.get(store_chgKey_()) || 'null') : null; } catch (e) { stamp = null; }
  if (stamp && stamp.f) {
    ask = ask.filter(function (t) {
      var e = stamp.f[t];
      if (e && e.id === ids[t] && now - e.t >= 0 && now - e.t < CHG_KEEP_MS_ && e.g === (c.get('lkgen:' + t) || '0')) {
        LKAT_[t] = e.at;
        if (SAVE_TIMING_) SAVE_TIMING_.in_updated_shared = (SAVE_TIMING_.in_updated_shared || 0) + 1;   // a count, not ms
        return false;
      }
      return true;
    });
  }
  if (ask.length < 2) return;
  var t0 = Date.now(), got = {}, ok = false;
  try {
    var q = "'" + prop_(BLD.PROP.FOLDER_ID) + "' in parents and trashed = false and (" + [].concat.apply([], ask.map(store_names_)).map(function (t) { return "title = '" + t + "'"; }).join(' or ') + ')';
    var it = DriveApp.searchFiles(q);
    while (it.hasNext()) {
      var f = it.next(), name = store_codeTitle_(f.getName());
      if (ids[name] && ids[name] === f.getId()) { LKAT_[name] = String(f.getLastUpdated().getTime()); got[name] = LKAT_[name]; }
    }
    ok = true;
  } catch (e) { /* the search failed: each file is asked on its own, and nothing is shared */ }
  timing_('in_updated', Date.now() - t0);
  timing_('in_updated_search', Date.now() - t0);
  if (ok && c) store_chgShare_(c, stamp, got, ids, now);
}
// SHARED FOR 60 SECONDS (1.5.63, 9 Dec 2026, overseer yes; live 1.5.58 11:49Z: six check saves in 20 s each spent
// 580-770 ms on the same change-time search). The times one save's search gave are kept for the next saves for 60 s,
// per folder ('chg:' + folder id, so a test copy and live never share). Kept only from a search that worked, only for
// files whose answer matched the trusted id, each with the table's write mark (lkgen): any write by this script to that
// table (store_lookupForget_) changes the mark, so its time is never used again. A hand edit is seen at most 60 s later
// than before; the settings' own 10 minutes and the lookups' "safe on a miss" are unchanged. Too big (90,000): not kept.
// 1.5.100 (17 Dec 2026, the owner said yes; live: 3 of 10 warm saves spent 377-429 ms on the search because the 60 s
// share had just run out): kept for 10 minutes, the same as the settings' copies. A hand edit in the sheet may take up to
// 10 minutes to show. A save by the app is still seen at once: its write mark (6 hours) no longer matches.
var CHG_KEEP_MS_ = 600000;
function store_chgKey_() {
  if (CMEMO_ && CMEMO_[' chgkey']) return CMEMO_[' chgkey'];   // the folder asked once per save
  var k = 'chg:' + prop_(BLD.PROP.FOLDER_ID);
  if (CMEMO_) CMEMO_[' chgkey'] = k;
  return k;
}
function store_chgShare_(c, stamp, got, ids, now) {
  try {
    var f = {};
    if (stamp && stamp.f) Object.keys(stamp.f).forEach(function (t) { var e = stamp.f[t]; if (e && now - e.t >= 0 && now - e.t < CHG_KEEP_MS_) f[t] = e; });
    Object.keys(got).forEach(function (t) { f[t] = { id: ids[t], at: got[t], t: now, g: c.get('lkgen:' + t) || '0' }; });
    var text = JSON.stringify({ f: f });
    if (text.length >= 90000) return;
    if (c.later) c.later(store_chgKey_(), text, 660); else c.put(store_chgKey_(), text, 660);   // kept a minute past its use
  } catch (e) { /* sharing is only a speed-up */ }
}
// EACH KEPT COPY PARSED ONCE PER SAVE (4 Dec 2026, overseer; drill on 1.5.21: lookups_rules grew 40-90 ms per list item,
// 786 ms for 6 items and 1505 ms for 38, because every item turned each remembered set, the dog list above all, from
// its text back into an object). While a save runs (PARSED_ set by store_cacheStart_), a kept copy's text is parsed the
// first time and the same object reused while the text is the same. Callers only read these objects.
var PARSED_ = null;
function store_parseKept_(key, raw) {
  if (!PARSED_) return JSON.parse(raw);
  var m = PARSED_[key];
  if (m && m.raw === raw) return m.o;
  var o = JSON.parse(raw);
  PARSED_[key] = { raw: raw, o: o };
  return o;
}
/** A file's Drive change time: from this save's one search when it gave it, else asked of the file (and kept for the save). */
function store_changeTime_(title, file) {
  if (LKAT_ && Object.prototype.hasOwnProperty.call(LKAT_, title)) return LKAT_[title];
  var tU = Date.now();
  var at = String(file.getLastUpdated().getTime());
  timing_('in_updated', Date.now() - tU);
  if (LKAT_) LKAT_[title] = at;
  return at;
}
/** The remembered sets and lists a save will want, fetched in one trip (their file ids are known from the start trip). */
function store_cachePrefetchFor_(titles, lookups, tenantId) {
  if (!CMEMO_) return;
  var keys = [];
  (titles || []).forEach(function (t) { var id = CMEMO_['fileid:' + t]; if (id) keys.push('small:' + id); });
  (lookups || []).forEach(function (lk) {
    var id = CMEMO_['fileid:' + lk.file]; if (!id) return;
    var gen = CMEMO_['lkgen:' + lk.file] || '0';
    keys.push('lk:' + id + ':' + gen + ':' + lk.idCol + ':' + (lk.valCol || '') + ':' + tenantId);
  });
  store_cachePrefetch_(keys);
}
function store_findOne1_(title) {
  var cache = store_cache_(), key = 'fileid:' + title;
  var known = cache ? cache.get(key) : null;
  if (known && !FIND_FULL_CHECK_) {
    var t = null;
    try { t = JSON.parse(cache.get('filetrust:' + title) || 'null'); } catch (e) { t = null; }
    if (t && t.id === known) { store_trustUse_(cache, title); return store_lazyFile_(t.id, title, t.mime || ''); }
  }
  if (known) {
    try {
      var f = DriveApp.getFileById(known);
      if (store_names_(title).indexOf(f.getName()) >= 0 && !f.isTrashed()) { store_trustFile_(cache, title, f); return f; }
    } catch (e) { /* gone or unreadable: search again */ }
    store_fileMoved_(cache, title);   // the remembered file is not there under this name any more
  }
  if (SAVE_TIMING_) SAVE_TIMING_.files_searched = (SAVE_TIMING_.files_searched || 0) + 1;
  var names = store_names_(title), found = [];
  var it = names.length > 1
    ? DriveApp.searchFiles("'" + prop_(BLD.PROP.FOLDER_ID) + "' in parents and trashed = false and (" + names.map(function (n) { return "title = '" + n + "'"; }).join(' or ') + ')')
    : store_folder_().getFilesByName(title);
  while (it.hasNext()) found.push(it.next());
  if (names.length > 1 && found.some(function (f) { return f.getName() === names[0]; }) && found.some(function (f) { return f.getName() === names[1]; })) {
    throw err_('TWO_SETTINGS_FILES', 'There are two settings files, ' + names[0] + ' and ' + names[1] + '. Keep one (delete or rename the other); until then saving cannot use either.');
  }
  if (found.length > 1) {
    throw err_('DUPLICATE_TITLE', 'There are two files called ' + title + ' in the folder. ' + OwnerName_() + ' needs to rename one before saving can use it.');
  }
  if (found.length) { store_rememberFile_(title, found[0], cache); store_trustFile_(cache, title, found[0]); }
  return found.length ? found[0] : null;
}
/** Starts (or renews) a trusted window for a file that just passed the full check. */
function store_trustFile_(cache, title, f) {
  if (!cache) return;
  try { cache.put('filetrust:' + title, JSON.stringify({ id: f.getId(), mime: f.getMimeType() }), FIND_TRUST_S_); cache.remove('filetrustlog:' + title); } catch (e) { /* only a speed-up */ }
}
/**
 * ONE LISTING RENEWS EVERY TRUST (1.5.60, 9 Dec 2026, overseer; live 1.5.59: the warm-up's file part took 12.8, 17.9 and
 * 21.2 s on its three runs today, one Drive check per file, and the hourly check does the same). Drive is asked ONCE for
 * every file under the given titles in the folder that is not in the bin. A title with exactly one such file, whose id is
 * the remembered one, has its trusted window renewed from that one answer. Anything else goes the full single-file way
 * (store_findOne_ with the full check, exactly as before): no remembered id, a different id (renamed or replaced), two
 * files under one name (that check refuses them), no file (binned or gone), or the listing itself failing.
 * Returns counts only: listed (files the listing gave), renewed, fallback (titles that took the single-file way),
 * missing, failed. FIND_TRUST_S_ is unchanged. 1.5.61: while LKAT_ is set, each file renewed from the listing also has
 * its change time kept from that same answer.
 */
var TRUST_Q_MAX_ = 1200, TRUST_Q_SEARCHES_ = 3;
function store_trustRenewAll_(titles) {
  var out = { listed: 0, renewed: 0, fallback: 0, missing: 0, failed: 0 };
  // 1.5.77: always the script cache itself (in a save the memo below is updated by hand), never the save's memo wrapper
  var raw = null; try { raw = CacheService.getScriptCache(); } catch (e) { raw = null; }
  var tS = Date.now(), cache = raw, byName = {}, listedOk = false, slow = [];
  // 9 Dec 2026 (overseer): Drive's query has a length limit, so the titles go in searches of at most TRUST_Q_MAX_
  // characters each (two for today's 53 titles), at most TRUST_Q_SEARCHES_ of them; a title that would need a fourth
  // takes the single-file check. Each name is escaped (backslash, apostrophe) as Drive's query language needs.
  var inList = {};
  if (cache && titles.length) {
    var head = "'" + prop_(BLD.PROP.FOLDER_ID) + "' in parents and trashed = false and (", groups = [], cur = [], len = 0;
    titles.forEach(function (t) {
      var parts = store_names_(t).map(function (n) { return "title = '" + String(n).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; });
      var add = parts.join(' or ').length + 4;
      if (cur.length && head.length + len + add > TRUST_Q_MAX_) { groups.push(cur); cur = []; len = 0; }
      cur.push({ t: t, parts: parts }); len += add;
    });
    if (cur.length) groups.push(cur);
    listedOk = true;
    groups.slice(0, TRUST_Q_SEARCHES_).forEach(function (g) {
      if (!listedOk) return;
      try {
        var q = head + [].concat.apply([], g.map(function (x) { return x.parts; })).join(' or ') + ')';
        var it = DriveApp.searchFiles(q);
        while (it.hasNext()) { var f = it.next(), nm = f.getName(); (byName[nm] = byName[nm] || []).push(f); out.listed++; }
        g.forEach(function (x) { inList[x.t] = 1; });
      } catch (e) { listedOk = false; }
    });
  }
  var known = {};
  if (listedOk && CMEMO_) titles.forEach(function (t) { known['fileid:' + t] = CMEMO_['fileid:' + t]; });   // 1.5.77: a save has them from its opening trip
  else if (listedOk) { try { known = cache.getAll(titles.map(function (t) { return 'fileid:' + t; })) || {}; } catch (e) { known = {}; } }
  var puts = {}, drops = [], ids = {};
  titles.forEach(function (t) {
    var hits = [];
    if (listedOk) store_names_(t).forEach(function (n) { hits = hits.concat(byName[n] || []); });
    var id = known['fileid:' + t];
    // 1.5.62 (live 1.5.61 16:03Z: 35 of 49 files took the single-file check, 25.7 s, because a remembered id lasts
    // 6 hours and only a folder search wrote it): the listing IS that folder search (same folder, not in the bin, same
    // names), so exactly one file and no remembered id is remembered and trusted here, as that search would. Every id
    // renewed here is kept another 6 hours. A different remembered id still takes the single-file check (renamed or
    // replaced: its warning names the table).
    if (listedOk && inList[t] && hits.length === 1 && (!id || hits[0].getId() === id)) {
      id = hits[0].getId();
      ids[t] = id;
      puts['filetrust:' + t] = JSON.stringify({ id: id, mime: hits[0].getMimeType() });
      // 1.5.61: the same answer carries the file's change time; kept for the run that asked (the warm-up sets LKAT_),
      // exactly as this save's one change-time search would give it (store_changeTimesFor_: same id, same time)
      if (LKAT_ && !Object.prototype.hasOwnProperty.call(LKAT_, t)) { try { LKAT_[t] = String(hits[0].getLastUpdated().getTime()); } catch (e) { /* asked of the file later */ } }
      drops.push('filetrustlog:' + t);
      out.renewed++;
    } else if (FIND_ABSENT_ && listedOk && inList[t] && !hits.length && !id) {
      // 1.5.66 (overseer yes): in a run that keeps an absent list (the warm-up), a title the listing found no file for,
      // with no remembered id, is missing for the rest of that run: no search here or in its later parts
      FIND_ABSENT_[t] = 1; out.missing++;
    } else slow.push(t);
  });
  // 1.5.79 (LISTING SPEED, below): how long this listing took, kept in the same trip as the renewed ids (a failed or
  // unused listing counts as slow), so a cold save can tell whether the listing is the quicker way just now
  var listMark = JSON.stringify({ ms: listedOk ? Date.now() - tS : TRUST_LIST_FAILED_MS_, ms_at: Date.now() });
  try {
    if (!drops.length && cache && titles.length) { cache.put(TRUST_LIST_KEY_, listMark, FIND_KEEP_S_); if (CMEMO_) CMEMO_[TRUST_LIST_KEY_] = listMark; }
    if (drops.length) {
      cache.putAll(puts, FIND_TRUST_S_); cache.removeAll(drops);
      var keep = {}; Object.keys(ids).forEach(function (t) { keep['fileid:' + t] = ids[t]; });
      keep[TRUST_LIST_KEY_] = listMark;
      cache.putAll(keep, FIND_KEEP_S_);
      if (CMEMO_) {   // 1.5.77: the save's memo sees the renewed trust, so its single-file check is not asked again
        Object.keys(puts).forEach(function (k) { CMEMO_[k] = puts[k]; });
        Object.keys(keep).forEach(function (k) { CMEMO_[k] = keep[k]; });
        drops.forEach(function (k) { CMEMO_[k] = null; if (CMEMO_LATER_) delete CMEMO_LATER_[k]; });
      }
    }
  } catch (e) { /* only a speed-up */ }
  var timed = { search_ms: Date.now() - tS, fallback_ms: 0 }, tF = Date.now();   // 1.5.64: returned apart from the counts
  if (slow.length) {
    var was = FIND_FULL_CHECK_;
    FIND_FULL_CHECK_ = true;
    try {
      slow.forEach(function (t) {
        out.fallback++;
        try { if (store_findOne_(t)) out.renewed++; else out.missing++; } catch (e) { out.failed++; }
      });
    } finally { FIND_FULL_CHECK_ = was; }
  }
  timed.fallback_ms = Date.now() - tF;
  out.search_ms = timed.search_ms; out.fallback_ms = timed.fallback_ms;
  return out;
}
/* A COLD SAVE RENEWS ITS FILES WITH ONE LISTING (1.5.77, overseer; live 14 Dec 13:39Z: the first save of the round took
 * 16.1 s, 8.9 s of it in in_find_file: the files' 65-minute trust had run out, so each file the save uses was checked on
 * its own, about 3-4 Drive calls each, ~20 calls at ~0.4 s on a slow Drive morning). Before the lock, a save whose files
 * (remembered ids from its opening trip) have no trust left renews them all with ONE folder listing (store_trustRenewAll_,
 * the same one the warm-up and the hourly check use). The same safety: a file renamed, moved, binned or with two under one
 * name takes the full single-file check, as before; if the listing fails, every one of them does. A file still trusted is
 * not asked at all, so a warm save makes no extra call. timing: trust_bulk 1 when it ran, with its counts. */
// 1.5.78 (overseer, 14 Dec 16:12Z): SWITCHED OFF. The 16:03 warm-up's folder search took 22.1 s while single-file calls
// were ~0.1 s each, so on a degraded Drive search the one listing can cost a cold save far more than the per-file checks.
// Saves are back on the 1.5.76 path (each file checked on its own) until a guard picks the path from the last measured
// listing time. The code stays for that guard; TRUST_BULK_ON_ turns it back on.
var TRUST_BULK_MIN_ = 2, TRUST_BULK_ON_ = true;
/* LISTING SPEED (1.5.79, overseer; 14 Dec: the 16:03 warm-up's folder search took 22.1 s while single-file calls were
 * ~0.1 s, so 1.5.78 switched the cold-save listing off). Every listing (warm-up, hourly check, a cold save's own) keeps
 * how long it took in TRUST_LIST_KEY_, read in the save's opening trip. A cold save uses the one listing only when the
 * last listing took at most TRUST_LIST_FAST_MS_ and was measured within TRUST_LIST_FRESH_MS_; otherwise (slow, failed,
 * old or never measured) each file is checked on its own, exactly as on 1.5.76. A slow listing in a save marks it slow,
 * so the next cold save checks file by file. No extra call: the mark rides trips that already happen. */
var TRUST_LIST_KEY_ = 'trust:list_ms', TRUST_LIST_FAST_MS_ = 3000, TRUST_LIST_FRESH_MS_ = 2 * 3600000, TRUST_LIST_FAILED_MS_ = 999999;
function store_listingFast_() {
  if (!CMEMO_) return false;
  var m = null; try { m = JSON.parse(CMEMO_[TRUST_LIST_KEY_] || 'null'); } catch (e) { m = null; }
  return !!(m && typeof m.ms === 'number' && m.ms <= TRUST_LIST_FAST_MS_ && m.ms_at && Date.now() - m.ms_at <= TRUST_LIST_FRESH_MS_);
}
function store_trustRenewLapsed_(titles) {
  if (!TRUST_BULK_ON_) return;
  if (!CMEMO_ || !titles || !titles.length) return;
  var lapsed = [];
  titles.forEach(function (t) {
    if (!t || lapsed.indexOf(t) >= 0) return;
    var id = CMEMO_['fileid:' + t];
    if (!id) return;   // never found by this script: the single-file way finds it (a folder search), as before
    var tr = null; try { tr = JSON.parse(CMEMO_['filetrust:' + t] || 'null'); } catch (e) { tr = null; }
    if (!tr || tr.id !== id) lapsed.push(t);
  });
  if (lapsed.length < TRUST_BULK_MIN_) return;   // one file: its own check is as quick as a listing
  if (!store_listingFast_()) { if (SAVE_TIMING_) SAVE_TIMING_.trust_bulk_skip = 1; return; }   // 1.5.79: the listing is slow just now
  var t0 = Date.now(), r = null;
  try { r = store_trustRenewAll_(lapsed); } catch (e) { r = null; }   // anything unexpected: the single-file way, as before
  if (SAVE_TIMING_) {
    SAVE_TIMING_.trust_bulk = 1; SAVE_TIMING_.trust_bulk_ms = Date.now() - t0; SAVE_TIMING_.trust_bulk_files = lapsed.length;
    if (r) { SAVE_TIMING_.trust_bulk_renewed = r.renewed; SAVE_TIMING_.trust_bulk_fallback = r.fallback; }
  }
}
/** Notes which request used a trusted file, so a later "renamed or binned" warning can list it. */
function store_trustUse_(cache, title) {
  if (!cache || !FIND_RIDS_.length) return;
  try {
    var k = 'filetrustlog:' + title, list = JSON.parse(cache.get(k) || '[]');
    FIND_RIDS_.forEach(function (r) { if (r && list.indexOf(r) < 0) list.push(r); });
    if (cache.later) cache.later(k, JSON.stringify(list.slice(-50)), FIND_TRUST_S_ * 3); else cache.put(k, JSON.stringify(list.slice(-50)), FIND_TRUST_S_ * 3);   // one putAll at the end of a save
  } catch (e) { /* only a note */ }
}
/** The remembered file was renamed, binned or is gone: keep a warning with the requests that used it while trusted. */
function store_fileMoved_(cache, title) {
  var ids = [];
  try { ids = JSON.parse((cache && cache.get('filetrustlog:' + title)) || '[]'); } catch (e) { ids = []; }
  try { if (cache) { cache.remove('filetrust:' + title); cache.remove('filetrustlog:' + title); } } catch (e) { /* fine */ }
  try {
    var p = PropertiesService.getScriptProperties(), list = JSON.parse(p.getProperty('FILE_MOVED_WARNINGS') || '[]');
    list.push({ file: title, at: new Date().toISOString(), request_ids: ids });
    p.setProperty('FILE_MOVED_WARNINGS', JSON.stringify(list.slice(-10)));
    if (PROP_MEMO_) delete PROP_MEMO_.FILE_MOVED_WARNINGS;   // asked again if read later in this save
  } catch (e) { Logger.log('file moved: ' + title); }
}
/** The warnings above, for ?status=1 (newest last). */
function fileMovedWarnings_() {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty('FILE_MOVED_WARNINGS') || '[]').map(function (w) {
      return { file: w.file, at: w.at, request_ids: w.request_ids || [], message: w.file + ' was renamed, moved to the bin or removed. Saves that used it in the 10 minutes before this was seen: ' + ((w.request_ids || []).length ? w.request_ids.join(', ') : 'none') + '. Check them in that file.' };
    });
  } catch (e) { return []; }
}
/** A trusted file without a Drive call: id, name and type known; anything else fetches the real file once. */
function store_lazyFile_(id, title, mime) {
  var real = null, get = function () { return real || (real = DriveApp.getFileById(id)); }, o = {
    getId: function () { return id; }, getName: function () { return title; },
    getMimeType: function () { return mime || get().getMimeType(); }
  };
  // every other method of a Drive file goes to the real file (fetched once, on first use)
  ['addCommenter', 'addEditor', 'addViewer', 'getAs', 'getBlob', 'getDateCreated', 'getDescription', 'getDownloadUrl', 'getEditors', 'getLastUpdated',
    'getOwner', 'getParents', 'getSharingAccess', 'getSharingPermission', 'getSize', 'getThumbnail', 'getUrl', 'getViewers', 'isStarred', 'isTrashed',
    'makeCopy', 'moveTo', 'removeEditor', 'removeViewer', 'setContent', 'setDescription', 'setName', 'setSharing', 'setStarred', 'setTrashed'].forEach(function (m) {
    o[m] = function () { var f = get(); return f[m].apply(f, arguments); };
  });
  return o;
}
/** Remember where a title's file is. Only a speed-up: a failure to remember changes nothing. */
function store_rememberFile_(title, file, cache) {
  if (cache === undefined) cache = store_cache_();
  if (!cache) return;
  try { cache.put('fileid:' + title, file.getId(), FIND_KEEP_S_); } catch (e) { /* only a speed-up */ }
}

/* ------------------------------------------------------------------------------------------------------------
 * Google Sheets (7 Nov 2026: every BLD table became a Google Sheet that keeps its ".csv" name).
 * A Sheet is read as text the same way a CSV is, so every check above and in Sink.gs is unchanged:
 *   - the first tab is the table; the header is row 1 with trailing empty cells dropped;
 *   - each row is read as the text shown in the cell (getDisplayValues), cut to the header's width;
 *   - `text` is those rows written out as CSV, so the same hash proves nothing changed while saving.
 * Writing adds ONE row under the last row, stored as plain text ("@") so Sheets never turns a microchip number into
 * 9.8E+14 or a code into a date. EXCEPT the columns a table lists in sheetTypes (Specs.gs; Report 15 Nov 2026: "issues with
 * text and numbers" in BLD-area_reading): those are written as real values, the same as the rows typed in by hand -
 * a number as a number shown to 1 decimal place, a date and time as a real date shown as UK time (2026-11-12 21:53).
 * Reading them back, a real date cell becomes London ISO text (2026-11-12T21:53:37+00:00), so every check that
 * compares times or period_start reads old and new rows alike. The read-back check and the exact undo work the
 * same way as for a CSV: if the check fails, the added row is removed again (or, for an edit, the old values are
 * put back) and the result is checked by hash. Sheets also keeps its own version history.
 * ---------------------------------------------------------------------------------------------------------- */
var SHEET_MIME_ = 'application/vnd.google-apps.spreadsheet';

var SHEET_DT_FORMAT_ = 'yyyy-mm-dd hh:mm';
var SHEET_NUM_FORMATS_ = { num1: '0.0', int: '0' };

/** The sheetTypes of the table kept in `title` (Specs.gs), one entry per header column ('' = plain text). null = none. */
function store_typesFor_(title, header) {
  var spec = null;
  if (typeof TABLES === 'object') Object.keys(TABLES).forEach(function (k) { if (TABLES[k].file === title && TABLES[k].sheetTypes) spec = TABLES[k]; });
  if (!spec) return null;
  return header.map(function (h) { return spec.sheetTypes[h] || ''; });
}
function store_isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }
/** A real date cell as London ISO text with a +HH:MM offset (never 'Z'), the form the hub and the staff page send. */
// 3 Dec 2026 (live 1.5.2: in_convert was 4.6-28.8 s, 85-94% of read_tail, on the 200 rows a reading save reads): this
// was one Utilities.formatDate call per date cell, hundreds per save, each a slow call out of the script. London's offset
// is worked out here instead (GMT; BST from 01:00 UTC on the last Sunday of March to 01:00 UTC on the last Sunday of
// October, the UK rule since 1996), giving exactly the same text. Any other time zone or year still asks Utilities.
function store_isoOf_(d) {
  var ms = d.getTime(), y = d.getUTCFullYear();
  if (BLD.TZ !== 'Europe/London' || y < 1997 || y > 2099) {
    return Utilities.formatDate(d, BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX").replace(/Z$/, '+00:00');
  }
  var bst = ms >= store_lastSundayUtc_(y, 2) + 3600000 && ms < store_lastSundayUtc_(y, 9) + 3600000;
  var l = new Date(ms + (bst ? 3600000 : 0)), p = function (n) { return (n < 10 ? '0' : '') + n; };
  return l.getUTCFullYear() + '-' + p(l.getUTCMonth() + 1) + '-' + p(l.getUTCDate()) + 'T' + p(l.getUTCHours()) + ':' +
    p(l.getUTCMinutes()) + ':' + p(l.getUTCSeconds()) + (bst ? '+01:00' : '+00:00');
}
/** Midnight UTC at the start of the last Sunday of month m (0-based) in year y. */
function store_lastSundayUtc_(y, m) {
  var last = Date.UTC(y, m + 1, 0);
  return last - new Date(last).getUTCDay() * 86400000;
}
/** One cell to write: {v, f}. A typed column gets a real number or date; anything that does not read as one stays text. */
function store_typedCell_(v, t) {
  var s = v === null || v === undefined ? '' : String(v);
  if (!t || s === '') return { v: s, f: '@' };
  if (SHEET_NUM_FORMATS_[t]) return /^-?\d+(\.\d+)?$/.test(s) ? { v: Number(s), f: SHEET_NUM_FORMATS_[t] } : { v: s, f: '@' };
  if (t === 'datetime') {
    var ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s) ? Date.parse(s) : NaN;
    return isNaN(ms) ? { v: s, f: '@' } : { v: new Date(ms), f: SHEET_DT_FORMAT_ };
  }
  return { v: s, f: '@' };
}
/** Rows of values -> {values, formats} for setValues / setNumberFormats. types null = all plain text, as before. */
function store_typedRows_(rows, types) {
  var out = { values: [], formats: [] };
  rows.forEach(function (r) {
    var vs = [], fs = [];
    r.forEach(function (v, j) { var c = store_typedCell_(v, types ? types[j] : ''); vs.push(c.v); fs.push(c.f); });
    out.values.push(vs); out.formats.push(fs);
  });
  return out;
}
/** Did the cells read back (getValues) hold what was written? Dates to the second, numbers exactly, text exactly. */
function store_sameTyped_(got, want) {
  for (var i = 0; i < want.length; i++) for (var j = 0; j < want[i].length; j++) {
    var g = got[i][j], w = want[i][j];
    if (store_isDate_(w)) { if (!store_isDate_(g) || Math.abs(g.getTime() - w.getTime()) >= 1000) return false; }
    else if (typeof w === 'number') { if (Number(g) !== w || g === '') return false; }
    else if (String(g === null || g === undefined ? '' : g) !== w) return false;
  }
  return true;
}

/** 1.5.67 (overseer yes): the rows to write, without asking the sheet's size first. A sheet too short for them (full, or
 *  shortened by hand) refuses the range; only then is its size asked and it is grown to fit, and the range taken again. */
function store_rangeGrow_(sh, at, n, w, knownMax) {
  try { return sh.getRange(at, 1, n, w); }
  catch (e) {
    var max = knownMax || sh.getMaxRows();   // 1.5.103: the pre-check's answer, when it asked (asked once per save)
    if (max >= at + n - 1) throw e;   // not a size problem
    sh.insertRowsAfter(max, at + n - 1 - max);
    return sh.getRange(at, 1, n, w);
  }
}
function store_isSheet_(file) { return !!(file && file.getMimeType && file.getMimeType() === SHEET_MIME_); }

function store_tab_(file) {
  var t0 = Date.now(), sh = SpreadsheetApp.openById(file.getId()).getSheets()[0];
  timing_('in_open_sheet', Date.now() - t0);
  if (SAVE_TIMING_) SAVE_TIMING_.sheets_opened = (SAVE_TIMING_.sheets_opened || 0) + 1;
  var tF = Date.now();
  store_noteFilter_(sh, file.getName());
  timing_('in_filter_check', Date.now() - tF);   // once per table per request: one getFilter call and, rarely, the cache
  return sh;
}

/* A FILTER SLOWS EVERY SAVE (1 Dec 2026: a filter left on the live job log, hiding nearly every row, went with saves of
 * 27 s to read 200 rows and 27 s to write one). Each table opened is checked once per request (one cheap call); the
 * tables found with a filter on are kept in the script cache and listed on ?status=1. Nothing is changed in the sheet:
 * taking a filter off is the owner's choice. Only the table name is kept. */
// 1.5.103 (18 Dec 2026): asked once per table per 6 hours (FILTER_SEEN_S_ 21600), not 10 minutes: the first save after
// each quiet 10 minutes paid one more sheet call for a warning only. A filter switched on by hand is listed on ?status=1
// within 6 hours; the 1.5.67 note below is kept as it was.
var STORE_FILTER_SEEN_ = {}, FILTER_SEEN_S_ = 21600;
function store_noteFilter_(sh, title) {
  try {
    if (STORE_FILTER_SEEN_[title] || !sh || typeof sh.getFilter !== 'function') return;
    STORE_FILTER_SEEN_[title] = true;
    // 1.5.67 (overseer yes; live: 0.11 s of every save): asked once per table per 10 minutes, not on every save. The
    // mark comes in the save's first cache trip (store_cacheStart_) and goes in its end putAll. A filter switched on by
    // hand is still listed on ?status=1 within 10 minutes.
    var mc = store_cache_(), fk = 'filterseen:' + title;
    if (mc && mc.get(fk)) return;
    if (mc) { if (mc.later) mc.later(fk, '1', FILTER_SEEN_S_); else mc.put(fk, '1', FILTER_SEEN_S_); }
    var on = !!sh.getFilter(), c = CacheService.getScriptCache(), list = JSON.parse(c.get('save:filters') || '[]');
    var has = list.indexOf(title) >= 0;
    if (on === has) return;
    list = on ? list.concat([title]) : list.filter(function (x) { return x !== title; });
    c.put('save:filters', JSON.stringify(list), 21600);
  } catch (e) { /* only a help */ }
}
function sheetFilterWarnings_() {
  try {
    return JSON.parse(CacheService.getScriptCache().get('save:filters') || '[]').map(function (t) {
      return { file: t, message: t + ' has a filter on: saves are slower. Take the filter off (Data, Remove filter) or use a filter view.' };
    });
  } catch (e) { return []; }
}

/** All rows of the tab as text, cut to the header width. Returns {rows, rowNums, width}. Blank rows are skipped. */
function store_sheetRows_(sh) {
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (!lr || !lc) return { rows: [], rowNums: [], width: 0 };
  var all = sh.getRange(1, 1, lr, lc).getDisplayValues();
  var head = all[0].slice();
  while (head.length && head[head.length - 1] === '') head.pop();
  var w = head.length, rows = [], nums = [];
  for (var i = 0; i < all.length; i++) {
    var r = all[i].slice(0, w);
    if (i > 0 && r.every(function (x) { return x === ''; })) continue;
    while (r.length < w) r.push('');
    rows.push(r); nums.push(i + 1);
  }
  return { rows: rows, rowNums: nums, width: w };
}

function store_rowsText_(rows) { return rows.map(csvLine_).join('\r\n') + (rows.length ? '\r\n' : ''); }

function store_readSheet_(file) {
  var sh = store_tab_(file), got = store_sheetRows_(sh);
  var header = got.rows.length ? got.rows[0] : [];
  var types = store_typesFor_(file.getName(), header), real = {};
  // a real date cell in a datetime column is read as London ISO text (shown "2026-11-12 21:53"; read 2026-11-12T21:53:37+00:00)
  if (types && got.rows.length > 1) types.forEach(function (t, j) {
    if (t !== 'datetime') return;
    var col = sh.getRange(1, j + 1, got.rowNums[got.rowNums.length - 1], 1).getValues();
    real[j] = got.rowNums.map(function (n) { var v = (col[n - 1] || [])[0]; return store_isDate_(v) ? store_isoOf_(v) : null; });
  });
  var records = got.rows.slice(1).map(function (r, k) {
    var o = {};
    for (var i = 0; i < header.length; i++) o[header[i]] = real[i] && real[i][k + 1] !== null ? real[i][k + 1] : (r[i] === undefined ? '' : r[i]);
    // a column kept unnamed ('') by the save system but named in the live header (variance_c): also read under '' so an
    // edit writes it back unchanged instead of blank
    for (i = 0; i < header.length; i++) if (HEADER_NAMED_BLANK_[header[i]] === true && header.indexOf('') < 0) o[''] = o[header[i]];
    return o;
  });
  var text = store_rowsText_(got.rows);
  return { file: file, kind: 'sheet', tab: sh, text: text, size: text.length, header: header, records: records,
           rowNums: got.rowNums, width: got.width, lastRow: sh.getLastRow(), shown: got.rows, types: types };
}

/**
 * Fast read for an append (16 Nov 2026: BLD-area_reading has ~31,000 rows and every save read all of them, ~25 s).
 * Reads the header, the LAST `n` rows in full, and only the columns named in `fullCols` for every row (e.g. id, so a
 * new id is still checked against every row; the slot columns, so a late reading is still checked against every slot).
 * Returns the same shape as store_readSheet_ with records = the last n rows only, plus tail: true, tailFrom (sheet row
 * of the first tail row), full: {col: [values for every data row]} and complete (true when the tail is the whole table).
 * Not a Sheet (CSV): the normal full read. Only for appends: an edit in place needs store_read_.
 */
function store_readTail_(title, n, fullCols) {
  var file = store_findOne_(title);
  if (!file) throw err_('FILE_MISSING', title + ' does not exist yet. ' + OwnerName_() + ' needs to create it before this can be saved.');
  if (!store_isSheet_(file)) { var all = store_read_(title, true); all.complete = true; return all; }
  // 3 Dec 2026 (live V32-V34: read_tail took 1-1.8 s more than finding the file, opening the sheet and reading the rows
  // add up to, and nothing said where). in_last_row (the row and column counts), in_head (the header row), in_full_cols
  // (the checked columns of every row, only when the repeat window reaches the tail) and in_text (the rows as text) sit
  // INSIDE read_tail with in_find_file, in_open_sheet, in_filter_check, in_rows, in_dates and in_convert.
  // 1.5.103 HEADER KEPT 6 HOURS (below): a kept header (same file id) stands in for the column count and the header read
  var hk = HEAD_KEEP_ ? store_headKey_(title) : null, kc = hk ? store_cache_() : null, kh = null;
  var klc = 0;
  if (kc) { try { var kv = JSON.parse(kc.get(hk) || 'null'); if (kv && kv.id === file.getId() && Array.isArray(kv.h) && kv.h.length && kv.lc) { kh = kv.h; klc = kv.lc; } } catch (e) { kh = null; } }
  var sh = store_tab_(file), tLast = Date.now(), lr = sh.getLastRow(), tC = Date.now(), lc = sh.getLastColumn();
  timing_('in_last_row_r', tC - tLast); timing_('in_last_row_c', Date.now() - tC);   // 19 Dec 2026 (overseer): each call apart
  // 1.5.103 (overseer 18 Dec 2026: a column added by hand must be seen at once, never a blank cell): the column count is
  // asked on every read; a count other than the one kept with the header drops it and row 1 is read again, here, inside
  // the save lock and before anything is written
  if (kh && lc !== klc) { kh = null; try { kc.remove(hk); } catch (e) { /* re-kept below */ } if (SAVE_TIMING_) SAVE_TIMING_.head_stale = 1; }
  timing_('in_last_row', Date.now() - tLast);
  if (!lr || !lc) return store_readSheet_(file);
  var tHead = Date.now(), head = kh ? kh.slice() : sh.getRange(1, 1, 1, lc).getDisplayValues()[0].slice();
  while (head.length && head[head.length - 1] === '') head.pop();
  var w = head.length, from = Math.max(2, lr - n + 1), types = store_typesFor_(file.getName(), head);
  timing_('in_head', Date.now() - tHead);
  if (!w) return store_readSheet_(file);
  if (kh && SAVE_TIMING_) SAVE_TIMING_.head_kept = 1;
  // 1.5.103 (review 19 Dec 2026): kept only when the sheet's used width IS the header's width, so a header named by hand
  // past it always changes the column count (a sheet with anything to the right of its header reads row 1 every save)
  if (kc && !kh && lc === w) { try { var hv = JSON.stringify({ id: file.getId(), h: head, lc: lc }); if (kc.later) kc.later(hk, hv, HEAD_KEEP_S_); else kc.put(hk, hv, HEAD_KEEP_S_); } catch (e) { /* only a speed-up */ } }
  var blk = store_readBlock_(sh, head, w, types, from, lr);
  var rows = [head].concat(blk.rows), nums = [1].concat(blk.nums), records = blk.records;
  var full = {}, tFull = Date.now();
  (fullCols || []).forEach(function (c) {
    var j = head.indexOf(c);
    if (j < 0 || lr < 2) { full[c] = []; return; }
    var tC = Date.now();   // 20 Dec 2026 (overseer): each whole column timed as in_fc_<its column number> (temporary diagnostics)
    var dt = types && types[j] === 'datetime';
    var col = dt ? sh.getRange(2, j + 1, lr - 1, 1).getValues() : sh.getRange(2, j + 1, lr - 1, 1).getDisplayValues();
    // 20 Nov 2026 (saves took 49-98 s, most of it here): every old date was turned into London text on every save,
    // about 62,000 times. These columns are only ever compared as instants (Date.parse in Sink.gs), so the plain
    // UTC form, which costs almost nothing, gives the same answers.
    full[c] = col.map(function (x) { var v = x[0]; return dt ? (store_isDate_(v) ? v.toISOString() : String(v === undefined || v === null ? '' : v)) : v; });
    timing_('in_fc_' + (j + 1), Date.now() - tC);
  });
  if (fullCols && fullCols.length) timing_('in_full_cols', Date.now() - tFull);
  var tText = Date.now(), text = store_rowsText_(rows);
  timing_('in_text', Date.now() - tText);
  return { file: file, kind: 'sheet', tab: sh, text: text, size: text.length, header: head, records: records,
           rowNums: nums, width: w, lastRow: lr, shown: rows, types: types,
           tail: true, tailFrom: from, full: full, complete: from === 2, headKey: hk, headFresh: !kh };
}
/* HEADER KEPT 6 HOURS (1.5.103, 18 Dec 2026; live 1.5.88: the job log's tail read made 6 sheet calls on a cold save, 5
 * warm, two of them the column count and the header row). While HEAD_KEEP_ is set (Sink.gs appendRead_, a job-log add),
 * the tail read keeps the header row 6 hours under 'sheethead:' + title with the file's id, and uses it in place of the
 * header read while the id matches. 1.5.103 (overseer 18 Dec 2026): the column count when it was kept is kept with it;
 * the count is still asked on each read and a different count drops the kept header and reads row 1 again (below). The write's pre-check (store_tailSame_) still reads row 1 at the
 * header's width before any row is written, so a header changed by hand inside that width is refused with nothing
 * written; the refusal drops the kept header (store_headSuspect_), so the next save reads row 1 again and gets the plain
 * HEADER_MISMATCH. Add new fields (store_addColumns_) drops it too. A column added by hand AFTER the last one changes the
 * column count, so it is seen on the very next save (a kept header without its count is not used). */
var HEAD_KEEP_ = false, HEAD_KEEP_S_ = 21600;
function store_headKey_(title) { return 'sheethead:' + title; }
/** The tables whose header the tail read keeps (their keys join the save's opening cache trip). */
function store_headKeepTitles_() { return ['check_log', 'area_reading'].filter(function (k) { return TABLES[k]; }).map(function (k) { return TABLES[k].file; }); }   // 19 Dec 2026 (overseer): area_reading too, same guards
function store_headDrop_(title) { try { var c = store_cache_(); if (c) c.remove(store_headKey_(title)); } catch (e) { /* it lapses in 6 hours */ } }
/** Warm-up (Admin.gs 9; 1.5.103, overseer 18 Dec 2026): each kept-header table's filter checked under its 6-hour mark
 *  (store_noteFilter_, asked only when the mark has lapsed) and its header row read and kept again, with the column count,
 *  so the first save after a quiet night finds both. Adds the parts' times to `out` (filter_ms, head_ms; numbers only). */
function store_warmHeads_(out) {
  out.filter_ms = 0; out.head_ms = 0;
  var seenWas = STORE_FILTER_SEEN_;
  STORE_FILTER_SEEN_ = {};   // this run asks each table once, like a request
  try {
    store_headKeepTitles_().forEach(function (title) {
      var file = store_findOne_(title);
      if (!file || !store_isSheet_(file)) return;
      var sh = SpreadsheetApp.openById(file.getId()).getSheets()[0], tF = Date.now();
      store_noteFilter_(sh, file.getName());
      var tH = Date.now(); out.filter_ms += tH - tF;
      var lc = sh.getLastColumn(), head = lc ? sh.getRange(1, 1, 1, lc).getDisplayValues()[0].slice() : [];
      while (head.length && head[head.length - 1] === '') head.pop();
      if (head.length && head.length === lc) CacheService.getScriptCache().put(store_headKey_(title), JSON.stringify({ id: file.getId(), h: head, lc: lc }), HEAD_KEEP_S_);
      out.head_ms += Date.now() - tH;
    });
  } finally { STORE_FILTER_SEEN_ = seenWas; }
}
/** A refusal that may come from a changed header: a read that used (or kept) a header drops it. */
function store_headSuspect_(read) { if (read && read.headKey) store_headDrop_(String(read.headKey).slice('sheethead:'.length)); }

/* 20 Dec 2026 (overseer): late-slot targeted check. The rows of one room, found by a search of column `col` (whole cell,
 * exact case) over every data row of a tail read, and only those rows read, one read per run of rows close together.
 * Returns {full: {c: [values of the found rows]}, rows}, values as store_readTail_ gives its whole columns. Throws on
 * anything unexpected (a failed search, a found row whose cell is not `val` when read, a row read that holds `val` but
 * was not found, a count that does not add up, more runs than STORE_LATE_RUNS_MAX_): the caller then reads every row. */
var STORE_LATE_GAP_ = 4, STORE_LATE_RUNS_MAX_ = 40;
function store_findRowsCols_(read, col, val, cols) {
  var j = read.header.indexOf(col), lr = read.lastRow, sh = read.tab, w = read.width, types = read.types, want = String(val);
  if (j < 0 || !sh || !lr || !w || want === '') throw new Error('late check: nothing to search');
  var full = {}, rows = 0;
  cols.forEach(function (c) { full[c] = []; });
  if (lr < 2) return { full: full, rows: 0 };
  var hits = sh.getRange(2, j + 1, lr - 1, 1).createTextFinder(want).matchEntireCell(true).matchCase(true).findAll(), seen = {};
  var nums = hits.map(function (h) {
    var n = h.getRow();
    if (h.getColumn() !== j + 1 || n < 2 || n > lr || seen[n]) throw new Error('late check: an unexpected hit');
    seen[n] = 1; return n;
  }).sort(function (a, b) { return a - b; });
  var runs = [];
  nums.forEach(function (n) { var r = runs[runs.length - 1]; if (r && n - r.to <= STORE_LATE_GAP_ + 1) r.to = n; else runs.push({ from: n, to: n }); });
  if (runs.length > STORE_LATE_RUNS_MAX_) { timing_('late_runs', runs.length); throw new Error('late check: too many runs'); }
  var dts = (types || []).some(function (t) { return t === 'datetime'; });
  runs.forEach(function (r) {
    var len = r.to - r.from + 1, shown = sh.getRange(r.from, 1, len, w).getDisplayValues(), real = dts ? sh.getRange(r.from, 1, len, w).getValues() : null;
    for (var i = 0; i < len; i++) {
      var hit = !!seen[r.from + i], same = shown[i][j] === want;
      if (hit !== same) throw new Error('late check: the search and the rows read disagree');
      if (!hit) continue;
      rows++;
      cols.forEach(function (c) {
        var k = read.header.indexOf(c);
        if (k < 0) return;   // as a whole-column read: a column the sheet lacks has no values
        var v = types && types[k] === 'datetime' ? real[i][k] : shown[i][k];
        full[c].push(types && types[k] === 'datetime' ? (store_isDate_(v) ? v.toISOString() : String(v === undefined || v === null ? '' : v)) : v);
      });
    }
  });
  if (rows !== nums.length) throw new Error('late check: rows read do not match the rows found');
  return { full: full, rows: rows };
}

/** Rows from..to of a Sheet tab as records, the same way store_readTail_ reads its tail (blank rows left out; a real date
 *  in a datetime column as London ISO text). Returns {rows, nums, records}. */
function store_readBlock_(sh, head, w, types, from, to) {
  var rows = [], nums = [], realRows = [], tConv = 0;
  if (to >= from) {
    // 2 Dec 2026 (a 3,000-row recent read of the temperatures took 104 s and nothing said where): in_rows is the shown
    // values of the block, in_dates the real dates of its date columns. Both sit inside the read or save step.
    var tRows = Date.now();
    var block = sh.getRange(from, 1, to - from + 1, w).getDisplayValues();
    timing_('in_rows', Date.now() - tRows);
    var tDates = Date.now(), real = {};
    if (types) types.forEach(function (t, j) {
      if (t === 'datetime') real[j] = sh.getRange(from, j + 1, to - from + 1, 1).getValues();
    });
    timing_('in_dates', Date.now() - tDates);
    tConv = Date.now();
    block.forEach(function (r, i) {
      if (r.every(function (x) { return x === ''; })) return;
      rows.push(r.slice()); nums.push(from + i);
      var rr = {}; for (var j in real) { var v = (real[j][i] || [])[0]; rr[j] = store_isDate_(v) ? store_isoOf_(v) : null; }
      realRows.push(rr);
    });
  }
  var records = rows.map(function (r, k) {
    var o = {};
    for (var i = 0; i < w; i++) o[head[i]] = realRows[k][i] !== undefined && realRows[k][i] !== null ? realRows[k][i] : (r[i] === undefined ? '' : r[i]);
    for (i = 0; i < w; i++) if (HEADER_NAMED_BLANK_[head[i]] === true && head.indexOf('') < 0) o[''] = o[head[i]];
    return o;
  });
  if (tConv) timing_('in_convert', Date.now() - tConv);   // London dates and records from the rows read
  return { rows: rows, nums: nums, records: records };
}
/** KEEP THE TAIL (1 Dec 2026: a read reaching past the newest rows read the tail, threw it away and read the whole sheet
 *  again; the staff Temperatures year view did this every time, ~31,000 rows). Completes a tail read by reading only the
 *  rows above it: every row of the table, in sheet order, each read once. */
function store_completeTail_(t) {
  if (!t || !t.tail || t.complete) return t;
  var up = store_readBlock_(t.tab, t.header, t.width, t.types, 2, t.tailFrom - 1);
  return { file: t.file, kind: 'sheet', tab: t.tab, header: t.header, records: up.records.concat(t.records),
           width: t.width, lastRow: t.lastRow, types: t.types, tail: false, complete: true };
}

/* FAST APPEND CHECKS (16 Nov 2026: saves took about 25 s each and a second person got "Someone else is saving").
 * An append used to read the WHOLE tab three times (once to read, once before writing, once after). The temperature
 * log is over 30,000 rows, so the lock was held for most of that time. Now, after the one full read, an append checks
 * only what an append can disturb: the row count, the header row and the last row before writing, then reads back
 * just the new rows and the row above them. A row ADDED by anyone between read and write still stops the save
 * (CHANGED_DURING_WRITE). In-place edits (owner edit) keep the full whole-tab checks. */
function store_rowShown_(sh, rowNum, w) { return csvLine_(sh.getRange(rowNum, 1, 1, w).getDisplayValues()[0]); }
/** After an append: the new rows as shown, and is the row above them still as read? One read when the row above sits
 *  right on top of them (9 Dec 2026: one getRange, not two); the same answer as two reads. */
function store_backShown_(sh, read, at, n, w) {
  var sh2 = read.shown, last = read.rowNums[read.rowNums.length - 1], want = sh2.length < 2 ? null : csvLine_(sh2[sh2.length - 1]);
  if (want !== null && last === at - 1) { var v = sh.getRange(last, 1, n + 1, w).getDisplayValues(); return { ok: csvLine_(v[0]) === want, back: v.slice(1) }; }
  return { ok: want === null || store_rowShown_(sh, last, w) === want, back: sh.getRange(at, 1, n, w).getDisplayValues() };
}
/** Is the tab still exactly as read where an append could disturb it: same last row, same header, same last row text? */
function store_tailSame_(sh, read) {
  if (sh.getLastRow() !== read.lastRow) return false;
  var w = read.width, shown = read.shown || [];
  if (!shown.length) return true;
  if (store_rowShown_(sh, 1, w) !== csvLine_(shown[0])) return false;
  var lastNum = read.rowNums[read.rowNums.length - 1];
  return shown.length < 2 || store_rowShown_(sh, lastNum, w) === csvLine_(shown[shown.length - 1]);
}

/* PRE-CHECK WITHOUT A SECOND HEADER READ (1.5.103 W1, overseer 18 Dec 2026). The pre-check before an append (not the
 * check after a failed write, which keeps store_tailSame_) does not read row 1 again when this save's own tail read read
 * it, inside the same lock, moments before (headFresh). A save that used the kept header (Store.gs HEADER KEPT 6 HOURS)
 * still reads row 1 here, which is how a header changed by hand is caught. */
/* ONE READ FOR THE ROW COUNT AND THE LAST ROW (1.5.103 W2, overseer 18 Dec 2026): the row count and the last row as read
 * are checked in ONE read of rows lastRow..lastRow+1: "same" means row lastRow is exactly as read and row lastRow+1 is
 * empty across the table's columns (a row added by hand below the last row is refused, CHANGED_DURING_WRITE). A sheet
 * with no row below its last row in the grid reads its last row alone (below). */
function store_preSame_(sh, read) {
  var w = read.width, shown = read.shown || [], nums = read.rowNums || [];
  var lastNum = nums[nums.length - 1];
  if (!shown.length || lastNum !== read.lastRow) return store_tailSame_(sh, read);
  var v = null;
  try { v = sh.getRange(lastNum, 1, 2, w).getDisplayValues(); }
  catch (e) {
    // 1.5.103 (model drill 18 Dec 2026: a save grows a full grid by exactly one row, so the job log is usually full to its
    // grid's last row and the two-row range does not exist). No row below in the grid means none was added below (a row
    // added by hand grows the grid, and then the two-row read above works): the last row alone is read, one read.
    // 1.5.103 (review 19 Dec 2026): only a grid that truly ends at the last row takes this; any other failure of the
    // two-row read (a passing Sheets error) gets the full check, so a row added by hand below is never missed
    var full = false;
    try { full = sh.getMaxRows() <= lastNum; } catch (e3) { full = false; }
    if (full) read.maxRows = lastNum;   // the write grows the grid from this answer, without asking again
    if (!full) return store_tailSame_(sh, read);
    try { v = [sh.getRange(lastNum, 1, 1, w).getDisplayValues()[0], []]; } catch (e2) { return false; }   // rows removed by hand: changed
  }
  if (csvLine_(v[0]) !== csvLine_(shown[shown.length - 1])) return false;
  if (v[1].some(function (x) { return x !== ''; })) return false;
  if (!read.headFresh && lastNum !== 1 && store_rowShown_(sh, 1, w) !== csvLine_(shown[0])) return false;   // W1: only when this save did not read row 1
  return true;
}

/** Same as the CSV append, for a Sheet. `read` is store_readSheet_ taken inside the same lock.
 *  7 Dec 2026 (live 1.5.38: write took 1.0-3.9 s and nothing said where): in_pre_check, in_set, in_flush and in_readback
 *  sit inside write. Timing only; the same Sheets calls as before. */
function store_appendSheet_(title, rowValues, read) {
  var sh = read.tab, tPre = Date.now();
  var same = store_preSame_(sh, read);   // 1.5.103 W1
  timing_('in_pre_check', Date.now() - tPre);
  if (!same) {
    store_headSuspect_(read);   // 1.5.103: row 1 may be what changed
    throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was saved. Try again.');
  }
  var w = read.width, vals = rowValues.slice(0, w).map(function (v) { return v === null || v === undefined ? '' : String(v); });
  while (vals.length < w) vals.push('');
  var at = read.lastRow + 1, tSet = Date.now();
  var rg = store_rangeGrow_(sh, at, 1, w, read.maxRows), typed = store_typedRows_([vals], read.types);
  if (read.types) rg.setNumberFormats(typed.formats); else rg.setNumberFormat('@');
  rg.setValues(read.types ? typed.values : [vals]);
  var tFlush = Date.now();
  timing_('in_set', tFlush - tSet);
  SpreadsheetApp.flush();
  var tBack = Date.now();
  timing_('in_flush', tBack - tFlush);
  // read back only the new row and the row above it (see FAST APPEND CHECKS)
  var bk = store_backShown_(sh, read, at, 1, w), newShown = bk.back[0];
  if (sh.getLastRow() === at && bk.ok) {
    if (!read.types) { if (csvLine_(newShown) === csvLine_(vals)) { timing_('in_readback', Date.now() - tBack); return read.text + csvLine_(vals) + '\r\n'; } }
    else if (store_sameTyped_(rg.getValues(), typed.values)) { timing_('in_readback', Date.now() - tBack); return read.text + csvLine_(newShown) + '\r\n'; }   // exactly the numbers and dates sent
  }
  timing_('in_readback', Date.now() - tBack);
  var restored = false;
  try {
    if (sh.getLastRow() === at) sh.deleteRow(at);
    else sh.getRange(at, 1, 1, w).clearContent();
    SpreadsheetApp.flush();
    restored = store_tailSame_(sh, read);
  } catch (e) { restored = false; }
  throw err_('VERIFY_FAILED',
    restored
      ? 'The table did not read back as expected after saving, so the added row was taken out again and nothing was saved. Try again; if it repeats, tell ' + ownerName_() + '.'
      : 'The table did not read back as expected after saving AND taking the row out again could not be confirmed. Tell ' + ownerName_() + ' now; do not save again. The earlier version is in the Sheet\'s version history.',
    { restored: restored, file: title });
}

/** Same as the CSV in-place edit, for a Sheet: ONE row's values change, every other cell must be identical.
 * 27 Nov 2026 (a one-row edit such as a gallery link_end took 19-60 s): the whole tab used to be read twice more, once
 * before writing and once after. Now, like FAST APPEND CHECKS, only what this edit can disturb is checked: the row
 * count, the header row, the target row (and the rows next to it) must still be exactly as read before writing, and
 * after writing the target row must read back as sent and its neighbours, header and row count must be unchanged.
 * A changed target row still stops the edit (CHANGED_DURING_WRITE); a failed read-back still puts the old values back. */
function store_editRowsSame_(sh, read, index, skipTarget) {
  if (sh.getLastRow() !== read.lastRow) return false;
  var w = read.width, shown = read.shown || csvRecordsRows_(read), nums = read.rowNums;
  var check = [0, index, index + 1, index + 2];
  for (var k = 0; k < check.length; k++) {
    var i = check[k];
    if (i < 0 || i >= shown.length || (k > 0 && i === 0) || (skipTarget && i === index + 1)) continue;
    if (store_rowShown_(sh, nums[i], w) !== csvLine_(shown[i])) return false;
  }
  return true;
}

function store_replaceSheetRow_(title, index, rowValues, read) {
  if (read.tail) throw err_('UNEXPECTED_LAYOUT', title + ' was read in part, so nothing was changed. Try again.');
  if (index < 0 || index >= read.records.length || !read.rowNums || read.rowNums.length !== read.records.length + 1) {
    throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the edit cannot handle safely, so nothing was changed.');
  }
  var sh = read.tab;
  if (!store_editRowsSame_(sh, read, index, false)) {
    throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
  }
  var rowNum = read.rowNums[index + 1], w = read.width;
  var vals = rowValues.slice(0, w).map(function (v) { return v === null || v === undefined ? '' : String(v); });
  while (vals.length < w) vals.push('');
  var rg = sh.getRange(rowNum, 1, 1, w), typed = store_typedRows_([vals], read.types);
  var old = read.types ? rg.getValues() : rg.getDisplayValues(), oldFmt = read.types ? rg.getNumberFormats() : null;
  if (read.types) rg.setNumberFormats(typed.formats); else rg.setNumberFormat('@');
  rg.setValues(read.types ? typed.values : [vals]);
  SpreadsheetApp.flush();
  var rows = (read.shown || csvRecordsRows_(read)).slice();
  // read back the target row only, plus the header, its neighbours and the row count
  var back = rg.getDisplayValues()[0];
  if (store_editRowsSame_(sh, read, index, true) &&
      (read.types ? store_sameTyped_(rg.getValues(), typed.values) : csvLine_(back) === csvLine_(vals))) {
    rows[index + 1] = read.types ? back : vals;
    return store_rowsText_(rows);
  }
  var restored = false;
  try {
    if (oldFmt) rg.setNumberFormats(oldFmt);
    rg.setValues(old); SpreadsheetApp.flush();
    restored = store_editRowsSame_(sh, read, index, false);
  } catch (e) { restored = false; }
  throw err_('VERIFY_FAILED',
    restored
      ? 'The table did not read back as expected after the edit, so the old values were put back and nothing was changed. Try again; if it repeats, tell ' + ownerName_() + '.'
      : 'The table did not read back as expected after the edit AND putting the old values back could not be confirmed. Tell ' + ownerName_() + ' now. The earlier version is in the Sheet\'s version history.',
    { restored: restored, file: title });
}

/** The rows a Sheet read was made from (header first), rebuilt from the read so nothing is fetched again. */
function csvRecordsRows_(read) {
  return [read.header.slice()].concat(read.records.map(function (rec) { return read.header.map(function (h) { return rec[h]; }); }));
}

/* READ ONCE PER SAVE (28 Nov 2026: live check_log saves took 17-37 s, 10-25 s of it untimed). A Present save opened the
 * same small lists several times (check types twice, check settings up to four times, the dog-room list once more).
 * While one table save runs (READ_ONCE_ set by doPost around sinkHandle_), a list that the save only READS is opened
 * once and the same read is used again. The table being written is never read this way. Outside a save, nothing
 * changes: store_readOnce_ is store_read_. */
var READ_ONCE_ = null;
function store_readOnce_(title, must) {
  if (!READ_ONCE_) return store_read_(title, must);
  if (!Object.prototype.hasOwnProperty.call(READ_ONCE_, title)) READ_ONCE_[title] = store_read_(title, false);
  if (!READ_ONCE_[title] && must) return store_read_(title, true);   // says plainly that it is missing
  return READ_ONCE_[title];
}
/** A table that is written during the save is read fresh afterwards. */
function store_forget_(title) { if (READ_ONCE_) { delete READ_ONCE_[title]; delete READ_ONCE_['tail\u0000' + title]; } }   // 1.5.72: and its last-rows read

/** Read a table (Google Sheet or CSV). If `must` and it is missing, say so plainly. */
function store_read_(title, must) {
  var file = store_findOne_(title);
  if (!file) {
    if (must) throw err_('FILE_MISSING', title + ' does not exist yet. ' + OwnerName_() + ' needs to create it before this can be saved.');
    return null;
  }
  if (store_isSheet_(file)) return store_readSheet_(file);
  var tB = Date.now();
  var text = file.getBlob().getDataAsString('UTF-8');
  timing_('in_blob', Date.now() - tB);   // a CSV list's text from Drive (3 Dec 2026)
  var parsed = csvRecords_(text);
  return { file: file, text: text, size: file.getSize(), header: parsed.header, records: parsed.records };
}

/* A column the save system keeps unnamed ('') may carry one of these names in the live header (named area_reading's
   7th column variance_c on 15 Nov 2026). Either state is accepted; any other change still stops the save. */
var HEADER_NAMED_BLANK_ = { variance_c: true };
function sameHeader_(a, b) {
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && !(b[i] === '' && HEADER_NAMED_BLANK_[a[i]] === true)) return false;
  return true;
}

/** SHA-256 of a piece of text, as hex. Used to prove a file is unchanged, not just the same size. */
function textHash_(text) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

/**
 * Append one row. `title` must be on the allow-list. `read` is the result of
 * store_read_ taken inside the same lock.
 *
 * Safety, in order:
 *  1. file header must be exactly what the sink expects
 *  2. just before writing, the file is read again and its HASH must equal the hash of what we read
 *     earlier (so a same-size edit is caught too)
 *  3. write, then read back: the hash must equal the hash of the text we meant to write, and every
 *     old byte must still be there
 *  4. if step 3 fails, the EXACT old text is written back and checked by hash. The error says whether
 *     the restore worked. The caller logs it in the approvals queue.
 */
/** Several rows in one write: all of them are saved or none are. Same guards and read-back as store_append_. */
function store_appendMany_(title, expectedHeader, rows, read) {
  // 8 Dec 2026 (live 1.5.44: list saves showed none of the steps before the write that store_append_ times): the same
  // in_forget and in_allowed, summed per request. rows_written counts the rows each append wrote, once it is written
  // (a count, not ms, so it is set directly, never through timing_). Timing only: the same calls in the same order.
  if (rows) rows.forEach(function (r) { store_stripPerson_(expectedHeader, r); });
  var tForget = Date.now();
  store_lookupForget_(title);   // its remembered lookup sets are stale from now (SAFE ON A MISS)
  store_forget_(title);
  var tAllowed = Date.now();
  timing_('in_forget', tAllowed - tForget);
  var allowed = allowedFiles_();
  timing_('in_allowed', Date.now() - tAllowed);
  if (allowed.indexOf(title) < 0) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  if (rows && rows.some(function (r) { return visRowRefused_(title, expectedHeader, r); })) throw err_('NOT_ALLOWED', 'Only what an outside viewer sees of ' + BLD.PRODUCT_SCORES_NAME + ' can be set here. Staff and owner access is not changed from the app.');   // hard lock (Specs.gs)
  if (!sameHeader_(read.header, expectedHeader)) {
    store_headSuspect_(read);   // 1.5.103: a kept header is dropped with the refusal
    throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was saved. ' + OwnerName_() + ' needs to check the file header.');
  }
  if (read.kind === 'sheet') return store_rowsWritten_(rows, store_appendManySheet_(title, rows, read));
  var file = read.file, before = read.text, beforeHash = textHash_(before);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== beforeHash) throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was saved. Try again.');
  var eol = csvEol_(before), base = before;
  if (base.length && !/(\r\n|\n)$/.test(base)) base += eol;
  var after = base + rows.map(function (r) { return csvLine_(r) + eol; }).join('');
  return store_rowsWritten_(rows, store_commit_(file, title, before, beforeHash, after, function (check) { return check.indexOf(before) === 0; }));
}
/** Runs after the append returned (a write that throws is not counted); passes its answer through unchanged. */
function store_rowsWritten_(rows, out) {
  if (SAVE_TIMING_) SAVE_TIMING_.rows_written = (SAVE_TIMING_.rows_written || 0) + rows.length;
  return out;
}

function store_appendManySheet_(title, rows, read) {
  var sh = read.tab, tPre = Date.now();
  var same = store_preSame_(sh, read);   // 1.5.103 W1
  timing_('in_pre_check', Date.now() - tPre);
  if (!same) { store_headSuspect_(read); throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was saved. Try again.'); }   // 1.5.103
  var w = read.width, n = rows.length, at = read.lastRow + 1, tSet = Date.now();
  var vals = rows.map(function (r) { var v = r.slice(0, w).map(function (x) { return x === null || x === undefined ? '' : String(x); }); while (v.length < w) v.push(''); return v; });
  var rg = store_rangeGrow_(sh, at, n, w, read.maxRows), typed = store_typedRows_(vals, read.types);
  if (read.types) rg.setNumberFormats(typed.formats); else rg.setNumberFormat('@');
  rg.setValues(read.types ? typed.values : vals);
  var tFlush = Date.now();
  timing_('in_set', tFlush - tSet);
  SpreadsheetApp.flush();
  var tBack = Date.now();
  timing_('in_flush', tBack - tFlush);
  // read back only the new rows and the row above them (see FAST APPEND CHECKS)
  var bk = store_backShown_(sh, read, at, n, w), back = bk.back;
  if (sh.getLastRow() === at + n - 1 && bk.ok) {
    if (!read.types) {
      if (back.map(csvLine_).join('\n') === vals.map(csvLine_).join('\n')) { timing_('in_readback', Date.now() - tBack); return read.text + vals.map(function (v) { return csvLine_(v) + '\r\n'; }).join(''); }
    } else if (store_sameTyped_(rg.getValues(), typed.values)) { timing_('in_readback', Date.now() - tBack); return read.text + back.map(function (v) { return csvLine_(v) + '\r\n'; }).join(''); }
  }
  timing_('in_readback', Date.now() - tBack);
  var restored = false;
  try {
    for (var i = n - 1; i >= 0; i--) { if (sh.getLastRow() === at + i) sh.deleteRow(at + i); else sh.getRange(at + i, 1, 1, w).clearContent(); }
    SpreadsheetApp.flush();
    restored = store_tailSame_(sh, read);
  } catch (e) { restored = false; }
  throw err_('VERIFY_FAILED', restored
    ? 'The table did not read back as expected after saving, so the added rows were taken out again and nothing was saved. Try again; if it repeats, tell ' + ownerName_() + '.'
    : 'The table did not read back as expected after saving and could not be put back. Do not save again. Tell ' + ownerName_() + '.');
}

function store_authorship_(s) {
  s = String(s == null ? '' : s);
  s = s.replace(/\s*\((?:written|imported|entered|recorded|saved|added|created|generated)\s+by\s+[^)]*\)/gi, '');
  s = s.replace(/\s*\(\s*via\s+[^)]*\)/gi, '');
  return s.replace(/[ \t]{2,}/g, ' ').trim();
}
function store_personCol_(name) {
  return /(?:^|_)by$|^who$|^attributed_to$/.test(String(name || ''));
}
function store_stripPerson_(header, values) {
  if (!header || !values) return;
  var n = header.length < values.length ? header.length : values.length, i;
  for (i = 0; i < n; i++) {
    if (store_personCol_(header[i]) && values[i] != null && values[i] !== '') values[i] = store_authorship_(values[i]);
  }
}

function store_append_(title, expectedHeader, rowValues, read) {
  // 8 Dec 2026 (live 1.5.43: about 0.74 s of a 1.7 s write was outside the four timed steps of the sheet write): the two
  // steps before it are timed too. Timing only: the same calls in the same order, the same answer.
  store_stripPerson_(expectedHeader, rowValues);
  var tForget = Date.now();
  store_lookupForget_(title);   // its remembered lookup sets are stale from now (SAFE ON A MISS)
  store_forget_(title);
  var tAllowed = Date.now();
  timing_('in_forget', tAllowed - tForget);
  var allowed = allowedFiles_();
  timing_('in_allowed', Date.now() - tAllowed);
  if (allowed.indexOf(title) < 0) {
    throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  }
  if (visRowRefused_(title, expectedHeader, rowValues)) {   // hard lock: never a staff, owner or platform row (Specs.gs)
    throw err_('NOT_ALLOWED', 'Only what an outside viewer sees of ' + BLD.PRODUCT_SCORES_NAME + ' can be set here. Staff and owner access is not changed from the app.');
  }
  if (!sameHeader_(read.header, expectedHeader)) {
    store_headSuspect_(read);   // 1.5.103: a kept header is dropped with the refusal
    throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was saved. ' + OwnerName_() + ' needs to check the file header.');
  }
  if (read.kind === 'sheet') return store_appendSheet_(title, rowValues, read);   // a tail read (store_readTail_) has the same shape
  var file = read.file;
  var before = read.text;
  var beforeHash = textHash_(before);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== beforeHash) {
    throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was saved. Try again.');
  }
  var eol = csvEol_(before);
  var base = before;
  if (base.length && !/(\r\n|\n)$/.test(base)) base += eol;
  var after = base + csvLine_(rowValues) + eol;
  return store_commit_(file, title, before, beforeHash, after, function (check) { return check.indexOf(before) === 0; });
}

/**
 * Write `after`, read it back, prove it is exactly what was meant (hash) and that `unchangedOk(check)` holds
 * (every byte that must not change did not). If not, put the EXACT old text back and say whether that worked.
 */
function store_commit_(file, title, before, beforeHash, after, unchangedOk) {
  var afterHash = textHash_(after);
  file.setContent(after);
  var check = file.getBlob().getDataAsString('UTF-8');
  if (textHash_(check) !== afterHash || !unchangedOk(check)) {
    var restored = false;
    try {
      file.setContent(before);
      restored = textHash_(file.getBlob().getDataAsString('UTF-8')) === beforeHash;
    } catch (e) { restored = false; }
    throw err_('VERIFY_FAILED',
      restored
        ? 'The file did not read back as expected after saving, so the earlier text was put back exactly and nothing was saved. Try again; if it repeats, tell ' + ownerName_() + '.'
        : 'The file did not read back as expected after saving AND putting the earlier text back could not be confirmed. Tell ' + ownerName_() + ' now; do not save again. The earlier version is in the file history.',
      { restored: restored, file: title });
  }
  return after;
}

/**
 * OWNER EDIT: replace ONE existing record in place. Called only from the owner-only approval page.
 * Same safeguards as an append: allow-list, exact header, hash of the file unchanged since it was read,
 * read-back by hash, exact restore on failure. In addition every byte OUTSIDE the replaced record must be
 * identical afterwards. No copy of the old record is kept by this script (Drive's own file history still is).
 * `index` is the position in read.records (0 = first data row).
 */
function store_replaceRow_(title, expectedHeader, index, rowValues, read) {
  store_lookupForget_(title);   // its remembered lookup sets are stale from now (SAFE ON A MISS)
  store_forget_(title);
  if (allowedFiles_().indexOf(title) < 0 || title === BLD.PENDING_FILE || appendOnly_(title)) {
    throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  }
  if (!sameHeader_(read.header, expectedHeader)) {
    throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was changed. ' + OwnerName_() + ' needs to check the file header.');
  }
  if (read.kind === 'sheet') return store_replaceSheetRow_(title, index, rowValues, read);
  var file = read.file, before = read.text, beforeHash = textHash_(before);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== beforeHash) {
    throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
  }
  var spans = csvSpans_(before);
  if (spans.length !== read.records.length + 1 || index < 0 || index >= read.records.length) {
    throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the edit cannot handle safely, so nothing was changed.');
  }
  var sp = spans[index + 1];
  var head = before.slice(0, sp.start), tail = before.slice(sp.end);
  var after = head + csvLine_(rowValues) + tail;
  return store_commit_(file, title, before, beforeHash, after, function (check) {
    return check.slice(0, head.length) === head && check.slice(check.length - tail.length) === tail;
  });
}

/**
 * OWNER DELETE (17 Nov 2026): take ONE existing record out of a table for good. Same safeguards as the in-place
 * edit: allow-list, exact header, unchanged since read, read-back by hash, exact restore on failure; every other record
 * must be byte-identical afterwards. `index` is the position in read.records (0 = first data row).
 */
/**
 * DELETE ONE ROW BY ID, WITHOUT READING THE WHOLE TABLE (3 Dec 2026: an owner correction on the 31,285-row temperature log
 * read the whole sheet before and after its delete and ran for minutes inside the save lock). For a Sheet: the header and
 * the id column are read (one call each); the row with that id must be the only one and belong to this kennel; `mustHave`
 * (the correction's own id) must be in the table too. `before(record)` runs first (the copy kept before deleting). After
 * the delete the table must have one row fewer, and the rows either side of the gap must be the ones that were either side
 * of the deleted row; otherwise the row is put back and VERIFY_FAILED says whether that was confirmed.
 * Returns 'deleted', 'not found' (no such row for this kennel) or 'no correction' (mustHave is not there).
 * A CSV file (small tables) uses the full read and store_deleteRow_ as before.
 */
function store_deleteRowById_(title, expectedHeader, id, tenant, mustHave, before) {
  if (appendOnly_(title)) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');   // hard lock (Specs.gs)
  var file = store_findOne_(title);
  if (!file) throw err_('FILE_MISSING', title + ' does not exist.');
  if (!store_isSheet_(file)) {
    var read = store_read_(title, true), idx = -1;
    if (mustHave && !read.records.some(function (r) { return r.id === mustHave && r.tenant_id === tenant; })) return 'no correction';
    read.records.forEach(function (r, i) { if (idx < 0 && r.id === id && r.tenant_id === tenant) idx = i; });
    if (idx < 0) return 'not found';
    if (before) before(read.records[idx]);
    store_deleteRow_(title, expectedHeader, idx, read);
    return 'deleted';
  }
  if (allowedFiles_().indexOf(title) < 0 || title === BLD.PENDING_FILE || appendOnly_(title)) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  store_lookupForget_(title);   // 1.5.63: every write path marks its table (the CSV way above goes through store_deleteRow_)
  store_forget_(title);
  var sh = store_tab_(file), lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 2 || !lc) return mustHave ? 'no correction' : 'not found';
  var head = sh.getRange(1, 1, 1, lc).getDisplayValues()[0].slice();
  while (head.length && head[head.length - 1] === '') head.pop();
  if (!sameHeader_(head, expectedHeader)) throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was changed.');
  var w = head.length, idCol = head.indexOf('id') + 1;
  if (idCol < 1) throw err_('UNEXPECTED_LAYOUT', title + ' has no id column, so nothing was changed.');
  var ids = sh.getRange(2, idCol, lr - 1, 1).getDisplayValues().map(function (x) { return String(x[0]); });
  if (mustHave && ids.indexOf(mustHave) < 0) return 'no correction';
  var at = [];
  ids.forEach(function (v, i) { if (v === id) at.push(i); });
  if (at.length > 1) throw err_('UNEXPECTED_LAYOUT', title + ' has ' + at.length + ' rows with the id ' + id + ', so nothing was changed.');
  if (!at.length) return 'not found';
  var i0 = at[0], rowNum = i0 + 2, types = store_typesFor_(file.getName(), head);
  var rec = store_readBlock_(sh, head, w, types, rowNum, rowNum).records[0];
  if (!rec || rec.tenant_id !== tenant) return 'not found';
  var old = sh.getRange(rowNum, 1, 1, w).getValues();
  var prevId = i0 > 0 ? ids[i0 - 1] : null, nextId = i0 + 1 < ids.length ? ids[i0 + 1] : null;
  if (before) before(rec);
  sh.deleteRow(rowNum); SpreadsheetApp.flush();
  var cellId = function (n) { return n >= 2 && n <= sh.getLastRow() ? String(sh.getRange(n, idCol, 1, 1).getDisplayValues()[0][0]) : null; };
  var ok = sh.getLastRow() === lr - 1 && (prevId === null || cellId(rowNum - 1) === prevId) && (nextId === null || cellId(rowNum) === nextId);
  if (ok) return 'deleted';
  var restored = false;
  try {
    if (cellId(rowNum) === id && sh.getLastRow() === lr) restored = true;   // the row was never removed: nothing to put back
    else if (typeof sh.insertRowBefore === 'function') {
      sh.insertRowBefore(rowNum); sh.getRange(rowNum, 1, 1, w).setValues(old); SpreadsheetApp.flush();
      restored = cellId(rowNum) === id && sh.getLastRow() === lr;
    }
  } catch (e) { restored = false; }
  throw err_('VERIFY_FAILED', restored
    ? 'The table did not read back as expected after the delete, so the row was put back and nothing was changed. Try again; if it repeats, tell ' + ownerName_() + '.'
    : 'The table did not read back as expected after the delete AND putting the row back could not be confirmed. Tell ' + ownerName_() + ' now. The earlier version is in the Sheet\'s version history.',
    { restored: restored, file: title });
}

function store_deleteRow_(title, expectedHeader, index, read) {
  store_lookupForget_(title);   // a removed row: its lookup sets and settings copy are stale from now (SAFE ON A MISS)
  store_forget_(title);
  if (allowedFiles_().indexOf(title) < 0 || title === BLD.PENDING_FILE || appendOnly_(title)) {
    throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  }
  if (!sameHeader_(read.header, expectedHeader)) {
    throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was changed. ' + OwnerName_() + ' needs to check the file header.');
  }
  if (index < 0 || index >= read.records.length) {
    throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the delete cannot handle safely, so nothing was changed.');
  }
  if (read.kind === 'sheet') {
    if (read.tail) throw err_('UNEXPECTED_LAYOUT', title + ' was read in part, so nothing was changed. Try again.');
    var sh = read.tab, beforeHash = textHash_(read.text);
    if (textHash_(store_rowsText_(store_sheetRows_(sh).rows)) !== beforeHash) {
      throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
    }
    var rows = (read.shown || csvRecordsRows_(read)).slice(), rowNum = read.rowNums[index + 1], w = read.width;
    var old = sh.getRange(rowNum, 1, 1, w).getValues();
    rows.splice(index + 1, 1);
    sh.deleteRow(rowNum); SpreadsheetApp.flush();
    var want = textHash_(store_rowsText_(rows));
    if (textHash_(store_rowsText_(store_sheetRows_(sh).rows)) === want) return store_rowsText_(rows);
    var restored = false;
    try { sh.insertRowBefore(rowNum); sh.getRange(rowNum, 1, 1, w).setValues(old); SpreadsheetApp.flush();
      restored = textHash_(store_rowsText_(store_sheetRows_(sh).rows)) === beforeHash; } catch (e) { restored = false; }
    throw err_('VERIFY_FAILED', restored
      ? 'The table did not read back as expected after the delete, so the row was put back and nothing was changed. Try again; if it repeats, tell ' + ownerName_() + '.'
      : 'The table did not read back as expected after the delete AND putting the row back could not be confirmed. Tell ' + ownerName_() + ' now. The earlier version is in the Sheet\'s version history.',
      { restored: restored, file: title });
  }
  var file = read.file, before = read.text, bh = textHash_(before);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== bh) {
    throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
  }
  var spans = csvSpans_(before);
  if (spans.length !== read.records.length + 1) {
    throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the delete cannot handle safely, so nothing was changed.');
  }
  var sp = spans[index + 1], head = before.slice(0, sp.start), tail = before.slice(sp.next === undefined ? sp.end : sp.next);
  var after = head + tail;
  return store_commit_(file, title, before, bh, after, function (check) {
    return check.slice(0, head.length) === head && check.slice(check.length - tail.length) === tail && check.length === head.length + tail.length;
  });
}

/**
 * Create a header-only table. Used ONLY by adminCreateEmptyTables (from the editor).
 * A new table is a Google Sheet with the ".csv" name, every cell plain text, like the rest of BLD-app-tables.
 */
// `allowed` (Set up, 1.5.50): the files the code names for one switch, which may be made before that switch is on
/** A table's header row only (a Google Sheet reads row 1; a CSV list is read whole). null when the file is missing. */
function store_headerOf_(title) {
  var file = store_findOne_(title);
  if (!file) return null;
  if (!store_isSheet_(file)) return store_read_(title, true).header;
  var sh = store_tab_(file), lc = sh.getLastColumn();
  var head = lc ? sh.getRange(1, 1, 1, lc).getDisplayValues()[0].slice() : [];
  while (head.length && head[head.length - 1] === '') head.pop();
  return head;
}

/**
 * ADD NEW FIELDS (1.5.54): put `add` at the END of a table's header row. Nothing is reordered or removed and no row is
 * touched: in a Google Sheet the rows already there read the new cells as blank. A CSV list is changed only while it has
 * no rows. Owner Set up only, inside the save lock. The header must still be `header` just before the write, and must
 * read back as `header` + `add` after it.
 */
function store_addColumns_(title, header, add) {
  if (allowedFiles_().indexOf(title) < 0) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  store_lookupForget_(title);
  store_forget_(title);
  store_headDrop_(title);   // 1.5.103 HEADER KEPT 6 HOURS: a script path that adds columns drops the kept header first
  var file = store_findOne_(title), want = header.concat(add);
  if (!file) throw err_('FILE_MISSING', title + ' does not exist yet.');
  if (store_isSheet_(file)) {
    var sh = store_tab_(file), lc = sh.getLastColumn();
    var head = lc ? sh.getRange(1, 1, 1, lc).getDisplayValues()[0].slice() : [];
    while (head.length && head[head.length - 1] === '') head.pop();
    if (!sameHeader_(head, header)) throw err_('CHANGED_DURING_WRITE', title + ' changed while adding fields. Nothing was changed. Try again.');
    if (sh.getMaxColumns() < want.length) sh.insertColumnsAfter(sh.getMaxColumns(), want.length - sh.getMaxColumns());
    sh.getRange(1, header.length + 1, Math.max(sh.getMaxRows(), 1), add.length).setNumberFormat('@');
    sh.getRange(1, header.length + 1, 1, add.length).setValues([add]);
    SpreadsheetApp.flush();
    if (!sameHeader_(sh.getRange(1, 1, 1, want.length).getDisplayValues()[0], want)) {
      throw err_('VERIFY_FAILED', title + ' did not read back with the new fields. Check its first row before saving to it.', { file: title });
    }
    return want;
  }
  var read = store_read_(title, true);
  if (!sameHeader_(read.header, header)) throw err_('CHANGED_DURING_WRITE', title + ' changed while adding fields. Nothing was changed. Try again.');
  if (read.records.length) throw err_('NOT_ALLOWED', title + ' is a CSV list that already has rows, so fields cannot be added here. Nothing was changed.');
  store_commit_(file, title, read.text, textHash_(read.text), csvLine_(want) + csvEol_(read.text), function () { return true; });
  return want;
}

function store_createEmpty_(title, header, allowed) {
  if ((allowed || allowedFiles_()).indexOf(title) < 0) throw err_('FILE_NOT_ALLOWED', 'Not on the allow-list.');
  if (store_findOne_(title)) throw err_('ALREADY_EXISTS', title + ' already exists. Nothing was changed.');
  store_lookupForget_(title);   // 1.5.63: every write path marks its table (a new file has no copy, but the rule holds)
  var ss = SpreadsheetApp.create(title, 100, header.length), sh = ss.getSheets()[0];
  sh.setName(title.replace(/\.csv$/, ''));
  sh.getRange(1, 1, sh.getMaxRows(), header.length).setNumberFormat('@');
  sh.getRange(1, 1, 1, header.length).setValues([header]);
  SpreadsheetApp.flush();
  var file = DriveApp.getFileById(ss.getId());
  file.moveTo(store_folder_());
  store_rememberFile_(title, file);   // the next save finds it without a folder search
  return file;
}

/** Load id sets for the lookup tables a spec needs. Missing lookup file => null (honest "cannot check"). */
/**
 * SMALL LISTS READ ON EVERY SAVE (20 Nov 2026: the lookups and the kept-years row took 6-12 s of every save).
 * The rooms, thermometers, jobs and kept-years lists are remembered for up to 2 minutes, and only while the file's
 * Drive "last changed" time is the one they were read at, so an owner's edit is picked up on the next save once
 * Drive shows it, and never more than 2 minutes late. Returns { records } or null when the file does not exist.
 * A list too big to remember (over about 90 KB) is read every time, as before.
 */
// KEPT AS LONG AS THE WARM-UP KEEPS IT (4 Dec 2026, overseer yes; live: the hourly warm-up re-read 18 of 30 lists, 139.6 s,
// because every save wrote each lookup list's copy back with a 2-minute life, so by the next warm-up they had all gone, and
// the next save after that read the list again). A list's copy is checked against the file's change time on every use and
// any write by this script clears it at once, so a longer life changes nothing anyone sees. The check settings keep their
// own 10 minutes (store_readSetting_).
var SMALL_KEEP_S_ = 21600;
// SETTINGS TRUSTED 10 MINUTES (4 Dec 2026, owner yes via the overseer; live: in_updated 1.0-2.7 s on every check save,
// one Drive change-time call per list). trustSec: a copy this script wrote less than trustSec ago is used without asking
// Drive. Only the check settings pass it (store_readSetting_): they are set up in the app, whose writes clear the copy at
// once, so a hand edit in the sheet applies within 10 minutes, the documented rule. Lookup lists (dogs, rooms) never pass
// it and keep the change-time check. A copy carries when it was written (t); one without t is never trusted this way.
function store_readSmall_(title, keepSec, trustSec) {
  var file = store_findOne_(title);
  if (!file) return null;
  var cache = null, at = '', g = store_markOf_(title);   // 1.5.69: the write mark before anything is read
  var markOk = function (o) { return g !== null && (o.g || '0') === g; };
  if (trustSec) {
    try {
      var c0 = store_cache_(), h0 = c0 && c0.get('small:' + file.getId());
      // 7 Dec 2026 (TEST 1.5.38: a hand edit waited out the whole trust although this save's one search had its new change
      // time): inside the window the copy is used only if this save has not already been told, for free, that it changed.
      var known = LKAT_ && Object.prototype.hasOwnProperty.call(LKAT_, title) ? LKAT_[title] : null;
      if (h0) { var o0 = store_parseKept_('small:' + file.getId(), h0); if (o0.t && Date.now() - o0.t < trustSec * 1000 && o0.records && (known === null || known === o0.at) && markOk(o0)) return { records: o0.records, cached: true, trusted: true }; }
    } catch (e) { /* not trusted: check the change time below */ }
  }
  try { cache = store_cache_(); at = store_changeTime_(title, file); } catch (e) { cache = null; }   // Drive's last-change time (one search per save for lookup files)
  var key = 'small:' + file.getId();
  if (cache) {
    try {
      var tC = Date.now();
      var hit = cache.get(key);
      timing_('in_cache_get', Date.now() - tC);
      if (hit) {
        var o = store_parseKept_(key, hit);
        // 7 Dec 2026: an "unchanged" answer does not renew the trust (1.5.38 did; while Drive was late to report an edit
        // that could stretch the wait past 10 minutes). The trust runs from the last read only.
        if (o.at === at && markOk(o)) return { records: o.records, cached: true };
      }
    } catch (e) { /* unreadable: read the file */ }
  }
  var r = store_readOnce_(title, false);
  if (!r) return null;
  if (cache && at) {
    try { var text = JSON.stringify({ at: at, g: g, t: Date.now(), records: r.records }); if (g !== null && text.length < 90000) cache.put(key, text, keepSec || SMALL_KEEP_S_); }
    catch (e) { /* remembering is only a speed-up */ }
  }
  return { records: r.records };
}

function store_lookups_(spec, tenantId, fields) {
  // 22 Nov 2026 (a job save spent 7.7-12.8 s here): each list is read once per save, not once per lookup on it (the
  // job types were read 4 times), and a lookup only one field needs (onlyIfField) is skipped when the save does not
  // send that field (the whole job log was read for every job save, but only a note uses it). Callers that pass no
  // fields (edits) get every lookup, as before.
  // 1 Dec 2026 (a whole-site save spent 7.4 s here): the dog list is too big for the whole-records cache (90,000
  // characters), so it was read in full on every save. Each lookup's own small set (ids, or id -> one column) is now
  // kept in the script cache for 6 hours, under the file's last change time: a changed file is read again at once.
  // SAFE ON A MISS (1 Dec 2026): Drive can report a sheet's change up to half an hour late, so a remembered set is used
  // only when it holds every id this save sends for it. One it lacks (a dog or room added a moment ago) reads the file
  // again before anything is refused; and a write by this script clears the remembered sets of that table at once.
  var out = {}, got = {}, cache = store_cache_();
  var needed = (spec.lookups || []).filter(function (lk) { return !(lk.onlyIfField && fields && !String(fields[lk.onlyIfField] || '').trim()); });
  store_cachePrefetchFor_([], needed, tenantId);
  store_changeTimesFor_(needed.map(function (lk) { return lk.file; }));
  for (var i = 0; i < spec.lookups.length; i++) {
    var lk = spec.lookups[i];
    if (lk.onlyIfField && fields && !String(fields[lk.onlyIfField] || '').trim()) continue;
    var hit = store_lookupCached_(cache, lk, tenantId);
    if (hit.set && store_lookupHasAll_(hit.set, store_lookupWanted_(spec, lk, fields))) { out[lk.name] = hit.set; continue; }
    // TAIL FIRST (1.5.72, overseer): a lookup marked tailFirst whose kept set is not current, on a save that names its
    // ids, looks for them in the file's last rows first (the newest: an equipment test's values name the test saved a
    // moment before). Found: this save gets those rows only, never kept and never shared with another save or list item
    // (each call builds its own answer; out is this call's). Not found, or anything unclear: the full set, as before.
    if (lk.tailFirst && fields) {
      var wantT = store_lookupWanted_(spec, lk, fields), tailSet = wantT.length ? store_tailSet_(lk, tenantId) : null;
      if (tailSet && store_lookupHasAll_(tailSet, wantT)) {
        var part = {}; wantT.forEach(function (w) { part[w] = tailSet[w]; });
        out[lk.name] = part; timing_('lk_tail_hit', 1); continue;
      }
    }
    // a remembered set that lacks an id: the file itself is read (not the whole-records cache, which has the same lag)
    if (hit.set) { var fresh = store_readOnce_(lk.file, false); got[lk.file] = fresh ? { records: fresh.records } : null; }
    if (!Object.prototype.hasOwnProperty.call(got, lk.file)) got[lk.file] = store_readSmall_(lk.file);
    var r = got[lk.file];
    if (!r) { out[lk.name] = null; continue; }
    var set = {};
    r.records.forEach(function (rec) {
      if (!rec.tenant_id || rec.tenant_id === tenantId) set[rec[lk.idCol]] = lk.valCol ? (rec[lk.valCol] || true) : true;   // valCol: keep one column (e.g. a thermometer's area_id)
    });
    out[lk.name] = set;
    if (cache && hit.key && hit.at) {
      try { var text = JSON.stringify({ at: hit.at, set: set }); if (text.length < 90000) cache.put(hit.key, text, 21600); }
      catch (e) { /* remembering is only a speed-up */ }
    }
  }
  return out;
}
/** One lookup's id -> value from the file's last SAVE_TAIL_ROWS rows, read once per request (READ_ONCE_, dropped with
 *  the file's copy when this save writes it). null when it cannot be read: the caller then reads the full set. */
function store_tailSet_(lk, tenantId) {
  var k = 'tail\u0000' + lk.file, r = null;
  if (READ_ONCE_ && Object.prototype.hasOwnProperty.call(READ_ONCE_, k)) r = READ_ONCE_[k];
  else {
    var t0 = Date.now();
    try { r = store_readTail_(lk.file, BLD.LIMITS.SAVE_TAIL_ROWS, []); } catch (e) { r = null; }
    timing_('in_tail_read', Date.now() - t0);
    if (READ_ONCE_) READ_ONCE_[k] = r;
  }
  if (!r || !r.records) return null;
  var set = {};
  r.records.forEach(function (rec) { if (!rec.tenant_id || rec.tenant_id === tenantId) set[rec[lk.idCol]] = lk.valCol ? (rec[lk.valCol] || true) : true; });
  return set;
}
/** The ids this save sends that a lookup must hold: every field checked against it (a list field split on |), and the
 *  dogs of a whole-site tap for the dog list. No fields (an edit): none, so the remembered set is used as it is. */
function store_lookupWanted_(spec, lk, fields) {
  var want = [];
  if (!fields || typeof fields !== 'object') return want;
  var input = spec.input || {};
  Object.keys(input).forEach(function (k) {
    if (input[k] && input[k].lookup === lk.name && fields[k] != null && fields[k] !== '') want = want.concat(String(fields[k]).split('|'));
  });
  if (lk.name === 'subject' && fields.dog_ids) want = want.concat(String(fields.dog_ids).split('|'));
  return want.map(function (x) { return String(x).trim(); }).filter(String);
}
function store_lookupHasAll_(set, want) {
  for (var i = 0; i < want.length; i++) if (!Object.prototype.hasOwnProperty.call(set, want[i])) return false;
  return true;
}
/** A write by this script to a table: its remembered lookup sets are no longer used (the next save reads it again). */
function store_lookupForget_(title) {
  if (LKAT_) delete LKAT_[title];   // this save changed it: its change time is asked again
  if (WROTE_) WROTE_[title] = 1;   // 1.5.69: marked again after the write, before the lock is released
  try {
    // 1.5.67 (overseer: the mark must be set before the lock is released, so it stays here, before the row is written):
    // the write mark and the cleared copy go in ONE putAll, not a put and a remove. The cleared copy is '{}', which
    // every reader takes as no copy (it carries no change time, so it never matches).
    var f = store_findOne_(title), o = {};
    o['lkgen:' + title] = String(new Date().getTime()) + Math.random();
    if (f) o['small:' + f.getId()] = '{}';   // and its whole-records copy (settings, small lists)
    CacheService.getScriptCache().putAll(o, 21600);
    if (CMEMO_) Object.keys(o).forEach(function (k) { CMEMO_[k] = o[k]; if (CMEMO_LATER_) delete CMEMO_LATER_[k]; });
    if (TEMP_YOUNG_SEEN_ && Object.prototype.hasOwnProperty.call(TEMP_YOUNG_SEEN_, 'lkgen:' + title)) TEMP_YOUNG_SEEN_['lkgen:' + title] = o['lkgen:' + title];   // MOVED WHILE WAITING: this save's own write
  } catch (e) { /* only a speed-up */ }
}
/** A settings table (check types, check settings, check fields) for a save (1 Dec 2026: these were read in full on every
 *  save, 1.5-3 s): through the small-list cache for up to 10 minutes under the file's change time, and cleared at once
 *  by any write of this script to it. Drive can report a hand edit in the sheet late, so such an edit can take up to 10
 *  minutes to apply. must: a missing table is said plainly, as before. */
/** Warm-up (Admin.gs 9): a small table's remembered copy kept 6 hours. Current: kept; missing or out of date: read now.
 *  A save still checks it against the file's change time, and a write by this script clears it at once. */
function store_warmSmall_(title) {
  var file = store_findOne_(title);
  if (!file) return 'missing';
  var cache = CacheService.getScriptCache(), key = 'small:' + file.getId(), at = store_changeTime_(title, file);   // 1.5.61: from the warm-up's listing
  var hit = cache.get(key);
  if (hit) { try { var oh = JSON.parse(hit); if (oh.at === at && (oh.g || '0') === store_markOf_(title)) { cache.put(key, hit, 21600); return 'kept'; } } catch (e) { /* read it again */ } }   // kept as it was: the warm-up does not renew the trust (7 Dec 2026)
  return store_readSmall_(title, 21600) ? 'read' : 'missing';
}
// KEPT 6 HOURS, TRUSTED 10 MINUTES (6 Dec 2026, overseer; TEST runs on 1.5.31: a save more than 10 minutes after the last
// one re-opened every check-settings sheet, 4-6 s before the lock, because the copy was kept only as long as it was
// trusted). The copy now stays 6 hours like the lookup lists. Inside 10 minutes it is used without asking Drive, as
// before; after that its change time is compared, so an unchanged sheet costs one check and an edited one is read again
// on the next save. A write by this script still clears it at once; a copy too big for the cache is not kept (read each time).
function store_readSetting_(title, must) {
  var r = null;
  try { r = store_readSmall_(title, SMALL_KEEP_S_, 600); } catch (e) { r = null; }   // trusted 10 min without the Drive change time
  // 6 Dec 2026: pf_settings_opened counts the settings files this save actually read (not served from the kept copy),
  // so ?status=1 shows that an unchanged settings file was not opened again.
  if ((r && !r.cached) || (!r && must)) { if (SAVE_TIMING_) SAVE_TIMING_.pf_settings_opened = (SAVE_TIMING_.pf_settings_opened || 0) + 1; }
  if (!r && must) return store_readOnce_(title, true);
  return r;
}
/** A lookup's set from the script cache when its file has not changed since: {set} on a hit, else {key, at} to store. */
function store_lookupCached_(cache, lk, tenantId) {
  if (!cache) return {};
  try {
    var file = store_findOne_(lk.file);
    if (!file) return {};
    var at = store_changeTime_(lk.file, file);
    var tC = Date.now();
    var gen = cache.get('lkgen:' + lk.file) || '0';
    var key = 'lk:' + file.getId() + ':' + gen + ':' + lk.idCol + ':' + (lk.valCol || '') + ':' + tenantId;
    var raw = cache.get(key);
    timing_('in_cache_get', Date.now() - tC);
    if (raw) { var o = store_parseKept_(key, raw); if (o.at === at && o.set) return { set: o.set, key: key, at: at }; }   // key and at too: a set read again on a miss, or kept warm, is put back under them
    return { key: key, at: at };
  } catch (e) { return {}; }
}

// CHANGE SEARCH PROBE (7 Dec 2026, overseer; TEST copy only). Times the one change-time search a check save makes (DriveApp
// searchFiles and getLastUpdated) against the Drive advanced service's Files.list asking only id, name and modifiedTime,
// 10 runs each on the same files, and whether both report the same times. Numbers only; reads no rows, writes nothing.
// Refused unless DRILL_PROPS_ is set (it exists only in the throwaway TEST copy, never live), so on live it does nothing.
// The advanced service is added to the TEST copy's manifest only by drill.mjs (DRILL_ADVANCED_DRIVE); never to live.
function probeChangeSearch_() {
  if (!drillProps_()) return { ok: false, code: 'NOT_TEST', message: 'Only the test copy runs this.' };
  var titles = [TABLES.check_type.file, 'BLD-check_setting.csv'].concat(TABLES.check_field ? [TABLES.check_field.file] : [])
    .concat((TABLES.check_log.lookups || []).map(function (lk) { return lk.file; }).filter(function (t) { return t !== TABLES.check_log.file; }));
  titles = titles.filter(function (t, i) { return t && titles.indexOf(t) === i && /^[A-Za-z0-9 ._()\-]+$/.test(t); });
  var folder = prop_(BLD.PROP.FOLDER_ID), out = { ok: true, files: titles.length, runs: 10, a: [], b: [], same: null, b_error: '' };
  var qA = "'" + folder + "' in parents and trashed = false and (" + titles.map(function (t) { return "title = '" + t + "'"; }).join(' or ') + ')';
  var qB = "'" + folder + "' in parents and trashed = false and (" + titles.map(function (t) { return "name = '" + t + "'"; }).join(' or ') + ')';
  var timesA = {}, timesB = {};
  for (var i = 0; i < 10; i++) {
    var t0 = Date.now(), it = DriveApp.searchFiles(qA);
    while (it.hasNext()) { var f = it.next(); timesA[f.getId()] = f.getLastUpdated().getTime(); }
    out.a.push(Date.now() - t0);
  }
  if (typeof Drive === 'undefined' || !Drive.Files || !Drive.Files.list) out.b_error = 'no_advanced_service';
  else {
    try {
      for (var j = 0; j < 10; j++) {
        var t1 = Date.now(), r = Drive.Files.list({ q: qB, fields: 'files(id,name,modifiedTime)', pageSize: 100, supportsAllDrives: true, includeItemsFromAllDrives: true });
        (r.files || []).forEach(function (x) { timesB[x.id] = Date.parse(x.modifiedTime); });
        out.b.push(Date.now() - t1);
      }
      out.same = Object.keys(timesA).length > 0 && Object.keys(timesA).every(function (id) { return timesB[id] === timesA[id]; });
    } catch (e) { out.b_error = /auth|permission|scope|consent|401|403/i.test(String(e && e.message)) ? 'auth' : 'error'; }   // no message text: it may carry ids
  }
  return out;
}
