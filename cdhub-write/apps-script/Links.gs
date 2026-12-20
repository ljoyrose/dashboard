/**
 * Record-to-record links (14 Nov 2026, DRAFT; the owner decision C, 13 Nov: one link table, shown on both sides,
 * addable from either side; free tags are links of a kind that carries no rule meaning).
 *
 *   action 'link_add'  adds one BLD-links row: from_table/from_id -> to_table/to_id with a role.
 *   action 'link_end'  ends one row by filling its to_date (blank = today). Never deletes, never edits anything else.
 *   action 'link_move' adds the same link from another record, then ends the old one, in one save (20 Dec 2026).
 *
 * Table names are the file stems (BLD-<table>.csv), so after the plural rename they follow the files. Both records
 * must exist in their files. The role is an owner rule row in BLD-breeding_rule (one rule list), in force today:
 *   link_kind.<role>               the words people see (e.g. "Placed in"); no row = the role cannot be used
 *   link_kind.<role>.from_tables   pipes of allowed table names; no row = any      (same for .to_tables)
 *   link_kind.<role>.max_per_from  e.g. 1 for "main" - adding a new one ends the oldest open one in the same save
 *   link_kind.<role>.who_may       pipes of roles (OWNER, STAFF, ...) or person:<code id>; no row = OWNER only
 *   link_kind.<role>.inherit_at_birth  pipes of to_ids, or * for all; none / blank / no row = off (15 Nov 2026, BB):
 *                                  a new record made from parent records (a pup from its litter's parents) gets
 *                                  the parents' open links of this kind, from its own start date (dob).
 * link_end takes an optional `reason`, kept in end_reason (15 Nov 2026, BB: why someone left a course or scheme).
 * One links table: the spec is ITEMS' TABLES.links (PR 568); the owner's generic add path writes the same file.
 * A second open row with the same from, to and kind is refused as DUPLICATE.
 * Rows follow STANDARD S4: from_date/to_date, source, set_by, set_on, created_at/updated_at (UTC).
 * Switch: TABLE_ON_links, OFF until the owner says go.
 */
var LINKS_ = {
  file: 'BLD-links.csv', on: 'links', idPrefix: 'lnk',
  need: ['id', 'tenant_id', 'from_table', 'from_id', 'role', 'to_table', 'to_id', 'from_date', 'to_date', 'source',
    'set_by', 'set_on', 'sort', 'note', 'end_reason', 'created_at', 'updated_at']
};
var LINK_TABLE_RE_ = /^[a-z][a-z0-9_]{0,40}$/;

function linksOn_() { return prop_(BLD.PROP.TABLE_ON_PREFIX + LINKS_.on) === 'true'; }
function linksFiles_() { return linksOn_() ? [LINKS_.file] : []; }
function linksUtc_(d) { return new Date(d.getTime()).toISOString().replace(/\.\d{3}Z$/, 'Z'); }

/** The roles in force on `day` from link_kind.<role>[.<setting>] rule rows: { role: {label, from_tables, ...} }. */
function linkKindsInForce_(day) {
  // 1.5.92 (TEST drill on 1.5.86: link_add opened 4 sheets, about 1.5-2 s untimed): the kept small-list copy under its
  // change time, as file_add's rules and the dog links, not a whole read of the settings each time. Timed: lk_rules.
  var t0 = Date.now(), rules;
  try { rules = store_readSmall_('BLD-breeding_rule.csv'); } finally { timing_('lk_rules', Date.now() - t0); }
  var out = {}, best = {}, tenant = prop_(BLD.PROP.TENANT_ID);
  if (!rules) return out;
  rules.records.forEach(function (r) {
    var m = /^link_kind\.([a-z][a-z0-9_]{0,39})(?:\.(from_tables|to_tables|max_per_from|who_may|inherit_at_birth))?$/.exec(String(r.rule_key || ''));
    if (!m || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    var from = String(r.effective_from || ''), to = String(r.to_date || ''), k = m[1] + '.' + (m[2] || 'label');
    if (!from || from > day || (to && to < day)) return;
    if (best[k] !== undefined && from < best[k]) return;
    best[k] = from;
    (out[m[1]] = out[m[1]] || {})[m[2] || 'label'] = String(r.value || '').trim();
  });
  Object.keys(out).forEach(function (k) { if (!out[k].label) delete out[k]; });
  return out;
}

function linkPipes_(v) { return String(v || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean); }

/** Who may add/end links of this kind: an owner setting on the kind row; blank = the owner only. */
function linkMay_(kind, who) {
  if (who.role === 'OWNER') return true;
  var may = linkPipes_(kind.who_may);
  return may.indexOf(who.role) >= 0 || (who.id && may.indexOf('person:' + who.id) >= 0);
}

/** Dog rows live in BLD-subject.csv. Older pages and the saved link rows say subjects. Either name is that file. */
function linkSameTable_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a === b) return true;
  return (a === 'subject' && b === 'subjects') || (a === 'subjects' && b === 'subject') || (a === 'file' && b === 'files') || (a === 'files' && b === 'file');
}
function linkTableAllowed_(list, table) { return list.some(function (x) { return linkSameTable_(x, table); }); }
function linkTableFile_(table) {
  var t = String(table || '');
  if (t === 'subjects') t = 'subject';
  else if (t === 'file') t = 'files';
  return 'BLD-' + t + '.csv';
}

