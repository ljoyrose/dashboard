/**
 * EDIT, ARCHIVE AND DELETE WITH A CODE, LOGGED (15 Nov 2026, Q1 and Q2). OFF until RECORD_EDIT_ON is 'true'.
 *
 *   record_edit     change fields of one saved row in place. Logged: one audit row with the old and new values.
 *   record_archive  end one row: its to_date is set (the row stays). Always logged.
 *   record_delete   remove one row. Always logged, with the row's last values, so nothing is lost without a trace.
 *
 * Who may is an owner setting, never fixed here: rows in BLD-permission.csv (role_code or person_id, table_name or *,
 * action edit / edit_unlogged / archive / delete, allowed yes/no, from_date / to_date). A person's row beats their role's;
 * at the same level a "no" beats a "yes". With no row, the starting defaults below apply (BLD schema 20.1).
 * Whether an edit is logged and whether a reason is needed are owner rule rows in BLD-breeding_rule (one rule list):
 *   edit.log.<table> / edit.log                         yes (default) or no
 *   edit.reason_required.<table> / edit.reason_required  yes or no (default)
 * Someone allowed edit_unlogged may ask for one edit not to be logged (unlogged: true).
 * Only the lists the owner edit is built for (ownerEditable) can be changed, and only their editable fields.
 */
var EDIT_ = {
  PROP: 'RECORD_EDIT_ON',
  PERMISSION_FILE: 'BLD-permission.csv',
  AUDIT_FILE: 'BLD-audit_log.csv',
  AUDIT_COLS: ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'],
  /* the starting defaults when no permission row says otherwise (Q1/Q2: nobody may delete, the owner may archive;
     edits by the owner; edit_unlogged nobody) */
  DEFAULT: { edit: ['OWNER'], archive: ['OWNER'], delete: [], edit_unlogged: [] }
};

function editOn_() { return prop_(EDIT_.PROP) === 'true'; }

/** The audit file may be written by the save script (append only). */
function editFiles_() { return [EDIT_.AUDIT_FILE]; }

/** May this person do `action` on `table` today? Permission rows first (person, then role), else the default. */
function editCan_(who, table, action, day) {
  var f = store_read_(EDIT_.PERMISSION_FILE, false), tenant = prop_(BLD.PROP.TENANT_ID);
  var person = null, role = null;
  if (f) f.records.forEach(function (r) {
    if (tenant && r.tenant_id && r.tenant_id !== tenant) return;
    if (String(r.action || '').trim() !== action) return;
    var t = String(r.table_name || '').trim();
    if (t !== table && t !== '*') return;
    var from = String(r.from_date || '').trim(), to = String(r.to_date || '').trim();
    if ((from && (!isRealDate_(from) || from > day)) || (to && (!isRealDate_(to) || to < day))) return;
    var yes = String(r.allowed || '').trim().toLowerCase() === 'yes';
    var pid = String(r.person_id || '').trim(), rc = String(r.role_code || '').trim().toUpperCase();
    if (pid) { if (who.id && pid === who.id) person = person === false ? false : yes; return; }
    if (rc && rc === who.role) role = role === false ? false : yes;
  });
  if (person !== null) return person;
  if (role !== null) return role;
  return (EDIT_.DEFAULT[action] || []).indexOf(who.role) >= 0;
}

/** An edit rule row in force today: the table's own row, else the general one, else ''. */
function editRule_(name, table, day) {
  return (fileRule_(name + '.' + table, day) || fileRule_(name, day)).toLowerCase();
}

