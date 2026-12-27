/**
 * The code-gated READ action. A staff code can read a list only as far as the owner has allowed.
 *
 * DEFAULT DENY. Nothing is readable until BOTH are true:
 *   1. READ_ENABLED is 'true' (a switch the owner sets; off by default), and
 *   2. BLD-field_visibility.csv has rows for the code's audience (OWNER -> aud-admin, STAFF -> aud-staff)
 *      on that table. The file is only ever READ here; this script never writes to it.
 *
 * Rows used (existing columns of BLD-field_visibility.csv only: table_name, field_name, audience_id,
 * visible, condition, redaction):
 *   - a COLUMN is shown when a row says visible = yes with an empty condition and an empty redaction.
 *     A visible = no row for the same column always wins. A column with a condition or redaction we
 *     cannot apply is NOT shown (it stays hidden rather than guessed).
 *   - PER-PERSON OVERRIDES: a row whose audience_id is  person:<staff code id>  (the short id shown on the owner page,
 *     e.g. person:sc-k3f9ab) is read on top of the role rows. A person row beats the role row for the same column,
 *     and a person row-rule (*) beats the role's row-rule. No person row means the role's rows apply. Default deny stays.
 *   - the ROWS shown are set by a row whose field_name is *  (an asterisk). Its condition says how many:
 *         (empty)               every row of this kennel
 *         rows_days<=N          rows from the last N days (needs a date column on that list)
 *         own_rows_days<=N      only rows this person entered, from the last N days
 *         key_prefix=<p>        only rows whose key column starts with <p> (e.g. key_prefix=job. on breeding_rule:
 *                               staff phones read the job.* owner settings and nothing else; 15 Nov 2026, SOPJOBS S8)
 *         key_in=<a>|<b>        only rows whose key column is exactly one of these (2 Dec 2026: links, key_in=member_of)
 *         self_rows             only rows about this person: the list's person column is this code's id (20 Dec 2026, rota:
 *                               each phone sees its own shifts). self_rows&key_in=<a>|<b> also keeps only those key values
 *                               (leave: self_rows&key_in=holiday shows a phone its own holiday, never sickness).
 *         key_prefix=<p>|<q>    several prefixes in one rule, up to 10, joined by | (22 Nov 2026: staff also need
 *                               the size rows, e.g. key_prefix=job.|size_from_kg.|size_colour.|size_label.); a row
 *                               whose key starts with any of them is shown, every other row stays hidden
 *     No * row, or one we cannot understand, means no rows at all.
 *   - DATED HIDING (15 Nov 2026, Q3; optional columns at the end of the file, read only when they are there):
 *         from_date / to_date   the row is in force only from .. to (both days included, London); blank = no limit.
 *                               A date that is not a real date: a hide row (visible = no) still counts, a show row does not.
 *         role_code             OWNER / STAFF / GUEST: the row is for that role when audience_id is blank.
 *         row_id                hides ONE record (its id column): field_name * hides the whole record, a column name
 *                               hides that one cell (sent blank). Only visible = no rows count here: a row_id row never
 *                               shows anything the owner has not allowed. Hides from the person's and the role's rows both apply.
 *         source                why the row is there; not read.
 *     No such columns, or blank: everything works as before.
 * Staff never get the tenant_id column, the permissions file, the approvals queue or any list that is not in READABLE.
 */

function readEnabled_() { return prop_(BLD.PROP.READ_ENABLED) === 'true'; }