// LAST ROWS FIRST (1.5.85, overseer; live 17 Dec 10:35Z: an evidence link_add took 24.4 s, about 18 s of it untimed, reading
// all 31,600 rows of every column of the temperatures, inside the save lock, to see that its reading exists). The record a
// link joins is nearly always fresh: the last rows are read first; only when it is not there are the id and tenant columns
// of every row read (no other column). A CSV list is read whole, as before. Same answer, same NOT_FOUND. timing: link_exists.
function linkRecordExists_(table, id) {
  var title = linkTableFile_(table), tenant = prop_(BLD.PROP.TENANT_ID), t0 = Date.now();
  var mine = function (r) { return !!r && r.id === id && (!tenant || !r.tenant_id || r.tenant_id === tenant); };
  try {
    var last = store_readTail_(title, BLD.LIMITS.SAVE_TAIL_ROWS, []);
    if (!last) return false;
    if (last.records.some(mine)) return true;
    if (!last.tail || last.complete) return false;   // the whole list was read
    var cols = store_readTail_(title, BLD.LIMITS.SAVE_TAIL_ROWS, ['id', 'tenant_id']), ids = cols.full.id || [], ten = cols.full.tenant_id || [];
    for (var i = 0; i < ids.length; i++) if (mine({ id: ids[i], tenant_id: ten[i] || '' })) return true;
    return false;
  } catch (e) { if (e && e.code === 'FILE_MISSING') return false; throw e; }   // no list yet: NOT_FOUND, as before
  finally { timing_('link_exists', Date.now() - t0); }
}

// CHECKS BEFORE THE LOCK (1.5.92): `pre` (optional) runs before the save lock and its answer is handed to `fn` inside it.
// Only checks whose answer cannot change while waiting go there: a record that exists stays (records are never deleted).
function linksEntry_(req, fn, pre) {
  if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off.');
  if (!req || typeof req !== 'object') throw err_('BAD_REQUEST', 'That request was not understood.');
  if (!linksOn_()) throw err_('TABLE_OFF', 'Saving to ' + LINKS_.file + ' is switched off.');
  var rid = String(req.request_id || '');
  if (!/^[A-Za-z0-9_\-]{8,64}$/.test(rid)) throw err_('BAD_REQUEST', 'The request had no valid reference.');
  var tAuth = Date.now();
  var who = authSaver_(req);
  timing_('sign_in', Date.now() - tAuth);
  var cache = CacheService.getScriptCache(), cached = cache.get('rid:' + rid);
  if (cached) { var again = JSON.parse(cached); again.repeat = true; return again; }
  var f = req.fields && typeof req.fields === 'object' ? req.fields : {};
  var ctx = pre ? pre(f, who, new Date()) : null;
  var tLock = Date.now(), tIn = 0;
  var result = withLock_(function () { tIn = Date.now(); return fn(f, who, new Date(), ctx); });
  timing_('lock_wait', tIn - tLock); timing_('work', Date.now() - tIn);
  cache.put('rid:' + rid, JSON.stringify(result), BLD.LIMITS.REQUEST_CACHE_SEC);
  return result;
}

