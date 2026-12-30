/**
 * INSPECTOR LINKS (Breed Better, 12 Nov 2026). A time-boxed, read-only link an inspector opens with no login.
 * the owner decides, per link, which dogs and which fields it shows ("its for the breeder to decide what the inspector sees").
 *
 * How it holds together:
 *   - The link is an ordinary code in the staff registry with role INSPECTOR, an end date (expires_at, as a visitor code)
 *     and the id of its link row. It ends by itself; Stop is the usual revoke. An unreadable end date counts as ended.
 *   - It can never save: sinkHandle_ refuses it before anything else.
 *   - What it can READ comes ONLY from the link's own rows, never from BLD-field_visibility.csv (that file stays read-only
 *     for this script, and stays the owner's):
 *         BLD-inspect_link_subject   the dogs, one row each, with from_date / to_date (blank to_date = no end)
 *         BLD-inspect_link_field     the columns, one row per list and column; redaction '' or 'last4'
 *     No rows = nothing. Only the lists in INSPECT.LISTS, and never a score list, whatever the rows say.
 *   - Every inspector read is logged in BLD-inspect_access (link, code id, list, how many rows, when), never the code.
 *     If the log cannot be written, the read is refused.
 *   - Only the owner (signed in on the approval page) makes, lists and stops links. The code is shown ONCE, to the owner,
 *     and is never logged or stored except as the one-way hash in the registry.
 */
var ROLE_INSPECTOR = 'INSPECTOR';