/** Understand a row-rule. Returns null if it is not one of the three known forms (then it is refused). */
function parseScope_(cond, rd) {
  cond = String(cond || '').trim();
  if (cond === '') return { kind: 'all', rank: 2 };
  var kp = /^key_prefix=([a-z][a-z0-9_]{0,39}\.(?:\|[a-z][a-z0-9_]{0,39}\.){0,9})$/.exec(cond);
  if (kp) { var ps = kp[1].split('|'); return rd.keyCol ? { kind: 'prefix', prefix: ps[0], prefixes: ps, rank: 1 } : null; }
  // 2 Dec 2026: key_in=<a>|<b> shows only rows whose key column is exactly one of the values (links: key_in=member_of,
  // so staff phones read dog groups and no photo, document or placement links). Needs a keyCol; else refused.
  var ki = /^key_in=([a-z][a-z0-9_]{0,39}(?:\|[a-z][a-z0-9_]{0,39}){0,9})$/.exec(cond);
  if (ki) return rd.keyCol ? { kind: 'exact', values: ki[1].split('|'), rank: 1 } : null;
  // 20 Dec 2026 (rota): self_rows = rows whose person column is this code's id; &key_in narrows by the key column too
  var sr = /^self_rows(?:&key_in=([a-z][a-z0-9_]{0,39}(?:\|[a-z][a-z0-9_]{0,39}){0,9}))?$/.exec(cond);
  if (sr) {
    if (!rd.personCol || (sr[1] && !rd.keyCol)) return null;
    // the narrower rule wins when one audience has both (review 20 Dec 2026): self_rows&key_in ranks below plain self_rows
    return sr[1] ? { kind: 'self', values: sr[1].split('|'), rank: -1 } : { kind: 'self', values: null, rank: 0 };
  }
  var m = /^(own_rows_days|rows_days)<=(\d{1,3})$/.exec(cond);
  if (!m) return null;
  var days = parseInt(m[2], 10);
  if (days < 1 || !rd.dateCol) return null;
  if (m[1] === 'own_rows_days') return rd.authorCol ? { kind: 'own', days: days, rank: 0 } : null;
  return { kind: 'recent', days: days, rank: 1 };
}

/**
 * What does ONE audience's rows say about one list? Nothing is decided here; the layers are combined in readAccess_.
 *   fields[col] = 'yes' | 'no'   an explicit row for that column (a yes with a condition or redaction we cannot apply counts as 'no':
 *                                it stays hidden rather than guessed; visible = no beats visible = yes for the same column)
 *   hasRows                      this audience has any row at all for the list
 *   star                         true if it has a row-rule (field *); scope = the narrowest understood rule, or null; bad = a rule we cannot understand
 */
function readLayer_(policy, rd, audience) {
  var L = { fields: {}, hasRows: false, star: false, scope: null, bad: false, hideRows: {}, hideCells: {} };
  policy.forEach(function (r) {
    if (r.table_name !== rd.vis || r.audience_id !== audience) return;
    var yes = String(r.visible || '').toLowerCase() === 'yes';
    var rowId = String(r.row_id || '').trim();
    if (rowId) {                                                  // Q3: one record or one cell, hide only
      if (yes) return;
      if (r.field_name === '*') L.hideRows[rowId] = true;
      else (L.hideCells[rowId] = L.hideCells[rowId] || {})[r.field_name] = true;
      return;
    }
    L.hasRows = true;
    if (r.field_name === '*') {
      L.star = true;
      if (!yes) { L.bad = true; return; }
      var sc = parseScope_(r.condition, rd);
      if (!sc) { L.bad = true; return; }
      if (!L.scope || sc.rank < L.scope.rank) L.scope = sc;   // if several, the narrowest wins
      return;
    }
    var usable = yes && String(r.condition || '').trim() === '' && String(r.redaction || '').trim() === '';
    if (!usable) { L.fields[r.field_name] = 'no'; return; }
    if (L.fields[r.field_name] !== 'no') L.fields[r.field_name] = 'yes';
  });
  return L;
}

/**
 * What may this person see of one list? null = nothing. DEFAULT DENY.
 * `audiences` = {person: 'person:<staff code id>' or '', role: 'aud-staff' / 'aud-admin' or ''}.
 * A row for the PERSON beats a row for the ROLE, column by column and for the row-rule; where the person has no
 * row, the role's row applies; where neither has one, nothing is shown.
 */
