/**
 * Who is saving? Two kinds of person:
 *  - staff: a personal code (checked against hashed codes in Script Properties)
 *  - owner/admin: a signed-in Google account listed in ADMIN_EMAILS (approval page only)
 * No code, name, email or URL is ever stored in the repository.
 */

// Save drill (4 Dec 2026): the throwaway TEST copy of this script is a separate project whose extra file ZZ_Drill.gs
// declares DRILL_PROPS_ (test folder ids, a fake staff code). That file is never in the repo and never uploaded to the live
// project (publish.mjs refuses it), so on live DRILL_PROPS_ is undefined and every setting comes from Script Properties.
// Nothing in this script ever assigns it: it cannot come from a request, a parameter or a sheet (ci guard + unit test).
function drillProps_() {
  return (typeof DRILL_PROPS_ === 'object' && DRILL_PROPS_ !== null && !Array.isArray(DRILL_PROPS_)) ? DRILL_PROPS_ : null;
}

// SCRIPT PROPERTIES READ ONCE PER SAVE (4 Dec 2026, overseer; harness on 1.5.26: a list save asked the script properties
// 4 times per item, TABLE_ON_ / TENANT_ID / MODE_ / TABLE_ON_check_value, 152 slow calls for 38 items, about 170 ms per
// item live). While one save runs (PROP_MEMO_ set by doPost with READ_ONCE_, cleared in its finally), the SWITCHES only
// (TABLE_ON_*, MODE_*, TENANT_ID: read by every save, never written by one) are asked once and kept for that save; the
// next save asks again, so an owner's switch flip applies to the next save exactly as before. Every other property
// (the code register, the salt, the moves date, repair flags) is read-modify-written by saves and other runs, so it is
// always asked afresh: a kept copy could write back an old register and undo another run's change (overseer, 4 Dec).
// SWITCHES IN ONE CALL (8 Dec 2026, overseer; live 1.5.44: in_allowed 255-622 ms, median 442, on every save: the list of
// files a save may write asks six feature switches, each its first ask of the save, one call apiece, about 70 ms). The
// first switch a save asks now fetches every setting in ONE call and keeps only the switches (TABLE_ON_*, MODE_*,
// TENANT_ID); every other value from that call (the salt, the code register, folder ids) is dropped at once and never
// kept, logged or returned. A switch with no setting reads '' as before. Same freshness: the next save asks again, and a
// switch changed during a save by this script (setProp_) is kept as changed. If the one call fails, each switch is asked
// on its own, as before.
var PROP_MEMO_ = null;
var PROP_MEMO_KEYS_ = /^(TABLE_ON_|MODE_)[A-Za-z0-9_]+$|^TENANT_ID$/;
var PROP_MEMO_ALL_ = ' all';   // marks a memo filled from the one call (a key no setting can have: it starts with a space)
function propMemoFill_() {
  var all = null;
  try { all = PropertiesService.getScriptProperties().getProperties(); } catch (e) { all = null; }
  if (!all) { PROP_MEMO_[PROP_MEMO_ALL_] = 'failed'; return; }
  Object.keys(all).forEach(function (k) {
    if (PROP_MEMO_KEYS_.test(k) && !Object.prototype.hasOwnProperty.call(PROP_MEMO_, k)) PROP_MEMO_[k] = all[k] === null || all[k] === undefined ? '' : String(all[k]);
  });
  all = null;
  PROP_MEMO_[PROP_MEMO_ALL_] = 'ok';
}
function prop_(name) {
  var d = drillProps_();
  if (d && Object.prototype.hasOwnProperty.call(d, name)) return String(d[name]);
  var keep = !!PROP_MEMO_ && PROP_MEMO_KEYS_.test(name);
  if (keep && !Object.prototype.hasOwnProperty.call(PROP_MEMO_, PROP_MEMO_ALL_)) propMemoFill_();
  if (keep && Object.prototype.hasOwnProperty.call(PROP_MEMO_, name)) return PROP_MEMO_[name];
  if (keep && PROP_MEMO_[PROP_MEMO_ALL_] === 'ok') { PROP_MEMO_[name] = ''; return ''; }   // filled: no such setting
  var v = PropertiesService.getScriptProperties().getProperty(name);
  var out = v === null || v === undefined ? '' : String(v);
  if (keep) PROP_MEMO_[name] = out;
  return out;
}

function setProp_(name, value) {
  PropertiesService.getScriptProperties().setProperty(name, value);
  if (PROP_MEMO_ && PROP_MEMO_KEYS_.test(name)) PROP_MEMO_[name] = value === null || value === undefined ? '' : String(value);
}