var INSPECT = {
  LINK_FILE: 'BLD-inspect_link.csv',
  // V9 (13 Nov 2026), the Regulatory-Core DisclosureGrant (map in AA_ACCESS_2026-11-13-1535): from_at / to_at (S4.15
  // addition 14 Nov, UTC; the owner: "now for a specific time or scheduled date time from to"); as_of_from / as_of_to
  // the data period. A row is never edited: an extension or a revoke is a NEW row whose supersedes_id names the row it
  // replaces; the current row is the one nothing points at. Child rows and the code or card stay on the ROOT row's id.
  // What a visit may see and do are rows (grant_scope, grant_right_link), not columns. inspect_link = the grant. Old 7-column files still read.
  // issued_by = the code id that gave it, or 'owner'; delegation_id = the BLD-delegation row it was given under (Delegate.gs).
  // Old 7-column files still read.
  LINK_COLUMNS: ['id', 'tenant_id', 'code_id', 'label', 'ends', 'created_at', 'set_by', 'from_at', 'to_at', 'supersedes_id',
    'grant_type_id', 'person_id', 'visitor_name', 'organisation', 'sign_in_id', 'card_tag_id', 'as_of_from', 'as_of_to', 'purpose_text',
    'grant_basis', 'identity_assurance', 'id_checked_by', 'accompanied_by', 'retention_until', 'email_code', 'ended_at', 'ended_by',
    'end_reason', 'tz', 'issued_by', 'delegation_id', 'updated_at'],
  SCOPE_FILE: 'BLD-grant_scope.csv',
  SCOPE_COLUMNS: ['id', 'tenant_id', 'grant_id', 'scope_item_type', 'disclosure_state', 'depth_limit', 'withhold_basis', 'from_date', 'to_date',
    'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
  // the Regulatory-Core disclosure states; only 'record' shows rows so far, the rest read as withheld until defined
  DISCLOSURE_STATES: ['withheld', 'existing_only', 'summary', 'record', 'record_and_evidence'],
  RIGHT_FILE: 'BLD-grant_right_link.csv',
  RIGHT_COLUMNS: ['id', 'tenant_id', 'grant_id', 'right_code', 'scope_summary', 'counts_due', 'from_date', 'to_date', 'source', 'set_by',
    'set_on', 'created_at', 'updated_at'],
  LINK_COLUMNS_V1: ['id', 'tenant_id', 'code_id', 'label', 'ends', 'made_at', 'made_by'],
  SUBJECT_FILE: 'BLD-inspect_link_subject.csv',
  SUBJECT_COLUMNS: ['id', 'tenant_id', 'link_id', 'subject_id', 'from_date', 'to_date'],
  FIELD_FILE: 'BLD-inspect_link_field.csv',
  FIELD_COLUMNS: ['id', 'tenant_id', 'link_id', 'table_name', 'field_name', 'redaction'],
  ACCESS_FILE: 'BLD-inspect_access.csv',
  ACCESS_COLUMNS: ['id', 'tenant_id', 'link_id', 'code_id', 'table_name', 'rows', 'at'],
  // the lists a link may show, and the column on each that names the dog
  LISTS: { subject: 'id', subject_status: 'subject_id', health_screen: 'subject_id', fit_to_breed: 'subject_id', litter: 'dam_subject_id', microchip: 'subject_id',
           area_reading: '', check_log: '' },   // 18 Nov 2026: room and site records (INSPECT_SITE), not one dog's
  REDACTIONS: ['', 'last4'],
  // how long a link lasts is NOT here: rule rows external.default_hours.<role> and external.max_hours.<role> (externalRule_)
  MAX_DOGS: 200,
  MAX_FIELDS: 200,
  MAX_LABEL: 80
};

/** The inspector page's address (Script Property INSPECT_PAGE_URL), or '' if not set or not https. The code goes after a #. */
function inspectPageUrl_() {
  var u = String(prop_(BLD.PROP.INSPECT_PAGE_URL) || '').trim();
  return /^https:\/\/[^\s#?]+$/.test(u) ? u : '';
}

/** The Save deployment's id (Script Property INSPECT_SCRIPT_ID, the part between /macros/s/ and /exec). Not secret.
 *  An inspector's phone has no saved Script URL, so the link carries it: <page>#s=<id>&c=<code>. */
function inspectScriptId_() {
  var s = String(prop_(BLD.PROP.INSPECT_SCRIPT_ID) || '').trim();
  return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : '';
}

function inspectFiles_() { return [INSPECT.LINK_FILE, INSPECT.SUBJECT_FILE, INSPECT.FIELD_FILE, INSPECT.ACCESS_FILE, INSPECT.SCOPE_FILE, INSPECT.RIGHT_FILE]; }

/** The current row of every grant, keyed by its ROOT id (follow supersedes_id forward; the current row has no successor). */
function linkCurrent_(records, tenant) {
  var next = {}, out = {};
  records.forEach(function (r) { if ((!tenant || r.tenant_id === tenant) && r.supersedes_id) next[r.supersedes_id] = r; });
  records.forEach(function (r) {
    if ((tenant && r.tenant_id !== tenant) || r.supersedes_id) return;
    var cur = r, n = 0;
    while (next[cur.id] && n++ < 1000) cur = next[cur.id];
    out[r.id] = cur;
  });
  return out;
}

/** The header a link file must have, or null if the title is not one of them. */
function inspectHeader_(title) {
  if (title === INSPECT.LINK_FILE) return INSPECT.LINK_COLUMNS;
  if (title === INSPECT.SUBJECT_FILE) return INSPECT.SUBJECT_COLUMNS;
  if (title === INSPECT.FIELD_FILE) return INSPECT.FIELD_COLUMNS;
  if (title === INSPECT.ACCESS_FILE) return INSPECT.ACCESS_COLUMNS;
  if (title === INSPECT.SCOPE_FILE) return INSPECT.SCOPE_COLUMNS;
  if (title === INSPECT.RIGHT_FILE) return INSPECT.RIGHT_COLUMNS;
  return null;
}

/** Read one link file; missing or the wrong columns means links are not set up, so nothing is shown. */
function inspectRead_(title) {
  var f = store_read_(title, false);
  var v1 = f && title === INSPECT.LINK_FILE && sameHeader_(f.header, INSPECT.LINK_COLUMNS_V1);
  if (!f || (!v1 && !sameHeader_(f.header, inspectHeader_(title)))) {
    throw err_('READ_NOT_CONFIGURED', 'Inspector links are not set up yet, so nothing can be shown.');
  }
  return f;
}

var OUTSIDE_MAY_SEE_ = {
  subject: ['name', 'sex', 'dob', 'dod', 'breed', 'kind', 'size_band', 'coat_type', 'neuter_status', 'neuter_date', 'chip_number'],
  microchip: ['chip_number', 'implanted_on'],
  subject_status: ['state', 'from_date', 'to_date'],
  health_screen: ['test', 'grade', 'result', 'tested_on', 'valid_until'],
  fit_to_breed: ['assessed_on', 'done_on', 'outcome', 'clinical_finding', 'history_finding', 'handling_finding', 'conformation_meets', 'bcs', 'valid_until'],
  litter: ['dob', 'born_on'],
  area_reading: ['room', 'reading_type', 'min_c', 'max_c', 'spot_c', 'period_start', 'taken_at', 'in_range', 'room_empty', 'photo'],
  check_log: ['job', 'room', 'dog', 'outcome', 'amount', 'happened_at', 'taken_at']
};
function outsideMaySee_(list, col) {
  return Object.prototype.hasOwnProperty.call(OUTSIDE_MAY_SEE_, list) && OUTSIDE_MAY_SEE_[list].indexOf(col) >= 0;
}
function outsideWord_(col) {
  var c = String(col);
  return /(^|_)(by|vet|practice)$|^attributed_to$|^vet_name$/.test(c) ? 'people\u2019s names' : /reason$/.test(c) ? 'reason' : /notes?$/.test(c) ? 'notes'
    : /^source|_source$|^raw_name$|as_imported$|as_stated$/.test(c) ? 'where it came from' : /(_url|^photo|document_id)$/.test(c) ? 'files' : '';
}
function outsideNever_(cols) {
  var words = [];
  cols.forEach(function (c) { var w = outsideWord_(c); if (w && words.indexOf(w) < 0) words.push(w); });
  return 'Some of what is ticked stays inside the business. Untick it' + (words.length ? ': ' + words.join(', ') : '') + '.';
}

/** A list a link may show? Never a score list, whatever anyone ticks. */
function inspectListOk_(key) {
  if (typeof key !== 'string' || /^score_/.test(key)) return false;
  if (!Object.prototype.hasOwnProperty.call(INSPECT.LISTS, key) || !Object.prototype.hasOwnProperty.call(READABLE, key)) return false;
  return !/^score_/.test(READABLE[key].vis) && !/^BLD-score_/.test(READABLE[key].file);
}

/** Is London day `day` inside from..to (both included; blank = open)? */
function inspectCovers_(r, day) {
  var from = String(r.from_date || ''), to = String(r.to_date || '');
  if (from && !isRealDate_(from)) return false;
  if (to && !isRealDate_(to)) return false;
  return (!from || from <= day) && (!to || day <= to);
}

/* 15 Nov 2026 (FTB): a list whose key is also a job (a check_type type_key, e.g. fit_to_breed) shows that job's saved records
   as well as any rows in its own older file. Only these columns are made, so how a record was entered and who typed it stay
   the owner's. valid_until = the day done + every_days on the job row the record was saved against (the rule then). */
var INSPECT_JOB_COLUMNS = ['id', 'tenant_id', 'subject_id', 'done_on', 'outcome', 'note', 'valid_until'];

function inspectJobRows_(key, tenant) {
  var t = store_read_(READABLE.check_type.file, false), l = store_read_(READABLE.check_log.file, false);
  if (!t || !l) return null;
  var ver = {}, any = false;
  t.records.forEach(function (r) { if ((!r.tenant_id || r.tenant_id === tenant) && r.type_key === key && r.id) { ver[r.id] = r; any = true; } });
  if (!any) return null;
  var replaced = {};
  l.records.forEach(function (r) { if (r.corrects_id) replaced[r.corrects_id] = true; });
  return l.records.filter(function (r) {
    return (!r.tenant_id || r.tenant_id === tenant) && ver[r.check_type_id] && r.subject_id && !replaced[r.id];
  }).map(function (r) {
    var at = String(r.happened_at || r.taken_at || ''), d = new Date(at), day = isNaN(d.getTime()) ? at.slice(0, 10) : todayLondon_(d);
    var every = String(ver[r.check_type_id].every_days || '').trim(), until = '';
    if (/^[0-9]+$/.test(every) && +every > 0 && isRealDate_(day)) until = new Date(Date.parse(day + 'T00:00:00Z') + (+every) * 86400000).toISOString().slice(0, 10);
    return { id: r.id, tenant_id: r.tenant_id || tenant, subject_id: r.subject_id, done_on: day, outcome: r.outcome || '', note: r.note || '', valid_until: until };
  });
}

/* 18 Nov 2026 (CD Hub demo, the owner: "The inspector can see temperature logs, daily health checks, bowl and cleaning records").
   Temperatures and job records belong to a room or the whole site, so they are not cut down to the link's dogs, except that a
   job record about one dog shows only if that dog is on the link. The owner still ticks the columns, and may set the link's
   data_from_date / data_to_date to limit the days. Newest first; a corrected record shows only as its correction. Readable
   names are added (room, job, dog) so the inspector never sees an internal id on its own. */
var INSPECT_SITE = {
  area_reading: { dateCols: ['taken_at', 'period_start'], extra: ['room', 'photo'] },   // photo: the reading id when an approved kept photo exists (30 Nov 2026)
  check_log: { dateCols: ['happened_at', 'taken_at'], extra: ['job', 'room', 'dog'] }
};

function inspectRowDay_(r, cols) {
  for (var i = 0; i < cols.length; i++) {
    var d = String(r[cols[i]] || '').slice(0, 10);   // saved in London time, so this is the London day
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  }
  return '';
}

/** A room or site list with its readable names added, newest first, corrected records left out. null = no file. */
function inspectSiteData_(key, tenant) {
  var f = store_read_(READABLE[key].file, false);
  if (!f) return null;
  var site = INSPECT_SITE[key], names = function (file, col) {
    var out = {}, t = store_read_(file, false);
    ((t && t.records) || []).forEach(function (r) { if ((!r.tenant_id || r.tenant_id === tenant) && r.id) out[r.id] = String(r[col] || r.name || ''); });
    return out;
  };
  var room = names(READABLE.area.file, 'code'), job = key === 'check_log' ? names(READABLE.check_type.file, 'label') : {};
  var dog = key === 'check_log' ? names(READABLE.subject.file, 'name') : {};
  var dam = key === 'check_log' ? names(READABLE.litter.file, 'dam_subject_id') : {};   // a litter's mum, to scope its pups' records
  var replaced = {};
  f.records.forEach(function (r) { if (r.corrects_id) replaced[r.corrects_id] = true; });
  // a temperature on a day an owner row (BLD-requirement, need_type room.empty) says the room was empty is left out,
  // as the staff pages do (TEMPS, 18 Nov 2026)
  var empty = [];
  if (key === 'area_reading') {
    var q = store_read_(READABLE.requirement.file, false);
    ((q && q.records) || []).forEach(function (e) {
      if ((!e.tenant_id || e.tenant_id === tenant) && e.need_type === 'room.empty' && e.target_table === 'area' && e.target_id) empty.push(e);
    });
  }
  var emptyOn = function (aid, day) { return !!day && empty.some(function (e) { return e.target_id === aid && inspectCovers_(e, day); }); };
  var photos = key === 'area_reading' ? inspectPhotoMap_(tenant, todayLondon_(new Date()), replaced) : {};
  var header = f.header.slice();
  site.extra.forEach(function (c) { if (header.indexOf(c) < 0) header.push(c); });
  var recs = f.records.filter(function (r) { return (!r.tenant_id || r.tenant_id === tenant) && !replaced[r.id]; }).map(function (r) {
    var o = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) o[k] = r[k];
    o.room = r.area_id ? (room[r.area_id] || '').replace(/^ZZ_/, '') : '';
    if (key === 'area_reading') o.photo = photos[r.id] ? r.id : '';   // the reading's id: the inspector page asks for that photo; never a Drive id
    if (key === 'check_log') { o.job = job[r.check_type_id] || ''; o.dog = r.subject_id ? (dog[r.subject_id] || '') : ''; }
    o.__dam = r.litter_id ? (dam[r.litter_id] || '') : '';
    o.__day = inspectRowDay_(r, site.dateCols);
    o.__empty = key === 'area_reading' && emptyOn(r.area_id, o.__day);
    o.__at = String(r[site.dateCols[0]] || r[site.dateCols[1]] || '');
    return o;
  });
  recs = recs.filter(function (r) { return !r.__empty; });
  recs.sort(function (a, b) { return a.__at < b.__at ? 1 : a.__at > b.__at ? -1 : 0; });
  return { header: header, records: recs };
}

/**
 * Kept temperature photos an inspector may see (the owner, 30 Nov 2026): reading id -> Drive file id, only where, for the
 * same reading and photo, the evidence link, the evidence_checked link and the inspector_view link are all open today, and
 * the reading has not been replaced by a correction. A gate ended today is already off (Withdraw is at once). The same
 * rule as cdhub/photo-review.js on the owner's page. No row = nothing; never a guess.
 */
function inspectPhotoMap_(tenant, day, replaced) {
  var out = {}, links = store_read_('BLD-links.csv', false), files = store_read_('BLD-files.csv', false);
  if (!links || !files) return out;
  var t = function (x) { return String(x == null ? '' : x).trim(); }, mine = function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; };
  var drive = {}, gate = {}, kept = [];
  files.records.forEach(function (f) { if (mine(f) && t(f.id) && t(f.drive_file_id)) drive[t(f.id)] = t(f.drive_file_id); });
  links.records.forEach(function (l) {
    if (!mine(l) || t(l.from_table).replace(/s$/, '') !== 'area_reading' || t(l.to_table).replace(/s$/, '') !== 'file') return;
    if (t(l.from_date) && t(l.from_date) > day) return;
    var role = t(l.role), to = t(l.to_date), k = t(l.from_id) + '|' + t(l.to_id);
    if (role === 'evidence') { if (!to || to >= day) kept.push(k); return; }
    if ((role === 'evidence_checked' || role === 'inspector_view') && (!to || to > day)) (gate[k] = gate[k] || {})[role] = true;
  });
  kept.forEach(function (k) {
    var g = gate[k] || {}, rid = k.split('|')[0], fid = k.split('|')[1];
    if (g.evidence_checked && g.inspector_view && drive[fid] && !(replaced && replaced[rid])) out[rid] = drive[fid];
  });
  return out;
}