/** Common start: switch, code, list, row. Returns {who, spec, tenant, now, day, t, idx, cur}. */
function editStart_(req, action) {
  // 1.5.89: ending a "not needed" row (its Undo) is a narrow built-in action that works with RECORD_EDIT_ON off, so the
  // switch, which also allows edits and deletes, never has to be on for it. Everything else still needs the switch.
  var narrow = !editOn_() && action === 'archive' && !!(specFor_(String(req.table || '')) || {}).notNeededRow;
  if (!editOn_() && !narrow) throw err_('EDIT_OFF', 'Changing saved entries is switched off.');
  if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off.');
  var who = authSaver_(req);
  if (who.role === ROLE_INSPECTOR || who.role === ROLE_GUEST) throw err_('NOT_ALLOWED', 'This code can only look.');
  var spec = specFor_(String(req.table || ''));
  if (!spec || spec.file === BLD.PENDING_FILE || appendOnly_(spec.file) || spec.ownerEditable !== true) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  if (!tableOn_(spec)) throw err_('TABLE_OFF', 'Saving to ' + spec.file + ' is switched off.');
  var now = new Date(), day = todayLondon_(now), tenant = prop_(BLD.PROP.TENANT_ID);
  if (!tenant) throw err_('NOT_CONFIGURED', 'The tenant id has not been set up in the script (TENANT_ID).');
  // rowOnly (1.5.89): a role the table lets archive some rows only (requirement: staff end their own *.not_needed rows)
  var rowOnly = null;
  if (narrow) {
    if (who.role !== 'OWNER' && who.role !== 'STAFF') throw err_('NOT_ALLOWED', 'You are not allowed to do this. Ask the owner.');
    rowOnly = spec.notNeededRow;
  } else if (!editCan_(who, spec.key, action, day)) {
    if (action === 'archive' && spec.mayArchiveRow && spec.mayArchiveRow(who.role)) rowOnly = spec.mayArchiveRow(who.role);
    else throw err_('NOT_ALLOWED', 'You are not allowed to do this. Ask the owner.');
  }
  var rowId = String(req.record_id || '');
  if (!ID_RE_.test(rowId)) throw err_('INVALID', 'Say which entry.');
  return { who: who, spec: spec, tenant: tenant, now: now, day: day, rowId: rowId, rowOnly: rowOnly };
}

function editFind_(s) {
  var t = store_read_(s.spec.file, true);
  // Bugbot on #1458: a header with the table's optional last columns (request_id, moreColumns, the header stopping after
  // any one, as a save allows) is the table's own header, so an edit, archive or delete works on it too, writing every column.
  var cols = s.spec.columns, more = optionalCols_(s.spec);
  for (var mc = more.length; mc >= 1; mc--) {
    if (sameHeader_(t.header, s.spec.columns.concat(more.slice(0, mc)))) { cols = s.spec.columns.concat(more.slice(0, mc)); break; }
  }
  if (!sameHeader_(t.header, cols)) throw err_('HEADER_MISMATCH', s.spec.file + ' does not have the columns the save system expects, so nothing was changed.');
  for (var i = 0; i < t.records.length; i++) if (t.records[i].id === s.rowId && t.records[i].tenant_id === s.tenant) return { t: t, idx: i, cur: t.records[i], cols: cols };
  throw err_('NOT_FOUND', 'That entry was not found in ' + s.spec.file + '.');
}

/** The reason given, or ''. Never required (the owner 17 Dec 2026: "all reasons are optional and the save does not fail if not
    entered"): edit.reason_required is still read but no longer refuses a blank. A reason given is kept to one line. */
function editReason_(req, need, errors) {
  var reason = String(req.reason || '').trim();
  if (!reason) return '';
  if (reason.length > BLD.LIMITS.MAX_TEXT_CHARS || CONTROL_RE_.test(reason)) errors.reason = 'Keep the reason to one line of at most 500 characters.';
  return reason;
}
function editStop_(errors) { if (Object.keys(errors).length) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: errors }); }

/** The audit file, checked before anything is changed. */
function editAuditRead_() {
  var a = store_read_(EDIT_.AUDIT_FILE, false);
  if (!a) throw err_('NOT_CONFIGURED', 'The change log (' + EDIT_.AUDIT_FILE + ') does not exist yet, so nothing was changed.');
  if (!sameHeader_(a.header, EDIT_.AUDIT_COLS)) throw err_('HEADER_MISMATCH', EDIT_.AUDIT_FILE + ' does not have the columns the save system expects, so nothing was changed.');
  return a;
}

