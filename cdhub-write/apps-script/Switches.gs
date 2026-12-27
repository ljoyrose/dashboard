/**
 * FEATURES ON/OFF (8 Dec 2026, owner request via the overseer: "yes build the switch page"). The owner turns each part of
 * the save system on or off on the owner's page (ApprovePage, section=switches) instead of in the script's settings.
 *   - Owner only: the owner's own Google account (isAdminSession_), never a code. Anyone else is refused.
 *   - Only the TABLE_ON_ switches this code itself knows (switchKeys_) are listed or changed. No other setting, value, key
 *     or count is ever sent: not the save modes, not the master switches, not folder ids, not the salt.
 *   - Each change is written to the change log (BLD-audit_log.csv): when, the key, before -> after. No change without its
 *     log line: the log is checked first, and if its line cannot be written the switch is put back.
 *   - A change applies to the next save; a phone already open needs a reload to show it.
 */
var SWITCH_LABELS_ = {
  area_reading: 'Areas: temperatures', guest_reading: 'Temperatures: visitor readings', sensor_reading: 'Temperatures: sensor readings',
  thermometer: 'Temperatures: thermometers', requirement: 'Checks: requirements', area_link: 'Areas: linked areas',
  check_type: 'Checks: check types', check_field: 'Checks: extra questions', check_value: 'Checks: extra answers',
  check_log: 'Checks: ticking a check', check_setting: 'Checks: settings',
  dispense: 'Medicines: doses given', med_course: 'Medicines: courses', prescription: 'Medicines: prescriptions', med_batch: 'Medicines: batches',
  diet: 'Feeding: diets', feed_products: 'Feeding: foods', feeding_plans: 'Feeding: plans', feeding_plan_lines: 'Feeding: plan lines',
  score_scheme: '{Product}: scoring scheme', score_band: '{Product}: score bands', score_criterion: '{Product}: criteria',
  score_point: '{Product}: points', score_assessment: '{Product}: saving scores', fit_to_breed: '{Product}: fit to breed',
  field_visibility: 'Who sees what', subject_status: '{Many}: status', subject_owner: '{Many}: owners',
  readings: 'Items: readings', items: 'Items', item_kinds: 'Items: kinds',
  occupancy: 'Areas: moving in', occupancy_out: 'Areas: moving out', area_access: 'Areas: access',
  occupancy_check: 'Areas: headcount check', qr_tag: 'QR tags', code_vaults: 'Codes: sealed copies', code_register: 'Codes: list copy',
  retention_setting: 'How long records are kept', breeding_rule: 'Settings rows',
  person: 'People', household: 'Households', household_member: 'Household members', sale: 'Sales',
  inspection: 'Inspections', finding: 'Inspection findings', credential: 'Licences and certificates', credential_version: 'Licence versions',
  duty_assignment: 'Staff rota', leave: 'Holiday and sickness',
  weighing: '{One} card: weights', vaccination: '{One} card: vaccinations', dog_details: '{One} card: editing details',
  subject_create: '{One} card: adding new', subject_link: '{One} card: links', subject_video: '{One} card: videos', files: '{One} card: photos and files',
  links: 'Links between records', visit: 'Visits'
};
/** Every switch this code reads, as full keys (TABLE_ON_x). Proposed tables are left out: they are refused whatever their switch says. */
function switchKeys_() {
  var keys = [];
  var add = function (k) { k = String(k || ''); if (/^[a-z_]+$/.test(k) && keys.indexOf(k) < 0) keys.push(k); };
  Object.keys(TABLES).forEach(function (k) { add(TABLES[k].key); });
  Object.keys(DOGCARD_).forEach(function (k) { add(DOGCARD_[k].on); });
  add(LINKS_.on); add(SCORES_.on); add(CODE_REG.ON); add(VISIT_.ON);
  return keys.map(function (k) { return BLD.PROP.TABLE_ON_PREFIX + k; });
}
/** The business's own name for this type of record (8 Dec 2026, owner: "use the business's own name for this type of
 *  record"; no industry words in app text): the staff words the warm-up keeps for every read (Read.gs STAFF WORDS),
 *  from the cache only, never a file. With none set, the neutral "record" / "Records" (owner), never an industry word. */