function hex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function hashCode_(code, salt) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + code, Utilities.Charset.UTF_8));
}

function registry_() {
  var raw = prop_(BLD.PROP.REGISTRY);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

/** Too many wrong codes in the window? Then refuse everyone until it passes. */
function authBlocked_() {
  var n = parseInt(CacheService.getScriptCache().get('bld_fails') || '0', 10);
  return n >= BLD.LIMITS.FAIL_MAX;
}

function authNoteFailure_() {
  var cache = CacheService.getScriptCache();
  var n = parseInt(cache.get('bld_fails') || '0', 10) + 1;
  cache.put('bld_fails', String(n), BLD.LIMITS.FAIL_WINDOW_SEC);
}

/**
 * Check a staff code.
 * @return {{who:string, role:string, id:string}}  id = the code's short public id (sc-xxxxxx), never the code or its hash
 * @throws err_ NO_CODE | TOO_MANY_TRIES | BAD_CODE | NOT_SET_UP
 */
function authStaff_(code) {
  if (authBlocked_()) {
    throw err_('TOO_MANY_TRIES', 'Too many wrong codes recently. Saving is paused for a few minutes. Ask ' + ownerName_() + ' if this keeps happening.');
  }
  if (!code || typeof code !== 'string') {
    throw err_('NO_CODE', 'Enter your staff code.');
  }
  var salt = prop_(BLD.PROP.SALT), reg = registry_();
  if (!salt || !Object.keys(reg).length) {
    throw err_('NOT_SET_UP', 'No staff codes have been set up yet. Ask ' + ownerName_() + '.');
  }
  // Codes are made in capitals with no spaces. A code typed in small letters or with spaces/dashes is tried as made too
  // (15 Nov 2026: the owner's new hub code was refused). The exact code is tried first, so an older code is never changed.
  var entry = reg[hashCode_(code.trim(), salt)];
  if (!entry) {
    var plain = code.replace(/[\s-]+/g, '').toUpperCase();
    if (plain && plain !== code.trim()) entry = reg[hashCode_(plain, salt)];
  }
  if (!entry || entry.active === false || entry.revoked_at) {
    authNoteFailure_();
    throw err_('BAD_CODE', 'That staff code was not recognised.');
  }
  if (entry.role === ROLE_INSPECTOR) {
    // an inspector link (Inspect.gs): read-only, ends by itself; reads only what its own link rows allow
    if (guestExpired_(entry)) throw err_('BAD_CODE', 'This link has ended.');
    if (externalNotYet_(entry)) throw err_('NOT_YET', 'This link opens ' + externalShow_(entry.starts_at) + '.');
    return { who: entry.who, role: entry.role, id: String(entry.id || ''), ends: entry.expires_at || '', link_id: String(entry.link_id || '') };
  }
  if (entry.role === ROLE_GUEST) {
    if (guestExpired_(entry)) throw err_('BAD_CODE', 'This visitor code has ended. Ask ' + ownerName_() + ' for a new one.');
    if (externalNotYet_(entry)) throw err_('NOT_YET', 'This visitor code opens ' + externalShow_(entry.starts_at) + '.');
    // id stays empty so no person:<id> permission row can ever open a list to a guest; the label carries the id instead
    return { who: entry.who + ' (' + entry.id + ')', role: entry.role, id: '' };
  }
  return { who: entry.who, role: entry.role, id: String(entry.id || '') };
}

/* -----------------------------------------------------------------------------------------------
 * OWNERS SAVE WITH THEIR GOOGLE SIGN-IN (16 Nov 2026, option A). Staff keep codes.
 * The CD Hub page sends the Google access token it already holds for reading Drive (google_token). This script asks
 * Google two things about it:
 *   1. tokeninfo: is it live, and was it issued to HUB_CLIENT_ID (the hub's own sign-in)? A token any other app
 *      obtained is refused, so it cannot be replayed here.
 *   2. Drive "about": whose account is it (email, display name)? The hub's Drive permission is enough; nothing
 *      extra is asked of the person, and a personal Gmail works the same as a Workspace account.
 * The email must be on ADMIN_EMAILS (the owner list, comma separated). Then the save is the OWNER's, recorded under
 * the account's display name with the public id go-xxxxxx (a short hash of the email, never the email itself).
 * Script Property HUB_CLIENT_ID missing = this route is OFF and codes work exactly as before.
 * The token is never stored or logged; a hash of it is the cache key for at most 5 minutes.
 * If a code is sent too, a Google sign-in that is not an owner falls back to the code.
 * --------------------------------------------------------------------------------------------- */
var GOOGLE_TOKEN_RE_ = /^[A-Za-z0-9._\-~+\/=]{20,4096}$/;

function authOwnerList_() {
  return prop_(BLD.PROP.ADMIN_EMAILS).split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(String);
}

/** {who, role:'OWNER', id, via:'google'} for an owner's live hub token; null when it is not one (or the route is off).
 *  maxTtl / prefix: how long, at most, an answer is kept and under which cache prefix (admin calls keep it 60 s). */
function authOwnerGoogle_(token, maxTtl, prefix) {
  var clientId = prop_(BLD.PROP.HUB_CLIENT_ID);
  if (!clientId || typeof token !== 'string' || !GOOGLE_TOKEN_RE_.test(token)) return null;
  var cap = maxTtl > 0 ? Math.min(300, maxTtl) : 300;
  var cache = CacheService.getScriptCache();
  var key = (prefix || 'gtok:') + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)).slice(0, 40);
  var hit = cache.get(key);
  if (hit) { var c = JSON.parse(hit); return c.ok ? c.who : null; }
  var who = null, ttl = cap;
  // 1 Dec 2026 (the owner, signed in, saw her readings saved under the staff code): a check that FAILED (Google busy,
  // a 429 or 5xx) is not an answer. It used to be kept for 5 minutes as "not the owner", and every save in that time
  // went under the remembered code. Now only a real answer is kept; a failed check is GOOGLE_UNREACHABLE, never cached.
  var info = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  var infoCode = info.getResponseCode();
  if (infoCode !== 200 && infoCode !== 400) throw err_('GOOGLE_UNREACHABLE', 'Your Google sign-in could not be checked just now. Nothing was saved. It is kept and sent again.');
  // 3 Dec 2026 (the owner's correction was answered "not on the owner list. Enter your staff code" at 15:35): Google says
  // 400 for a sign-in that has run out or is no longer valid. That is not "not an owner": it is "sign in again". Not kept.
  var ended = err_('GOOGLE_SIGNIN_EXPIRED', 'Your Google sign-in has ended. Sign in again. Nothing was saved; it is kept and goes by itself once you do.');
  if (infoCode === 400) throw ended;
  if (infoCode === 200) {
    var t = JSON.parse(info.getContentText() || '{}'), left = parseInt(t.expires_in, 10);
    if ((t.aud === clientId || t.azp === clientId) && !(left > 0)) throw ended;
    if ((t.aud === clientId || t.azp === clientId) && left > 0) {
      ttl = Math.max(1, Math.min(cap, left));
      var about = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress%2CdisplayName)',
        { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
      if (about.getResponseCode() !== 200) throw err_('GOOGLE_UNREACHABLE', 'Your Google sign-in could not be checked just now. Nothing was saved. It is kept and sent again.');
      {
        var u = (JSON.parse(about.getContentText() || '{}').user) || {};
        var email = String(u.emailAddress || '').trim().toLowerCase();
        if (email && authOwnerList_().indexOf(email) >= 0) {
          who = { who: String(u.displayName || '').trim() || 'Owner', role: 'OWNER', id: ownerGoId_(email), via: 'google' };
        }
      }
    }
  }
  cache.put(key, JSON.stringify({ ok: !!who, who: who }), ttl);
  return who;
}