function linksRead_() {
  var read = store_read_(LINKS_.file, true);
  dogcardHeader_(read, LINKS_.need, LINKS_.file);
  return read;
}

function linkOpen_(r, day) { return !String(r.to_date || '') || String(r.to_date) >= day; }
// NEVER IN FORCE (1.5.101, 17 Dec 2026, the owner: a photo removed on the day it was kept must not show that day): a link
// may end the day before it starts (to_date = from_date - 1). It was never in force, so it is never open and never a duplicate.
function linkNever_(r) { var to = String(r.to_date || ''); return !!to && to < String(r.from_date || ''); }
function linkEarliestEnd_(r) { var f = String(r.from_date || ''); return f ? addDays_(f, -1) : ''; }

function sinkLinkAdd_(req) {
  // 1.5.92: everything up to and including the record checks runs before the lock (linkAddCheck_); inside it, only the
  // links list is read, checked for the same open link and appended to. Same refusals, same order.
  return linksEntry_(req, function (f, who, now, c) { return linkAddIn_(c, who, now); }, linkAddCheck_);
}
/** link_add inside the lock (1.5.92; 1.5.93: shared with file_add_link): a record that may have gone is asked again, then the links list. */
function linkAddIn_(c, who, now) {
    var today = c.today, tenant = c.tenant, ft = c.ft, fid = c.fid, tt = c.tt, tid = c.tid, key = c.key, from = c.from;
    var sort = c.sort, kind = c.kind, note = c.note, source = c.source;
    if ((c.reFrom && !linkRecordExists_(ft, fid)) || (c.reTo && !linkRecordExists_(tt, tid))) throw err_('NOT_FOUND', 'That record was not found, so nothing was saved.');
    var read = linksRead_(), mine = function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; };
    var open = read.records.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) {
      return mine(x.r) && x.r.from_table === ft && x.r.from_id === fid && x.r.role === key && !linkNever_(x.r) && linkOpen_(x.r, from);
    });
    var clash = open.filter(function (x) { return x.r.to_table === tt && x.r.to_id === tid; })[0];
    if (clash) throw err_('DUPLICATE', 'That link is already there.', { duplicate_of: clash.r.id });

    var stamp = linksUtc_(now), ended = [];
    var max = parseInt(String(kind.max_per_from || ''), 10);
    if (max > 0 && open.length >= max) {
      // e.g. a new main photo: end the oldest open ones so the limit holds after this save
      open.sort(function (a, b) { return String(a.r.from_date).localeCompare(String(b.r.from_date)) || String(a.r.created_at).localeCompare(String(b.r.created_at)); });
      var endOn = addDays_(from, -1);   // 1.5.101: a link replaced on the day it started ends the day before (never in force)
      open.slice(0, open.length - max + 1).forEach(function (x) {
        var row = read.header.map(function (h) {
          if (h === 'to_date') return String(x.r.from_date || '') > endOn ? linkEarliestEnd_(x.r) : endOn;
          if (h === 'updated_at') return stamp;
          return x.r[h] == null ? '' : String(x.r[h]);
        });
        store_replaceRow_(LINKS_.file, read.header, x.i, row, read);
        ended.push(x.r.id);
      });
      read = linksRead_();
    }
    var ids = {}; read.records.forEach(function (r) { ids[r.id] = 1; });
    var id = newId_(LINKS_.idPrefix, now);
    while (ids[id]) id = newId_(LINKS_.idPrefix, now);
    var v = { id: id, tenant_id: tenant, from_table: ft, from_id: fid, to_table: tt, to_id: tid, role: key,
      sort: sort, note: note, from_date: from, to_date: '', source: source || ('App, ' + who.who),
      set_by: who.id || who.who, set_on: today, created_at: stamp, updated_at: '' };
    store_append_(LINKS_.file, read.header, read.header.map(function (h) { return v[h] == null ? '' : String(v[h]); }), read);
    return { status: 'saved', id: id, role: key, ended: ended };
}
/** True when a row of this table can be deleted after it was found: deleted on correction, a table with its own delete
 *  action (LINK_DELETABLE_: vaccination_delete, Dogcard.gs), or any table while record edits are on (record_delete). */