function switchWords_() {
  var w = null;
  try { var t = prop_(BLD.PROP.TENANT_ID), c = t ? CacheService.getScriptCache().get(WORDS_KEY_ + t) : null; if (c) w = JSON.parse(c); } catch (e) { w = null; }
  var cap = function (x) { x = String(x || ''); return x.charAt(0).toUpperCase() + x.slice(1); };
  var n = String((w && w.n) || '').trim();
  return { One: cap(n || 'record'), Many: String((w && w.p) || '').trim() ? cap(w.p) : (n ? cap(n) + 's' : 'Records') };
}
/** The scoring product's name (8 Dec 2026, owner: "Breed Better" is now "Breed 7"), from the one shared constant. */
function switchProduct_() { return BLD.PRODUCT_SCORES_NAME; }
function switchLabel_(key, words) {
  var k = String(key).slice(BLD.PROP.TABLE_ON_PREFIX.length);
  if (Object.prototype.hasOwnProperty.call(SWITCH_LABELS_, k)) {
    var w = words || switchWords_();
    return SWITCH_LABELS_[k].replace(/\{(One|Many|Product)\}/g, function (x, t) { return t === 'Product' ? switchProduct_() : w[t]; });
  }
  var w = k.replace(/_/g, ' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}
/** [{key, label, on}] for the known switches only, by label. Nothing else. A switch never set yet reads as off.
 *  8 Dec 2026: the script holds 58 settings, past the 50 its own settings screen can change, so this page is the owner's
 *  way to turn features on or off. All settings are asked in one call (not one call per switch, ~60 ms each); only the
 *  known TABLE_ON_ keys are kept, and the rest is dropped at once, never returned or logged. A drill copy's own
 *  settings (DRILL_PROPS_) win, as everywhere. */
function switchList_() {
  var all = {};
  try { all = PropertiesService.getScriptProperties().getProperties() || {}; } catch (e) { all = null; }
  var keys = switchKeys_(), on = {};
  keys.forEach(function (n) { on[n] = all ? all[n] === 'true' : prop_(n) === 'true'; });
  all = null;
  var d = drillProps_();
  if (d) keys.forEach(function (n) { if (Object.prototype.hasOwnProperty.call(d, n)) on[n] = String(d[n]) === 'true'; });
  var words = switchWords_();
  return keys.map(function (n) { return { key: n, label: switchLabel_(n, words), on: on[n] }; })
    .sort(function (a, b) { return a.label.localeCompare(b.label); });
}
/** The files every save of a switch needs: the table's own file and the list behind each field it must have (a list
 *  behind an optional field is left out: a save checks it only when that field is filled in, and then says so plainly). */
function switchNeeds_(key) {
  var k = String(key).slice(BLD.PROP.TABLE_ON_PREFIX.length), out = [];
  var add = function (f) { if (f && out.indexOf(f) < 0) out.push(f); };
  Object.keys(TABLES).forEach(function (t) {
    var sp = TABLES[t]; if (sp.key !== k) return;
    add(sp.file);
    var input = sp.input || {};
    Object.keys(input).forEach(function (f) {
      var def = input[f]; if (!def || !def.lookup || !def.required) return;
      (sp.lookups || []).forEach(function (lk) { if (lk.name === def.lookup && !lk.onlyIfField) add(lk.file); });
    });
  });
  Object.keys(DOGCARD_).forEach(function (d) { if (DOGCARD_[d].on === k) add(DOGCARD_[d].file); });
  if (k === LINKS_.on) add(LINKS_.file);
  if (k === SCORES_.on) { add(SCORES_.file); add(SCORES_.lineFile); }
  if (k === CODE_REG.ON) add(CODE_REG.FILE);
  if (k === VISIT_.ON) { add(VISIT_.TYPE_FILE); add(VISIT_.FINDING_FILE); }
  return out;
}
/** The needed files (switchNeeds_) that cannot be found: [titles], [] when the feature is ready. Shared with Set up (1.5.50). */
function switchMissing_(key) { return switchNeeds_(key).filter(function (f) { return !store_findOne_(f); }); }
/** One change-log line for a switch (or a set-up) action: when, the key, before -> after, a short reason. `a` is the
 *  audit file as editAuditRead_ gave it (checked before anything changed). Never logs a value other than these. */
function switchAudit_(a, key, action, before, after, reason, now, by) {
  var ids = {}; a.records.forEach(function (r) { ids[r.id] = 1; });
  var id = newId_('aud', now); while (ids[id]) id = newId_('aud', now);
  store_append_(EDIT_.AUDIT_FILE, EDIT_.AUDIT_COLS, rowValues_(EDIT_.AUDIT_COLS, {
    id: id, tenant_id: prop_(BLD.PROP.TENANT_ID), at: now.toISOString(), person_id: by || 'owner', sign_in_id: '', device_id: '',
    action: action, table_name: key, record_id: key, before: before, after: after, reason: reason || ''
  }), a);
}
/** Turn one known switch on or off, logged. Returns {key, label, on, changed}. */
function switchSet_(key, value, now, by) {
  key = String(key == null ? '' : key);
  value = String(value == null ? '' : value);
  if (!/^TABLE_ON_[a-z_]+$/.test(key) || switchKeys_().indexOf(key) < 0) throw err_('INVALID', 'That is not a feature this page can turn on or off.');
  if (value !== 'true' && value !== 'false') throw err_('INVALID', 'A feature can only be on or off.');
  return withLock_(function () {
    var a = editAuditEnsure_();   // the change log, made if missing (1.5.58); a log with other columns: no change
    var before = PropertiesService.getScriptProperties().getProperty(key) === 'true' ? 'true' : 'false';   // asked fresh, never a kept copy
    if (before === value) return { key: key, label: switchLabel_(key), on: value === 'true', changed: false };
    var log = function (action, after, reason) { switchAudit_(a, key, action, before, after, reason, now, by); };
    // 8 Dec 2026 (overseer): turning a feature ON whose lists are not set up would only move the failure to the next
    // save, in front of staff. It is refused here, in plain words naming the list, and the try is logged.
    if (value === 'true') {
      var gone = switchMissing_(key);
      if (gone.length) {
        try { log('switch_refused', before, 'not ready: ' + gone.join(' ')); } catch (e) { /* the refusal stands either way */ }
        throw err_('NOT_READY', 'This feature isn\'t ready: the list "' + listLabel_(gone[0]) + '"' + (gone.length > 1 ? ' (and ' + (gone.length - 1) + ' more)' : '') +
          ' hasn\'t been set up yet, so it was left off. Select Set up first.');
      }
    }
    setProp_(key, value);
    try {
      log('switch', value, '');
    } catch (e) {
      setProp_(key, before);   // never a change without its log line
      throw err_('NOT_SAVED', 'The change could not be written to the change log, so the feature was left as it was. Try again.');
    }
    // setProp_ keeps the new value in this request's switch memo, if any (Auth.gs); never drop it here (1.5.49 fills
    // the memo once per save, and a dropped key would then read as no setting)
    return { key: key, label: switchLabel_(key), on: value === 'true', changed: true };
  });
}

/**
 * SET UP A FEATURE (1.5.50, 8 Dec 2026, overseer yes): the owner selects Set up on a feature that is not ready, and the
 * script makes the empty lists it needs (header row only), then the owner turns it on as usual. Owner only, switch keys only.
 *   - Only files this code itself names for that switch (setupFiles_): its own file, the lists behind its fields (needed
 *     or optional), never anything else. A file that already exists is left alone: never overwritten, never emptied.
 *   - The header comes from the code's own column list for that file (setupHeaderFor_); a file with none is not made.
 *   - Each file then goes through setupHeader_ under the same lock (1.5.54: missing optional columns are added there).
 *   - One change-log line per Set up: which files were missing and which were made. No log, nothing made.
 */
function setupFiles_(key) {
  var k = String(key).slice(BLD.PROP.TABLE_ON_PREFIX.length), out = switchNeeds_(key).slice();
  Object.keys(TABLES).forEach(function (t) {
    var sp = TABLES[t]; if (sp.key !== k) return;
    (sp.lookups || []).forEach(function (lk) { if (lk.file && out.indexOf(lk.file) < 0) out.push(lk.file); });
  });
  return out;
}
/** The code's own column list for a file, or null (then it is not made here). */
function setupHeaderFor_(title) {
  var sp = specFor_(title);
  var h = (sp && sp.file === title && sp.columns) || inspectHeader_(title) || codeRegisterHeader_(title) || saveNeedFor_(title);
  if (!h && title === SCORES_.file) h = SCORES_.need;
  if (!h && title === SCORES_.lineFile) h = SCORES_.lineNeed;
  if (!h && title === VISIT_.TYPE_FILE) h = VISIT_.TYPE_COLUMNS;
  if (!h && title === VISIT_.FINDING_FILE) h = VISIT_.FINDING_NEED;
  return h && h.length ? h.slice() : null;
}
/** A list's plain name for the owner page (9 Dec 2026, owner: the business's own words, never a file name): the label of
 *  the feature that saves into that file, as on its Features on/off row. The owner's own lists have no business word in
 *  the data, so they take the hub's generic names: Areas (its Areas section), and the section each list feeds. */
var LIST_WORDS_ = { 'BLD-area.csv': 'Areas', 'BLD-audience.csv': 'Who sees what: groups', 'BLD-reading_kinds.csv': 'Items: reading kinds' };
function listLabel_(title) {
  if (Object.prototype.hasOwnProperty.call(LIST_WORDS_, title)) return LIST_WORDS_[title];
  var keys = switchKeys_();
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i].slice(BLD.PROP.TABLE_ON_PREFIX.length), own = null;
    Object.keys(TABLES).forEach(function (t) { if (!own && TABLES[t].key === k && TABLES[t].file === title) own = keys[i]; });
    if (own) return switchLabel_(own);
  }
  for (var j = 0; j < keys.length; j++) if (switchNeeds_(keys[j])[0] === title) return switchLabel_(keys[j]);
  var w = String(title).replace(/^BLD-/, '').replace(/\.csv$/, '').replace(/_/g, ' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}
/* ADD NEW FIELDS (1.5.54, 9 Dec 2026): a list made before the code had its newer optional columns gets them added to the
 * END of its header row, nothing else changed (store_addColumns_). Only these tables, only when the header is exactly the
 * table's own columns plus a leading part of its optional columns; any other header is left alone and said so. */
var ADD_FIELDS_TABLES_ = ['med_course', 'dispense'];
/* The owner sees each optional field in plain words, never its column name (owner rule: the business's own words). */
var FIELD_WORDS_ = {
  repeat: 'how it repeats', repeat_n: 'every how many days or which week', repeat_weekday: 'day of the week', doses: 'number of doses',
  how_recorded: 'how it was recorded', request_id: 'repeat-send check', corrects_id: 'which dose it changes',
  change_reason: 'reason for the change', course_id: 'course', planned_at: 'planned time', outcome: 'outcome',
  outcome_reason: 'reason not given', prescription_id: 'prescription', saved_by: 'saved by'
};
function fieldWords_(col) { return FIELD_WORDS_[col] || String(col).replace(/_/g, ' '); }
/** A table's list in the owner's words: the part of its switch label after the area, e.g. "Doses given". */
function listWords_(spec) {
  var l = switchLabel_(BLD.PROP.TABLE_ON_PREFIX + spec.key), i = l.lastIndexOf(': ');
  l = i >= 0 ? l.slice(i + 2) : l;
  return l.charAt(0).toUpperCase() + l.slice(1);
}
/** The optional columns a live header still lacks ([] = up to date), or null when the header is not one this code expects. */
function headerMissing_(spec, header) {
  var more = optionalCols_(spec);
  for (var k = more.length; k >= 0; k--) if (sameHeader_(header, spec.columns.concat(more.slice(0, k)))) return more.slice(k);
  return null;
}
/** Set up's header step: 'unchanged', 'added: <cols>' or 'refused' (an unexpected header: nothing written). */
function setupHeader_(spec, title, file) {
  if (!file || !spec || spec.file !== title || ADD_FIELDS_TABLES_.indexOf(spec.key) < 0) return 'unchanged';
  var header = store_headerOf_(title);
  var add = header ? headerMissing_(spec, header) : null;
  if (!add) return 'refused';
  if (!add.length) return 'unchanged';
  store_addColumns_(title, header, add);
  return 'added: ' + add.join(' ');
}
/** Owner page: the switches whose list lacks newer optional columns (state 'add') or has an unexpected header ('odd'). */
function tableFields_() {
  var out = [];
  ADD_FIELDS_TABLES_.forEach(function (t) {
    var spec = TABLES[t], header = spec && store_headerOf_(spec.file);
    if (!header) return;
    var add = headerMissing_(spec, header), key = BLD.PROP.TABLE_ON_PREFIX + spec.key;
    if (!add) out.push({ key: key, state: 'odd' });
    else if (add.length) out.push({ key: key, state: 'add', add: add });
  });
  return out;
}
function tableSetup_(key, now, by) {
  key = String(key == null ? '' : key);
  if (!/^TABLE_ON_[a-z_]+$/.test(key) || switchKeys_().indexOf(key) < 0) throw err_('INVALID', 'That is not a feature this page can set up.');
  return withLock_(function () {
    var a = editAuditEnsure_();   // the change log, made if missing (1.5.58); a log with other columns: nothing made
    var files = setupFiles_(key), made = [], skipped = [], done = [];
    files.forEach(function (title) {
      var file = store_findOne_(title), was = !!file;
      if (!file) {
        var h = setupHeaderFor_(title);
        if (!h) { skipped.push(title); return; }
        file = store_createEmpty_(title, h, files);
        made.push(title);
      }
      var hs = specFor_(title);
      done.push({ title: title, made: !was, header: setupHeader_(hs, title, file), list: hs && hs.file === title ? listWords_(hs) : title });
    });
    if (made.length || skipped.length) {
      switchAudit_(a, key, 'table_setup', 'missing: ' + made.concat(skipped).join(' '), 'made: ' + (made.join(' ') || 'none'),
        skipped.length ? 'no column list: ' + skipped.join(' ') : '', now, by);
    }
    var added = done.filter(function (d) { return /^added: /.test(d.header); });
    var odd = done.filter(function (d) { return d.header === 'refused'; });
    added.forEach(function (d) { switchAudit_(a, key, 'table_columns', d.title, d.header, '', now, by); });
    var gone = switchMissing_(key), n = made.length;
    var message = (n ? 'Set up: ' + n + (n === 1 ? ' list' : ' lists') + ' made.' : (added.length || odd.length ? '' : 'Already set up.')) +
      added.map(function (d) { return ' New fields added to ' + d.list + ': ' + d.header.slice(7).split(' ').map(fieldWords_).join(', ') + '.'; }).join('') +
      odd.map(function (d) { return ' ' + d.list + ' has columns this page does not expect, so no fields were added. Nothing in it was changed.'; }).join('') +
      (gone.length ? ' Still missing: ' + gone.map(function (f) { return listLabel_(f); }).join(', ') + '. ' +
        (gone.length === 1 ? 'This one cannot' : 'These cannot') + ' be made here; ask for ' + (gone.length === 1 ? 'it' : 'them') + ' to be added.' : '');
    return { key: key, label: switchLabel_(key), made: made, files: done, ready: !gone.length, message: message.trim() };
  }, 'table_setup');
}

/**
 * HOURLY FILE CHECK ON THE OWNER PAGE (1.5.59, 9 Dec 2026, overseer yes). One row under the features: on means the hourly
 * job (Admin.gs 10) is scheduled. Its state is read from the real schedule. On adds it once; Off removes only it. Each
 * change is logged like a switch, and a change whose log line cannot be written is undone.
 */
var TRUST_RENEW_ROW_ = 'HOURLY_FILE_CHECK';
function trustRenewRow_() {
  return {
    key: TRUST_RENEW_ROW_, label: 'Quick first save after a quiet spell (hourly check)',
    hint: 'Checks every hour where each list is kept, so the first save after a quiet spell doesn\'t wait. Uses under 2 minutes of script time a day.',
    on: trustRenewOn_()
  };
}
function trustRenewSet_(value, now) {
  value = String(value == null ? '' : value);
  if (value !== 'true' && value !== 'false') throw err_('INVALID', 'This can only be on or off.');
  return withLock_(function () {
    var a = editAuditEnsure_();
    var before = trustRenewOn_() ? 'true' : 'false';
    var row = trustRenewRow_();
    if (before === value) return { key: row.key, label: row.label, on: value === 'true', changed: false };
    if (value === 'true') adminInstallTrustRenew(); else adminRemoveTrustRenew();
    try {
      switchAudit_(a, TRUST_RENEW_ROW_, 'switch', before, value, '', now);
    } catch (e) {
      if (value === 'true') adminRemoveTrustRenew(); else adminInstallTrustRenew();   // never a change without its log line
      throw err_('NOT_SAVED', 'The change could not be written to the change log, so it was left as it was. Try again.');
    }
    return { key: row.key, label: row.label, on: value === 'true', changed: true };
  });
}

/** Owner page (google.script.run). Owner only. */
function ui_switchList() {
  try { requireAdmin_(); return { ok: true, result: { switches: switchList_(), jobs: [trustRenewRow_()] } }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_switchSet(key, on) {
  try { requireAdmin_(); return { ok: true, result: switchSet_(key, on === true || on === 'true' ? 'true' : (on === false || on === 'false' ? 'false' : String(on)), new Date()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_trustRenewSet(on) {
  try { requireAdmin_(); return { ok: true, result: trustRenewSet_(on === true || on === 'true' ? 'true' : (on === false || on === 'false' ? 'false' : String(on)), new Date()) }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_tableFields() {
  try { requireAdmin_(); return { ok: true, result: { tables: tableFields_() } }; }
  catch (ex) { return errorBody_(ex); }
}
function ui_tableSetup(key) {
  try { requireAdmin_(); return { ok: true, result: tableSetup_(key, new Date()) }; }
  catch (ex) { return errorBody_(ex); }
}

// ADD NEW FIELDS DRILL (1.5.57, 9 Dec 2026, overseer; TEST copy only). The owner's Set up runs only in her own browser
// (ui_tableSetup), so the drill client, which has only the web address, cannot prove Add new fields before she uses it on
// live. This route runs the very same tableSetup_ (and so setupHeader_) for the two tables that have new fields, and
// returns the result words and the list's column names only. Refused unless DRILL_PROPS_ is set (it exists only in the
// throwaway TEST copy, never live), before any Drive, sheet, cache or settings call, so on live it does nothing.
var DRILL_FIELDS_KEYS_ = ['TABLE_ON_med_course', 'TABLE_ON_dispense'];
function probeAddFields_(key) {
  if (!drillProps_()) return { ok: false, code: 'NOT_ALLOWED', message: 'Only the test copy runs this.' };
  key = String(key == null ? '' : key);
  if (DRILL_FIELDS_KEYS_.indexOf(key) < 0) return { ok: false, code: 'NOT_ALLOWED', message: 'Only the two lists with new fields can be tried here.' };
  try {
    var r = tableSetup_(key, new Date()), k = key.slice(BLD.PROP.TABLE_ON_PREFIX.length), spec = null;
    Object.keys(TABLES).forEach(function (t) { if (!spec && TABLES[t].key === k) spec = TABLES[t]; });
    var own = (r.files || []).filter(function (f) { return spec && f.title === spec.file; })[0];
    var cols = spec ? store_headerOf_(spec.file) : null;
    return { ok: true, key: key, message: r.message, header: own ? own.header : '', columns: cols ? cols.slice() : [] };
  } catch (ex) { return errorBody_(ex); }
}

/**
 * ROTA READ RULES (owner page, Staff rota row). Adds the read rows the rota needs to BLD-field_visibility.csv:
 *   - staff (aud-staff): their own duty_assignment rows; their own holiday rows, no note column;
 *   - each person named in rota.managers: every duty_assignment and leave row and column (tenant_id excepted);
 *   - staff settings rows: the staff key_prefix rule on breeding_rule also gets rota. (the old rule ends yesterday,
 *     the new one starts today; a staff rule that cannot be read is left as it is).
 * Owner only. Under the save lock; a copy in BLD-backups before the write; read back after it, and the old text is put
 * back on a mismatch. A row already in force is not added again, so a second run adds nothing. Logged in BLD-audit_log.
 */
var ROTA_READ_ = {
  STAFF: 'aud-staff',
  STAFF_COLS: {
    duty_assignment: ['id', 'shift_code', 'person_id', 'on_date', 'repeat_week', 'dow', 'status', 'from_date', 'to_date', 'corrects_id'],
    leave: ['id', 'person_id', 'leave_type', 'from_date', 'to_date', 'hours', 'status', 'corrects_id']
  },
  STAFF_SCOPE: { duty_assignment: 'self_rows', leave: 'self_rows&key_in=holiday' },
  SETTINGS: 'breeding_rule', PREFIX: 'rota.',
  NEED: ['id', 'tenant_id', 'table_name', 'field_name', 'audience_id', 'visible', 'condition', 'redaction', 'set_by', 'set_on']
};
/** Every column of a list but tenant_id: what a rota manager reads. */
function rotaManagerCols_(table) {
  return TABLES[table].columns.filter(function (c) { return c && c !== 'tenant_id'; });
}
/** The read rows the rota wants, as {table_name, field_name, audience_id, condition}. */
function rotaReadWanted_(managers) {
  var out = [];
  ['duty_assignment', 'leave'].forEach(function (t) {
    out.push({ table_name: t, field_name: '*', audience_id: ROTA_READ_.STAFF, condition: ROTA_READ_.STAFF_SCOPE[t] });
    ROTA_READ_.STAFF_COLS[t].forEach(function (c) { out.push({ table_name: t, field_name: c, audience_id: ROTA_READ_.STAFF, condition: '' }); });
    managers.forEach(function (id) {
      var aud = 'person:' + id;
      out.push({ table_name: t, field_name: '*', audience_id: aud, condition: '' });
      rotaManagerCols_(t).forEach(function (c) { out.push({ table_name: t, field_name: c, audience_id: aud, condition: '' }); });
    });
  });
  return out;
}
/** Is a wanted row already there and in force on `day` (same list, field, audience and condition, shown)? */
function rotaReadHas_(records, w, day) {
  return records.some(function (r) {
    return r.table_name === w.table_name && r.field_name === w.field_name && visAudience_(r) === w.audience_id &&
      String(r.visible || '').toLowerCase() === 'yes' && String(r.condition || '').trim() === w.condition &&
      !String(r.redaction || '').trim() && !String(r.row_id || '').trim() && visInForce_(r, day);
  });
}
/** The staff row-rule on the settings list in force on `day`, or null. */
function rotaStaffSettingsRule_(records, day) {
  var hit = null;
  records.forEach(function (r, i) {
    if (hit || r.table_name !== ROTA_READ_.SETTINGS || r.field_name !== '*' || visAudience_(r) !== ROTA_READ_.STAFF) return;
    if (String(r.visible || '').toLowerCase() !== 'yes' || String(r.row_id || '').trim() || !visInForce_(r, day)) return;
    hit = { index: i, record: r };
  });
  return hit;
}
function rotaReadRules_(now, byId, by) {
  return withLock_(function () {
    var a = editAuditEnsure_();
    var title = BLD.VISIBILITY_FILE, day = todayLondon_(now), tenant = prop_(BLD.PROP.TENANT_ID);
    var file = store_findOne_(title);
    if (!file) throw err_('NOT_READY', 'Who sees what is not set up yet, so no read rules were added.');
    if (store_isSheet_(file)) throw err_('NOT_SAVED', 'Who sees what is not in the expected form, so nothing was changed.');
    var text = file.getBlob().getDataAsString('UTF-8');
    var parsed = csvRecords_(text), spans = csvSpans_(text), head = parsed.header;
    if (!head.length || spans.length !== parsed.records.length + 1 || ROTA_READ_.NEED.some(function (c) { return head.indexOf(c) < 0; })) {
      throw err_('NOT_SAVED', 'Who sees what is not in the expected form, so nothing was changed.');
    }
    var managers = Object.keys(rotaManagers_(day)).filter(function (id) { return ROTA_PERSON_RE_.test(id); }).sort();
    var add = rotaReadWanted_(managers).filter(function (w) { return !rotaReadHas_(parsed.records, w, day); });

    var ends = null, settings = 'none';
    var rule = rotaStaffSettingsRule_(parsed.records, day);
    var kp = rule ? /^key_prefix=(.+)$/.exec(String(rule.record.condition || '').trim()) : null;
    if (rule && !kp) settings = 'left';
    else if (kp && kp[1].split('|').indexOf(ROTA_READ_.PREFIX) >= 0) settings = 'had';
    else if (kp && kp[1].split('|').length >= 10) settings = 'left';
    else if (kp && (head.indexOf('from_date') < 0 || head.indexOf('to_date') < 0)) settings = 'left';
    else if (kp) {
      var yday = todayLondon_(new Date(now.getTime() - 86400000));
      ends = { index: rule.index, yday: yday };
      add.push({ table_name: ROTA_READ_.SETTINGS, field_name: '*', audience_id: ROTA_READ_.STAFF,
        condition: 'key_prefix=' + kp[1] + '|' + ROTA_READ_.PREFIX, from_date: day });
      settings = 'added';
    }
    var message = rotaReadMessage_(add.length - (ends ? 1 : 0), managers.length, settings);
    if (!add.length) return { added: 0, managers: managers.length, settings: settings, message: message };

    var eol = csvEol_(text), ids = {}, rows = [], by = byId || ownerGoId_(adminEmail_());
    parsed.records.forEach(function (r) { ids[r.id] = 1; });
    add.forEach(function (w) {
      var id = newId_('fv'); while (ids[id]) id = newId_('fv'); ids[id] = 1;
      var o = { id: id, tenant_id: tenant, table_name: w.table_name, field_name: w.field_name, audience_id: w.audience_id,
        visible: 'yes', condition: w.condition, redaction: '', set_by: by, set_on: day, from_date: w.from_date || '' };
      rows.push(csvLine_(head.map(function (c) { return c && Object.prototype.hasOwnProperty.call(o, c) ? o[c] : ''; })));
    });
    var next = text;
    if (ends) {
      var s = spans[ends.index + 1], cells = csvParse_(text.slice(s.start, s.end))[0];
      while (cells.length < head.length) cells.push('');
      cells[head.indexOf('to_date')] = ends.yday;
      next = text.slice(0, s.start) + csvLine_(cells) + text.slice(s.end);
    }
    next = next + (/\r?\n$/.test(next) ? '' : eol) + rows.join(eol) + (/\r?\n$/.test(text) ? eol : '');

    var folder = store_folder_(), it = folder.getFoldersByName(BACKUP_FOLDER_NAME);
    var dest = it.hasNext() ? it.next() : folder.createFolder(BACKUP_FOLDER_NAME);
    var bak = 'BAK_RR_BLD-field_visibility_' + Utilities.formatDate(now, BLD.TZ, 'yyyyMMdd-HHmmss') + '_pre-rota';
    file.makeCopy(bak, dest);
    if (!dest.getFilesByName(bak).hasNext()) throw err_('NOT_SAVED', 'The backup copy could not be made, so nothing was changed.');
    if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== textHash_(text)) throw err_('BUSY', 'Who sees what changed while it was read. Try again.');
    store_lookupForget_(title);
    file.setContent(next);
    if (textHash_(file.getBlob().getDataAsString('UTF-8')) !== textHash_(next)) {
      file.setContent(text);
      throw err_('NOT_SAVED', 'The change did not read back the same, so the old rules were put back.');
    }
    try {
      switchAudit_(a, 'field_visibility', 'rota_read_rules', parsed.records.length + ' rows', '+' + rows.length + ' rows' + (ends ? ', 1 ended' : ''), '', now, by);
    } catch (e) {
      file.setContent(text);
      throw err_('NOT_SAVED', 'The change could not be written to the change log, so the old rules were put back.');
    }
    return { added: rows.length, managers: managers.length, settings: settings, message: message };
  }, 'rota_read_rules');
}
/** The owner page words for one run. */
function rotaReadMessage_(n, managers, settings) {
  var parts = [n ? n + (n === 1 ? ' read rule added.' : ' read rules added.') : 'Staff can already see the rota.'];
  if (!managers) parts.push('No rota managers set.');
  if (settings === 'added') parts.push('Staff settings now include the rota.');
  else if (settings === 'left') parts.push('Staff settings rule not changed.');
  return parts.join(' ');
}
function ui_rotaReadRules() {
  try { requireAdmin_(); return { ok: true, result: rotaReadRules_(new Date()) }; }
  catch (ex) { return errorBody_(ex); }
}

/**
 * ROTA SETTINGS FROM THE HUB. Two web actions for an OWNER caller only (Google sign-in or an owner code):
 *   rota_switch  fields.op = 'list'  -> the two rota switches with on and ready;
 *                fields.op = 'set'   -> fields.key ('duty_assignment' | 'leave'), fields.on (true | false), through switchSet_;
 *                fields.op = 'setup' -> fields.key, through tableSetup_.
 *   rota_share   the rota read rules (rotaReadRules_), stamped with the caller's id.
 * Owner only through requireHubOwner_ (a Google sign-in; a code is never accepted). No other switch can be listed or changed here.
 */
var ROTA_SWITCH_KEYS_ = ['duty_assignment', 'leave'];
function rotaOwnerEntry_(req) {
  var who = requireHubOwner_(req);
  if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off.');
  return { who: who, by: who.who + ' (' + who.id + ')' };
}
function rotaSwitchState_() {
  return ROTA_SWITCH_KEYS_.map(function (k) {
    var key = BLD.PROP.TABLE_ON_PREFIX + k;
    return { key: k, on: prop_(key) === 'true', ready: !switchMissing_(key).length };
  });
}
function sinkRotaSwitch_(req) {
  var o = rotaOwnerEntry_(req);
  var f = req.fields && typeof req.fields === 'object' ? req.fields : {};
  var op = String(f.op || 'list');
  if (op === 'list') return { switches: rotaSwitchState_() };
  var k = String(f.key || '');
  if (ROTA_SWITCH_KEYS_.indexOf(k) < 0) throw err_('INVALID', 'That is not a rota switch.');
  var key = BLD.PROP.TABLE_ON_PREFIX + k, now = new Date(), r;
  if (op === 'set') {
    var on = f.on === true || f.on === 'true' ? 'true' : (f.on === false || f.on === 'false' ? 'false' : '');
    if (!on) throw err_('INVALID', 'A switch can only be on or off.');
    r = switchSet_(key, on, now, o.by);
    return { key: k, on: r.on, changed: r.changed, switches: rotaSwitchState_() };
  }
  if (op === 'setup') {
    r = tableSetup_(key, now, o.by);
    return { key: k, ready: r.ready, message: r.message, switches: rotaSwitchState_() };
  }
  throw err_('INVALID', 'That request was not understood.');
}
function sinkRotaShare_(req) {
  var o = rotaOwnerEntry_(req);
  return rotaReadRules_(new Date(), o.who.id, o.by);
}
