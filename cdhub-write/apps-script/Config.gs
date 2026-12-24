/**
 * BLD write sink - configuration.
 *
 * Nothing secret lives in this file. Secrets and switches live in Script
 * Properties (Project Settings > Script Properties), set by the owner:
 *
 *   SAVE_ENABLED     'true' to switch saving on. Anything else (or missing) = OFF.
 *   TABLE_ON_<key>   'true' to let one table be written, e.g. TABLE_ON_area_reading, TABLE_ON_occupancy.
 *                    Every table is OFF until its own switch is 'true'.
 *   MODE_<key>       'direct' or 'pending'. Missing = the table's own default (temperature log: direct;
 *                    occupancy moves: pending). Corrections ALWAYS go to the approvals queue.
 *   OWNER_EDIT_ENABLED  'true' to let the owner (signed in, owner page only) overwrite a wrong entry IN PLACE.
 *                    OFF by default. No record of the old value is kept by this script.
 *   READ_ENABLED     'true' to let staff codes READ lists (default OFF). What each role may see is
 *                    decided by rows in BLD-field_visibility.csv; no row = nothing (default deny).
 *   BLD_FOLDER_ID    Drive folder id of BLD-app-tables.
 *   TENANT_ID        tenant id written on every row (e.g. the kennel's tenant id).
 *   ADMIN_EMAILS     comma list of Google accounts allowed to approve pending rows.
 *   CODE_SALT        random text, created by adminSetup(). Never share.
 *   STAFF_REGISTRY   JSON of hashed staff codes, managed by adminAddStaffCode().
 *   ALLOW_CREATE     'true' only while the owner runs adminCreateEmptyTables().
 *   BACKUP_ON        'true' to let the optional daily backup copy run (see adminInstallDailyBackup).
 *   MOVES_QUEUE_UNTIL  kept for older deploys. Occupancy moves now always go straight in (12 Nov 2026);
 *                    this date and MODE_occupancy are ignored for moves. Corrections on other tables may still queue.
 *   DOG_PHOTOS_FOLDER_ID  Shared Drive folder id for dog photos. Never a My Drive folder. Missing = photo upload is refused.
 *                    The id stays in Script Properties. It is not written in the repository and is not sent to the page.
 *   FILES_FOLDER_ID  Shared Drive folder id for the one file store (photos, uploads; Report 13 Nov 2026). Never the tables
 *                    folder. Missing = file_add of a photo or upload is refused; links still save.
 *   INSPECT_PAGE_URL  https address of the inspector page (.../cdhub/staff/inspect/). The owner page builds each link as
 *                    this address + #s=<INSPECT_SCRIPT_ID>&c=<code>. Not secret. Missing = the owner page shows the code only.
 *   INSPECT_SCRIPT_ID  the Save deployment's id (between /macros/s/ and /exec). Not secret; the inspector's phone needs it.
 *   HUB_CLIENT_ID    the CD Hub's Google sign-in client id (the hub page's DASH_CONFIG.clientId; not secret). Set =
 *                    owners save with their Google sign-in, no code (16 Nov 2026, option A; owner list = ADMIN_EMAILS,
 *                    a personal Gmail counts). Missing = codes only, as before. See authOwnerGoogle_ in Auth.gs.
 *
 * NOBODY should hand-edit the files this script writes to. Edits in Drive can collide with a save and
 * are not recorded. Corrections go through the screen.
 */