var LINK_DELETABLE_ = { vaccination: 1 };
function linkMayVanish_(table) {
  if (typeof editOn_ === 'function' && editOn_()) return true;
  var t = String(table || ''), spec = TABLES[t === 'subjects' ? 'subject' : t === 'file' ? 'files' : t];
  return !!(LINK_DELETABLE_[t] || (spec && spec.deleteOnCorrect));
}
/** link_add's checks before the lock (1.5.92): the fields, the kind in force and who may, and that both records exist. */
function linkAddCheck_(f, who, now, toNew) {   // toNew (1.5.93): the link goes to the file this same call keeps; its id comes inside the lock
  var errors = {}, today = todayLondon_(now), tenant = prop_(BLD.PROP.TENANT_ID);
  var ft = String(f.from_table || '').trim(), fid = String(f.from_id || '').trim();
  var tt = String(f.to_table || '').trim(), tid = String(f.to_id || '').trim();
  var key = String(f.role || '').trim(), from = String(f.from_date || '').trim() || today;
  var sort = String(f.sort == null ? '' : f.sort).trim();
  if (!LINK_TABLE_RE_.test(ft)) errors.from_table = 'Say which list this is from.';
  if (!LINK_TABLE_RE_.test(tt)) errors.to_table = 'Say which list this links to.';
  if (!ID_RE_.test(fid)) errors.from_id = 'Say which record this is from.';
  if (!toNew && !ID_RE_.test(tid)) errors.to_id = 'Say which record this links to.';
  if (!toNew && ft === tt && fid === tid) errors.to_id = 'Choose a different record.';
  if (!isRealDate_(from)) errors.from_date = 'Use a real date as YYYY-MM-DD.';
  if (sort && !/^\d{1,6}$/.test(sort)) errors.sort = 'Use a whole number.';
  var kinds = linkKindsInForce_(today), kind = kinds[key];
  if (!kind) errors.role = Object.keys(kinds).length ? 'Choose a kind of link on the list.' : 'No kinds of link are set up yet (link_kind rows).';
  var note = dogcardText_(f.note, 'note', errors, 500), source = dogcardText_(f.source, 'source', errors, 200);
  if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
  if (!linkMay_(kind, who)) throw err_('NOT_ALLOWED', 'Your role is not allowed to do this. Ask the owner.');
  var fts = linkPipes_(kind.from_tables), tts = linkPipes_(kind.to_tables);
  if (fts.length && !linkTableAllowed_(fts, ft)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { from_table: 'This kind of link cannot start from ' + ft + '.' } });
  if (tts.length && !linkTableAllowed_(tts, tt)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_table: 'This kind of link cannot go to ' + tt + '.' } });
  // Asked again inside the lock, as before 1.5.92: a record NOT found now (its own save may hold the lock this moment), and
  // any record of a table whose rows can be deleted (overseer 17 Dec: a correction deletes the reading it corrects,
  // deleteOnCorrect; record_delete when RECORD_EDIT_ON), so no link is written to a row deleted while it waited.
  var fromHere = linkRecordExists_(ft, fid), toHere = toNew || linkRecordExists_(tt, tid);
  var reFrom = !fromHere || linkMayVanish_(ft), reTo = toNew ? false : (!toHere || linkMayVanish_(tt));
  return { missing: !fromHere || !toHere, reFrom: reFrom, reTo: reTo, today: today, tenant: tenant, ft: ft, fid: fid, tt: tt, tid: tid, key: key, from: from, sort: sort, kind: kind, note: note, source: source };
}