/** Owner-only paths (switches, Set up): the change log, made empty with its own columns if it is not there yet (9 Dec 2026,
 *  overseer: it existed nowhere, so every switch and Set up refused). Called inside the caller's lock, before any other
 *  change. A log with other columns still refuses (HEADER_MISMATCH): never overwritten, never fixed. Staff edits keep
 *  editAuditRead_, which refuses when the log is missing. */
function editAuditEnsure_() {
  if (!store_findOne_(EDIT_.AUDIT_FILE)) store_createEmpty_(EDIT_.AUDIT_FILE, EDIT_.AUDIT_COLS, [EDIT_.AUDIT_FILE]);
  return editAuditRead_();
}

function editAudit_(s, a, action, before, after, reason) {
  var ids = {}; a.records.forEach(function (r) { ids[r.id] = 1; });
  var id = newId_('aud', s.now); while (ids[id]) id = newId_('aud', s.now);
  store_append_(EDIT_.AUDIT_FILE, EDIT_.AUDIT_COLS, rowValues_(EDIT_.AUDIT_COLS, {
    id: id, tenant_id: s.tenant, at: s.now.toISOString(), person_id: s.who.id || '', sign_in_id: '', device_id: '',
    action: action, table_name: s.spec.key, record_id: s.rowId,
    before: before ? JSON.stringify(before) : '', after: after ? JSON.stringify(after) : '', reason: reason || ''
  }), a);
  return id;
}

/** Change the row; if the log line then fails, put the old row back so no change is ever left unlogged. */
function editWriteLogged_(s, f, next, a, action, before, after, reason) {
  store_replaceRow_(s.spec.file, f.cols, f.idx, rowValues_(f.cols, next), f.t);
  if (!a) return '';
  try { return editAudit_(s, a, action, before, after, reason); }
  catch (e) {
    try { store_replaceRow_(s.spec.file, f.cols, f.idx, rowValues_(f.cols, f.cur), store_read_(s.spec.file, true)); }
    catch (x) { throw err_('VERIFY_FAILED', 'The change was made but could not be logged, and putting the old values back could not be confirmed. Tell the owner now.', { file: s.spec.file }); }
    throw e;
  }
}

/** record_edit: {code, table, record_id, fields, reason?, unlogged?} */
function sinkRecordEdit_(req) {
  var s = editStart_(req, 'edit');
  return withLock_(function () {
    var f = editFind_(s), defs = ownerEditDefs_(s.spec), fields = req.fields && typeof req.fields === 'object' ? req.fields : {};
    var errors = {}, changedDefs = {}, changedVals = {}, name;
    for (name in fields) {
      if (!Object.prototype.hasOwnProperty.call(fields, name)) continue;
      if (!Object.prototype.hasOwnProperty.call(defs, name)) { errors[name] = 'This field cannot be changed here.'; continue; }
      var want = fields[name] === null || fields[name] === undefined ? '' : String(fields[name]).trim();
      if (want === String(f.cur[name] || '')) continue;
      changedDefs[name] = defs[name]; changedVals[name] = want;
    }
    var lookups = store_lookups_({ lookups: s.spec.lookups }, s.tenant);
    var v = validateInput_({ input: changedDefs, checkRow: null }, changedVals, lookups, s.now.getTime());
    for (name in v.errors) if (Object.prototype.hasOwnProperty.call(v.errors, name)) errors[name] = v.errors[name];
    var next = {}, before = {}, after = {}, changed = [];
    for (name in f.cur) if (Object.prototype.hasOwnProperty.call(f.cur, name)) next[name] = f.cur[name];
    for (name in v.clean) {
      if (!Object.prototype.hasOwnProperty.call(v.clean, name) || !changedDefs[name] || v.clean[name] === String(f.cur[name] || '')) continue;
      before[name] = String(f.cur[name] || ''); after[name] = v.clean[name]; next[name] = v.clean[name]; changed.push(name);
    }
    if (s.spec.checkRow) s.spec.checkRow(next, errors, lookups);
    // 3 Dec 2026 (owner request 3): an edited reading is judged again; a computed column that changes is logged with it
    if (s.spec.judgeRow && changed.length) {
      var was = {};
      (s.spec.computedColumns || []).forEach(function (c) { was[c] = String(next[c] || ''); });
      s.spec.judgeRow(next, { tenant: s.tenant });
      (s.spec.computedColumns || []).forEach(function (c) {
        if (String(next[c] || '') !== was[c]) { before[c] = was[c]; after[c] = String(next[c] || ''); changed.push(c); }
      });
    }
    var reason = editReason_(req, editRule_('edit.reason_required', s.spec.key, s.day) === 'yes', errors);
    editStop_(errors);
    if (!changed.length) throw err_('NOTHING_CHANGED', 'Nothing was different from what is already there, so nothing was changed.');
    var logged = editRule_('edit.log', s.spec.key, s.day) !== 'no';
    if (req.unlogged === true) {
      if (!editCan_(s.who, s.spec.key, 'edit_unlogged', s.day)) throw err_('NOT_ALLOWED', 'You are not allowed to change an entry without it being logged.');
      logged = false;
    }
    var a = logged ? editAuditRead_() : null;
    var aid = editWriteLogged_(s, f, next, a, 'edit', before, after, reason);
    return { status: 'edited', table: s.spec.key, id: s.rowId, changed: changed, logged: logged, audit_id: aid, who: s.who.who };
  });
}