/**
 * An inspector's photo (action 'inspect_photo', {reading_id, size: 'thumb'|'full'}): the bytes of one approved kept photo,
 * only when the link shows temperatures with the photo column ticked, the reading is one that link's read would show, and
 * both gates are open. Every photo sent is logged in BLD-inspect_access (table area_reading_photo). Never a Drive id.
 */
/** Entry for action 'inspect_photo': an inspector link or visitor card only; every other code or sign-in is refused. */
function sinkInspectPhoto_(req) {
  var now = new Date();
  if (!readEnabled_()) throw err_('READ_OFF', 'Reading from the records is switched off.');
  var who = req.t ? visitCardWho_(req.t, now) : authSaver_(req);
  if (who.role !== ROLE_INSPECTOR) throw err_('NOT_ALLOWED', 'Photos are shown here only to an inspector link.');
  return inspectSinkPhoto_(req, who, now);
}
function inspectPhotoPass_(linkId, readingId) { return 'p' + textHash_(String(prop_(BLD.PROP.SALT) || '') + '|' + linkId + '|' + readingId).slice(0, 32); }
function inspectSinkPhoto_(req, who, now) {
  var denied = err_('NOT_ALLOWED', 'This link does not show that photo.');
  var rid = String(req.reading_id || '');
  if (!ID_RE_.test(rid)) throw err_('BAD_REQUEST', 'Say which reading.');
  // the same checks as a read of the temperatures list, with the photo column ticked; rows the link would not show refuse
  var list = inspectSinkRead_({ table: 'area_reading' }, who, now, rid);
  if (list.fields.indexOf('photo') < 0) throw denied;
  if (!list.rows.some(function (r) { return r.photo === rid; })) throw denied;
  var tenant = prop_(BLD.PROP.TENANT_ID), drive = inspectPhotoMap_(tenant, todayLondon_(now), null)[list.photo_of[rid]];
  if (!drive) throw denied;
  var file = DriveApp.getFileById(drive), blob = null;
  if (req.size !== 'full') { try { blob = file.getThumbnail(); } catch (e) { blob = null; } }
  if (!blob) blob = file.getBlob();
  var bytes = blob.getBytes();
  if (!bytes || bytes.length > 3000000) throw err_('TOO_BIG', 'This photo is too big to show here.');
  return { reading_id: rid, mime: String(blob.getContentType() || 'image/jpeg'), data_base64: Utilities.base64Encode(bytes) };
}