function linkEndOne_(read, rec, idx, to, reason, stamp) {
  var row = read.header.map(function (h) {
    if (h === 'to_date') return to;
    if (h === 'updated_at') return stamp;
    if (h === 'end_reason') return reason;
    return rec[h] == null ? '' : String(rec[h]);
  });
  store_replaceRow_(LINKS_.file, read.header, idx, row, read);
}
function linkEndMany_(f, who, now) {
  var list = f.ends, today = todayLondon_(now);
  if (!list || !list.length || list.length > 200) throw err_('INVALID', 'Say which photos to remove.');
  var rerr = {}, reason = dogcardText_(f.reason, 'reason', rerr, 500);
  if (Object.keys(rerr).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: rerr });
  var saved = [], already = [];
  for (var n = 0; n < list.length; n++) {
    var one = list[n] || {}, rowId = String(one.id || '').trim(), to = String(one.to_date || '').trim() || today;
    if (!ID_RE_.test(rowId) || !isRealDate_(to)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { id: 'Say which link to end.' } });
    var read = linksRead_(), tenant = prop_(BLD.PROP.TENANT_ID), idx = -1;
    read.records.forEach(function (r, i) { if (r.id === rowId && (!tenant || !r.tenant_id || r.tenant_id === tenant)) idx = i; });
    if (idx < 0) throw err_('NOT_FOUND', 'That link was not found.');
    var rec = read.records[idx], kind = linkKindsInForce_(today)[rec.role] || {};
    if (!linkMay_(kind, who)) throw err_('NOT_ALLOWED', 'Your role is not allowed to do this. Ask the owner.');
    if (String(rec.to_date || '')) { already.push(rowId); continue; }
    if (to < linkEarliestEnd_(rec)) to = linkEarliestEnd_(rec);   // 1.5.101: the day before it started at the earliest (never in force)
    linkEndOne_(read, rec, idx, to, reason, linksUtc_(now));
    saved.push(rowId);
  }
  return { status: 'saved', ids: saved, already: already };
}
function sinkLinkEnd_(req) {
  return linksEntry_(req, function (f, who, now) {
    if (f.ends) return linkEndMany_(f, who, now);
    var rowId = String(f.id || '').trim(), today = todayLondon_(now), to = String(f.to_date || '').trim() || today;
    if (!ID_RE_.test(rowId)) throw err_('INVALID', 'Say which link to end.');
    var rerr = {}, reason = dogcardText_(f.reason, 'reason', rerr, 500);
    if (Object.keys(rerr).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: rerr });
    if (!isRealDate_(to)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_date: 'Use a real date as YYYY-MM-DD.' } });
    var read = linksRead_(), tenant = prop_(BLD.PROP.TENANT_ID), idx = -1;
    read.records.forEach(function (r, i) { if (r.id === rowId && (!tenant || !r.tenant_id || r.tenant_id === tenant)) idx = i; });
    if (idx < 0) throw err_('NOT_FOUND', 'That link was not found.');
    var rec = read.records[idx], kind = linkKindsInForce_(today)[rec.role] || {};
    if (!linkMay_(kind, who)) throw err_('NOT_ALLOWED', 'Your role is not allowed to do this. Ask the owner.');
    // Already ended: the link is in the state this save wanted. Say saved so the phone stops and does not send it again.
    if (String(rec.to_date || '')) return { status: 'saved', id: rowId, ended: String(rec.to_date), already: true };
    if (to < linkEarliestEnd_(rec)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_date: 'The end date cannot be more than a day before the start date.' } });   // 1.5.101: from_date - 1 = never in force
    linkEndOne_(read, rec, idx, to, reason, linksUtc_(now));
    return { status: 'saved', id: rowId, ended: to };
  });
}