var BLD = {
  VERSION: '1.5.108',
  TZ: 'Europe/London',
  // 8 Dec 2026 (owner): the scoring product's name on screen, one constant so a rename is one line. Folders, files,
  // tables and TABLE_ON_ keys keep their names. The hub's own copy is BB_NAME in cdhub/hub-nav.js.
  PRODUCT_SCORES_NAME: 'Breed 7',
  PROP: {
    SAVE_ENABLED: 'SAVE_ENABLED',
    TABLE_ON_PREFIX: 'TABLE_ON_',
    MODE_PREFIX: 'MODE_',
    FOLDER_ID: 'BLD_FOLDER_ID',
    TENANT_ID: 'TENANT_ID',
    ADMIN_EMAILS: 'ADMIN_EMAILS',
    SALT: 'CODE_SALT',
    REGISTRY: 'STAFF_REGISTRY',
    ALLOW_CREATE: 'ALLOW_CREATE',
    BACKUP_ON: 'BACKUP_ON',
    READ_ENABLED: 'READ_ENABLED',
    OWNER_EDIT_ENABLED: 'OWNER_EDIT_ENABLED',
    MOVES_QUEUE_UNTIL: 'MOVES_QUEUE_UNTIL',
    DOG_PHOTOS_FOLDER: 'DOG_PHOTOS_FOLDER_ID',
    FILES_FOLDER: 'FILES_FOLDER_ID',
    INSPECT_PAGE_URL: 'INSPECT_PAGE_URL',
    INSPECT_SCRIPT_ID: 'INSPECT_SCRIPT_ID',
    HUB_CLIENT_ID: 'HUB_CLIENT_ID'
  },
  RETENTION_FILE: 'BLD-retention_setting.csv',
  LIMITS: {
    MAX_BODY_CHARS: 60000,   // room for the daily check: one id per dog, 500 dogs at most
    MAX_PHOTO_CHARS: 2500000, // whole dog-photo request (base64 picture included)
    MAX_PHOTO_B64: 1800000,   // the picture itself, after whitespace is removed
    MAX_FILE_B64: 1800000,    // file_add: the platform request cap; the owner's file.max_bytes row sets the real limit
    MAX_TEXT_CHARS: 500,
    FAIL_WINDOW_SEC: 600,   // bad staff codes are counted for 10 minutes
    FAIL_MAX: 25,           // after this many, every save is refused until the window ends
    DUP_WINDOW_MIN: 30,     // a second reading for the same room inside this window is refused
    PERIOD_MAX_AGE_HOURS: 168,
    SAVE_TAIL_ROWS: 200,    // a fast append (Specs fastAppend) reads this many of the last rows in full; the rest only the checked columns
    // Report 9 Nov 2026: how long records are kept is user-set per section (BLD-retention_setting rows); with no row for
    // a section, the legal period, else this many years. Used only as that fallback.
    RETENTION_DEFAULT_YEARS: 6,
    // How long a request id is remembered, so a resend is answered with the first answer. Apps Script's cache keeps an
    // entry 21600 s (6 h) at most; a longer value is cut to 6 h without a word (29 Nov 2026: it said 86400). A phone
    // entry older than 6 h is checked against the records before it is sent again (cdhub/staff/lib/kept-check.js).
    REQUEST_CACHE_SEC: 21600,
    LOCK_WAIT_MS: 20000,
    MAX_BATCH_ITEMS: 200,   // a list save (add_many): a round's readings (the hub sends 20 at a time) or a Daily records import (22 Nov 2026)
    TEMP_MIN: -30,
    TEMP_MAX: 60,
    READ_MAX_ROWS: 3000,    // a read never returns more rows than this
    READ_MAX_JOIN_ROWS: 50000,   // 29 Nov 2026: links and files are joined by id (a photo -> its file), so a read returns them whole up to this; past 3,000 the oldest rows were dropped
    READ_TAIL_ROWS: 3000,   // a read with a from-date reads only this many of the newest rows when they reach back past that date (22 Nov 2026)
    MOVES_QUEUE_DAYS: 14,   // moves queue for this many days after go-live (adminStartMovesQueue)
    CHECK_MAX_DOGS: 500     // most dogs one daily-check confirmation may list
  },
  // The permissions file the read action consults. It is only ever READ by the script.
  VISIBILITY_FILE: 'BLD-field_visibility.csv',
  // The approvals queue: the only file apart from the table files in TABLES (see Specs.gs) that the sink writes to.
  PENDING_FILE: 'BLD-_pending.csv',
  PENDING_COLUMNS: [
    'event_id', 'pending_id', 'event', 'at', 'by', 'role', 'target_file',
    'kind', 'row_id', 'corrects_id', 'note', 'payload_json', 'result'
  ]
};

/* ---------------------------------------------------------------------------------------------------------------
 * Time zone (14 Nov 2026; the owner: "international app"; OV11: the locale row, not a new table). Live since 14 Nov 20:45.
 * tzOn_(tenant, day) = the IANA time zone on the tenant's BLD-locale row in force on `day` (S4.15 from_date/to_date;
 * latest from_date wins). No row in force: the Apps Script project time zone (a setting), never a fixed city.
 * BLD.TZ is a getter for today's zone, so every existing BLD.TZ / todayLondon_ / londonIso_ / inspectEndOfDay_ call
 * follows the row without each being rewritten (those names are kept as aliases; they are no longer London-only).
 * Read once per run, and cached for 10 minutes, so it costs no extra Drive read on most saves.
 * --------------------------------------------------------------------------------------------------------------- */