/** The rows a list shows: its own file, plus the job's records when the key is also a job. null = neither exists. */
function inspectListData_(key, tenant) {
  var f = store_read_(READABLE[key].file, false), jobs = inspectJobRows_(key, tenant);
  if (!jobs) return f;
  var header = f ? f.header.slice() : [];
  INSPECT_JOB_COLUMNS.forEach(function (c) { if (header.indexOf(c) < 0) header.push(c); });
  return { header: header, records: (f ? f.records : []).concat(jobs) };
}

/**
 * An inspector's read. Called by sinkRead_ once the code is known to be a live INSPECTOR code.
 * Returns the same shape as a staff read, plus `ends` (the link's end, London time).
 */
function inspectSinkRead_(req, who, now, photoCheck) {   // photoCheck: a reading id, only from inspectSinkPhoto_, never from a request
  var key = typeof req.table === 'string' ? req.table : '';
  var denied = err_('NOT_ALLOWED', 'This link does not show that list.');
  if (!inspectListOk_(key)) throw denied;
  if (req.filter !== undefined && req.filter !== null) throw err_('BAD_FILTER', 'That filter was not understood.');
  var tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
  var rd = READABLE[key], subjCol = INSPECT.LISTS[key], today = todayLondon_(now);

  var links = inspectRead_(INSPECT.LINK_FILE).records;
  var link = links.filter(function (r) {
    if (r.tenant_id !== tenant || r.supersedes_id) return false;              // the root row: children and the code hang on it
    if (who.card) return r.id === who.link_id && !!r.card_tag_id;             // a visitor card (Visit.gs)
    return who.id && r.code_id === who.id && (!who.link_id || r.id === who.link_id);
  })[0];
  if (!link) throw denied;
  var current = linkCurrent_(links, tenant)[link.id] || link;
  if (String(current.ended_at || '')) throw err_('WINDOW', 'This visit has ended.');
  // scope rows (V9): when a visit has any, a list shows only if its row is in force today and 'record'; none = an older link
  var scope = store_read_(INSPECT.SCOPE_FILE, false), scoped = false, shown = false;
  if (scope && sameHeader_(scope.header, INSPECT.SCOPE_COLUMNS)) {
    scope.records.forEach(function (r) {
      if (r.tenant_id !== tenant || r.grant_id !== link.id) return;
      scoped = true;
      if (r.scope_item_type === key && grantRowOn_(r, today) && r.disclosure_state === 'record') shown = true;
    });
  }
  if (scoped && !shown) throw denied;

  var cols = {};
  inspectRead_(INSPECT.FIELD_FILE).records.forEach(function (r) {
    if (r.tenant_id !== tenant || r.link_id !== link.id || r.table_name !== key) return;
    var red = String(r.redaction || '').trim();
    if (INSPECT.REDACTIONS.indexOf(red) < 0) { cols[r.field_name] = null; return; }   // not understood: hidden, not guessed
    if (cols[r.field_name] !== null) cols[r.field_name] = red;
  });
  var dogs = {}, number = {}, count = 0, photoOf = {};
  inspectRead_(INSPECT.SUBJECT_FILE).records.forEach(function (r) {
    if (r.tenant_id !== tenant || r.link_id !== link.id || !r.subject_id) return;
    if (!number[r.subject_id]) number[r.subject_id] = 'n' + (count += 1);
    if (inspectCovers_(r, today)) dogs[r.subject_id] = true;
  });
  var access = inspectRead_(INSPECT.ACCESS_FILE);

  if (!Object.keys(cols).some(function (c) { return cols[c] !== null; })) throw denied;   // nothing ticked on this list
  var site = INSPECT_SITE[key];
  var data = site ? inspectSiteData_(key, tenant) : inspectListData_(key, tenant);
  if (!data) throw err_('FILE_MISSING', 'That list does not exist yet.');
  var fields = data.header.filter(function (c) {
    return outsideMaySee_(key, c) && Object.prototype.hasOwnProperty.call(cols, c) && cols[c] !== null;
  });
  if (!fields.length) throw denied;
  if (!site) {
    if (data.header.indexOf(subjCol) < 0) throw denied;
    // the column naming the dog always comes too (an internal id, never redacted), so the page can put each dog's rows together
    if (fields.indexOf(subjCol) < 0) fields.unshift(subjCol);
    cols[subjCol] = '';
  }
  var dFromRaw = String(link.as_of_from || link.data_from_date || '');
  var dToRaw = String(link.as_of_to || link.data_to_date || '');
  var dFrom = isRealDate_(dFromRaw) ? dFromRaw : '';
  var dTo = isRealDate_(dToRaw) ? dToRaw : '';

  var hasTenantCol = data.header.indexOf('tenant_id') >= 0, rows = [], truncated = false, redacted = {};
  fields.forEach(function (c) { if (cols[c]) redacted[c] = cols[c]; });
  for (var i = 0; i < data.records.length; i++) {
    var r = data.records[i];
    if (hasTenantCol && r.tenant_id !== tenant) continue;
    if (site) {
      // a record about one dog: only the link's dogs. A litter's record: only if its mum, or that pup, is on the link
      // (an unknown litter is never shown).
      if (r.litter_id) { if (!(r.subject_id && dogs[r.subject_id]) && !(r.__dam && r.__dam !== r.litter_id && dogs[r.__dam])) continue; }
      else if (r.subject_id && !dogs[r.subject_id]) continue;
      if ((dFrom || dTo) && (!r.__day || (dFrom && r.__day < dFrom) || (dTo && r.__day > dTo))) continue;
    } else if (!dogs[r[subjCol]]) continue;
    if (rows.length >= BLD.LIMITS.READ_MAX_ROWS) { truncated = true; break; }
    var o = {};
    fields.forEach(function (c) {
      var v = r[c] === undefined || r[c] === null ? '' : String(r[c]);
      if (c === subjCol && !site) v = number[v] || '';
      else if (c === 'photo' && v) { var pass = inspectPhotoPass_(link.id, v); photoOf[pass] = v; v = pass; }
      o[c] = cols[c] === 'last4' ? v.slice(-4) : v;
    });
    rows.push(o);
  }

  try {
    withLock_(function () {
      store_appendMany_(INSPECT.ACCESS_FILE, INSPECT.ACCESS_COLUMNS,
        [[newId_('iac', now), tenant, link.id, who.id, photoCheck ? 'area_reading_photo' : key, photoCheck ? '1' : String(rows.length), londonIso_(now)]], access);
    });
  } catch (e) {
    throw err_('LOG_FAILED', 'This could not be shown just now, because the visit could not be recorded. Try again.');
  }
  var out = {
    table: key, fields: fields, rows: rows, count: rows.length, truncated: truncated, redacted: redacted,
    scope: 'the dogs on this link', ends: who.ends || '', as_of: londonIso_(now)
  };
  if (photoCheck) out.photo_of = photoOf;
  var w = photoCheck ? null : inspectWords_(tenant, dogs, today);
  if (w) out.words = w;
  return out;
}