function readAccess_(policy, rd, audiences) {
  var none = function () { return { fields: {}, hasRows: false, star: false, scope: null, bad: false, hideRows: {}, hideCells: {} }; };
  var P = audiences.person ? readLayer_(policy, rd, audiences.person) : none();
  var R = audiences.role ? readLayer_(policy, rd, audiences.role) : none();
  var chosen = P.star ? P : R;                                   // the row-rule: the person's if there is one
  if (chosen.bad || !chosen.scope) return null;
  var cols = {}, name;
  [R, P].forEach(function (L) {                                  // role first, then the person's rows over it
    for (name in L.fields) if (Object.prototype.hasOwnProperty.call(L.fields, name)) cols[name] = L.fields[name];
  });
  var fields = {};
  for (name in cols) if (Object.prototype.hasOwnProperty.call(cols, name) && cols[name] === 'yes') fields[name] = true;
  if (!Object.keys(fields).length) return null;
  var hideRows = {}, hideCells = {};                             // Q3: hides from both layers apply (the narrower view wins)
  [R, P].forEach(function (L) {
    for (var id in L.hideRows) if (Object.prototype.hasOwnProperty.call(L.hideRows, id)) hideRows[id] = true;
    for (var rid in L.hideCells) if (Object.prototype.hasOwnProperty.call(L.hideCells, rid)) {
      hideCells[rid] = hideCells[rid] || {};
      for (var c in L.hideCells[rid]) if (Object.prototype.hasOwnProperty.call(L.hideCells[rid], c)) hideCells[rid][c] = true;
    }
  });
  return { fields: fields, scope: chosen.scope, hideRows: hideRows, hideCells: hideCells };
}

/**
 * Q3 (15 Nov 2026): is a visibility row in force on this London day? Blank dates = no limit; both days included.
 * A date we cannot read: a hide row counts (the safe side), a show row does not.
 */
function visInForce_(r, day) {
  var from = String(r.from_date || '').trim(), to = String(r.to_date || '').trim();
  var hide = String(r.visible || '').toLowerCase() !== 'yes';
  if ((from && !isRealDate_(from)) || (to && !isRealDate_(to))) return hide;
  return (!from || from <= day) && (!to || to >= day);
}

/** Q3: role_code names the role a row is for when audience_id is blank (OWNER -> aud-admin and so on). */
function visAudience_(r) {
  var a = String(r.audience_id || '').trim();
  if (a) return a;
  var role = String(r.role_code || '').trim().toUpperCase();
  return role ? audienceFor_(role) : '';
}

function readPolicy_(tenant, day) {
  var f = store_read_(BLD.VISIBILITY_FILE, false);
  if (!f) throw err_('READ_NOT_CONFIGURED', 'Reading is not set up yet (the permissions file was not found), so nothing can be read.');
  ['table_name', 'field_name', 'audience_id', 'visible', 'condition', 'redaction'].forEach(function (c) {
    if (f.header.indexOf(c) < 0) throw err_('READ_NOT_CONFIGURED', 'The permissions file does not have the columns the read system expects, so nothing can be read.');
  });
  return f.records.filter(function (r) { return (!r.tenant_id || r.tenant_id === tenant) && (!day || visInForce_(r, day)); })
    .map(function (r) { var o = {}; for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) o[k] = r[k]; o.audience_id = visAudience_(r); return o; });
}

/**
 * An optional narrowing of a read: {area_id, from, to}. It can only ever show FEWER rows than the permissions allow.
 * from/to are London days (YYYY-MM-DD, both included) on the list's date column. Anything not understood is refused.
 */
function readFilter_(f, rd, header) {
  var out = { area_id: '', from: '', to: '' };
  if (f === undefined || f === null) return out;
  var bad = err_('BAD_FILTER', 'That filter was not understood.');
  if (typeof f !== 'object' || Array.isArray(f)) throw bad;
  for (var k in f) {
    if (!Object.prototype.hasOwnProperty.call(f, k)) continue;
    if (!Object.prototype.hasOwnProperty.call(out, k)) throw bad;
    var v = f[k] === undefined || f[k] === null ? '' : String(f[k]).trim();
    if (v === '') continue;
    if (k === 'area_id') { if (!ID_RE_.test(v) || header.indexOf('area_id') < 0) throw bad; }
    else if (!isRealDate_(v) || !rd.dateCol) throw bad;
    out[k] = v;
  }
  if (out.from && out.to && out.from > out.to) throw bad;
  return out;
}

/**
 * A read that asks only for rows from a date on (filter.from) reads just the newest rows when they reach back past it
 * (22 Nov 2026: the staff Temperatures screen read all ~31,000 readings on every open and sat on "Loading..." for
 * minutes). Rows are added in time order, so when the first RECENT_EDGE rows of the newest block are all older than
 * `from`, nothing newer can sit above it. Otherwise (a short table, a CSV, rows out of order, no date column) it returns
 * null and the caller reads the whole table as before. Same shape as store_read_.
 */