// MOVE (20 Dec 2026, overseer for the owner: a reading photo moved to the right reading is never unlinked on the way).
// action 'link_move' {id, from_id, from_table?, from_date?, to_date?, reason?}: ONE save under the lock. The new link
// (same role and same file, from the record it moves to) is checked and added FIRST; only then is the old one ended.
// If anything about the new link fails, nothing is written and the old link stays in force. The file itself is only
// read: it is never deleted or trashed. Defaults: the new link starts when the old one did; the old one ends the day
// before it started (never in force: the photo was on the wrong record); end_reason says where it moved to.
function linkMoveCheck_(f, who, now) {
  var rowId = String(f.id || '').trim();
  if (!ID_RE_.test(rowId)) throw err_('INVALID', 'Say which link to move.');
  var rerr = {}, reason = dogcardText_(f.reason, 'reason', rerr, 500);
  if (Object.keys(rerr).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: rerr });
  var to = String(f.to_date || '').trim();
  if (to && !isRealDate_(to)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_date: 'Use a real date as YYYY-MM-DD.' } });
  var old = linkMoveFind_(rowId);
  var add = linkAddCheck_({ from_table: String(f.from_table || '').trim() || old.from_table, from_id: f.from_id,
    to_table: old.to_table, to_id: old.to_id, role: old.role, sort: old.sort, note: old.note, source: old.source,
    from_date: String(f.from_date || '').trim() || old.from_date }, who, now);
  if (add.ft === old.from_table && add.fid === old.from_id) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { from_id: 'Choose a different record.' } });
  return { rowId: rowId, reason: reason, to: to, add: add };
}
function linkMoveFind_(rowId) {
  var read = linksRead_(), tenant = prop_(BLD.PROP.TENANT_ID), idx = -1;
  read.records.forEach(function (r, i) { if (r.id === rowId && (!tenant || !r.tenant_id || r.tenant_id === tenant)) idx = i; });
  if (idx < 0) throw err_('NOT_FOUND', 'That link was not found.');
  var rec = read.records[idx];
  rec._idx = idx; rec._read = read;
  return rec;
}
function sinkLinkMove_(req) {
  return linksEntry_(req, function (f, who, now, c) {
    var old = linkMoveFind_(c.rowId);   // asked again inside the lock: it may have ended while this save waited
    if (String(old.to_date || '')) throw err_('ALREADY_ENDED', 'That photo was already removed or moved, so nothing was changed.', { ended: String(old.to_date) });
    var added = linkAddIn_(c.add, who, now);   // throws before writing on NOT_FOUND / DUPLICATE: the old link is untouched
    var after = linkMoveFind_(c.rowId), earliest = linkEarliestEnd_(after);
    var to = c.to || earliest;
    if (to < earliest) to = earliest;
    linkEndOne_(after._read, after, after._idx, to, c.reason || ('Moved to ' + added.id), linksUtc_(now));
    return { status: 'saved', id: added.id, moved_from: c.rowId, ended: to };
  }, linkMoveCheck_);
}

/**
 * Links a new record inherits from its parents (15 Nov 2026, BB): for each kind whose inherit_at_birth row is in
 * force on `day`, every open link of that kind from a parent (same table) to an allowed to_id is copied to the new
 * record, from `day`. Called INSIDE the caller's save and lock (e.g. DOGCARD subject_create with a birth litter).
 * Does nothing while links are switched off. Returns the new link ids.
 */
function linkInherit_(table, childId, parentIds, day, who, now) {
  if (!linksOn_() || !parentIds || !parentIds.length) return [];
  var kinds = linkKindsInForce_(day), tenant = prop_(BLD.PROP.TENANT_ID), made = [];
  var roles = Object.keys(kinds).filter(function (k) {
    var v = String(kinds[k].inherit_at_birth || '').trim();
    return v && v.toLowerCase() !== 'none';
  });
  if (!roles.length) return made;
  var read = linksRead_(), stamp = linksUtc_(now), ids = {};
  read.records.forEach(function (r) { ids[r.id] = 1; });
  var mine = function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; };
  var has = function (role, tt, tid) {
    return read.records.some(function (r) {
      return mine(r) && r.from_table === table && r.from_id === childId && r.role === role && r.to_table === tt && r.to_id === tid && linkOpen_(r, day);
    });
  };
  roles.forEach(function (role) {
    var allow = linkPipes_(kinds[role].inherit_at_birth), all = allow.indexOf('*') >= 0;
    linksRead_().records.filter(function (r) {
      return mine(r) && r.from_table === table && parentIds.indexOf(r.from_id) >= 0 && r.role === role &&
        String(r.from_date || '') <= day && linkOpen_(r, day) && (all || allow.indexOf(r.to_id) >= 0);
    }).forEach(function (p) {
      if (has(role, p.to_table, p.to_id)) return;                 // both parents on the same scheme: one link
      var id = newId_(LINKS_.idPrefix, now);
      while (ids[id]) id = newId_(LINKS_.idPrefix, now);
      ids[id] = 1;
      var v = { id: id, tenant_id: tenant, from_table: table, from_id: childId, to_table: p.to_table, to_id: p.to_id, role: role,
        sort: '', note: '', end_reason: '', from_date: day, to_date: '', source: 'inherited at birth from ' + p.from_id,
        set_by: who.id || who.who, set_on: todayLondon_(now), created_at: stamp, updated_at: '' };
      var row = read.header.map(function (h) { return v[h] == null ? '' : String(v[h]); });
      store_append_(LINKS_.file, read.header, row, read);
      read = linksRead_();
      made.push(id);
    });
  });
  return made;
}