/* INSPECT WORDS (7 Dec 2026): the animal words for an inspector link, only when every animal shared on it has the same
   species and that species has a row in BLD-species. Mixed, none shared, or no row: null, and the reply has no words key.
   Never the site's words. Picked as the staff words are (Read.gs speciesRowWords_, owner's dated rows included), from the
   kept copies only (store_readSmall_: no file open while a copy matches the file's change time). Never throws. */
function inspectWords_(tenant, dogs, day) {
  try {
    var ids = Object.keys(dogs), sp = store_lookups_({ lookups: [WORDS_SPECIES_LK_] }, tenant || '', null).species_of || {}, one = '';
    if (!ids.length) return null;
    for (var i = 0; i < ids.length; i++) {
      var v = sp[ids[i]], k = typeof v === 'string' ? v.trim().toLowerCase() : '';
      if (!k || (one && k !== one)) return null;
      one = k;
    }
    var kept = function (f) { var r = store_readSmall_(f); return ((r && r.records) || []).filter(function (x) { return !x.tenant_id || x.tenant_id === tenant; }); };
    var row = speciesRowOf_(kept(SPECIES_FILE_), one);
    if (!row) return null;
    var out = speciesRowWords_(row, day, kept(TABLES.breeding_rule.file));
    return Object.keys(out).length ? out : null;
  } catch (e) { return null; }
}

/** The end of London day `ymd` as a London time with its offset, e.g. 2026-11-19T23:59:59Z. */
function inspectEndOfDay_(ymd) {
  var noon = londonIso_(new Date(Date.parse(ymd + 'T12:00:00Z')));
  return ymd + 'T23:59:59' + noon.slice(19);
}

/**
 * OWNER: what can be ticked. Dogs (id, name, archived = their latest status row has ended or says Archived/Retired/Left)
 * and, per list, the columns that exist in its file. No values are returned apart from dog names.
 */
function sinkInspectChoices_() {
  var tenant = prop_(BLD.PROP.TENANT_ID), today = todayLondon_(new Date());
  var subj = store_read_(READABLE.subject.file, false), stat = store_read_(READABLE.subject_status.file, false);
  var state = {};
  ((stat && stat.records) || []).forEach(function (r) {
    if (r.tenant_id && r.tenant_id !== tenant) return;
    if (inspectCovers_(r, today)) state[r.subject_id] = String(r.state || '');
  });
  var dogs = ((subj && subj.records) || []).filter(function (r) { return !r.tenant_id || r.tenant_id === tenant; }).map(function (r) {
    var st = state[r.id] || '';
    return { id: r.id, name: r.name || r.id, archived: !st || /archiv|retire|left|dead|died|sold/i.test(st) };
  });
  var lists = {};
  Object.keys(INSPECT.LISTS).forEach(function (k) {
    if (!inspectListOk_(k)) return;
    var f = INSPECT_SITE[k] ? inspectSiteData_(k, tenant) : inspectListData_(k, tenant);
    if (f) lists[k] = f.header.filter(function (c) { return outsideMaySee_(k, c); });
  });
  return {
    dogs: dogs, lists: lists, keys: INSPECT.LISTS, today: today, now: londonIso_(new Date()).slice(0, 16),
    default_hours: externalRule_('default_hours', ROLE_INSPECTOR, today), max_hours: externalRule_('max_hours', ROLE_INSPECTOR, today),
    page_url: inspectPageUrl_(), script_id: inspectScriptId_()
  };
}