var RECENT_EDGE_ = 20;
var READ_TAIL_TRIED_ = false;   // set when readRecent_ read the tail but it did not reach back far enough (read timings)
function readRecent_(rd, f) {
  READ_TAIL_TRIED_ = false;
  var from = f && typeof f === 'object' && !Array.isArray(f) && f.from ? String(f.from).trim() : '';
  if (!from || !rd.dateCol || !isRealDate_(from)) return null;
  var file = store_findOne_(rd.file);
  if (!file || !store_isSheet_(file)) return null;
  var t = store_readTail_(rd.file, BLD.LIMITS.READ_TAIL_ROWS, []);
  READ_TAIL_TRIED_ = true;
  if (t.complete) return t;
  var edge = t.records.slice(0, RECENT_EDGE_);
  if (edge.length < RECENT_EDGE_) return null;
  var older = edge.every(function (r) { var d = String(r[rd.dateCol] || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < from; });
  if (older) return t;
  READ_TAIL_TRIED_ = 'above';
  return store_completeTail_(t);   // the rows above the tail only, never the whole sheet again (1 Dec 2026)
}

/**
 * Over the row cap (29 Nov 2026): the job log kept its last 3,000 rows BY SHEET POSITION. Back-filled rows (old dates,
 * added late) filled that tail, so the real taps from a few days earlier were cut and the staff Jobs page showed a daily
 * job as 28 days late. For a list with keepLatest, the newest row of each job target comes first (job, dog, room,
 * litter, item and outcome; for a whole-site session row, each dog it covers), then the rest of the cap is filled with
 * the newest rows BY DATE (happened_at, else the date column). Never more than the cap. Rows go back in sheet order.
 */
function readKeepLatest_(hits, rd, cap) {
  function when(r) { return String(r.happened_at || r[rd.dateCol] || ''); }   // the day it was done, as the due rules read it (an import's taken_at is the import day)
  var best = {}, keep = {}, kept = 0;
  hits.forEach(function (r, i) {
    var d = when(r), base = [r.check_type_id, r.area_id || '', r.litter_id || '', r.item_id || '', r.outcome || ''].join('|');
    var keys = String(r.covered_ids || '').trim()
      ? String(r.covered_ids).split('|').map(function (id) { return 'cov|' + base + '|' + id.trim(); })
      : [base + '|' + (r.subject_id || '')];
    keys.forEach(function (k) { var b = best[k]; if (!b || d > b.d || (d === b.d && i > b.i)) best[k] = { i: i, d: d }; });
  });
  /* bounded: on a very big site the newest-per-target rows alone could pass the cap, so then only the targets with the
     newest dates are kept (a target last done long ago drops first), and the payload never goes over the cap */
  var firsts = [], seen = {};
  Object.keys(best).forEach(function (k) { var b = best[k]; if (!seen[b.i]) { seen[b.i] = true; firsts.push(b); } });
  firsts.sort(function (x, y) { return x.d < y.d ? 1 : x.d > y.d ? -1 : y.i - x.i; });
  firsts.slice(0, cap).forEach(function (b) { keep[b.i] = true; kept++; });
  var rest = [];
  hits.forEach(function (r, i) { if (!keep[i]) rest.push({ i: i, d: when(r) }); });
  rest.sort(function (x, y) { return x.d < y.d ? 1 : x.d > y.d ? -1 : y.i - x.i; });
  for (var n = 0; n < rest.length && kept < cap; n++, kept++) keep[rest[n].i] = true;
  return hits.filter(function (r, i) { return keep[i]; });
}

/* STAFF WORDS (6 Dec 2026, cross-species): the words a staff screen shows for the animals. Worked out by the save
   warm-up and after a species.* rule save, and kept in the script cache. A read only looks them up: a miss sends none
   and the phone keeps the words it had. n common name, p plural, y young, g group of young, f female, m male, b birth. */
var WORDS_KEY_ = 'words:';
var WORDS_COLS_ = { n: 'common_name', p: 'plural_word', y: 'young_word', g: 'group_of_young_word', f: 'adult_female_word', m: 'adult_male_word', b: 'birth_event_word' };
/** The site's species (the one most animals have), then each word: the owner's dated row species.<id>.<col> in force
 *  on day, else the species row, else (common name only) the records' own word. A word not found is left out. */
// 6 Dec 2026 (live warm-up 44-77 s -> 94.6 s after 1.5.35): the most common species is counted from the remembered
// id -> species set (store_lookups_, kept 6 h under the dog list's change time), not a full read of every dog row and
// column. Same rows (this tenant's, or no tenant), same order, so the same species wins, ties included (first to the top).
var WORDS_SPECIES_LK_ = { name: 'species_of', file: 'BLD-subject.csv', idCol: 'id', valCol: 'species' };
// WORDS FROM KEPT COPIES (1.5.70, overseer; live warm-ups: words_ms 7.0-9.0 s): the species rows and the breeding rules
// are read through their whole-records copies (store_readSmall_: Drive's change time AND the write mark, 1.5.69), which
// the warm-up keeps (warmSmallTitles_, Admin.gs); a copy that is missing, stale or too big is read in full, as before.
// A species-word rule save refreshes the words after its own write, which marked the file and cleared its copy, so the
// new rule is read. Only the words step changes: the dog-card save path keeps its own fresh reads (dogcardRows_).
// While the warm-up runs, WORDS_TIMING_ collects this step's parts (ms) and the two copies' sizes (bytes), numbers only.
var WORDS_TIMING_ = null;
function wordsRows_(file, part) {
  var t0 = Date.now(), r = null, out;
  try { r = store_readSmall_(file, SMALL_KEEP_S_); } catch (e) { r = null; }
  if (r) {
    var tenant = prop_(BLD.PROP.TENANT_ID);
    out = r.records.filter(function (x) { return !tenant || !x.tenant_id || x.tenant_id === tenant; });
  } else out = dogcardRows_(file);
  if (WORDS_TIMING_) {
    WORDS_TIMING_['words_' + part + '_ms'] = Date.now() - t0;
    WORDS_TIMING_['words_' + part + '_kept'] = r && r.cached ? 1 : 0;
    try { WORDS_TIMING_['words_' + part + '_bytes'] = JSON.stringify(r ? r.records : out).length; } catch (e) { /* a number only */ }
  }
  return out;
}
function speciesWords_(day) {
  var n = {}, best = '', top = 0, sp = null, t0 = Date.now();
  try { sp = store_lookups_({ lookups: [WORDS_SPECIES_LK_] }, prop_(BLD.PROP.TENANT_ID) || '', null).species_of; } catch (e) { sp = null; }
  if (WORDS_TIMING_) WORDS_TIMING_.words_lk_ms = Date.now() - t0;
  Object.keys(sp || {}).forEach(function (id) { var v = sp[id], k = typeof v === 'string' ? v.trim() : ''; if (k && (n[k] = (n[k] || 0) + 1) > top) { top = n[k]; best = k; } });
  var all = wordsRows_(SPECIES_FILE_, 'species');
  var row = speciesRowOf_(all, best) || (all.length === 1 ? all[0] : null);
  var out = speciesRowWords_(row, day, row ? wordsRows_(TABLES.breeding_rule.file, 'rules') : []);
  if (!out.n && !row && best) out.n = best.replace(/^sp-/i, '');
  return out;
}
/** The species row a record's word names (its id, code or common name, any case), or null. */
function speciesRowOf_(all, word) {
  var l = String(word || '').trim().toLowerCase();
  return all.filter(function (r) { return l && [r.id, r.code, r.common_name].some(function (v) { return String(v || '').trim().toLowerCase() === l; }); })[0] || null;
}
/** One species' words on day: the owner's dated row species.<id>.<col> in force, else the row's column. Also Inspect.gs. */
function speciesRowWords_(row, day, rules) {
  var out = {};
  Object.keys(WORDS_COLS_).forEach(function (k) {
    var col = WORDS_COLS_[k], key = row ? 'species.' + row.id + '.' + col : '', o = null;
    rules.forEach(function (x) { var a = String(x.effective_from || ''); if (key && x.rule_key === key && a && a <= day && !(x.to_date && x.to_date < day) && (!o || a >= o.effective_from)) o = x; });
    var v = String((o && o.value) || (row && row[col]) || '').trim();
    if (v) out[k] = v;
  });
  return out;
}
/** Work the words out again and keep them for every read. Never throws: a failure leaves the last words in place. */
function wordsRefresh_(tenant, now) {
  try {
    if (!tenant) return false;
    CacheService.getScriptCache().put(WORDS_KEY_ + tenant, JSON.stringify(speciesWords_(todayLondon_(now || new Date()))), 21600);
    return true;
  } catch (e) { return false; }
}

/** Main entry for a read. Returns {table, fields, rows, ...} or throws err_. */
function sinkRead_(req) {
  var now = new Date(), nowMs = now.getTime();
  if (!readEnabled_()) throw err_('READ_OFF', 'Reading from the records is switched off.');
  // a visitor card (Visit.gs) reads like an inspector link, only while its visit is live; a bad code or tag stops here
  // READ TIMINGS (1 Dec 2026: one live read took 177.8 s and the status page could not say which list or which step).
  // Each step is timed, with the list's key and how it was read; numbers and the table key only, never data or names.
  var tStep = Date.now(), step = function (name) { var t = Date.now(); timing_(name, t - tStep); tStep = t; };
  var who = req.t ? visitCardWho_(req.t, now) : authSaver_(req);   // a card tag, or an owner Google sign-in, or a staff code; a bad one stops here
  step('sign_in');
  if (who.role === ROLE_INSPECTOR) return inspectSinkRead_(req, who, now);   // Inspect.gs: only its own link rows, never this file's rules

  var key = typeof req.table === 'string' ? req.table : '';
  if (SAVE_TIMING_ && Object.prototype.hasOwnProperty.call(READABLE, key)) SAVE_TIMING_.read_table = key;
  if (!Object.prototype.hasOwnProperty.call(READABLE, key)) {
    throw err_('FILE_NOT_ALLOWED', 'That is not a list the system can show you.');
  }
  if (who.role === ROLE_GUEST && key !== 'area' && key !== 'requirement') throw err_('NOT_ALLOWED', OwnerName_() + ' has not allowed you to see this list.');
  var rd = READABLE[key];
  var audiences = { role: audienceFor_(who.role), person: who.id ? 'person:' + who.id : '' };
  // 4 Dec 2026: the refusal is built only when a read is refused. Built up front, every allowed read paid the owner-name
  // lookup (a Drive change-time search) for a message it never sent.
  var denied = function () { return err_('NOT_ALLOWED', OwnerName_() + ' has not allowed you to see this list.'); };
  if (!audiences.role && !audiences.person) throw denied();

  var tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
  var words = null;   // STAFF WORDS: the cache only, never a file read; a read has no cache batch to join, so one get, timed
  try { var wc = CacheService.getScriptCache().get(WORDS_KEY_ + tenant); if (wc) words = JSON.parse(wc); } catch (e) { words = null; }
  step('words');
  var policy = readPolicy_(tenant, todayLondon_(now)), access = readAccess_(policy, rd, audiences);
  if (key === 'check_log') visGapsNote_(policy, rd);   // what staff screens need but cannot see, for ?status=1 (8 Dec 2026)
  if (!access) throw denied();

  step('policy');
  var data = readRecent_(rd, req.filter), path = data ? (READ_TAIL_TRIED_ === 'above' ? 'tail_then_above' : 'tail') : (READ_TAIL_TRIED_ ? 'tail_then_full' : 'full');
  step('read_recent');
  if (!data) { data = store_read_(rd.file, false); step('read_full'); }
  if (!data) throw err_('FILE_MISSING', 'That list does not exist yet.');
  if (SAVE_TIMING_) { SAVE_TIMING_.read_path = path; SAVE_TIMING_.rows_read = (data.records || []).length; }

  var fields = data.header.filter(function (c) { return access.fields[c] === true && c !== 'tenant_id'; });
  if (!fields.length) throw denied();

  var flt = readFilter_(req.filter, rd, data.header);
  var sc = access.scope, cutoff = sc.days ? nowMs - sc.days * 86400000 : 0;
  var hasTenantCol = data.header.indexOf('tenant_id') >= 0;
  // 22 Nov 2026: past READ_MAX_ROWS the NEWEST matching rows are kept (the last in the table), not the oldest. The
  // filters above still run first, on every row. Before, the reading table (~31,000 rows) returned only its first
  // 3,000, so a screen never saw today's readings.
  var hits = [], rows = [], truncated = false;
  for (var i = 0; i < data.records.length; i++) {
    var r = data.records[i];
    if (hasTenantCol && r.tenant_id !== tenant) continue;
    if (sc.kind === 'own' && r[rd.authorCol] !== who.who) continue;
    if (sc.kind === 'self' && (!who.id || r[rd.personCol] !== who.id || (sc.values && sc.values.indexOf(String(r[rd.keyCol] || '')) < 0))) continue;
    if (sc.kind === 'prefix' && !sc.prefixes.some(function (p) { return String(r[rd.keyCol] || '').indexOf(p) === 0; })) continue;
    if (sc.kind === 'exact' && sc.values.indexOf(String(r[rd.keyCol] || '')) < 0) continue;
    if (sc.kind === 'own' || sc.kind === 'recent') {
      var t = Date.parse(r[rd.dateCol]);
      if (isNaN(t) || t < cutoff) continue;
    }
    if (access.hideRows[r.id]) continue;                       // Q3: a record hidden by a dated row
    if (flt.area_id && r.area_id !== flt.area_id) continue;
    if (flt.from || flt.to) {
      var day = String(r[rd.dateCol] || '').slice(0, 10);     // dates are saved in London time, so this is the London day
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (flt.from && day < flt.from) || (flt.to && day > flt.to)) continue;
    }
    hits.push(r);
  }
  // 29 Nov 2026: a list joined by id (links -> files) is returned whole up to READ_MAX_JOIN_ROWS: dropping its oldest
  // rows hid a dog's or an item's old photo, document or placement once the list passed 3,000 rows.
  var cap = rd.joinList ? BLD.LIMITS.READ_MAX_JOIN_ROWS : BLD.LIMITS.READ_MAX_ROWS;
  if (hits.length > cap) { truncated = true; hits = rd.keepLatest ? readKeepLatest_(hits, rd, cap) : hits.slice(hits.length - cap); }
  hits.forEach(function (r) {
    var o = {};
    var cellsOff = access.hideCells[r.id] || {};
    fields.forEach(function (c) { o[c] = cellsOff[c] ? '' : r[c]; });
    rows.push(o);
  });
  step('filter');
  var res = {
    table: key, fields: fields, rows: rows, count: rows.length, truncated: truncated, role: who.role, name: who.who, who_id: who.id || '',   // the caller's own role, name and code id (Welcome line, buttons, own rows); never anyone else's
    scope: sc.kind === 'all' ? 'all rows' : sc.kind === 'prefix' ? 'the ' + sc.prefixes.join('*, ') + '* rows' : sc.kind === 'exact' ? 'the ' + sc.values.join(', ') + ' rows' : sc.kind === 'self' ? 'your own rows' : (sc.kind === 'own' ? 'your own rows from the last ' + sc.days + ' days' : 'rows from the last ' + sc.days + ' days'),
    as_of: londonIso_(now)
  };
  if (words) res.words = words;
  return res;
}