/**
 * EVIDENCE GOES WITH A CORRECTION (1.5.98, overseer 17 Dec 2026: an amended reading lost its photo, still linked to the
 * reading it corrects). Called INSIDE the correction's save and lock, after the correction is written: each open link from
 * the corrected record to a file (a photo, a certificate) is copied, same role, to the correction. Nothing is re-pointed or
 * ended; a link already there is not copied twice. Best effort: a failure is answered as -1 and the correction stays saved
 * (the pages also follow corrects_id). Returns how many links were copied.
 */
function linkCopyOnCorrect_(table, oldId, newId, who, now) {
  if (!linksOn_() || !oldId || !newId) return 0;
  try {
    var read = linksRead_(), tenant = prop_(BLD.PROP.TENANT_ID), day = todayLondon_(now), stamp = linksUtc_(now), ids = {};
    var mine = function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; };
    read.records.forEach(function (r) { ids[r.id] = 1; });
    var src = read.records.filter(function (r) { return mine(r) && r.from_table === table && r.from_id === oldId && r.to_table === 'files' && linkOpen_(r, day) && !linkNever_(r); });   // a link never in force (1.5.101) is never copied (Bugbot on #1524)
    var rows = [];
    src.forEach(function (p) {
      var has = read.records.some(function (r) { return mine(r) && r.from_table === table && r.from_id === newId && r.role === p.role && r.to_table === p.to_table && r.to_id === p.to_id && linkOpen_(r, day) && !linkNever_(r); });
      if (has) return;
      var id = newId_(LINKS_.idPrefix, now);
      while (ids[id]) id = newId_(LINKS_.idPrefix, now);
      ids[id] = 1;
      var v = { id: id, tenant_id: tenant, from_table: table, from_id: newId, to_table: p.to_table, to_id: p.to_id, role: p.role,
        sort: p.sort || '', note: '', end_reason: '', from_date: p.from_date || day, to_date: p.to_date || '', source: 'copied with the correction of ' + oldId,   // keeps its end date (Bugbot on #1526)
        set_by: (who && (who.id || who.who)) || '', set_on: day, created_at: stamp, updated_at: '' };
      rows.push(read.header.map(function (h) { return v[h] == null ? '' : String(v[h]); }));
    });
    if (rows.length) store_appendMany_(LINKS_.file, read.header, rows, read);
    return rows.length;
  } catch (e) { linkCopyWarn_(oldId, newId); return -1; }
}
/** A copy that failed is never silent (overseer 19 Dec 2026): the save answer says so (photo_note), and the last 20 such
 *  stay 24 hours in ?status=1 sheetWarnings, with the two record ids only. */
var LINK_COPY_NOTE_ = 'Photo not carried over to the correction; the original keeps it.';
function linkCopyWarn_(oldId, newId) {
  try {
    var c = CacheService.getScriptCache(), list = JSON.parse(c.get('save:linkcopy') || '[]');
    list.push({ from: String(oldId), to: String(newId), at: new Date().toISOString() });
    c.put('save:linkcopy', JSON.stringify(list.slice(-20)), 86400);
  } catch (e) { /* the answer still says so */ }
}
function linkCopyWarnings_() {
  try {
    return JSON.parse(CacheService.getScriptCache().get('save:linkcopy') || '[]').map(function (w) {
      return { from: w.from, to: w.to, at: w.at, message: 'The photo links of ' + w.from + ' were not carried over to its correction ' + w.to + '; the original keeps them.' };
    });
  } catch (e) { return []; }
}

/** A pup made from a birth litter inherits its parents' links (the litter's dam and sire), from its dob. */
function linkInheritAtBirth_(pupId, litterId, dob, who, now) {
  if (!linksOn_() || !litterId || !dob) return [];
  var lit = store_read_('BLD-litter.csv', false), tenant = prop_(BLD.PROP.TENANT_ID), parents = [];
  (lit ? lit.records : []).forEach(function (r) {
    if (r.id !== litterId || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    [r.dam_subject_id, r.sire_subject_id].forEach(function (p) { p = String(p || '').trim(); if (p && parents.indexOf(p) < 0) parents.push(p); });
  });
  return linkInherit_('subject', pupId, parents, dob, who, now);
}