/**
 * Who is saving? An owner's Google sign-in (google_token) when it checks out, otherwise the staff code as before.
 * @throws err_ GOOGLE_NOT_OWNER when only a Google sign-in was sent and it is not an owner's; GOOGLE_SIGNIN_EXPIRED when it has run out
 *         or is no longer valid (3 Dec 2026); otherwise authStaff_'s errors
 */
var AUTH_VIA_CODE_ = false;   // set when a page sent a Google sign-in but the save went under its staff code
function authSaver_(req) {
  req = req || {};
  var tok = typeof req.google_token === 'string' ? req.google_token : '';
  if (tok && prop_(BLD.PROP.HUB_CLIENT_ID)) {
    var owner = null;
    // a failed check never falls back to the code (1 Dec 2026): the page keeps the save and sends it again
    var expired = null;
    try { owner = authOwnerGoogle_(tok); }
    catch (e) {
      if (e && e.code === 'GOOGLE_SIGNIN_EXPIRED') expired = e;
      else throw (e && e.code === 'GOOGLE_UNREACHABLE') ? e : err_('GOOGLE_UNREACHABLE', 'Your Google sign-in could not be checked just now. Nothing was saved. It is kept and sent again.');
    }
    if (owner) return owner;
    // a run-out sign-in is never "not an owner": sign in again. Never the staff code sent with it either (the owner,
    // 3 Dec 2026: an owner device whose sign-in has ended must never save as a staff code); the entry is kept.
    if (expired) throw expired;
    if (!req.code) throw err_('GOOGLE_NOT_OWNER', 'This Google account is not on the owner list. Enter your staff code. Nothing was saved.');
    AUTH_VIA_CODE_ = true;   // Google answered "not an owner": the code is used, and the answer says so (saved_via)
  }
  return authStaff_(req.code);
}