/**
 * OWNER: make a link. spec = {label, ends: 'YYYY-MM-DD' (blank = today + 7), subjects: [subject ids],
 * fields: {list: ['column', {field: 'chip_number', redaction: 'last4'}, ...]}}.
 * Writes the dog rows, the field rows and the link row, and only THEN the code, so a half-made link can never be opened.
 * Returns the code ONCE, for the owner page to show with a Copy button. It is not logged.
 */
function sinkInspectMake_(spec, adminEmail) {
  var bad = function (field, msg) { var e = {}; e[field] = msg; return err_('INVALID', msg, { fields: e }); };
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw err_('BAD_REQUEST', 'That request was not understood.');
  var now = new Date(), today = todayLondon_(now), tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
  var salt = prop_(BLD.PROP.SALT);
  if (!salt) throw err_('NOT_SET_UP', 'Run adminSetup first.');

  var label = String(spec.label || '').trim();
  if (!label) throw bad('label', 'Say who or what this link is for.');
  if (label.length > INSPECT.MAX_LABEL || /[\r\n]/.test(label)) throw bad('label', 'Keep the name to one short line.');

  var win = externalWindow_(spec, ROLE_INSPECTOR, now, bad);
  var ends = todayLondon_(new Date(win.endMs));

  var subjects = Array.isArray(spec.subjects) ? spec.subjects.map(String) : [];
  var seen = {};
  subjects = subjects.filter(function (s) { if (seen[s]) return false; seen[s] = true; return true; });
  if (!subjects.length) throw bad('subjects', 'Tick at least one dog.');
  if (subjects.length > INSPECT.MAX_DOGS) throw bad('subjects', 'A link can show ' + INSPECT.MAX_DOGS + ' dogs at most.');
  var subj = store_read_(READABLE.subject.file, true), known = {};
  subj.records.forEach(function (r) { if (!r.tenant_id || r.tenant_id === tenant) known[r.id] = true; });
  subjects.forEach(function (s) { if (!ID_RE_.test(s) || !known[s]) throw bad('subjects', 'One of the ticked dogs was not found. Reload the page.'); });

  var fieldRows = [], shut = [], fields = spec.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw bad('fields', 'Tick at least one field.');
  Object.keys(fields).forEach(function (list) {
    if (!inspectListOk_(list)) throw bad('fields', 'A link cannot show that list.');
    var want = fields[list];
    if (!Array.isArray(want)) throw bad('fields', 'That field choice was not understood.');
    var f = INSPECT_SITE[list] ? inspectSiteData_(list, tenant) : inspectListData_(list, tenant);
    if (!f) throw bad('fields', 'That list does not exist yet.');
    var done = {};
    want.forEach(function (w) {
      var name = typeof w === 'string' ? w : (w && typeof w === 'object' ? String(w.field || '') : '');
      var red = w && typeof w === 'object' ? String(w.redaction || '') : '';
      if (!name || name === 'tenant_id' || f.header.indexOf(name) < 0) throw bad('fields', 'One of the ticked fields was not found. Reload the page.');
      if (/score/i.test(name)) throw bad('fields', 'A link never shows scores.');
      if (!outsideMaySee_(list, name)) shut.push(name);
      if (INSPECT.REDACTIONS.indexOf(red) < 0) throw bad('fields', 'That way of hiding part of a value is not known.');
      if (done[name]) return;
      done[name] = true;
      fieldRows.push([list, name, red]);
    });
  });
  if (shut.length) throw bad('fields', outsideNever_(shut));
  if (!fieldRows.length) throw bad('fields', 'Tick at least one field.');
  // 18 Nov 2026: optional first and last day of records shown (temperatures and job records); blank = all
  var dataFrom = String(spec.data_from_date || '').trim(), dataTo = String(spec.data_to_date || '').trim();
  if (dataFrom && !isRealDate_(dataFrom)) throw bad('data_from_date', 'That date was not understood.');
  if (dataTo && !isRealDate_(dataTo)) throw bad('data_to_date', 'That date was not understood.');
  if (dataFrom && dataTo && dataFrom > dataTo) throw bad('data_to_date', 'The last day is before the first day.');
  if (fieldRows.length > INSPECT.MAX_FIELDS) throw bad('fields', 'Too many fields ticked.');

  return withLock_(function () {
    var L = inspectRead_(INSPECT.LINK_FILE), S = inspectRead_(INSPECT.SUBJECT_FILE), F = inspectRead_(INSPECT.FIELD_FILE);
    inspectRead_(INSPECT.ACCESS_FILE);   // the visit log must exist before a link can be opened
    var linkId = newId_('ilk', now), codeId = newCodeId_(), endsAt = win.ends_at, by = adminEmail || 'owner';
    var v1 = sameHeader_(L.header, INSPECT.LINK_COLUMNS_V1);
    if (v1 && win.later) throw bad('starts_at', 'A link that opens later needs the from_at and to_at columns in BLD-inspect_link. Ask whoever set up the app to add them.');
    if (v1 && (dataFrom || dataTo)) throw bad('data_from_date', 'Limiting the days needs the as_of_from and as_of_to columns in BLD-inspect_link. Ask whoever set up the app to add them.');
    store_appendMany_(INSPECT.SUBJECT_FILE, INSPECT.SUBJECT_COLUMNS, subjects.map(function (s, i) {
      return [linkId + '-s' + (i + 1), tenant, linkId, s, todayLondon_(new Date(win.startMs)), ends];
    }), S);
    store_appendMany_(INSPECT.FIELD_FILE, INSPECT.FIELD_COLUMNS, fieldRows.map(function (r, i) {
      return [linkId + '-f' + (i + 1), tenant, linkId, r[0], r[1], r[2]];
    }), F);
    var lv = { id: linkId, tenant_id: tenant, code_id: codeId, label: label, ends: endsAt, created_at: utcIso_(now), set_by: by,
      made_at: londonIso_(now), made_by: by, from_at: utcIso_(new Date(win.startMs)), to_at: utcIso_(new Date(win.endMs)),
      starts_at: win.starts_at, ends_at: win.ends_at, as_of_from: dataFrom, as_of_to: dataTo, data_from_date: dataFrom, data_to_date: dataTo,
      purpose_text: 'Inspector link: ' + label, grant_basis: 'voluntary', identity_assurance: 'none' };
    store_appendMany_(INSPECT.LINK_FILE, L.header, [L.header.map(function (h) { return lv[h] == null ? '' : lv[h]; })], L);

    var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), code = '';
    for (var i = 0; i < 16; i++) code += alphabet.charAt(parseInt(raw.substr(i * 2, 2), 16) % alphabet.length);
    var reg = registry_();
    reg[hashCode_(code, salt)] = { id: codeId, who: 'Inspector - ' + label, role: ROLE_INSPECTOR, active: true, added: londonIso_(now), starts_at: win.starts_at, expires_at: endsAt, link_id: linkId };
    setProp_(BLD.PROP.REGISTRY, JSON.stringify(reg));   // the link works from this line on
    return { link_id: linkId, code_id: codeId, code: code, ends: endsAt, starts_at: win.starts_at, ends_at: win.ends_at, dogs: subjects.length, fields: fieldRows.length };
  });
}