var TZ_MEMO_ = {};
var TZ_FILE_ = 'BLD-locale.csv';
var TZ_RE_ = /^[A-Za-z]+(?:\/[A-Za-z0-9_+\-]+){1,2}$|^UTC$/;

function tzFallback_() {
  try { var z = Session.getScriptTimeZone(); if (z) return z; } catch (e) { /* not available */ }
  return 'UTC';
}

/** The locale rows with a time zone: [{tz, from, to}], from the cache or one read. */
function tzRows_(tenant) {
  var key = 'tzrows:' + (tenant || ''), cache = null, hit;
  if (TZ_MEMO_[key]) return TZ_MEMO_[key];
  try { cache = CacheService.getScriptCache(); hit = cache.get(key); } catch (e) { cache = null; }
  if (hit) { try { return (TZ_MEMO_[key] = JSON.parse(hit)); } catch (e) { /* re-read */ } }
  var out = [], read = null;
  try { read = store_read_(TZ_FILE_, false); } catch (e) { read = null; }
  ((read && read.records) || []).forEach(function (r) {
    var tz = String(r.time_zone || '').trim();
    if (!tz || !TZ_RE_.test(tz) || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    out.push({ tz: tz, from: String(r.from_date || ''), to: String(r.to_date || '') });
  });
  if (cache) { try { cache.put(key, JSON.stringify(out), 600); } catch (e) { /* too big or unavailable */ } }
  return (TZ_MEMO_[key] = out);
}

/** Forget the cached locale rows (after the owner changes BLD-locale, or in tests). */
function tzForget_(tenant) {
  TZ_NOW_ = null;
  var key = 'tzrows:' + (tenant || '');
  delete TZ_MEMO_[key];
  try { CacheService.getScriptCache().remove(key); } catch (e) { /* unavailable */ }
}

/** The time zone in force on `day` (YYYY-MM-DD; blank = today by UTC) for `tenant` (blank = this script's tenant). */
function tzOn_(tenant, day) {
  if (tenant === undefined || tenant === null || tenant === '') { try { tenant = prop_(BLD.PROP.TENANT_ID); } catch (e) { tenant = ''; } }
  var d = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : new Date().toISOString().slice(0, 10);
  var best = null;
  tzRows_(tenant).forEach(function (r) {
    if ((r.from && r.from > d) || (r.to && r.to < d)) return;
    if (!best || r.from >= best.from) best = r;
  });
  return best ? best.tz : tzFallback_();
}

/** True when no locale row gives a time zone today (Data checks shows "Time zone not set"). */
function tzNotSet_() {
  var tenant = ''; try { tenant = prop_(BLD.PROP.TENANT_ID); } catch (e) { tenant = ''; }
  var d = new Date().toISOString().slice(0, 10);
  return !tzRows_(tenant).some(function (r) { return !(r.from && r.from > d) && !(r.to && r.to < d); });
}

// TODAY'S ZONE WORKED OUT ONCE (4 Dec 2026; live 1.5.22: temperature saves took 12-32 s, in_convert 5.7-23 s, holding the
// lock so a check save waited 8.6 s and one was refused BUSY). Each read of BLD.TZ ran tzOn_, which asks the script
// properties for the tenant (a slow call out of the script), and a read turns every date cell into London text checking
// BLD.TZ once per cell: about 600 property calls per temperature save. The zone is now kept for 60 seconds within the same
// UTC day (a run lasts at most 6 minutes); tzForget_ clears it at once. Same zone, same text, far fewer calls.
var TZ_NOW_ = null;
Object.defineProperty(BLD, 'TZ', { get: function () {
  var now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  if (TZ_NOW_ && TZ_NOW_.day === day && now < TZ_NOW_.until && now >= TZ_NOW_.from) return TZ_NOW_.tz;
  var tz = tzOn_();
  TZ_NOW_ = { tz: tz, day: day, from: now, until: now + 60000 };
  return tz;
}, enumerable: true });