/* VISIBILITY GAPS (owner, 8 Dec 2026: staff saw "12 days late" because no field_visibility row let staff read check_log
 * covered_ids and exceptions, so every whole-site record looked like it named no dog). The columns the staff screens need
 * to judge what is done are listed here. A check_log read already holds the permission rows in memory; it notes which of
 * these columns have no staff row that shows them, in the script cache (one put, no file read), and ?status=1 lists them
 * as visibilityGaps: column names only, never a value. [] = nothing missing; null = no check_log read in the last 6 hours. */
var STAFF_NEEDS_ = { check_log: ['id', 'check_type_id', 'subject_id', 'area_id', 'outcome', 'happened_at', 'taken_at', 'covered_ids', 'exceptions'] };
var VIS_GAPS_KEY_ = 'read:vis_gaps';
function visGapsNote_(policy, rd) {
  try {
    var staff = readAccess_(policy, rd, { role: audienceFor_('STAFF'), person: '' }), seen = (staff && staff.fields) || {};
    var gaps = STAFF_NEEDS_.check_log.filter(function (c) { return seen[c] !== true; }).map(function (c) { return 'check_log.' + c; });
    CacheService.getScriptCache().put(VIS_GAPS_KEY_, JSON.stringify(gaps), 21600);
  } catch (e) { /* only a status note: a read never fails because of it */ }
}
function visGapsStatus_() {
  try { var v = CacheService.getScriptCache().get(VIS_GAPS_KEY_); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