/**
 * Owner-only gate for admin actions sent by the hub (pending_list, pending_decide): a live Google sign-in issued to
 * HUB_CLIENT_ID whose account is on ADMIN_EMAILS. A staff code is never accepted here, whatever its role, and req.code is
 * not read. The owner answer is kept at most 60 s. A refusal is counted (no token or body kept).
 * @return {{who:string, role:string, id:string, via:string}}
 */
var ADMIN_REFUSED_KEY_ = 'adm_refused';
function requireHubOwner_(req) {
  var tok = req && typeof req.google_token === 'string' ? req.google_token : '';
  var who = null;
  if (tok && prop_(BLD.PROP.HUB_CLIENT_ID)) {
    try { who = authOwnerGoogle_(tok, 60, 'gadm:'); }
    catch (e) {
      if (e && e.code === 'GOOGLE_SIGNIN_EXPIRED') throw err_('GOOGLE_SIGNIN_EXPIRED', 'Google sign-in ended. Sign in again.');
      throw err_('GOOGLE_UNREACHABLE', 'Google sign-in not checked. Try again.');
    }
  }
  if (!who || who.role !== 'OWNER' || who.via !== 'google') {
    try {
      var c = CacheService.getScriptCache(), n = parseInt(c.get(ADMIN_REFUSED_KEY_) || '0', 10) || 0;
      c.put(ADMIN_REFUSED_KEY_, String(n + 1), 3600);
    } catch (x) { Logger.log('Could not count an admin refusal'); }
    throw err_('NOT_OWNER', 'Owner only. Sign in with Google.');
  }
  return who;
}

/** A guest code with no readable end date counts as ended (the safe side). */
function guestExpired_(entry) {
  var end = Date.parse(entry.expires_at || '');
  return isNaN(end) || new Date().getTime() >= end;
}

/** Is the signed-in Google account (approval deployment) one of the owners? */
function isAdminSession_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (e) { email = ''; }
  if (!email) return false;
  var list = prop_(BLD.PROP.ADMIN_EMAILS).split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(String);
  return list.indexOf(email.toLowerCase()) >= 0;
}

/** The person id of an owner's Google sign-in: go- and 6 hex characters of a hash of the lower-case email. */
function ownerGoId_(email) {
  return 'go-' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'owner:' + String(email || '').trim().toLowerCase(), Utilities.Charset.UTF_8)).slice(0, 6);
}

function adminEmail_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

/**
 * Which BLD audience (BLD-audience.csv) does a staff code belong to? Used only by the read action.
 * Anything not listed here gets NO audience, so reads are refused (default deny).
 */
function audienceFor_(role) {
  if (role === 'OWNER') return 'aud-admin';
  if (role === 'STAFF') return 'aud-staff';
  if (role === ROLE_GUEST) return 'aud-guest';   // Read.gs also holds a guest to the room list, whatever the rows say
  return '';
}

/* ------------------------------------------------------------------------------------------------
 * OWNER: see and switch off staff codes. Owner-only (a signed-in Google account in ADMIN_EMAILS), never a staff code.
 * A code is never deleted: switching it off keeps its entry in the registry and adds revoked_at / revoked_by to it,
 * and one line is APPENDED to the approvals queue file (kind = code_revoke) so there is a record. Neither the code nor
 * its hash is ever shown or logged. A switched-off code is refused on the very next read or save.
 * ---------------------------------------------------------------------------------------------- */

/** A short public id for a code, e.g. sc-k3f9ab. It is NOT secret and cannot be used to sign in. */
function newCodeId_() {
  var alphabet = 'abcdefghjkmnpqrstuvwxyz23456789', raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), id = '';
  for (var i = 0; i < 6; i++) id += alphabet.charAt(parseInt(raw.substr(i * 2, 2), 16) % alphabet.length);
  return 'sc-' + id;
}