/** OWNER: every link, newest first, with its state. Ended and stopped links stay listed as a record of what was shown. */
function sinkInspectLinks_() {
  var tenant = prop_(BLD.PROP.TENANT_ID), reg = registry_(), byId = {}, h;
  for (h in reg) if (Object.prototype.hasOwnProperty.call(reg, h) && reg[h].id) byId[reg[h].id] = reg[h];
  var L = inspectRead_(INSPECT.LINK_FILE), S = inspectRead_(INSPECT.SUBJECT_FILE), F = inspectRead_(INSPECT.FIELD_FILE), A = inspectRead_(INSPECT.ACCESS_FILE);
  var count = function (f, id) { return f.records.filter(function (r) { return r.tenant_id === tenant && r.link_id === id; }).length; };
  var cur = linkCurrent_(L.records, tenant);
  return L.records.filter(function (r) { return r.tenant_id === tenant && !r.supersedes_id; }).map(function (root) {
    var r = cur[root.id] || root;
    var e = byId[root.code_id], state = 'stopped', stopped = '', reason = '';
    if (e && (e.active === false || e.revoked_at)) { stopped = e.revoked_at || ''; reason = e.revoked_reason || ''; }
    else if (e && !guestExpired_(e)) state = externalNotYet_(e) ? 'scheduled' : 'active';
    else if (e) state = 'ended';
    return {
      id: root.id, code_id: root.code_id, label: r.label, ends: r.ends, starts_at: r.from_at || (e && e.starts_at) || root.created_at || root.made_at, ends_at: r.to_at || r.ends,
      made_at: root.created_at || root.made_at, made_by: root.set_by || root.made_by, state: state, stopped_at: stopped || r.ended_at || '', stop_reason: reason || r.end_reason || '',
      dogs: count(S, root.id), fields: count(F, root.id), visits: count(A, root.id)
    };
  }).reverse();
}

/** OWNER: stop a link now (the usual revoke on its code; the link rows stay as the record). */
function sinkInspectStop_(linkId, adminEmail, reason) {
  var tenant = prop_(BLD.PROP.TENANT_ID);
  reason = String(reason == null ? '' : reason).trim();
   // a reason is optional (the owner 17 Dec 2026); one given is kept to one short line
  if (reason.length > 200 || /[\r\n]/.test(reason)) throw err_('INVALID', 'Keep the reason to one short line.', { fields: { reason: 'Keep the reason to one short line.' } });
  var L = inspectRead_(INSPECT.LINK_FILE);
  var link = L.records.filter(function (r) { return r.tenant_id === tenant && r.id === String(linkId || '') && !r.supersedes_id; })[0];
  if (!link) throw err_('NOT_FOUND', 'That link was not found.');
  return withLock_(function () {
    var out = revokeCodeCore_(link.code_id, adminEmail, reason || 'inspection link stopped'), now = new Date();   // never logged as a staff code switch-off
    // a V9 file also gets the revoke as a new row (never an edit); an old 7-column file keeps only the code switch-off
    var L2 = inspectRead_(INSPECT.LINK_FILE);
    if (sameHeader_(L2.header, INSPECT.LINK_COLUMNS)) linkSupersede_(L2, link.id, { ended_at: utcIso_(now), ended_by: adminEmail || 'owner', end_reason: reason }, now);
    return out;
  });
}

/** Write a NEW row replacing the grant's current row: a copy with `changes` and supersedes_id = the current row. */
function linkSupersede_(L, rootId, changes, now) {
  var tenant = prop_(BLD.PROP.TENANT_ID), cur = linkCurrent_(L.records, tenant)[rootId];
  if (!cur) throw err_('NOT_FOUND', 'That visit was not found.');
  var ids = {}, id = newId_('ilk', now);
  L.records.forEach(function (r) { ids[r.id] = true; });
  while (ids[id]) id = newId_('ilk', now);
  var v = {};
  L.header.forEach(function (h) { v[h] = cur[h] == null ? '' : String(cur[h]); });
  for (var k in changes) if (Object.prototype.hasOwnProperty.call(changes, k)) v[k] = changes[k];
  v.id = id; v.supersedes_id = cur.id; v.created_at = utcIso_(now);   // S4.2: UTC
  store_appendMany_(INSPECT.LINK_FILE, L.header, [L.header.map(function (h) { return v[h] == null ? '' : v[h]; })], L);
  return v;
}