/** record_archive: {code, table, record_id, to_date?, reason?}. The row stays; its to_date ends it. */
function sinkRecordArchive_(req) {
  var s = editStart_(req, 'archive');
  if (s.spec.columns.indexOf('to_date') < 0) throw err_('ARCHIVE_NOT_SUPPORTED', 'This list has no end date, so an entry cannot be archived.');
  return withLock_(function () {
    var f = editFind_(s), to = String(req.to_date || '').trim() || s.day;
    if (s.rowOnly && !s.rowOnly(f.cur)) throw err_('NOT_ALLOWED', 'You are not allowed to do this. Ask the owner.');
    if (!isRealDate_(to)) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: { to_date: 'Use a real date.' } });
    // Withdrawn (1.5.89, the Undo of a "not needed" row): to_date the day before from_date, so it was never in force
    var withdrawn = f.cur.from_date && to === addDays_(String(f.cur.from_date), -1) && !String(f.cur.to_date || '') &&
      !!(s.spec.notNeededRow && s.spec.notNeededRow(f.cur));   // only a *.not_needed row still open (Bugbot on #1464)
    if (f.cur.from_date && to < String(f.cur.from_date) && !withdrawn) throw err_('INVALID', 'Some details need fixing before this can be saved.', { fields: { to_date: 'The end date cannot be before the start date.' } });
    if (String(f.cur.to_date || '') && String(f.cur.to_date) <= to) throw err_('NOTHING_CHANGED', 'That entry has already ended.');
    var errors = {}, reason = editReason_(req, false, errors), next = {}, k;
    editStop_(errors);
    for (k in f.cur) if (Object.prototype.hasOwnProperty.call(f.cur, k)) next[k] = f.cur[k];
    next.to_date = to;
    var aid = editWriteLogged_(s, f, next, editAuditRead_(), 'archive', { to_date: String(f.cur.to_date || '') }, { to_date: to }, reason);
    return { status: 'archived', table: s.spec.key, id: s.rowId, to_date: to, audit_id: aid, who: s.who.who };
  });
}

/** record_delete: {code, table, record_id, reason}. The row is removed; the log keeps its last values. */
function sinkRecordDelete_(req) {
  var s = editStart_(req, 'delete'), errors = {};
  var reason = editReason_(req, true, errors);
  editStop_(errors);
  return withLock_(function () {
    var f = editFind_(s);
    editRetentionCheck_(s, f.cur);
    var a = editAuditRead_(), last = {}, k;
    for (k in f.cur) if (Object.prototype.hasOwnProperty.call(f.cur, k) && k !== 'tenant_id') last[k] = f.cur[k];
    var aid = editAudit_(s, a, 'delete', last, null, reason);   // logged first: a removal is never unlogged
    store_removeRow_(s.spec.file, f.cols, f.idx, f.t);
    return { status: 'deleted', table: s.spec.key, id: s.rowId, audit_id: aid, who: s.who.who };
  });
}