/** Who has a code. Names, roles, ids and state only: never a code or a hash. */
function sinkStaffList_() {
  var reg = registry_(), out = [];
  Object.keys(reg).forEach(function (h) {
    var e = reg[h], guest = e.role === ROLE_GUEST || e.role === ROLE_INSPECTOR, ended = guest && guestExpired_(e), off = e.active === false || !!e.revoked_at;
    out.push({
      id: String(e.id || ''), who: guest ? e.who + ' (ends ' + (e.expires_at || 'unknown') + ')' : e.who, role: e.role, added: e.added || '',
      active: !off && !ended, revoked_at: e.revoked_at || (ended ? 'ended ' + (e.expires_at || '') : ''), revoked_by: e.revoked_by || '',
      replaced: e.ended === 'new code'   // an old code whose person was given a new one (Codes.gs); its id moved to the new code
    });
  });
  return out;
}

/** Switch one code off, by its public id. Owner only (the caller checks). */
function sinkRevokeCode_(codeId, adminEmail, reason) {
  return withLock_(function () { return revokeCodeCore_(codeId, adminEmail, reason); });
}

/** The revoke itself, for callers that already hold the lock (Visit.gs grant_end). */
function revokeCodeCore_(codeId, adminEmail, reason) {
  var now = new Date(), id = String(codeId || '');
  if (!/^sc-[a-z0-9]{6}$/.test(id)) throw err_('INVALID', 'Say which code to switch off.');
  var reg = registry_(), hash = '', h;
  for (h in reg) if (Object.prototype.hasOwnProperty.call(reg, h) && reg[h].id === id) { hash = h; break; }
  if (!hash) throw err_('NOT_FOUND', 'That code was not found.');
  if (reg[hash].active === false || reg[hash].revoked_at) throw err_('ALREADY_REVOKED', 'That code is already switched off.');
  reg[hash].active = false;
  reg[hash].revoked_at = londonIso_(now);
  reg[hash].revoked_by = adminEmail;
  if (reason) reg[hash].revoked_reason = String(reason).slice(0, 200);
  setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));            // the code is dead from this line on
  var logged = true;
  try {
    appendPendingEvent_({
      event_id: newId_('evt', now), pending_id: 'rev-' + id, event: 'revoked', at: londonIso_(now), by: adminEmail, role: 'OWNER',
      kind: 'code_revoke', row_id: id, note: reason ? 'ended now: ' + String(reason).slice(0, 200) : 'staff code switched off', result: 'revoked'
    });
  } catch (e) { logged = false; Logger.log('Revoked ' + id + ' but could not log it: ' + (e && e.message)); }
  var mirrored = codeMirror_(id, reason ? 'ended now: ' + String(reason).slice(0, 100) : 'switched off by owner', null, now);   // Codes.gs: the hub's no-secrets list
  return { status: 'revoked', id: id, who: reg[hash].who, logged: logged, mirrored: mirrored };
}

/**
 * OWNER: edit LABEL and HOURS, then press Run in the Apps Script editor. Prints a visitor code ONCE, in the Execution log.
 * It saves temperatures to the guest list only, can see the room list and nothing else, ends by itself after HOURS hours, and can be switched off sooner on the
 * approvals page like any code. LABEL is a description such as 'Council visit Nov 2026': it is written on every reading.
 * The longest allowed is the rule row external.max_hours.guest, if there is one (no number is fixed here).
 */
function adminAddGuestCode() {
  var LABEL = 'Example visit';    // <- change this
  var HOURS = 8;                  // <- how many hours from now
  if (!(HOURS > 0)) throw new Error('HOURS must be more than 0.');
  var maxH = externalRule_('max_hours', ROLE_GUEST, todayLondon_(new Date()));
  if (maxH !== null && HOURS > maxH) throw new Error('HOURS can be ' + maxH + ' at most (rule external.max_hours.guest).');
  var salt = prop_(BLD.PROP.SALT);
  if (!salt) throw new Error('Run adminSetup first.');
  var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), code = '';
  for (var i = 0; i < 12; i++) code += alphabet.charAt(parseInt(raw.substr(i * 2, 2), 16) % alphabet.length);
  var now = new Date(), reg = registry_(), id = newCodeId_(), ends = londonIso_(new Date(now.getTime() + Math.round(HOURS * 3600000)));
  reg[hashCode_(code, salt)] = { id: id, who: 'Guest - ' + LABEL, role: ROLE_GUEST, active: true, added: londonIso_(now), expires_at: ends };
  setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));
  Logger.log('Visitor code for ' + LABEL + ': ' + code + '   (public id ' + id + ', ends ' + ends + ')');
  Logger.log('Give it to the visitor now. It is stored only as a one-way hash, so it cannot be shown again.');
  return code;
}