/* ---------------------------------------------------------------------------------------------------------------
 * Outside-access windows (V9, 13 Nov 2026). One shape for every outsider (inspector, guest, later vet and auditor):
 *   {hours: N}                     from now, for N hours (an unannounced visit)
 *   {until: 'HH:MM'}               from now until that time today
 *   {starts_at, ends_at}           'YYYY-MM-DDTHH:MM' London, set in advance; the code says "Opens ..." until then
 *   {ends: 'YYYY-MM-DD'}           the old shape: from now to the end of that day
 *   nothing                        the external.default_hours.<role> rule row, if there is one
 * The longest is the external.max_hours.<role> rule row in force today (BLD-breeding_rule, the shared rule list).
 * No row = no default, and no cap beyond what the owner sets. Nothing about length is fixed in this file.
 * --------------------------------------------------------------------------------------------------------------- */

/** A whole or decimal number of hours from the rule row external.<name>.<role> in force on `day`, or null. */
function externalRule_(name, role, day) {
  var key = 'external.' + name + '.' + String(role || '').toLowerCase(), best = null, val = null, rules;
  try { rules = store_read_('BLD-breeding_rule.csv', false); } catch (e) { return null; }
  if (!rules) return null;
  var tenant = prop_(BLD.PROP.TENANT_ID);
  rules.records.forEach(function (r) {
    if (r.rule_key !== key || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    var from = String(r.effective_from || ''), to = String(r.to_date || '');
    if (!from || from > day || (to && to < day)) return;
    var n = Number(String(r.value || '').trim());
    if (!(n > 0) || n > 100000) return;
    if (best === null || from >= best) { best = from; val = n; }
  });
  return val;
}

/** London 'YYYY-MM-DDTHH:MM' to a time in ms, or NaN. */
function londonLocalMs_(s) {
  var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m || !isRealDate_(m[1]) || +m[2] > 23 || +m[3] > 59) return NaN;
  var guess = Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':00Z');
  var off = londonIso_(new Date(guess)).slice(19);                      // '+01:00' or 'Z'/'+00:00'
  var ms = Date.parse(m[1] + 'T' + m[2] + ':' + m[3] + ':00' + (off === 'Z' ? 'Z' : off));
  return londonIso_(new Date(ms)).slice(0, 16) === m[1] + 'T' + m[2] + ':' + m[3] ? ms : NaN;   // a time that does not exist (clocks go forward) is refused
}

/** Work out a window from the owner's request. Returns {startMs, endMs, starts_at, ends_at, later}. */
function externalWindow_(spec, role, now, bad, typeHours) {
  typeHours = typeHours || {};
  var nowMs = now.getTime(), today = todayLondon_(now), startMs = nowMs, endMs, H = 3600000;
  var hours = spec.hours, until = String(spec.until || '').trim(), sa = String(spec.starts_at || '').trim(), ea = String(spec.ends_at || '').trim();
  var endsDay = String(spec.ends || '').trim();
  if (hours !== undefined && hours !== null && hours !== '') {
    var n = Number(hours);
    if (!(n > 0) || n > 100000) throw bad('hours', 'Choose how many hours.');
    endMs = nowMs + Math.round(n * H);
  } else if (until) {
    if (!/^\d{2}:\d{2}$/.test(until)) throw bad('until', 'Choose a time as HH:MM.');
    endMs = londonLocalMs_(today + 'T' + until);
    if (isNaN(endMs)) throw bad('until', 'Choose a time as HH:MM.');
    if (endMs <= nowMs) throw bad('until', 'That time has already passed today.');
  } else if (sa || ea) {
    startMs = sa ? externalMs_(sa) : nowMs;
    endMs = externalMs_(ea);
    if (isNaN(startMs)) throw bad('starts_at', 'Choose the date and time it opens.');
    if (isNaN(endMs)) throw bad('ends_at', 'Choose the date and time it ends.');
    if (startMs < nowMs) startMs = nowMs;                                  // a start already passed means from now
    if (endMs <= startMs) throw bad('ends_at', 'The end must be after the start.');
  } else if (endsDay) {
    if (!isRealDate_(endsDay)) throw bad('ends', 'Choose the last day the link works.');
    if (endsDay < today) throw bad('ends', 'The last day cannot be in the past.');
    endMs = Date.parse(inspectEndOfDay_(endsDay));
  } else {
    var def = typeHours.default_hours > 0 ? typeHours.default_hours : externalRule_('default_hours', role, today);
    if (def === null) throw bad('ends_at', 'Choose when it ends.');
    endMs = nowMs + Math.round(def * H);
  }
  var max = externalMax_(role, today, typeHours.max_hours);
  if (max !== null && endMs - startMs > Math.round(max * H) + 60000) {
    throw bad(hours !== undefined && hours !== null && hours !== '' ? 'hours' : (until ? 'until' : (sa || ea ? 'ends_at' : (endsDay ? 'ends' : 'ends_at'))), 'This can last ' + max + ' hours at most (your rule for ' + String(role).toLowerCase() + ' visits).');
  }
  return { startMs: startMs, endMs: endMs, starts_at: londonIso_(new Date(startMs)), ends_at: londonIso_(new Date(endMs)), later: startMs > nowMs + 60000 };
}

/** The longest a window may last: the lower of the visit type's max_hours and the external.max_hours.<role> row, or null. */
function externalMax_(role, day, typeMax) {
  var rule = externalRule_('max_hours', role, day), t = Number(typeMax);
  if (t > 0 && (rule === null || t < rule)) return t;
  return rule;
}

/** A start or end time: London 'YYYY-MM-DDTHH:MM', or a full ISO time with its offset (as the hub sends). NaN if neither. */
function externalMs_(s) {
  s = String(s || '').trim();
  if (ISO_DT_RE_.test(s)) return Date.parse(s);
  return londonLocalMs_(s);
}

/** A code whose window has not opened yet? (starts_at in the future) */
function externalNotYet_(entry) {
  var s = Date.parse(entry.starts_at || '');
  return !isNaN(s) && new Date().getTime() < s;
}

/** '2 Mar 2026 14:05' London, for messages (one date format everywhere, Report 13 Nov 2026; never DD/MM/YY). */
function externalShow_(iso) {
  var ms = Date.parse(iso || ''); if (isNaN(ms)) return '';
  var t = londonIso_(new Date(ms)), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (+t.slice(8, 10)) + ' ' + mon[+t.slice(5, 7) - 1] + ' ' + t.slice(0, 4) + ' ' + t.slice(11, 16);
}