/**
 * Retention (OV11 15 Nov 2026): a row inside its kept period cannot be deleted; archive it instead. The kept
 * period is the owner's BLD-retention_setting row for the section in force on the row's own date, else the fallback
 * (retentionYears_). A row with no readable date of its own is treated as still kept (the safe side).
 */
function editRetentionCheck_(s, row) {
  var section = s.spec.retentionSection || (s.spec.ageCap && s.spec.ageCap.retentionSection) || s.spec.key;
  var cols = [(s.spec.ageCap || {}).field, 'taken_at', 'period_start', 'performed_on', 'given_on', 'from_date', 'set_on', 'created_at'];
  var own = '';
  for (var i = 0; i < cols.length && !own; i++) {
    var v = cols[i] ? String(row[cols[i]] || '').slice(0, 10) : '';
    if (isRealDate_(v)) own = v;
  }
  if (!own) throw err_('KEPT', 'This entry has no date of its own, so it is kept. Archive it instead.');
  var years = retentionYears_(section, s.tenant, own);
  var until = (parseInt(own.slice(0, 4), 10) + years) + own.slice(4);
  if (s.day < until) throw err_('KEPT', 'This entry is kept until ' + until + ' (' + years + ' years). Archive it instead.', { kept_until: until });
}

/** Remove ONE record. Same safeguards as store_replaceRow_: allow-list, header, unchanged since read, read-back. */
function store_removeRow_(title, expectedHeader, index, read) {
  if (allowedFiles_().indexOf(title) < 0 || title === BLD.PENDING_FILE || title === EDIT_.AUDIT_FILE || appendOnly_(title)) throw err_('FILE_NOT_ALLOWED', 'That file is not one the save system is allowed to change.');
  store_lookupForget_(title);   // a removed row: its lookup sets and settings copy are stale from now (SAFE ON A MISS)
  store_forget_(title);
  if (!sameHeader_(read.header, expectedHeader)) throw err_('HEADER_MISMATCH', title + ' does not have the columns the save system expects, so nothing was changed.');
  if (index < 0 || index >= read.records.length) throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the delete cannot handle safely, so nothing was changed.');
  if (read.kind === 'sheet') {
    var sh = read.tab;
    if (textHash_(store_rowsText_(store_sheetRows_(sh).rows)) !== textHash_(read.text)) throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
    var rows = csvRecordsRows_(read); rows.splice(index + 1, 1);
    sh.deleteRow(read.rowNums[index + 1]);
    SpreadsheetApp.flush();
    if (textHash_(store_rowsText_(store_sheetRows_(sh).rows)) !== textHash_(store_rowsText_(rows))) {
      throw err_('VERIFY_FAILED', 'The table did not read back as expected after the delete. Tell the owner now; the earlier version is in the Sheet\'s version history.', { file: title });
    }
    return store_rowsText_(rows);
  }
  var file = read.file, before = read.text, beforeHash = textHash_(before);
  if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== beforeHash) throw err_('CHANGED_DURING_WRITE', title + ' changed while saving. Nothing was changed. Try again.');
  var spans = csvSpans_(before);
  if (spans.length !== read.records.length + 1) throw err_('UNEXPECTED_LAYOUT', title + ' is laid out in a way the delete cannot handle safely, so nothing was changed.');
  var sp = spans[index + 1], head = before.slice(0, sp.start), tail = before.slice(sp.next);
  return store_commit_(file, title, before, beforeHash, head + tail, function (check) {
    return check.slice(0, head.length) === head && check.slice(check.length - tail.length) === tail;
  });
}
