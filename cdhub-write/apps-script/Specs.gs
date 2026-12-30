/**
 * The fixed allow-list of files the sink may append to, and what a row must look like.
 *
 * Column names come from the BLD design (bld-schema.js, 23 Sep 2026) and the live
 * BLD-*.csv headers read on 15 Oct 2026. Every column NOT in the design is tagged
 * proposed:true and is raised with the owner in the Q&A slip. Nothing is renamed.
 *
 * `file` is the ONLY name the sink will ever write to for that table. The browser
 * sends a table key (or the exact file name), never a path.
 */
var ROLE_ALL = ['OWNER', 'STAFF', 'VET', 'TRAINER'];
/**
 * A visitor's code (an inspector, say). Deliberately NOT in ROLE_ALL: it may only add rows to guest_reading.
 * It always expires (Auth.gs) and can read the room list only (Read.gs). adminAddGuestCode (Auth.gs) is the only way to make one.
 */
var ROLE_GUEST = 'GUEST';

/** The default allow-list: the temperature log (plus the approvals queue, see Config.gs PENDING_FILE). */
var READ_METHODS_ = ['camera', 'typed', 'photo'];   // photo (11 Nov 2026): typed later from a photo. Saved, never shown (the owner 11 Nov)

var TABLES = {

  // ---------------------------------------------------------------- area_reading
  // Temperature log. File ABSENT on Drive on 15 Oct 2026: the owner creates it (decision 2).
  area_reading: {
    key: 'area_reading',
    file: 'BLD-area_reading.csv',
    idPrefix: 'rdg',
    // id + tenant_id are the standard first two columns on every live BLD table.
    columns: [
      'id', 'tenant_id',
      // '' = the live Sheet's 7th column, which has no name and holds max_c - min_c (to name it; see PR)
      'area_id', 'reading_type', 'min_c', 'max_c', '', 'spot_c', 'precision_dp',
      'period_start', 'taken_at', 'taken_by', 'device_id', 'reset_after_reading',
      'applied_limit_id', 'in_range', 'compliant', 'mitigation_required',
      'corrects_id',        // PROPOSED: pointer to the row this one corrects
      'mitigation_note',    // PROPOSED: what was done when a reading is out of band
      'read_method',        // PROPOSED 8 Nov 2026: 'camera' or 'typed'; 'photo' (11 Nov) = typed later from a photo
      'camera_value_changed', // PROPOSED 8 Nov 2026: 'true' if staff changed the number the camera read
      'room_empty',         // PROPOSED 11 Nov 2026 (the owner): 'yes' = no dog in the room for this slot; blank = not said
      'thermometer_id'      // PROPOSED 11 Nov 2026 (the owner): which named thermometer, so a room with 2 has 2 readings a slot
    ],
    proposedColumns: ['corrects_id', 'mitigation_note', 'read_method', 'camera_value_changed', 'room_empty', 'thermometer_id'],
    computedColumns: ['applied_limit_id', 'in_range', 'compliant', 'mitigation_required'],
    // Report 15 Nov 2026 ("issues with text and numbers"): written as real values like the 30,866 rows typed by hand, not
    // text - temperatures as numbers (1 decimal place), times as real dates shown as UK time. Only this table (Store.gs).
    // The 7th column is '' here and may be named variance_c in the live header (sameHeader_ accepts either).
    sheetTypes: { min_c: 'num1', max_c: 'num1', '': 'num1', variance_c: 'num1', spot_c: 'num1', precision_dp: 'int', period_start: 'datetime', taken_at: 'datetime' },
    // thermometer: id -> its area_id (valCol), so a reading can only name a thermometer in its own room
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }, { name: 'thermometer', file: 'BLD-thermometer.csv', idCol: 'id', valCol: 'area_id' }],
    // Report 16 Oct (S02-4): staff see NO past entries, so they cannot point at one. A wrong entry is reported to
    // the owner, who fixes it with the owner edit (or an OWNER code sends a correction row).
    perms: { add: ROLE_ALL, correct: ['OWNER'] },
    // Owner 27 Nov 2026: once a correction is approved and written, the reading it corrects is deleted (copy kept in the
    // approvals log). See deleteCorrected_ in Sink.gs.
    // 1.5.98 (17 Dec 2026; the owner, 12:06Z: "do not delete anything unless I specify"; an amend at 18:20Z lost its photo
    // because the reading it was linked to was deleted): OFF. The reading corrected stays; every reader shows the correction
    // in its place (corrects_id), and the original's file links are copied to the correction (linkCopyOnCorrect_).
    deleteOnCorrect: false,
    ownerCorrectDirect: true,   // 29 Nov 2026 (owner): an OWNER correction is written at once (then the original is deleted, above); others queue
    ownerEditable: true,
    alwaysPending: false,
    defaultMode: 'direct',   // the owner 16 Oct: temperature readings go straight in; corrections always wait
    // Report 11 Nov 2026 ("remove 7 day limit on readings"): any role may send a period_start older than 7 days, back as
    // far as temperature records are kept (BLD-retention_setting row for section temperature, else the default in
    // Config.gs). Never a future time. taken_at/taken_by still show when it was typed.
    ageCap: { retentionSection: 'temperature', field: 'period_start' },
    // fields the browser may send (everything else is set by the server)
    input: {
      area_id:             { type: 'ref', lookup: 'area', required: true },
      reading_type:        { type: 'enum', values: ['temperature'], dflt: 'temperature' },
      min_c:               { type: 'temp' },   // needed unless room_empty = yes (checkRow)
      max_c:               { type: 'temp' },
      spot_c:              { type: 'temp' },
      period_start:        { type: 'datetime' },
      reset_after_reading: { type: 'bool' },
      mitigation_note:     { type: 'text' },
      read_method:         { type: 'enum', values: READ_METHODS_, dflt: 'typed' },
      camera_value_changed: { type: 'bool' },
      // Report 11 Nov 2026: a room with no dog in it. The slot counts as covered and is shown flagged "Room empty", never
      // as non-compliant. A reading is optional then (staff may still read it: a dog may move in later), but both
      // min and max or neither. in_range / compliant stay blank for a room-empty row (3 Dec 2026: other rows are judged).
      room_empty:          { type: 'enum', values: ['yes'] },
      // Report 11 Nov 2026: "room H5/6 has 2 named thermometers". Optional: blank = one reading per room per slot, as before.
      thermometer_id:      { type: 'ref', lookup: 'thermometer' }
    },
    // duplicate guard: same tenant + same area + same thermometer (blank = none named) + same period (morning/afternoon
    // slot sent by the hub) within DUP_WINDOW_MIN of taken_at. Without period_start: same room inside the window.
    dupKey: ['area_id', 'thermometer_id', 'period_start'], dupTimeCol: 'taken_at',
    // 16 Nov 2026: ~31,000 rows; an add reads the last rows in full and only the checked columns of the rest (Sink.gs)
    fastAppend: true,
    // 3 Dec 2026 (owner request 3): the computed columns are filled from the room's band as the row is saved (tempJudgeRow_)
    judgeRow: function (row, ctx) { tempJudgeRow_(row, ctx.tenant); },
    stamp: function (row, ctx) {
      row.precision_dp = '1';   // the owner 7 Nov 2026: room temperatures are kept to 1 decimal place
      if (row.min_c !== '' && row.max_c !== '') row[''] = (parseFloat(row.max_c) - parseFloat(row.min_c)).toFixed(1);   // the 7th column (blank or variance_c)
      row.taken_at = ctx.nowIso;
      row.taken_by = ctx.who;
    },
    checkRow: function (row, errors, lookups) {
      if (row.thermometer_id && !errors.thermometer_id && !errors.area_id && lookups && lookups.thermometer &&
          lookups.thermometer[row.thermometer_id] !== row.area_id) {
        errors.thermometer_id = 'That thermometer is in another room.';
      }
      if (!errors.min_c && !errors.max_c && !errors.room_empty) {
        if (row.room_empty !== 'yes') {
          if (row.min_c === '') errors.min_c = 'This is needed.';
          if (row.max_c === '') errors.max_c = 'This is needed.';
        } else if ((row.min_c === '') !== (row.max_c === '')) {
          errors[row.min_c === '' ? 'min_c' : 'max_c'] = 'Fill in both lowest and highest, or neither.';
        }
      }
      if (!errors.min_c && !errors.max_c) {
        var pairMsg_ = tempPairError_(row.min_c, row.max_c);
        if (pairMsg_) errors.min_c = pairMsg_;
      }
      checkReadMethod_(row, errors);
    }
  },

  // ---------------------------------------------------------------- guest_reading
  // A visitor's own temperature readings (8 Nov 2026). A separate file on purpose: a guest reading can never count
  // as, block, or overwrite a staff reading, because it never touches BLD-area_reading. Only a GUEST code can add
  // here and a GUEST code can add nowhere else. the owner creates the file (header row only); own switch, OFF by default.
  // taken_by is the guest's label and public code id. A guest can read the room list and nothing else (Read.gs).
  guest_reading: {
    key: 'guest_reading',
    file: 'BLD-guest_reading.csv',
    idPrefix: 'grd',
    columns: ['id', 'tenant_id', 'area_id', 'min_c', 'max_c', 'spot_c', 'precision_dp', 'period_start',
              'taken_at', 'taken_by', 'read_method', 'camera_value_changed', 'mitigation_note', 'note'],
    proposedColumns: ['id', 'tenant_id', 'area_id', 'min_c', 'max_c', 'spot_c', 'precision_dp', 'period_start',
                      'taken_at', 'taken_by', 'read_method', 'camera_value_changed', 'mitigation_note', 'note'],
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: [ROLE_GUEST], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    ageCap: { retentionSection: 'temperature', field: 'period_start' },   // as area_reading (the owner 11 Nov 2026)
    input: {
      area_id:              { type: 'ref', lookup: 'area', required: true },
      min_c:                { type: 'temp', required: true },
      max_c:                { type: 'temp', required: true },
      spot_c:               { type: 'temp' },
      period_start:         { type: 'datetime' },
      read_method:          { type: 'enum', values: READ_METHODS_, dflt: 'typed' },
      camera_value_changed: { type: 'bool' },
      mitigation_note:      { type: 'text' },
      note:                 { type: 'text' }
    },
    dupKey: ['area_id', 'period_start'], dupTimeCol: 'taken_at',
    stamp: function (row, ctx) { row.precision_dp = '1'; row.taken_at = ctx.nowIso; row.taken_by = ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.min_c && !errors.max_c) {
        var pairMsg_ = tempPairError_(row.min_c, row.max_c);
        if (pairMsg_) errors.min_c = pairMsg_;
      }
      checkReadMethod_(row, errors);
    }
  },

  // ---------------------------------------------------------------- sensor_reading
  // One room's daily low and high from a plug-in sensor (Govee export), added by the OWNER from the year report
  // page (NEW: TEMPS, 11 Nov 2026). A separate file: a sensor day never counts as, or overwrites, a staff reading.
  // samples = how many sensor readings made that day's low and high. the owner creates the file (header row only);
  // own switch TABLE_ON_sensor_reading, OFF by default. The same room, day and source twice is a repeat, not a new day.
  sensor_reading: {
    key: 'sensor_reading',
    file: 'BLD-sensor_reading.csv',
    idPrefix: 'snr',
    columns: ['id', 'tenant_id', 'area_id', 'day', 'min_c', 'max_c', 'samples', 'source', 'device_label', 'taken_at', 'taken_by'],
    proposedColumns: ['id', 'tenant_id', 'area_id', 'day', 'min_c', 'max_c', 'samples', 'source', 'device_label', 'taken_at', 'taken_by'],
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      area_id:      { type: 'ref', lookup: 'area', required: true },
      day:          { type: 'date', required: true },
      min_c:        { type: 'temp', required: true },
      max_c:        { type: 'temp', required: true },
      samples:      { type: 'text', required: true },   // checked below: a whole number (a day of minute readings is 1440)
      source:       { type: 'text', required: true },   // e.g. govee
      device_label: { type: 'text' }
    },
    dupKey: ['area_id', 'day', 'source'], dupTimeCol: null,
    stamp: function (row, ctx) { row.taken_at = ctx.nowIso; row.taken_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.samples && row.samples !== '' && !/^\d{1,6}$/.test(row.samples)) errors.samples = 'Use a whole number.';
      if (!errors.min_c && !errors.max_c) {
        var pairMsg_ = tempPairError_(row.min_c, row.max_c);
        if (pairMsg_) errors.min_c = pairMsg_;
      }
    }
  },

  // ---------------------------------------------------------------- thermometer
  // One thermometer per place (a room or a corridor, never a field), so the round lists the thermometers, not the
  // rooms (NEW: TEMPS, 11 Nov 2026). How many there are is rows, never code. The OWNER adds one; its QR card is made on
  // the print page like a room sign (qr_tag kind thermometer). Readings still save against area_id. A thing carries no
  // dates (11 Nov 2026, "A standard"): when it is needed is BLD-requirement rows (need_type reading.temperature).
  // To fix a row the owner edits it in place (name, area_id). Own switch, OFF by default.
  thermometer: {
    key: 'thermometer',
    file: 'BLD-thermometer.csv',
    idPrefix: 'thm',
    qrKind: 'thermometer',   // 15 Nov 2026: QR on add per the qr.on_add.thermometer rule row (QrTag.gs)
    columns: ['id', 'tenant_id', 'name', 'area_id', 'made_at', 'made_by'],
    proposedColumns: ['id', 'tenant_id', 'name', 'area_id', 'made_at', 'made_by'],
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    ownerEditable: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      name:      { type: 'text', required: true },
      area_id:   { type: 'ref', lookup: 'area', required: true }
    },
    dupKey: ['name'], dupTimeCol: null,
    stamp: function (row, ctx) { row.made_at = ctx.nowIso; row.made_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.name && row.name !== '' && row.name.length > 40) errors.name = 'Use 40 characters or fewer.';
    }
  },

  // ---------------------------------------------------------------- requirement
  // Need rows (11 Nov 2026, "A standard"): when a thing is needed or in use. need_type is a row value
  // (reading.temperature on a thermometer, room.in_use on an area; more later as rows, never columns). A target with no
  // rows of a need_type is always needed; with rows, only on days a row covers (from_date..to_date, both inclusive,
  // blank to_date = no end). To end one, the owner fills in to_date; rows are never deleted. Own switch, OFF by default.
  requirement: {
    key: 'requirement',
    file: 'BLD-requirement.csv',
    idPrefix: 'req',
    columns: ['id', 'tenant_id', 'need_type', 'target_table', 'target_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    proposedColumns: ['id', 'tenant_id', 'need_type', 'target_table', 'target_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on', 'note_for_id'],
    // UNDO OF NOT NEEDED:
    // a later row <thing>.needed whose note_for_id is the <thing>.not_needed row it cancels. Nothing is archived or deleted;
    // of a not_needed row and the needed rows naming it, the latest wins. note_for_id is an optional last column: a live
    // header without it saves every other row as before ("Add new fields" on the owner page adds it).
    moreColumns: ['note_for_id'],
    computedColumns: [],
    lookups: [{ name: 'requirement_need', file: 'BLD-requirement.csv', idCol: 'id', valCol: 'need_type', onlyIfField: 'note_for_id' },
      // an Undo names the not_needed row of the same target (read only when an Undo is sent)
      { name: 'requirement_table', file: 'BLD-requirement.csv', idCol: 'id', valCol: 'target_table', onlyIfField: 'note_for_id' },
      { name: 'requirement_target', file: 'BLD-requirement.csv', idCol: 'id', valCol: 'target_id', onlyIfField: 'note_for_id' }],
    perms: { add: ['OWNER'], correct: [] },
    // anything due can be marked "not needed, so not done" by the owner AND staff. A need_type
    // ending .not_needed (work.not_needed, test.not_needed) means not needed for target_table/target_id over
    // from_date..to_date (credential.not_needed: a licence or certificate no longer needed). Staff may add only those;
    // every other need row stays owner only.
    mayAdd: function (role, f) { return role === 'STAFF' && /^[a-z0-9_\-]{1,40}\.(not_needed|needed)$/i.test(String((f && f.need_type) || '').trim()); },   // and its Undo
    // ...and may end one (record_archive; to_date the day before from_date = withdrawn, the Undo)
    notNeededRow: function (r) { return /\.not_needed$/i.test(String(r.need_type || '')); },
    mayArchiveRow: function (role) { return role === 'STAFF' ? function (r) { return /\.not_needed$/i.test(String(r.need_type || '')); } : null; },
    noCorrect: true,
    ownerEditable: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      need_type:    { type: 'text', required: true },   // e.g. reading.temperature, room.in_use, work.not_needed
      target_table: { type: 'text', required: true },   // e.g. thermometer, area
      target_id:    { type: 'text', required: true },
      from_date:    { type: 'date', required: true },
      to_date:      { type: 'date' },                   // blank = no end
      source:       { type: 'text' },                   // why: a licence condition, a document, the owner's decision
      note_for_id:  { type: 'text' }                    // a <thing>.needed row only: the <thing>.not_needed row it cancels
    },
    dupKey: ['need_type', 'target_table', 'target_id', 'from_date', 'note_for_id'], dupTimeCol: null,   // note_for_id: two Undos of different rows are never repeats
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors, lookups) {
      ['need_type', 'target_table', 'target_id'].forEach(function (k) {
        if (!errors[k] && row[k] !== '' && !/^[a-z0-9_.\-]{1,60}$/i.test(row[k])) errors[k] = 'Letters, numbers, dots, dashes or _ only.';
      });
      if (!errors.from_date && !errors.to_date && row.from_date && row.to_date && row.to_date < row.from_date) errors.to_date = 'The end date cannot be before the start date.';
      var undo = /^([a-z0-9_\-]{1,40})\.needed$/i.exec(String(row.need_type || ''));
      if (undo) {
        var was = lookups && lookups.requirement_need ? lookups.requirement_need[row.note_for_id] : undefined;
        if (!row.note_for_id) errors.note_for_id = 'Say which Not needed to undo.';
        else if (lookups && lookups.requirement_need && String(was || '').toLowerCase() !== undo[1].toLowerCase() + '.not_needed') errors.note_for_id = 'Only a Not needed of the same kind can be undone.';
        else if (lookups && lookups.requirement_table && lookups.requirement_target &&
          (lkVal_(lookups.requirement_table[row.note_for_id]) !== String(row.target_table || '') || lkVal_(lookups.requirement_target[row.note_for_id]) !== String(row.target_id || ''))) errors.note_for_id = 'That Not needed is for another item.';
      } else if (row.note_for_id && !errors.note_for_id) errors.note_for_id = 'Only an Undo can point at another record.';
    }
  },

  // ---------------------------------------------------------------- area_link
  // Room links (12 Nov 2026, option B via NEW: TEMPS): for from_date..to_date (both inclusive, blank to_date =
  // no end) a reading taken in from_area_id also counts for to_area_id, e.g. while one thermometer covers two rooms.
  // A link row, never dates on the room ("A standard"); readings are never copied or changed, the pages count them
  // through BLDAreaLink.expand. To end one, the owner fills in to_date; rows are never deleted. Own switch, OFF by default.
  area_link: {
    key: 'area_link',
    file: 'BLD-area_link.csv',
    idPrefix: 'alk',
    columns: ['id', 'tenant_id', 'from_area_id', 'to_area_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    proposedColumns: ['id', 'tenant_id', 'from_area_id', 'to_area_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    ownerEditable: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      from_area_id: { type: 'ref', lookup: 'area', required: true },   // the room the reading is taken in
      to_area_id:   { type: 'ref', lookup: 'area', required: true },   // the room it also counts for
      from_date:    { type: 'date', required: true },
      to_date:      { type: 'date' },                                  // blank = no end
      source:       { type: 'text' }                                   // why: the owner's decision, an inspector's note
    },
    dupKey: ['from_area_id', 'to_area_id', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.to_area_id && row.from_area_id && row.from_area_id === row.to_area_id) errors.to_area_id = 'Choose a different room.';
      if (!errors.from_date && !errors.to_date && row.from_date && row.to_date && row.to_date < row.from_date) errors.to_date = 'The end date cannot be before the start date.';
    }
  },

  // ---------------------------------------------------------------- check_type
  // The kennel's own list of staff checks (feeding, medicine, cleaning...): entered by the OWNER as rows, never
  // hard-coded, because they differ by kennel. NEW table, own switch, OFF by default. A change is a new row with a
  // later effective_from, so an old entry keeps pointing at the version in force when it was made. target tells the
  // screen what to ask for: a room, a dog, either, optional (may name one, need not), or neither. The label, note and
  // outcome columns set the wording and what is compulsory, so a new kind of check needs no code. active=false retires a check from that date.
  check_type: {
    key: 'check_type',
    file: 'BLD-check_type.csv',
    idPrefix: 'cty',
    columns: ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency',
              'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'],
    proposedColumns: ['type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency',
                      'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      type_key:       { type: 'text', required: true },
      label:          { type: 'text', required: true },
      target:         { type: 'enum', values: ['area', 'dog', 'either', 'optional', 'none', 'litter', 'item'], required: true },   // litter (12 Nov 2026): a litter's jobs, opened from its tag; item (14 Nov 2026, ITEMS): a test on one item (BLD-items)
      asks_item:      { type: 'bool', dflt: 'false' },
      asks_amount:    { type: 'bool', dflt: 'false' },
      item_label:     { type: 'text' },
      amount_unit:    { type: 'text' },
      note_label:     { type: 'text' },
      note_required:  { type: 'bool', dflt: 'false' },
      asks_outcome:   { type: 'bool', dflt: 'true' },
      frequency:      { type: 'text' },
      active:         { type: 'bool', dflt: 'true' },
      effective_from: { type: 'date', required: true },
      source:         { type: 'text' },
      note:           { type: 'text' },
      every_days:     { type: 'count' },                                            // days between jobs; blank = as needed
      group:          { type: 'text' },                                             // the phone button it sits under, e.g. a sub-menu
      includes:       { type: 'text' },                                             // type_keys this job also covers, separated by |
      sop:            { type: 'text' },                                             // the SOP's short name
      evidence:       { type: 'enum', values: ['none', 'optional', 'required'], dflt: 'none' },
      site_scope:     { type: 'enum', values: ['one_line', 'per_dog'] },            // target none or area: what one tap writes
      not_in_areas:   { type: 'text' },                                             // per_dog: room ids a whole-site tap never covers (isolation), by |, or none
      only_in_areas:  { type: 'text' },                                             // a room job for these rooms only (e.g. isolation), by |; blank = every room
      item_kind:      { type: 'text' },                                             // 14 Nov 2026 (ITEMS): target item only: the item_kinds.kind_key it tests; blank = every item
      only_groups:    { type: 'text' },                                              // 15 Nov 2026 (FTB): dog jobs for these groups only (BLD-links member_of → group), by |; blank = every dog
      adults_only:    { type: 'bool' },                                              // 4 Dec 2026 (owner): TRUE leaves young dogs (pups not yet grown) out of this job; blank = every dog
      due_soon_days:  { type: 'count' }                                              // 4 Dec 2026 (owner, Items): days before the next test that count as due soon; blank = items.due_soon_days; 0 = never
    },
    dupKey: ['type_key', 'effective_from'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_at = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.type_key && row.type_key !== '' && !/^(round\.)?[a-z][a-z0-9_]{1,39}$/.test(row.type_key)) {   // 15 Nov 2026 (TEMPS): one reserved prefix round. = the round's own records, never listed as a job
        errors.type_key = 'Use lower-case letters, numbers and underscores, e.g. feeding.';
      }
      if (!errors.every_days && row.every_days === '0') errors.every_days = 'Use 1 or more, or leave blank for as needed.';
      if (!errors.includes && row.includes !== '') {
        var keys = row.includes.split('|').map(function (k) { return k.trim(); }).filter(String), bad = false, self = false;
        keys.forEach(function (k) { if (!/^[a-z][a-z0-9_]{1,39}$/.test(k)) bad = true; if (k === row.type_key) self = true; });
        if (bad) errors.includes = 'List check names separated by |, e.g. nails|ears.';
        else if (self) errors.includes = 'A check cannot include itself.';
        else row.includes = keys.join('|');
      }
      if (!errors.site_scope && row.site_scope !== '' && row.target !== 'none' && row.target !== 'area') errors.site_scope = 'Only for a whole-site or room check.';
      if (!errors.not_in_areas && row.target === 'none' && row.site_scope === 'per_dog' && row.not_in_areas === '') {
        errors.not_in_areas = 'List the isolation rooms this tap must never cover, separated by |, or type none.';
      }
      if (!errors.item_kind && row.item_kind !== '') {
        if (row.target !== 'item') errors.item_kind = 'Only for an item test.';
        else if (!/^[a-z][a-z0-9_]{1,39}$/.test(row.item_kind)) errors.item_kind = 'Use the kind\'s short name, e.g. appliance_class_1.';
      }
      if (!errors.only_in_areas && row.only_in_areas !== '') {
        var rooms = row.only_in_areas.split('|').map(function (a) { return a.trim(); }).filter(String);
        if (row.target !== 'area') errors.only_in_areas = 'Only for a room job.';
        else if (!rooms.length || rooms.some(function (a) { return !ID_RE_.test(a); })) errors.only_in_areas = 'List room ids separated by |, e.g. area-h2-iso.';
        else row.only_in_areas = rooms.join('|');
      }
    },
    checkAgainst: function (clean, records, errors) {
      if (errors.type_key || errors.effective_from) return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type_key === clean.type_key && (r.effective_from || '') >= clean.effective_from) {
          errors.effective_from = 'This check already has a version from ' + r.effective_from + '. A change must start after that date.';
          return;
        }
      }
      // SOP jobs, 12 Nov 2026: a whole-site job whose includes names a room job restarts that job in every room, so it
      // must say which rooms it never covers (isolation), as a per_dog tap must. A room job = its latest row has target area.
      if (clean.target === 'none' && clean.includes && !clean.not_in_areas && !errors.includes && !errors.not_in_areas) {
        var latest = {};
        records.forEach(function (r) { if (!latest[r.type_key] || (r.effective_from || '') > (latest[r.type_key].effective_from || '')) latest[r.type_key] = r; });
        if (clean.includes.split('|').some(function (k) { return latest[k] && latest[k].target === 'area'; })) {
          errors.not_in_areas = 'This covers room jobs. List the isolation rooms it must never cover, separated by |, or type none.';
        }
      }
    }
  },

  // ---------------------------------------------------------------- check_field
  // A check's form (SOP jobs, 12 Nov 2026): one row per question, so a form is rows, never code. Versioned like
  // check_type: a change is a NEW row with a later effective_from; the row in force on a day is the latest one with
  // effective_from on or before it, and active=false drops the question from that date. kind says what is typed;
  // choice lists its answers in choices, separated by |. The answers go to check_value, sent with the check_log row.
  // OWNER only, own switch, OFF by default.
  check_field: {
    key: 'check_field',
    file: 'BLD-check_field.csv',
    idPrefix: 'cfd',
    columns: ['id', 'tenant_id', 'type_key', 'field_key', 'label', 'kind', 'choices', 'required', 'sort', 'active', 'effective_from', 'set_at', 'set_by', 'unit', 'limit_low', 'limit_high', 'source'],
    proposedColumns: ['id', 'tenant_id', 'type_key', 'field_key', 'label', 'kind', 'choices', 'required', 'sort', 'active', 'effective_from', 'set_at', 'set_by', 'unit', 'limit_low', 'limit_high', 'source'],
    computedColumns: [],
    lookups: [{ name: 'check_type_key', file: 'BLD-check_type.csv', idCol: 'type_key' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      type_key:       { type: 'text', required: true },                              // the check (check_type.type_key) this question belongs to
      field_key:      { type: 'text', required: true },                              // the question's short name, e.g. stool
      label:          { type: 'text', required: true },                              // what staff read
      kind:           { type: 'enum', values: ['text', 'number', 'date', 'yesno', 'choice'], required: true },
      choices:        { type: 'text' },                                              // choice only: answers separated by |
      required:       { type: 'bool', dflt: 'false' },
      sort:           { type: 'count' },                                             // order on the screen
      active:         { type: 'bool', dflt: 'true' },
      effective_from: { type: 'date', required: true },
      // 14 Nov 2026 (ITEMS): a number question's unit and limits. Limits are dated by effective_from and carry a source,
      // so an old answer is judged by the row in force on its own date. Blank = no limit. Shown, never used to refuse a save.
      unit:           { type: 'text' },
      limit_low:      { type: 'text' },
      limit_high:     { type: 'text' },
      source:         { type: 'text' }
    },
    dupKey: ['type_key', 'field_key', 'effective_from'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_at = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors, lookups) {
      ['type_key', 'field_key'].forEach(function (k) {
        if (!errors[k] && row[k] !== '' && !/^[a-z][a-z0-9_]{1,39}$/.test(row[k])) errors[k] = 'Use lower-case letters, numbers and underscores, e.g. stool.';
      });
      if (!errors.type_key && row.type_key && lookups && lookups.check_type_key && !lookups.check_type_key[row.type_key]) errors.type_key = 'No check with that name.';
      if (!errors.choices && !errors.kind) {
        var list = String(row.choices || '').split('|').map(function (c) { return c.trim(); }).filter(String);
        if (row.kind === 'choice' && list.length < 2) errors.choices = 'List at least two answers, separated by |.';
        else if (row.kind !== 'choice' && list.length) errors.choices = 'Only a choice question has answers to pick from.';
        else if (list.length > 30) errors.choices = 'Keep it to 30 answers or fewer.';
        else row.choices = list.join('|');
      }
      ['limit_low', 'limit_high'].forEach(function (k) {
        if (errors[k] || row[k] === '') return;
        if (row.kind !== 'number') errors[k] = 'Only a number question has limits.';
        else if (!/^-?\d{1,7}(\.\d{1,3})?$/.test(row[k])) errors[k] = 'Type a number, e.g. 0.1.';
      });
      if (!errors.limit_low && !errors.limit_high && row.limit_low !== '' && row.limit_high !== '' && parseFloat(row.limit_low) > parseFloat(row.limit_high)) errors.limit_high = 'The upper limit cannot be below the lower one.';
      if (!errors.unit && row.unit !== '' && row.kind !== 'number') errors.unit = 'Only a number question has a unit.';
    },
    checkAgainst: function (clean, records, errors) {
      if (errors.type_key || errors.field_key || errors.effective_from) return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type_key === clean.type_key && r.field_key === clean.field_key && (r.effective_from || '') >= clean.effective_from) {
          errors.effective_from = 'This question already has a version from ' + r.effective_from + '. A change must start after that date.';
          return;
        }
      }
    }
  },

  // ---------------------------------------------------------------- check_value
  // The answers to a check's form: one row per answer, pointing at the check_log row and the exact check_field
  // version asked. Never sent on its own: the save writes these with the check_log row (Sink.gs formRows_), all or
  // none. Own switch, OFF by default; while it is off, a check_log save with answers is refused.
  check_value: {
    key: 'check_value',
    file: 'BLD-check_value.csv',
    idPrefix: 'cvl',
    columns: ['id', 'tenant_id', 'check_log_id', 'check_field_id', 'field_key', 'value'],
    proposedColumns: ['id', 'tenant_id', 'check_log_id', 'check_field_id', 'field_key', 'value'],
    computedColumns: [],
    lookups: [],
    perms: { add: [], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {},
    dupKey: [], dupTimeCol: null,
    stamp: function () {}
  },

  // ---------------------------------------------------------------- check_log
  // One staff record against one check_type row. One table for every check, so a new check is a new row in
  // check_type and needs no code. item/amount hold what the check asks for (a medicine and dose, a food and weight,
  // a visitor's name). NEW table, own switch, OFF by default. Wrong entries are corrected by the owner, as for temperatures.
  check_log: {
    key: 'check_log',
    file: 'BLD-check_log.csv',
    idPrefix: 'clg',
    columns: ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at',
              'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id',
              'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'],
    proposedColumns: ['check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at',
                      'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id',
                      'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'],
    computedColumns: [],
    lookups: [
      { name: 'check_type', file: 'BLD-check_type.csv', idCol: 'id' },
      { name: 'check_type_key', file: 'BLD-check_type.csv', idCol: 'id', valCol: 'type_key' },
      { name: 'check_type_only', file: 'BLD-check_type.csv', idCol: 'id', valCol: 'only_in_areas' },
      { name: 'area', file: 'BLD-area.csv', idCol: 'id' },
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' },
      { name: 'litter', file: 'BLD-litter.csv', idCol: 'id' },
      { name: 'check_log_outcome', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'outcome', onlyIfField: 'note_for_id' },   // a note points at a saved record (read only for a note: 22 Nov 2026)
      // an Undo (needed) names the not_needed row of the same job, room, dog, litter and item (same read)
      { name: 'check_log_job', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'check_type_id', onlyIfField: 'note_for_id' },
      { name: 'check_log_area', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'area_id', onlyIfField: 'note_for_id' },
      { name: 'check_log_dog', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'subject_id', onlyIfField: 'note_for_id' },
      { name: 'check_log_litter', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'litter_id', onlyIfField: 'note_for_id' },
      { name: 'check_log_thing', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'item_id', onlyIfField: 'note_for_id' },
      { name: 'check_type_target', file: 'BLD-check_type.csv', idCol: 'id', valCol: 'target' },
      { name: 'check_type_item_kind', file: 'BLD-check_type.csv', idCol: 'id', valCol: 'item_kind' },
      { name: 'items', file: 'BLD-items.csv', idCol: 'id', valCol: 'kind_key' }                 // 14 Nov 2026 (ITEMS): an item test names the item
    ],
    perms: { add: ['OWNER', 'STAFF'], correct: ['OWNER'] },
    ownerCorrectDirect: true,      // 29 Nov 2026 (owner): an OWNER correction (action correct, or corrects_id on add / add_session) is written at once
    correctReasonOptional: true,   // the hub's Present Correct asks no reason; the new row points at the old one, both are kept
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      check_type_id: { type: 'ref', lookup: 'check_type', required: true, builtIn: ['data_check', 'bb_check'] },   // built in, no check_type row (dog card: data checks, Breed Better checks per dog)
      area_id:       { type: 'ref', lookup: 'area' },
      subject_id:    { type: 'ref', lookup: 'subject' },
      item:          { type: 'text' },
      amount:        { type: 'text' },
      outcome:       { type: 'enum', values: ['ok', 'concern', 'not_done', 'recorded', 'note', 'part_done', 'not_needed', 'needed'], required: true },   // needed = Undo of a not_needed row: a new row whose note_for_id is that row; not_needed = not needed, so not done: owner and staff, note optional; never missing, late or non-compliant, never done; recorded = a report, such as an incident, with no pass or fail; note = a note added to a record already saved, never counted as done; part_done = started, not finished (note required), not counted as done
      happened_at:   { type: 'datetime' },
      note:          { type: 'text' },
      photo:         { type: 'text' },                                              // where the photo is kept; a saved photo is evidence, a scan is not
      how_recorded:  { type: 'enum', values: ['scanned', 'tapped', 'typed', 'site_tap', 'paper', 'bulk', 'import'] },      // scanned = opened from a tag: it says which screen, not that anyone was there; paper / bulk / import = entered later from paper or a file (14 Nov 2026)
      litter_id:     { type: 'ref', lookup: 'litter' },                             // 12 Nov 2026: a litter job (check_type target litter)
      note_for_id:   { type: 'text' },                                              // 13 Nov 2026: the check_log row a note is added to (checked in checkRow)
      item_id:       { type: 'ref', lookup: 'items' },                              // 14 Nov 2026 (ITEMS): the item an item test is on (check_type target item)
      time_given:    { type: 'enum', values: ['false'], match: /^part:[a-z0-9_]{1,40}$/ },   // 14 Nov 2026 (SOPJOBS S7); 29 Nov 2026: or part:<code>, the part of the day staff Earlier picked. 'false' = the time is the owner's default (job.paper_default_time), not one written down; blank = given. Owner/admin-only (no staff visibility row)
      covered_ids:  { type: 'idlist', lookup: 'subject' },                       // one session row: the dogs this tap covered (up to 500). Blank on a per-dog row.
      exceptions:   { type: 'text', max: 8000 }                                 // dogId:not_here|dogId:concern:words|dogId:note:words. Those dogs are not covered.
    },
    dupKey: ['check_type_id', 'area_id', 'subject_id', 'litter_id', 'item_id', 'item', 'outcome', 'covered_ids', 'exceptions', 'note_for_id', 'time_given'], dupTimeCol: 'taken_at',   // note_for_id: two Undos of different rows are never repeats; time_given part:<code>: each part of a job done N times a day is its own row
    dupFold: { time_given: function (v) { return /^part:/i.test(v) ? v.toLowerCase() : ''; } },   // 'false' or blank: the same as no part
    dupNewestBy: ['check_type_id', 'area_id', 'subject_id', 'litter_id', 'item_id'],   // 15 Nov 2026: a repeat only of the newest record for the same job, room, dog (round toggle present, not here, present)
    // 25 Nov 2026: the live job log passed 4,900 rows and every Present tap read all of them while holding the lock.
    // Rows are only ever appended, and a repeat is only a repeat inside 30 minutes, so a save reads the last rows
    // (fastAppend) instead of every column of every row. A row inside that window higher up the sheet still forces
    // the checked columns to be read. Nothing here rewrites an existing row.
    fastAppend: true,
    dupDateCols: ['happened_at'],   // S2: a different day written on paper is a different record   // outcome: a concern, not done or part done after a done is a new record, not a repeat (the owner 13 Nov 2026)
    dupOther: function (r, clean) {
      var text = function (v) { return String(v || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
      if (clean.outcome !== 'recorded' || !text(clean.note) || clean.amount || clean.item || clean.item_id || clean.covered_ids || clean.exceptions) return false;
      return r.note === undefined || text(r.note) !== text(clean.note);
    },
    dupSkip: function (r) { return r.outcome === 'note'; },   // a note is in addition to done: never a duplicate, never blocks one
    stamp: function (row, ctx) { row.taken_at = ctx.nowIso; row.taken_by = ctx.who; },
    checkRow: function (row, errors, lookups) {
      // a concern, not done or part done saves with or without a note (the owner 17 Dec 2026: "all reasons are optional")
      // a note added to a record already saved (13 Nov 2026: "in addition to done rather than instead")
      // Undo of "not needed": a new row, outcome needed, whose note_for_id is the not_needed row. Owner and staff.
      if (row.outcome === 'needed') {
        var was = lookups && lookups.check_log_outcome ? lookups.check_log_outcome[row.note_for_id] : undefined;
        if (!row.note_for_id) errors.note_for_id = 'Say which Not needed to undo.';
        else if (lookups && lookups.check_log_outcome && was !== 'not_needed') errors.note_for_id = 'Only a Not needed can be undone.';
        else if (lookups && lookups.check_log_job && ['job', 'area', 'dog', 'litter', 'thing'].some(function (n, i) {
          var col = ['check_type_id', 'area_id', 'subject_id', 'litter_id', 'item_id'][i], set = lookups['check_log_' + n];
          return set && lkVal_(set[row.note_for_id]) !== String(row[col] || '');
        })) errors.note_for_id = 'That Not needed is for another job.';
      } else if (row.outcome === 'note') {
        if (row.note === '' && !errors.note) errors.note = 'Type the note.';
        var target = lookups && lookups.check_log_outcome ? lookups.check_log_outcome[row.note_for_id] : undefined;
        if (!row.note_for_id) errors.note_for_id = 'Say which record the note is for.';
        else if (lookups && lookups.check_log_outcome && (target === undefined || target === 'note')) errors.note_for_id = 'That record was not found.';
      } else if (row.note_for_id && !errors.note_for_id) {
        errors.note_for_id = 'Only a note can point at another record.';
      }
      // an item test (check_type target item, 14 Nov 2026): names one item, of the kind the test is for
      var tgt = lookups && lookups.check_type_target ? lookups.check_type_target[row.check_type_id] : undefined;
      if (tgt === 'item' && row.outcome !== 'note' && row.outcome !== 'needed') {
        if (!row.item_id && !errors.item_id) errors.item_id = 'Say which item.';
        var wantKind = lookups.check_type_item_kind ? lookups.check_type_item_kind[row.check_type_id] : true;
        var isKind = row.item_id && lookups.items ? lookups.items[row.item_id] : undefined;
        if (!errors.item_id && typeof wantKind === 'string' && typeof isKind === 'string' && wantKind !== isKind) errors.item_id = 'This test is not for that kind of item.';
      } else if (row.item_id && !errors.item_id && typeof tgt === 'string' && tgt !== 'item') {   // an item test's Undo (needed) may keep its item
        errors.item_id = 'Only an item test names an item.';
      }
      // a room job for some rooms only (check_type.only_in_areas): never saved for another room
      var only = lookups && lookups.check_type_only ? lookups.check_type_only[row.check_type_id] : true;
      if (!errors.area_id && row.area_id && typeof only === 'string' && only.split('|').indexOf(row.area_id) < 0) {
        errors.area_id = 'This job is not for this room.';
      }
      if (!errors.exceptions && row.exceptions) row.exceptions = checkExceptions_(row.exceptions, errors, lookups);
      if (!errors.covered_ids && !errors.exceptions && row.covered_ids && row.exceptions) {
        var skip = {};
        row.exceptions.split('|').forEach(function (p) { skip[p.split(':')[0]] = 1; });
        row.covered_ids = row.covered_ids.split('|').filter(function (id) { return !skip[id]; }).join('|');
        if (!row.covered_ids && !row.exceptions) errors.covered_ids = 'Name the dogs this round covered, or the exceptions.';
      }
    }
  },

  // ---------------------------------------------------------------- dispense
  // Medicines given (the dog card's Medicines form). 1 Dec 2026 (owner: "saving is more important"): until now the hub
  // rewrote the whole file through Drive, with no lock, no outbox and no retry. Now one row is appended here under the
  // lock like every other save. Columns are the live sheet's. Own switch TABLE_ON_dispense, OFF by default: until the
  // owner turns it on the hub keeps its old direct write. Twice a day is a real dose pattern, so no content repeat
  // check (dupKey 'id' never matches); a resend of the same request is answered from the request cache.
  dispense: {
    key: 'dispense',
    file: 'BLD-dispense.csv',
    idPrefix: 'dsp',
    columns: ['id', 'tenant_id', 'subject_id', 'given_on', 'product', 'presentation', 'dose_volume', 'weight_band', 'weight_kg_used',
              'dosage_basis', 'route', 'batch', 'batch_use_by', 'given_by', 'prescriber', 'reason', 'withdrawal_period',
              'registration_number', 'source', 'ruling_needed', 'note', 'end_reason'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:          { type: 'ref', lookup: 'subject', required: true },
      given_on:            { type: 'date', required: true },
      product:             { type: 'text', required: true },
      presentation:        { type: 'text' },
      dose_volume:         { type: 'text', required: true },
      weight_band:         { type: 'text' },
      weight_kg_used:      { type: 'text' },
      dosage_basis:        { type: 'text' },
      route:               { type: 'text' },
      batch:               { type: 'text' },
      batch_use_by:        { type: 'date' },
      prescriber:          { type: 'text' },
      reason:              { type: 'text' },
      withdrawal_period:   { type: 'text' },
      registration_number: { type: 'text' },
      source:              { type: 'text' },
      note:                { type: 'text' },
      // 1 Dec 2026 (owner, medicines build): Amend and Remove are NEW rows; nothing is edited or deleted. corrects_id is the
      // dose it replaces; a Remove also carries end_reason, an Amend carries change_reason (why). Both need the optional
      // columns below on the live sheet; without them an Amend or Remove is refused with the column named.
      corrects_id:         { type: 'text' },
      end_reason:          { type: 'text' },
      change_reason:       { type: 'text' },
      // 1 Dec 2026 (medicine courses): a dose given under a course names the course (its first row id) and the planned slot
      // 'YYYY-MM-DDTHH:MM' (UK time). outcome: given, late or not_given; not_given needs outcome_reason.
      course_id:           { type: 'text' },
      planned_at:          { type: 'text' },
      outcome:             { type: 'enum', values: ['given', 'late', 'not_given'] },
      outcome_reason:      { type: 'text' },
      prescription_id:     { type: 'text' },   // 1 Dec 2026 (PR 3): the vet prescription this dose was given under
      // kept only for an owner's import (source "import: ..."); every other save is stamped with who saves (see stamp)
      given_by:            { type: 'text' },
      // 9 Dec 2026 (1.5.54): how the dose came to be recorded. 'reported' = told about it, not seen; 'import' is owner only
      how_recorded:        { type: 'enum', values: ['tapped', 'typed', 'reported', 'import'] }
    },
    ownerOnlyValues: { how_recorded: ['import'] },
    dupKey: ['id'], dupTimeCol: null,
    // Optional columns after the 22 above, in this order: request_id, then corrects_id and change_reason (moreColumns).
    // The live header may stop after any of them; a field whose column is missing is refused, never dropped.
    // saved_by (last) is never input: stamp sets it, so a header without it simply leaves it out.
    // how_recorded (1.5.54) comes after saved_by, so a live header that already ends in saved_by stays valid.
    moreColumns: ['corrects_id', 'change_reason', 'course_id', 'planned_at', 'outcome', 'outcome_reason', 'prescription_id', 'saved_by', 'how_recorded'],
    checkAgainst: function (row, records, errors) {
      if (row.course_id && !ID_RE_.test(row.course_id)) errors.course_id = 'That is not a valid id.';
      if (row.prescription_id && !ID_RE_.test(row.prescription_id)) errors.prescription_id = 'That is not a valid id.';
      if (row.planned_at && !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(row.planned_at)) errors.planned_at = 'Use the planned time as YYYY-MM-DDTHH:MM.';
      if ((row.planned_at || row.outcome) && !row.course_id) errors.course_id = 'Say which course this dose belongs to.';
      if (row.course_id && row.planned_at && !row.corrects_id && !errors.planned_at) {
        var gone = {};
        records.forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
        if (records.some(function (r) { return r.course_id === row.course_id && r.planned_at === row.planned_at && !gone[r.id]; })) errors.planned_at = 'That planned dose is already recorded. Amend it instead.';
      }
      if (row.end_reason && !row.corrects_id) errors.end_reason = 'Say which dose this removes.';
      if (!row.corrects_id) { if (row.change_reason) errors.change_reason = 'Say which dose this amends.'; return; }
      if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That dose was not found.';
      else if (orig.subject_id !== row.subject_id) errors.corrects_id = 'That dose is for another dog.';
      else if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) errors.corrects_id = 'That dose has already been amended or removed. Change the newer one.';
    },
    // Optional 23rd column 'request_id' (after end_reason): once the owner adds that header, every row keeps the request
    // id it was saved with and a resend of any age is answered as saved, not written twice (Sink.gs, requestIdCol).
    requestIdCol: 'request_id',
    // 1 Dec 2026 (Overseer ruling): given_by sent with the dose is kept only when the owner imports (source "import: ...");
    // any other save, and every staff save, has given_by = who saves. saved_by always records who saved.
    stamp: function (row, ctx) {
      var keep = ctx.role === 'OWNER' && /^import:/.test(String(row.source || '')) && String(row.given_by || '').trim() !== '';
      if (!keep) row.given_by = ctx.who;
      row.saved_by = ctx.who;
    },
    checkRow: function (row, errors) {
      if (!errors.given_on && row.given_on && row.given_on > todayLondon_(new Date())) errors.given_on = 'That date is in the future.';
      // 1 Dec 2026 (owner decision c): a batch past its use-by on the day given is refused, not only warned. A Remove
      // (end_reason) of an old dose is allowed: it takes a dose off the record, it does not give one.
      if (!errors.batch_use_by && !row.end_reason && row.batch_use_by && row.given_on && row.given_on > row.batch_use_by) errors.batch_use_by = 'That batch was past its use-by on that day. Use another batch.';
    }
  },


  // ---------------------------------------------------------------- med_course
  // 1 Dec 2026 (owner: "start today, give med A twice daily for 7 days"). A course is a PLAN, not doses: what, how much,
  // the set times of day (pipe list, UK time), the start date and a number of days or an end date. Each planned dose is
  // recorded later as a dispense row with course_id and planned_at. A change is a NEW row with corrects_id and
  // change_reason; a stop early is a NEW row with corrects_id, end_reason and end_on. Nothing is edited or deleted.
  // NEW file BLD-med_course; own switch TABLE_ON_med_course, OFF by default.
  med_course: {
    key: 'med_course',
    file: 'BLD-med_course.csv',
    idPrefix: 'mcr',
    columns: ['id', 'tenant_id', 'subject_id', 'product', 'dose_volume', 'route', 'times', 'start_on', 'days', 'end_on',
              'prescription_id', 'note', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'product', 'dose_volume', 'route', 'times', 'start_on', 'days', 'end_on',
              'prescription_id', 'note', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at',
              'repeat', 'repeat_n', 'repeat_weekday', 'doses', 'how_recorded'],
    // 9 Dec 2026 (1.5.54, repeating courses): optional columns after set_at. The live header may stop after any of them; a
    // field whose column is missing is refused with the column named, never dropped. A daily course needs none of them.
    moreColumns: ['repeat', 'repeat_n', 'repeat_weekday', 'doses', 'how_recorded'],
    computedColumns: ['set_by', 'set_at'],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:      { type: 'ref', lookup: 'subject', required: true },
      product:         { type: 'text', required: true },
      dose_volume:     { type: 'text', required: true },
      route:           { type: 'text' },
      times:           { type: 'text', required: true },
      start_on:        { type: 'date', required: true },
      days:            { type: 'count' },
      end_on:          { type: 'date' },
      prescription_id: { type: 'text' },
      note:            { type: 'text' },
      corrects_id:     { type: 'text' },
      change_reason:   { type: 'text' },
      end_reason:      { type: 'text' },
      // 1.5.54: blank repeat = every day, as before. every_n_days: repeat_n = the gap in days (2 to 90), from start_on.
      // monthly_nth_weekday: repeat_n = which week of the month (1 to 4, 5 = the last) and repeat_weekday, from the first
      // match on or after start_on. doses = how many in all; it ends the course. how_recorded 'import' is owner only.
      repeat:          { type: 'enum', values: ['daily', 'every_n_days', 'monthly_nth_weekday'] },
      repeat_n:        { type: 'count' },
      repeat_weekday:  { type: 'enum', values: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
      doses:           { type: 'count' },
      how_recorded:    { type: 'enum', values: ['app', 'import'] }
    },
    ownerOnlyValues: { how_recorded: ['import'] },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.who; row.set_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      var ts = String(row.times || '').split('|');
      if (!errors.times && (!ts.length || ts.length > 6 || ts.some(function (t) { return !/^([01]\d|2[0-3]):[0-5]\d$/.test(t); }))) errors.times = 'Give 1 to 6 times of day as HH:MM, e.g. 08:00|18:00.';
      var rp = row.repeat || 'daily';
      if (!errors.repeat_n && rp === 'every_n_days' && !(+row.repeat_n >= 2 && +row.repeat_n <= 90)) errors.repeat_n = 'Say every how many days, from 2 to 90.';
      if (!errors.repeat_n && rp === 'monthly_nth_weekday' && !(+row.repeat_n >= 1 && +row.repeat_n <= 5)) errors.repeat_n = 'Say which week of the month: 1 to 4, or 5 for the last.';
      if (!errors.repeat_weekday && rp === 'monthly_nth_weekday' && !row.repeat_weekday) errors.repeat_weekday = 'Say which day of the week.';
      if (rp === 'daily' && row.repeat_n && !errors.repeat_n) errors.repeat_n = 'Every day needs no number. Choose how it repeats first.';
      if (rp !== 'monthly_nth_weekday' && row.repeat_weekday && !errors.repeat_weekday) errors.repeat_weekday = 'A day of the week is only for monthly repeats.';
      if (!errors.doses && row.doses && (+row.doses < 1 || +row.doses > 400)) errors.doses = 'A course is 1 to 400 doses.';
      if (!errors.days && !errors.end_on && !errors.doses && !row.days && !row.end_on && !row.doses) errors.days = 'Give a number of days, an end date or a number of doses.';
      if (!errors.days && row.days && (+row.days < 1 || +row.days > 365)) errors.days = 'A course is 1 to 365 days.';
      if (!errors.end_on && row.end_on && row.start_on && row.end_on < row.start_on) errors.end_on = 'The end date is before the start.';
      if (row.prescription_id && !ID_RE_.test(row.prescription_id)) errors.prescription_id = 'That is not a valid id.';
    },
    checkAgainst: function (row, records, errors) {
      if (row.end_reason && !row.corrects_id) errors.end_reason = 'Say which course this stops.';
      if (!row.corrects_id) { if (row.change_reason) errors.change_reason = 'Say which course this changes.'; return; }
      if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That course was not found.';
      else if (orig.subject_id !== row.subject_id) errors.corrects_id = 'That course is for another dog.';
      else if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) errors.corrects_id = 'That course has already been changed. Change the newer one.';
    }
  },


  // ---------------------------------------------------------------- prescription
  // 1 Dec 2026 (owner: "upload prescription"; OVERSEER 13 option A). A vet prescription for one dog: vet, date, medicine,
  // dose, course length, repeats and the date it is valid until. The photo or PDF is a BLD-links row (from_table
  // prescription, role evidence) through the photo outbox, like any proof. Courses and doses point at it with
  // prescription_id. A change is a NEW row (corrects_id, change_reason); taking it off file is a NEW row with end_reason.
  // Supersedes the Q5 proposal 'prescriptions'. NEW file BLD-prescription; switch TABLE_ON_prescription, OFF by default.
  prescription: {
    key: 'prescription',
    file: 'BLD-prescription.csv',
    idPrefix: 'rx',
    columns: ['id', 'tenant_id', 'subject_id', 'vet', 'issued_on', 'product', 'dose', 'course_days', 'repeats', 'valid_until',
              'note', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'vet', 'issued_on', 'product', 'dose', 'course_days', 'repeats', 'valid_until',
              'note', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    computedColumns: ['set_by', 'set_at'],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:    { type: 'ref', lookup: 'subject', required: true },
      vet:           { type: 'text', required: true },
      issued_on:     { type: 'date', required: true },
      product:       { type: 'text', required: true },
      dose:          { type: 'text' },
      course_days:   { type: 'count' },
      repeats:       { type: 'count' },
      valid_until:   { type: 'date' },
      note:          { type: 'text' },
      corrects_id:   { type: 'text' },
      change_reason: { type: 'text' },
      end_reason:    { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.who; row.set_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (!errors.issued_on && row.issued_on && row.issued_on > todayLondon_(new Date())) errors.issued_on = 'That date is in the future.';
      if (!errors.valid_until && row.valid_until && row.issued_on && row.valid_until < row.issued_on) errors.valid_until = 'It cannot end before it was written.';
    },
    checkAgainst: function (row, records, errors) {
      if (row.end_reason && !row.corrects_id) errors.end_reason = 'Say which prescription this takes off file.';
      if (!row.corrects_id) { if (row.change_reason) errors.change_reason = 'Say which prescription this changes.'; return; }
      if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That prescription was not found.';
      else if (orig.subject_id !== row.subject_id) errors.corrects_id = 'That prescription is for another dog.';
      else if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) errors.corrects_id = 'That prescription has already been changed. Change the newer one.';
    }
  },


  // ---------------------------------------------------------------- med_batch
  // 2 Dec 2026 (medicines build PR 4, stock and batches). One row per batch received: medicine (as named on doses),
  // batch, use-by, quantity and unit, received on, supplier. What is left is worked out on the page from the doses that
  // name the batch, never stored. Used up / thrown away / returned is a NEW row with corrects_id and end_reason.
  // The Q5 proposals 'lots' and 'stock_movements' need the products and parties lists, which nothing keeps yet; this
  // table keys on the medicine name the doses already use. NEW file BLD-med_batch; switch TABLE_ON_med_batch, OFF by default.
  med_batch: {
    key: 'med_batch',
    file: 'BLD-med_batch.csv',
    idPrefix: 'mbt',
    columns: ['id', 'tenant_id', 'product', 'batch', 'use_by', 'quantity', 'unit', 'received_on', 'supplier', 'note',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    proposedColumns: ['id', 'tenant_id', 'product', 'batch', 'use_by', 'quantity', 'unit', 'received_on', 'supplier', 'note',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    computedColumns: ['set_by', 'set_at'],
    lookups: [],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      product:       { type: 'text', required: true },
      batch:         { type: 'text', required: true },
      use_by:        { type: 'date', required: true },
      quantity:      { type: 'number', required: true },
      unit:          { type: 'text' },
      received_on:   { type: 'date' },
      supplier:      { type: 'text' },
      note:          { type: 'text' },
      corrects_id:   { type: 'text' },
      change_reason: { type: 'text' },
      end_reason:    { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.who; row.set_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (!errors.quantity && row.quantity !== '' && Number(row.quantity) <= 0) errors.quantity = 'Give how many came in (more than 0).';
      if (!errors.received_on && row.received_on && row.received_on > todayLondon_(new Date())) errors.received_on = 'That date is in the future.';
    },
    checkAgainst: function (row, records, errors) {
      if (row.end_reason && !row.corrects_id) errors.end_reason = 'Say which batch this closes.';
      if (!row.corrects_id) {
        if (row.change_reason) errors.change_reason = 'Say which batch this changes.';
        var gone = {};
        records.forEach(function (r) { if (r.corrects_id) gone[r.corrects_id] = 1; });
        var key = String(row.product).toLowerCase() + '|' + String(row.batch).toLowerCase();
        if (records.some(function (r) { return !gone[r.id] && !r.end_reason && (String(r.product).toLowerCase() + '|' + String(r.batch).toLowerCase()) === key; })) errors.batch = 'That batch of this medicine is already on the stock list.';
        return;
      }
      if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That batch was not found.';
      else if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) errors.corrects_id = 'That batch has already been changed. Change the newer one.';
    }
  },

  // ---------------------------------------------------------------- diet
  // 3 Dec 2026 (feeding PR 1, owner approved): what one dog eats. Food (free text; the page offers the foods already
  // used), grams per meal, meals a day, a note (e.g. an allergy) and the date it starts. A change is a NEW row with a
  // later effective_from: the row in force on a day is the newest effective_from on or before it, so the history stays.
  // Removed is a NEW row with end_reason (hidden from the card, kept). A wrong row is hidden by a NEW row whose
  // corrects_id names it, with change_reason. Nothing is edited or deleted. NEW file BLD-diet; switch TABLE_ON_diet, OFF.
  diet: {
    key: 'diet',
    file: 'BLD-diet.csv',
    idPrefix: 'dit',
    columns: ['id', 'tenant_id', 'subject_id', 'food', 'grams', 'meals', 'note', 'effective_from',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'food', 'grams', 'meals', 'note', 'effective_from',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_at'],
    computedColumns: ['set_by', 'set_at'],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:     { type: 'ref', lookup: 'subject', required: true },
      food:           { type: 'text' },
      grams:          { type: 'number' },
      meals:          { type: 'count' },
      note:           { type: 'text' },
      effective_from: { type: 'date', required: true },
      corrects_id:    { type: 'text' },
      change_reason:  { type: 'text' },
      end_reason:     { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.who; row.set_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (row.end_reason) return;   // a removal carries no food
      if (!errors.food && !String(row.food || '').trim()) errors.food = 'Say which food.';
      if (!errors.grams && !(Number(row.grams) > 0 && Number(row.grams) <= 5000)) errors.grams = 'Give grams per meal (more than 0).';
      if (!errors.meals && !(+row.meals >= 1 && +row.meals <= 12)) errors.meals = 'Meals a day is 1 to 12.';
    },
    checkAgainst: function (row, records, errors) {
      if (!row.corrects_id) {
        if (row.change_reason) errors.change_reason = 'Say which diet row this hides.';
        if (row.end_reason && !records.some(function (r) { return r.subject_id === row.subject_id && !r.end_reason; })) errors.end_reason = 'This dog has no diet to remove.';
        return;
      }
      if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That diet row was not found.';
      else if (orig.subject_id !== row.subject_id) errors.corrects_id = 'That diet row is for another dog.';
      else if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) errors.corrects_id = 'That row has already been amended. Amend the newer one.';
    }
  },

  // ---------------------------------------------------------------- feeding (design tables, 4 Dec 2026)
  // Beside the BLD-diet table of 3 Dec (kept: the dog card's Food line saves to it, OV13 4 Dec 2026 option A). The BLOODLINE design's feeding tables, named plural (master
  // 20) and dated by the master's rules: feed_products (the foods), feeding_plans (one animal's or one birth group's plan
  // from a date: feeds a day) and feeding_plan_lines (what goes in: food, amount, unit, meal). A change is a NEW plan from
  // a later from_date (the plan in force on a day is the newest on or before it); a wrong row is fixed by a new row with
  // corrects_id + change_reason; an end is to_date + end_reason (R5). Words such as dry or wet, morning or evening, g or
  // scoop are the owner's own text, never a fixed list here. tenant_id is stamped by the script, set_on is UTC.
  // Three switches, TABLE_ON_feed_products / _feeding_plans / _feeding_plan_lines, all OFF. Nothing is created live.
  feed_products: {
    key: 'feed_products',
    file: 'BLD-feed_products.csv',
    idPrefix: 'fdp',
    columns: ['id', 'tenant_id', 'name', 'brand', 'form', 'life_stage', 'kcal_per_100g', 'protein_pct', 'fat_pct', 'product_id', 'supplier_id',
              'from_date', 'to_date', 'source', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on'],
    lookups: [],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      name:          { type: 'text', max: 120 },
      brand:         { type: 'text', max: 120 },
      form:          { type: 'text', max: 60 },
      life_stage:    { type: 'text', max: 60 },
      kcal_per_100g: { type: 'number' },
      protein_pct:   { type: 'number' },
      fat_pct:       { type: 'number' },
      product_id:    { type: 'text', max: 80 },
      supplier_id:   { type: 'text', max: 80 },
      from_date:     { type: 'date', required: true },
      to_date:       { type: 'date' },
      source:        { type: 'text' },
      corrects_id:   { type: 'text' },
      change_reason: { type: 'text' },
      end_reason:    { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
      ['product_id', 'supplier_id'].forEach(function (k) { if (!errors[k] && row[k] && !ID_RE_.test(row[k])) errors[k] = 'That is not a valid id.'; });
      if (row.end_reason) return;
      if (!errors.name && !row.name) errors.name = 'Give the food a name.';
      ['kcal_per_100g', 'protein_pct', 'fat_pct'].forEach(function (k) { if (!errors[k] && row[k] !== '' && Number(row[k]) < 0) errors[k] = 'Use 0 or more.'; });
      ['protein_pct', 'fat_pct'].forEach(function (k) { if (!errors[k] && row[k] !== '' && Number(row[k]) > 100) errors[k] = 'A percent is 100 or less.'; });
    },
    checkAgainst: function (row, records, errors) { setupAgainst_(row, records, errors, 'food', null); }
  },

  feeding_plans: {
    key: 'feeding_plans',
    file: 'BLD-feeding_plans.csv',
    idPrefix: 'fpl',
    columns: ['id', 'tenant_id', 'subject_id', 'birth_group_id', 'feeds_per_day', 'is_vet_directed', 'notes', 'from_date', 'to_date', 'source',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on'],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id', onlyIfField: 'subject_id' },
              { name: 'birth_group', file: 'BLD-litter.csv', idCol: 'id', onlyIfField: 'birth_group_id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:      { type: 'ref', lookup: 'subject' },
      birth_group_id:  { type: 'ref', lookup: 'birth_group' },
      feeds_per_day:   { type: 'count' },
      is_vet_directed: { type: 'bool' },
      notes:           { type: 'text' },
      from_date:       { type: 'date', required: true },
      to_date:         { type: 'date' },
      source:          { type: 'text' },
      corrects_id:     { type: 'text' },
      change_reason:   { type: 'text' },
      end_reason:      { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
      if (!errors.subject_id && !errors.birth_group_id && !row.subject_id === !row.birth_group_id) errors.subject_id = 'Say which animal, or which birth group (one of the two).';
      if (row.end_reason) return;
      if (!errors.feeds_per_day && !(+row.feeds_per_day >= 1 && +row.feeds_per_day <= 12)) errors.feeds_per_day = 'Feeds a day is 1 to 12.';
    },
    checkAgainst: function (row, records, errors) {
      setupAgainst_(row, records, errors, 'plan', row.subject_id ? 'subject_id' : 'birth_group_id');
    }
  },

  feeding_plan_lines: {
    key: 'feeding_plan_lines',
    file: 'BLD-feeding_plan_lines.csv',
    idPrefix: 'fpi',
    columns: ['id', 'tenant_id', 'feeding_plan_id', 'meal_slot', 'feed_product_id', 'amount', 'unit', 'amount_max', 'sort_order', 'instruction',
              'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on'],
    lookups: [{ name: 'feeding_plan', file: 'BLD-feeding_plans.csv', idCol: 'id' },
              { name: 'feed_product', file: 'BLD-feed_products.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      feeding_plan_id: { type: 'ref', lookup: 'feeding_plan', required: true },
      meal_slot:       { type: 'text', max: 40 },
      feed_product_id: { type: 'ref', lookup: 'feed_product' },
      amount:          { type: 'number' },
      unit:            { type: 'text', max: 20 },
      amount_max:      { type: 'number' },
      sort_order:      { type: 'count' },
      instruction:     { type: 'text' },
      corrects_id:     { type: 'text' },
      change_reason:   { type: 'text' },
      end_reason:      { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (row.end_reason) return;
      if (!errors.feed_product_id && !row.feed_product_id) errors.feed_product_id = 'Say which food.';
      if (!errors.amount && !(Number(row.amount) > 0)) errors.amount = 'Give the amount (more than 0).';
      if (!errors.unit && !row.unit) errors.unit = 'Give the unit.';
      if (!errors.amount_max && row.amount_max !== '' && Number(row.amount_max) < Number(row.amount)) errors.amount_max = 'The most cannot be below the amount.';
    },
    checkAgainst: function (row, records, errors) {
      if (row.end_reason && !row.corrects_id && !errors.corrects_id) errors.corrects_id = 'Say which line this ends.';
      if (!row.corrects_id) { if (row.change_reason) errors.change_reason = 'Say which line this hides.'; return; }
      var hidden = {}; records.forEach(function (r) { if (r.corrects_id) hidden[r.corrects_id] = true; });
      var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
      if (!orig) errors.corrects_id = 'That line was not found.';
      else if (hidden[row.corrects_id]) errors.corrects_id = 'That line has already been amended. Amend the newer one.';
      else if (orig.feeding_plan_id !== row.feeding_plan_id) errors.corrects_id = 'That line is on another plan.';
    }
  },

  // ---------------------------------------------------------------- Breed Better set-up (S1, 4 Dec 2026)
  // The owner: "If these criteria would be rows in the app then this needs to be in the set up not helper code." Her
  // scheme, sections (bands), checks (criteria) and answers (points) are saved from Breed Better > More > My system.
  // Owner only. Append-only: a change is a NEW row (a check or answer from a later from_date, same key / criterion);
  // a wrong row is hidden by a new row naming it in corrects_id with a change_reason; a removal is a new row with
  // to_date and an end_reason (R5). Nothing is edited or deleted, so an old score can always be worked out again.
  // BLD-SCHEMA conformance (4 Dec 2026): each live table keeps its live columns in their live order (R6) with the new
  // ones after them, as the S4.15 plan in section 18: dates from_date / to_date (scheme keeps its live effective_from),
  // source (criterion: the live authority column is its source), set_by, set_on; corrects_id (R8); change_reason and
  // end_reason (R5). tenant_id is stamped by the script from its own tenant, never from the page; on the four live
  // sheets it comes last (they have none and live columns are never moved; an R7 exception). set_on is a UTC date-time
  // ending in Z (master section 14, 13 Nov 21:4x). Nothing is pre-filled: a blank choice stays blank ("Not set up" on the
  // page). Four switches, all OFF (R9). Who sees what is NOT here: it is field_visibility (master 20.1 Q3).
  score_scheme: {
    key: 'score_scheme',
    file: 'BLD-score_scheme.csv',
    idPrefix: 'scs',
    columns: ['id', 'name', 'species_id', 'breed', 'version', 'effective_from', 'status', 'source', 'target_points', 'target_is', 'verdict_words',
              'to_date', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on', 'tenant_id'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on', 'tenant_id'],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      name:               { type: 'text', max: 120 },
      species_id:         { type: 'text', max: 80 },
      breed:              { type: 'text', max: 120 },
      version:            { type: 'count' },
      effective_from:     { type: 'date', required: true },
      status:             { type: 'enum', values: ['active', 'retired'] },
      source:             { type: 'text' },
      target_points:      { type: 'number' },
      target_is:          { type: 'enum', values: ['points', 'percent'] },
      verdict_words:      { type: 'text' },
      to_date:            { type: 'date' },
      corrects_id:        { type: 'text' },
      change_reason:      { type: 'text' },
      end_reason:         { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'effective_from');
      if (row.end_reason) return;
      if (!errors.name && !row.name) errors.name = 'Give the scheme a name.';
      if (!errors.species_id && row.species_id && !ID_RE_.test(row.species_id)) errors.species_id = 'That is not a valid id.';
      if (!errors.target_points && row.target_points !== '' && !(Number(row.target_points) >= 0)) errors.target_points = 'The target is 0 or more.';
      if (!errors.target_is && row.target_points !== '' && !row.target_is) errors.target_is = 'Say whether the target is points or a percent.';
      if (!errors.target_points && row.target_is === 'percent' && Number(row.target_points) > 100) errors.target_points = 'A percent target is 100 or less.';
    },
    checkAgainst: function (row, records, errors) { setupAgainst_(row, records, errors, 'scheme', null); }
  },

  score_band: {
    key: 'score_band',
    file: 'BLD-score_band.csv',
    idPrefix: 'scb',
    columns: ['id', 'scheme_id', 'key', 'label', 'colour', 'sort_order', 'kind', 'points_in_band', 'icon',
              'from_date', 'to_date', 'source', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on', 'tenant_id'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on', 'tenant_id'],
    lookups: [{ name: 'score_scheme', file: 'BLD-score_scheme.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      scheme_id:      { type: 'ref', lookup: 'score_scheme', required: true },
      key:            { type: 'text', max: 40 },
      label:          { type: 'text', max: 120 },
      colour:         { type: 'text', max: 20 },
      sort_order:     { type: 'count' },
      kind:           { type: 'enum', values: ['gate', 'points', 'status'] },
      points_in_band: { type: 'number' },
      icon:           { type: 'text', max: 40 },
      from_date:      { type: 'date', required: true },
      to_date:        { type: 'date' },
      source:         { type: 'text' },
      corrects_id:    { type: 'text' },
      change_reason:  { type: 'text' },
      end_reason:     { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
      setupKey_(row, errors);
      if (row.end_reason) return;
      if (!errors.label && !row.label) errors.label = 'Give the section a name.';
      if (!errors.kind && !row.kind) errors.kind = 'Choose must pass, points or shown only.';
      if (!errors.colour && row.colour && !/^(#[0-9a-fA-F]{6}|[a-z]{3,20})$/.test(row.colour)) errors.colour = 'Pick a colour.';
    },
    checkAgainst: function (row, records, errors) { setupAgainst_(row, records, errors, 'section', 'key'); }
  },

  score_criterion: {
    key: 'score_criterion',
    file: 'BLD-score_criterion.csv',
    idPrefix: 'scc',
    columns: ['id', 'scheme_id', 'band_id', 'key', 'label', 'evidence_source', 'subject_field', 'evidence_match', 'answer_field', 'date_field', 'reads',
              'applies_to', 'valid_months', 'when_missing', 'guidance', 'authority', 'lapsed_affects_verdict', 'due_soon_days', 'age_weight',
              'from_date', 'to_date', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on', 'tenant_id'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on', 'tenant_id'],
    lookups: [{ name: 'score_scheme', file: 'BLD-score_scheme.csv', idCol: 'id' },
              { name: 'score_band', file: 'BLD-score_band.csv', idCol: 'id', valCol: 'scheme_id', onlyIfField: 'band_id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      scheme_id:              { type: 'ref', lookup: 'score_scheme', required: true },
      band_id:                { type: 'ref', lookup: 'score_band' },
      key:                    { type: 'text', max: 40, required: true },
      label:                  { type: 'text', max: 200 },
      evidence_source:        { type: 'text', max: 80 },
      subject_field:          { type: 'text', max: 60 },
      evidence_match:         { type: 'text', max: 300 },
      answer_field:           { type: 'text', max: 60 },
      date_field:             { type: 'text', max: 60 },
      reads:                  { type: 'enum', values: ['latest', 'lowest', 'count'] },
      applies_to:             { type: 'text', max: 300 },
      valid_months:           { type: 'count' },
      when_missing:           { type: 'enum', values: ['unknown', 'zero', 'skip'] },
      guidance:               { type: 'text' },
      authority:              { type: 'text' },
      lapsed_affects_verdict: { type: 'enum', values: ['TRUE', 'FALSE'] },
      due_soon_days:          { type: 'count' },
      age_weight:             { type: 'text', max: 200 },
      from_date:              { type: 'date', required: true },
      to_date:                { type: 'date' },
      corrects_id:            { type: 'text' },
      change_reason:          { type: 'text' },
      end_reason:             { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors, lookups) {
      setupDates_(row, errors, 'from_date');
      setupKey_(row, errors);
      if (row.end_reason) return;
      if (!errors.label && !row.label) errors.label = 'Give the check a name.';
      if (!errors.band_id && !row.band_id) errors.band_id = 'Choose its section.';
      if (!errors.band_id && row.band_id && lookups && lookups.score_band && lookups.score_band[row.band_id] !== true &&
          lookups.score_band[row.band_id] !== row.scheme_id) errors.band_id = 'That section belongs to another scheme.';
      ['evidence_source', 'subject_field', 'answer_field', 'date_field'].forEach(function (f) {
        if (!errors[f] && row[f] && !/^[A-Za-z][A-Za-z0-9_\-]{0,79}$/.test(row[f])) errors[f] = 'Pick it from the list.';
      });
      if (!errors.evidence_match && row.evidence_match && !setupPairs_(row.evidence_match)) errors.evidence_match = 'Use field=value, more than one joined by ;';
      if (!errors.applies_to && row.applies_to && !setupPairs_(row.applies_to)) errors.applies_to = 'Use field=value, more than one joined by ;';
      if (!errors.age_weight && row.age_weight && !/^\s*\d+-\d+\s*:\s*(0(\.\d+)?|1(\.0+)?)\s*(;\s*\d+-\d+\s*:\s*(0(\.\d+)?|1(\.0+)?)\s*)*$/.test(row.age_weight)) errors.age_weight = 'Use from-to months : share (0 to 1), e.g. 0-11:0.5.';
      if (!errors.valid_months && row.valid_months !== '' && !row.date_field) errors.valid_months = 'Lasting needs the record\'s date field.';
      if (!errors.due_soon_days && row.due_soon_days !== '' && row.valid_months === '') errors.due_soon_days = 'A warning needs how many months it lasts.';
    },
    checkAgainst: function (row, records, errors) { setupAgainst_(row, records, errors, 'check', 'key'); }
  },

  score_point: {
    key: 'score_point',
    file: 'BLD-score_point.csv',
    idPrefix: 'scp',
    columns: ['id', 'criterion_id', 'answer_match', 'points', 'gate_outcome', 'note',
              'from_date', 'to_date', 'source', 'corrects_id', 'change_reason', 'end_reason', 'set_by', 'set_on', 'tenant_id'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on', 'tenant_id'],
    lookups: [{ name: 'score_criterion', file: 'BLD-score_criterion.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      criterion_id:  { type: 'ref', lookup: 'score_criterion', required: true },
      answer_match:  { type: 'text', max: 300 },
      points:        { type: 'number' },
      gate_outcome:  { type: 'enum', values: ['pass', 'fail', 'unverified'] },
      note:          { type: 'text' },
      from_date:     { type: 'date', required: true },
      to_date:       { type: 'date' },
      source:        { type: 'text' },
      corrects_id:   { type: 'text' },
      change_reason: { type: 'text' },
      end_reason:    { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
      if (row.end_reason) return;
      if (!errors.answer_match && !row.answer_match) errors.answer_match = 'Give the answer.';
      else if (!errors.answer_match && !/^(any|is:.+|in:.+|range:-?\d+(\.\d+)?--?\d+(\.\d+)?)$/.test(row.answer_match)) errors.answer_match = 'Use one word, a list, a number range, or any.';
      if (!errors.points && !errors.gate_outcome && row.points === '' && !row.gate_outcome) errors.points = 'Give the points, or pass, fail or not decided.';
      if (!errors.points && row.points !== '' && Number(row.points) < 0) errors.points = 'Points are 0 or more.';
    },
    checkAgainst: function (row, records, errors) { setupAgainst_(row, records, errors, 'answer', null); }
  },

  // ---------------------------------------------------------------- who sees what (Breed Better, 4 Dec 2026)
  // Master BLD-SCHEMA 20.1 Q3 (the owner 15 Nov): who sees what lives in the LIVE field_visibility rows, no new table. This save
  // writes ONLY the rows that say what an outside viewer sees of Breed Better: table_name score_view, one of the four things
  // that can be shared, for an outside audience. It can NEVER write a row for staff, the owner or the platform
  // (aud-staff, aud-admin, aud-platform): those rows decide what a staff code may read (Read.gs), so this path cannot change
  // anyone's read rights. Points, target, ranking, notes and programme answers are never shared (the owner: keep in code).
  // Dated (Q3): a change is a new row from a later from_date; an end is to_date + reason. The live header keeps its two blank
  // cells after reason (8 live rows have text spilled into them), and Q3's columns follow them. Switch TABLE_ON_field_visibility, OFF.
  field_visibility: {
    key: 'field_visibility',
    file: 'BLD-field_visibility.csv',
    idPrefix: 'fv',
    columns: ['id', 'tenant_id', 'table_name', 'field_name', 'audience_id', 'visible', 'condition', 'redaction', 'set_by', 'set_on', 'reason', '', '',
              'row_id', 'role_code', 'from_date', 'to_date', 'source'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on'],
    lookups: [{ name: 'audience', file: 'BLD-audience.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      table_name:  { type: 'enum', values: ['score_view'], required: true },
      field_name:  { type: 'text', max: 40, required: true },
      audience_id: { type: 'ref', lookup: 'audience', required: true },
      visible:     { type: 'enum', values: ['yes', 'no'], required: true },
      from_date:   { type: 'date', required: true },
      to_date:     { type: 'date' },
      reason:      { type: 'text' },
      source:      { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
      if (!errors.audience_id && VIS_NEVER_AUDIENCE_.indexOf(row.audience_id) >= 0) errors.audience_id = 'Only an outside viewer can be set here. Staff and owner access is not changed from ' + BLD.PRODUCT_SCORES_NAME + '.';
      if (!errors.field_name && VIS_NEVER_SHARED_.indexOf(row.field_name) >= 0) errors.field_name = 'Points, the target, ranking, notes and programme answers are never shown outside.';
      else if (!errors.field_name && VIS_SHAREABLE_.indexOf(row.field_name) < 0) errors.field_name = 'Only records, grades, due dates and must-pass results can be shared.';
    }
  },

  // ---------------------------------------------------------------- an animal's own status (Breed Better, 4 Dec 2026)
  // The animal's status everywhere (Active, Sold, Collected …), changed from Breed Better's result form. OWNER ONLY, append
  // only: a change is a new dated row; an end is to_date + end_reason; no row is ever edited or removed (APPEND_ONLY_FILES_).
  // The status words are hers: a row may only use a state her rows already hold. Live columns kept in their order; set_by,
  // set_on (UTC) and end_reason follow. subject_create writes the first Active row (Dogcard.gs). Switch TABLE_ON_subject_status, OFF.
  subject_status: {
    key: 'subject_status',
    file: 'BLD-subject_status.csv',
    idPrefix: 'sst',
    columns: ['id', 'tenant_id', 'subject_id', 'state', 'from_date', 'to_date', 'reason', 'end_reason', 'set_by', 'set_on'],
    proposedColumns: [],
    computedColumns: ['set_by', 'set_on', 'tenant_id'],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id: { type: 'ref', lookup: 'subject', required: true },
      state:      { type: 'text', max: 40, required: true },
      from_date:  { type: 'date', required: true },
      to_date:    { type: 'date' },
      reason:     { type: 'text' },
      end_reason: { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = setupUtc_(ctx.nowIso); row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      setupDates_(row, errors, 'from_date');
    },
    checkAgainst: function (row, records, errors) {
      var words = {};
      records.forEach(function (r) { var w = String(r.state || '').trim(); if (w) words[w.toLowerCase()] = w; });
      var w = String(row.state || '').trim().toLowerCase();
      // Collected is the leaving word (owner, 15 Dec 2026). It is allowed the first time, and her own spelling is kept
      // when a row already uses it. Every other word still has to be one her rows already hold.
      if (!errors.state && w === 'collected') row.state = words[w] || 'Collected';
      else if (!errors.state && !words[w]) errors.state = 'Pick a status from the list.';
      else if (!errors.state) row.state = words[w];   /* her own spelling */
    }
  },

  // ---------------------------------------------------------------- readings
  // 14 Nov 2026 (READINGS = B; TEMPS plan AA_TEMPS_2026-11-14-0033 §1; ITEMS item tests): ONE record for any
  // measured value. What is measured is an owner row (BLD-reading_kinds: label, unit); limits are dated owner rows
  // (BLD-reading_limits), so a past reading is judged by the limit then. An out-of-limit value is NEVER refused
  // (readings are evidence): in_range is worked out here from the limit row, never trusted from the page.
  // An item test (PAT, extinguisher...) saves its check_log row first, then one readings row per measured step with
  // check_log_id and request_id <test request_id>-r<n>, so a resend is safe. NEW table, own switch, OFF by default.
  // Room / guest / sensor readings move here in the rename sitting (TEMPS); their columns are in the header already.
  readings: {
    key: 'readings',
    file: 'BLD-readings.csv',
    idPrefix: 'rdg',
    columns: ['id', 'tenant_id', 'kind_id', 'area_id', 'item_id', 'subject_id', 'check_log_id', 'value_min', 'value_max', 'value',
              'unit_id', 'precision_dp', 'period_start', 'taken_at', 'taken_by', 'source', 'how_entered', 'read_method', 'samples',
              'device_label', 'area_empty', 'limit_id', 'in_range', 'corrects_id', 'note', 'mitigation_note', 'sign_in_id',
              'import_batch_id', 'camera_value_changed', 'reset_after_reading', 'set_by', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'kind_id', 'area_id', 'item_id', 'subject_id', 'check_log_id', 'value_min', 'value_max', 'value',
              'unit_id', 'precision_dp', 'period_start', 'taken_at', 'taken_by', 'source', 'how_entered', 'read_method', 'samples',
              'device_label', 'area_empty', 'limit_id', 'in_range', 'corrects_id', 'note', 'mitigation_note', 'sign_in_id',
              'import_batch_id', 'camera_value_changed', 'reset_after_reading', 'set_by', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [
      { name: 'reading_kinds', file: 'BLD-reading_kinds.csv', idCol: 'id', valCol: 'unit_id' },
      { name: 'limit_kind', file: 'BLD-reading_limits.csv', idCol: 'id', valCol: 'kind_id' },
      { name: 'limit_low', file: 'BLD-reading_limits.csv', idCol: 'id', valCol: 'low' },
      { name: 'limit_high', file: 'BLD-reading_limits.csv', idCol: 'id', valCol: 'high' },
      { name: 'limit_from', file: 'BLD-reading_limits.csv', idCol: 'id', valCol: 'from_date' },
      { name: 'limit_to', file: 'BLD-reading_limits.csv', idCol: 'id', valCol: 'to_date' },
      { name: 'check_log_item', file: 'BLD-check_log.csv', idCol: 'id', valCol: 'item_id', tailFirst: true },   // 1.5.72: TAIL FIRST (Store.gs)
      { name: 'items', file: 'BLD-items.csv', idCol: 'id' },
      { name: 'area', file: 'BLD-area.csv', idCol: 'id' },
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }
    ],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,   // a correction is a new row with corrects_id, never an edit
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      kind_id:      { type: 'ref', lookup: 'reading_kinds', required: true },
      item_id:      { type: 'ref', lookup: 'items' },
      check_log_id: { type: 'ref', lookup: 'check_log_item' },
      area_id:      { type: 'ref', lookup: 'area' },
      subject_id:   { type: 'ref', lookup: 'subject' },
      value:        { type: 'number' },
      value_min:    { type: 'number' },
      value_max:    { type: 'number' },
      unit_id:      { type: 'text' },                    // copied from the kind; a different unit is refused
      precision_dp: { type: 'count' },
      limit_id:     { type: 'ref', lookup: 'limit_kind' },
      in_range:     { type: 'text' },                    // ignored: worked out here from limit_id
      taken_at:     { type: 'datetime' },                // the test or reading time; stored in UTC (S4.2); blank = now
      source:       { type: 'enum', values: ['staff', 'guest', 'import', 'sensor'] },
      how_entered:  { type: 'enum', values: ['typed', 'camera', 'photo', 'paper', 'file'] },   // owner-only display
      note:         { type: 'text' },
      corrects_id:  { type: 'text' }
    },
    dupKey: ['kind_id', 'item_id', 'check_log_id', 'area_id', 'subject_id', 'taken_at'], dupTimeCol: null,   // a resend of the same step is a DUPLICATE (duplicate_of = the saved row)
    stamp: function (row, ctx) {
      var utc = new Date(Date.parse(ctx.nowIso)).toISOString().replace(/\.\d{3}Z$/, 'Z');
      if (!row.taken_at) row.taken_at = utc;
      row.created_at = utc;
      row.taken_by = ctx.whoId || ctx.who;   // always from the code, never the page
      row.set_by = ctx.whoId || ctx.who;
    },
    checkRow: function (row, errors, lookups) {
      if (row.taken_at && !errors.taken_at) row.taken_at = new Date(Date.parse(row.taken_at)).toISOString().replace(/\.\d{3}Z$/, 'Z');   // S4.2: UTC, before the duplicate check
      if (row.value === '' && (row.value_min === '' || row.value_max === '') && !errors.value) errors.value = 'Type the value.';
      if (row.value_min !== '' && row.value_max !== '' && +row.value_max < +row.value_min && !errors.value_max) errors.value_max = 'The highest cannot be below the lowest.';
      if (!row.item_id && !row.area_id && !row.subject_id && !errors.item_id) errors.item_id = 'Say what this reading is for.';
      // the kind's unit is the reading's unit
      var unit = lookups && lookups.reading_kinds ? lookups.reading_kinds[row.kind_id] : undefined;
      if (typeof unit === 'string' && !errors.unit_id) {
        if (row.unit_id && row.unit_id !== unit) errors.unit_id = 'That is not the unit for this kind of reading.';
        else row.unit_id = unit;
      }
      // a test's step: the test must be on the same item
      if (row.check_log_id && !errors.check_log_id && lookups && lookups.check_log_item) {
        var on = lookups.check_log_item[row.check_log_id];
        if (typeof on === 'string' && row.item_id && on !== row.item_id) errors.check_log_id = 'That test is on a different item.';
        else if (typeof on === 'string' && !row.item_id) row.item_id = on;
      }
      // in range: from the limit row in force on the reading's own day, never from the page
      row.in_range = '';
      if (row.limit_id && !errors.limit_id && lookups && lookups.limit_kind) {
        var lk = lookups.limit_kind[row.limit_id];
        var day = (row.taken_at || new Date().toISOString()).slice(0, 10);
        var from = lookups.limit_from[row.limit_id], to = lookups.limit_to[row.limit_id];
        if (lk !== row.kind_id) errors.limit_id = 'That limit is for a different kind of reading.';
        else if ((typeof from === 'string' && from > day) || (typeof to === 'string' && to < day)) errors.limit_id = 'That limit was not in force on the reading\'s date.';
        else if (row.value !== '') {
          var lo = lookups.limit_low[row.limit_id], hi = lookups.limit_high[row.limit_id], v = +row.value;
          row.in_range = ((typeof lo !== 'string' || v >= +lo) && (typeof hi !== 'string' || v <= +hi)) ? 'true' : 'false';
        }
      }
      if (row.corrects_id && !ID_RE_.test(row.corrects_id) && !errors.corrects_id) errors.corrects_id = 'That is not a valid id.';
    }
  },

  // ---------------------------------------------------------------- items
  // 14 Nov 2026 (ITEMS, decision 13 Nov option A): the owner's numbered list of physical things that get tested or
  // checked (plug-in appliances, fire extinguishers, smoke alarms, thermometers...). Any industry: what a thing is
  // comes from its kind row (BLD-item_kinds), never from code. A thing carries no dates and no room (S4.15): in use
  // from/to is a BLD-requirement row (need_type item.in_use; archive = its to_date + reason), the room is a dated
  // link row. A change (new name, number, kind) is a NEW row whose corrects_id is the item's first row id, so old
  // records keep the old name; tests always point at the first row id. NEW table, own switch, OFF by default.
  items: {
    key: 'items',
    file: 'BLD-items.csv',
    idPrefix: 'itm',
    qrKind: 'item', qrSub: 'kind_key',   // 15 Nov 2026: QR on add per qr.on_add.item(.<kind_key>) rule rows (QrTag.gs)
    columns: ['id', 'tenant_id', 'item_no', 'name', 'kind_key', 'make', 'model', 'serial_no', 'size', 'made_on', 'expires_on', 'photo', 'note', 'corrects_id', 'created_at', 'created_by'],
    proposedColumns: ['id', 'tenant_id', 'item_no', 'name', 'kind_key', 'make', 'model', 'serial_no', 'size', 'made_on', 'expires_on', 'photo', 'note', 'corrects_id', 'created_at', 'created_by'],
    computedColumns: [],
    lookups: [
      { name: 'item_kind_key', file: 'BLD-item_kinds.csv', idCol: 'kind_key' },
      { name: 'items_first', file: 'BLD-items.csv', idCol: 'id', valCol: 'corrects_id' }
    ],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,   // a change is a new row with corrects_id (sent as a field), never an edit
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      item_no:     { type: 'text', required: true },   // the owner's own number, e.g. 01 or EXT-02 (on the label and the contractor's sheet)
      name:        { type: 'text', required: true },   // e.g. Kettle
      kind_key:    { type: 'text', required: true },   // BLD-item_kinds.kind_key
      make:        { type: 'text' },
      model:       { type: 'text' },
      serial_no:   { type: 'text' },
      size:        { type: 'text' },                   // e.g. 2.2 kg, 6 L (the owner 14 Nov: extinguisher type and size)
      made_on:     { type: 'date' },                   // date of manufacture, from the label (a fact about the thing, not a period: S4.15 not engaged)
      expires_on:  { type: 'date' },                   // the maker's end-of-life / expiry date from the label (the owner 14 Nov: "expiry date")
      photo:       { type: 'text' },                   // a file id from the photo save
      note:        { type: 'text' },
      corrects_id: { type: 'text' }                    // a change: the item's FIRST row id
    },
    dupKey: ['item_no', 'name', 'kind_key', 'corrects_id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.created_at = ctx.nowIso; row.created_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors, lookups) {
      if (!errors.made_on && !errors.expires_on && row.made_on && row.expires_on && row.expires_on < row.made_on) errors.expires_on = 'The expiry date cannot be before the date it was made.';
      if (!errors.kind_key && row.kind_key !== '') {
        if (!/^[a-z][a-z0-9_]{1,39}$/.test(row.kind_key)) errors.kind_key = 'Use the kind\'s short name, e.g. appliance_class_1.';
        else if (lookups && lookups.item_kind_key && !lookups.item_kind_key[row.kind_key]) errors.kind_key = 'No kind with that name. Add it to the kinds first.';
      }
      if (!errors.corrects_id && row.corrects_id !== '') {
        var first = lookups && lookups.items_first ? lookups.items_first[row.corrects_id] : undefined;
        if (!ID_RE_.test(row.corrects_id)) errors.corrects_id = 'That is not a valid id.';
        else if (lookups && lookups.items_first && first === undefined) errors.corrects_id = 'That item was not found.';
        else if (typeof first === 'string') errors.corrects_id = 'Point at the item\'s first row, not a change.';
      }
    }
  },

  // ---------------------------------------------------------------- item_kinds
  // 14 Nov 2026 (ITEMS): what kinds of item there are (owner rows, any industry): e.g. appliance_class_1 "Plug-in
  // appliance, Class I", extinguisher_co2 "Fire extinguisher, CO2", thermometer. The tests for a kind are check_type
  // rows (target item, item_kind). A change is a new row (latest set_on wins); old rows are kept. OWNER only, own switch, OFF.
  item_kinds: {
    key: 'item_kinds',
    file: 'BLD-item_kinds.csv',
    idPrefix: 'ikd',
    columns: ['id', 'tenant_id', 'kind_key', 'label', 'source', 'set_by', 'set_on'],
    proposedColumns: ['id', 'tenant_id', 'kind_key', 'label', 'source', 'set_by', 'set_on'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      kind_key: { type: 'text', required: true },
      label:    { type: 'text', required: true },
      source:   { type: 'text' }
    },
    dupKey: ['kind_key', 'label'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.kind_key && row.kind_key !== '' && !/^[a-z][a-z0-9_]{1,39}$/.test(row.kind_key)) errors.kind_key = 'Use lower-case letters, numbers and underscores, e.g. extinguisher_co2.';
    }
  },

  // ---------------------------------------------------------------- occupancy
  // Where each dog is. LIVE table (BLD-occupancy.csv, header checked 15 Oct). EXISTING column names only.
  // A move APPENDS a new row (subject_id, area_id, moved_in = today). No existing row is ever edited: the current
  // room is the row with the latest moved_in.
  // Past stays (1 Dec 2026, Import missing records, Location tab): the OWNER may also send moved_in (and moved_out),
  // YYYY-MM-DD. Anyone else sending either is refused (OWNER_ONLY_FIELD). A moved_in before the dog's latest moved_in
  // is a past stay: saved closed (moved_out = moved_in when blank), so it is never the latest row and never changes the
  // dog's room. A moved_in after the latest is a move as usual (it becomes the room; no moved_out). A stay that would
  // cover a day another stay of the dog already covers is refused (STAY_OVERLAP). See occupancyDated_.
  // Own switch (TABLE_ON_occupancy), OFF by default. Occupancy moves go straight in for every staff code
  // (12 Nov 2026). MOVES_QUEUE_UNTIL and MODE_occupancy are ignored for moves. Corrections on other tables may still queue.
  // There is no corrects_id column here, so a wrong room is fixed by moving the dog again.
  occupancy: {
    key: 'occupancy',
    file: 'BLD-occupancy.csv',
    idPrefix: 'occ',
    columns: ['id', 'tenant_id', 'subject_id', 'area_id', 'off_site_kind', 'moved_in', 'moved_out', 'classification', 'classification_note'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [
      { name: 'area', file: 'BLD-area.csv', idCol: 'id' },
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }
    ],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    ownerEditable: true,
    // moves go straight in; MOVES_QUEUE_UNTIL is ignored for occupancy (modeFor_ in Sink.gs)
    movesQueue: false,
    // fields ONLY the owner's in-place edit may also change (staff can never set these)
    ownerEdit: { moved_in: { type: 'date' }, moved_out: { type: 'date' } },
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id: { type: 'ref', lookup: 'subject', required: true },
      area_id:    { type: 'ref', lookup: 'area', required: true },
      classification_note: { type: 'text' },   // the reason given for a move over the room's limit
      moved_in:   { type: 'date' },   // OWNER only (ownerOnlyInput): a dated stay; blank = today
      moved_out:  { type: 'date' }    // OWNER only: the last day of a past stay; needs moved_in
    },
    ownerOnlyInput: ['moved_in', 'moved_out'],
    // same dog into the same room twice on one day is a repeat tap, not a second move (the day is moved_in when sent)
    dupKey: ['subject_id', 'area_id'], dupTimeCol: null, dupDayCol: 'moved_in',
    stamp: function (row, ctx) { if (!row.moved_in) row.moved_in = ctx.today; },
    checkRow: function () {},
    checkAgainst: function (clean, records, errors, ctx) {
      if (errors.subject_id || errors.area_id || errors.moved_in || errors.moved_out) return;
      if (clean.moved_in || clean.moved_out) { if (occupancyDated_(clean, records, errors, ctx || {})) return; }
      var cur = occupancyLatest_(records, clean.subject_id);
      if (!cur) return;
      if (permanentlyGone_(cur)) {
        errors.subject_id = 'This dog is recorded as no longer on site. Ask ' + ownerName_() + ' before moving it.';
      } else if (cur.area_id && cur.area_id === clean.area_id) {
        errors.area_id = 'That dog is already recorded in that room, so it has not moved.';
      }
    }
  },

  // ---------------------------------------------------------------- occupancy_out
  // A dog taken out of its room (staff page, 8 Nov 2026). A second way in to BLD-occupancy.csv: the same file and
  // columns, area_id blank, moved_in = today. Every one waits for the owner, because a dog recorded as gone stops being asked about.
  // 7 Dec 2026 (owner: moves off site importable): moved_in may be sent, the day it left (an import of past moves); blank
  // is today, as before. Never in the future, never before the dog's latest move on file.
  occupancy_out: {
    key: 'occupancy_out',
    file: 'BLD-occupancy.csv',
    idPrefix: 'occ',
    columns: ['id', 'tenant_id', 'subject_id', 'area_id', 'off_site_kind', 'moved_in', 'moved_out', 'classification', 'classification_note'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: true,   // staff rows wait; an OWNER row is written at once (ownerLeaveDirect_ in Sink.gs)
    defaultMode: 'pending',
    input: {
      subject_id:          { type: 'ref', lookup: 'subject', required: true },
      off_site_kind:       { type: 'enum', values: ['temporary', 'sold', 'owned_by_family', 'deceased'], required: true },
      classification:      { type: 'text' },   // the licence label, e.g. Collected (15 Dec 2026); an existing column
      classification_note: { type: 'text' },
      moved_in:            { type: 'date' }
    },
    dupKey: ['subject_id', 'off_site_kind'], dupTimeCol: null, dupDayCol: 'moved_in',
    stamp: function (row, ctx) { if (!row.moved_in) row.moved_in = ctx.today; },
    checkRow: function () {},
    checkAgainst: function (clean, records, errors, ctx) {
      if (errors.subject_id || errors.moved_in) return;
      var today = String((ctx && ctx.today) || ''), latest = occupancyLatest_(records, clean.subject_id);
      if (clean.moved_in && today && clean.moved_in > today) { errors.moved_in = 'That date is in the future.'; return; }
      if (permanentlyGone_(latest)) { errors.subject_id = 'This dog is already recorded as no longer on site.'; return; }
      var lastIn = latest ? String(latest.moved_in || '').slice(0, 10) : '';
      if (clean.moved_in && lastIn && clean.moved_in < lastIn) errors.moved_in = 'That is before this dog\'s latest move on file (' + lastIn + ').';
    }
  },

  // ---------------------------------------------------------------- area_access
  // Whether a room's flap is free or limited (staff page). LIVE table, existing columns. A change appends a row and
  // the newest row with a value wins. dupKey 'id' never matches, so free, limited, free on one day all save; a
  // repeat tap is caught by checkAgainst instead. Own switch, OFF by default.
  area_access: {
    key: 'area_access',
    file: 'BLD-area_access.csv',
    idPrefix: 'acc',
    columns: ['id', 'tenant_id', 'area_id', 'access_type', 'from_date', 'to_date', 'reason', 'set_by'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      area_id:     { type: 'ref', lookup: 'area', required: true },
      access_type: { type: 'enum', values: ['free', 'limited'], required: true }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.from_date = ctx.today; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function () {},
    checkAgainst: function (clean, records, errors) {
      if (errors.area_id || errors.access_type) return;
      var cur = '';
      records.forEach(function (r) { if (r.area_id === clean.area_id && r.access_type) cur = r.access_type; });
      if (cur === clean.access_type) errors.access_type = 'That room is already recorded as ' + cur + '.';
    }
  },

  // ---------------------------------------------------------------- qr_tag
  // What each QR code means: a random tag, never a name or health detail. NEW table, own switch, OFF by default.
  qr_tag: {
    key: 'qr_tag',
    file: 'BLD-qr_tag.csv',
    idPrefix: 'qrt',
    columns: ['id', 'tenant_id', 'tag', 'kind', 'ref_id', 'active', 'made_at', 'made_by'],
    proposedColumns: ['tag', 'kind', 'ref_id', 'active', 'made_at', 'made_by'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      tag:    { type: 'text', required: true },
      kind:   { type: 'enum', values: ['area', 'subject', 'litter', 'site', 'thermometer', 'item'], required: true },   // site = the one premises code; item (14 Nov 2026) opens the item's tests
      ref_id: { type: 'text', required: true }
    },
    dupKey: ['tag'], dupTimeCol: null,
    stamp: function (row, ctx) { row.active = 'true'; row.made_at = ctx.nowIso; row.made_by = ctx.whoId || ctx.who; },
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- code_vaults
  // Codes vault (14 Nov 2026, option B). Each code is sealed in the browser (staff/lib/code-vault.js) with the
  // admins' shared vault password: this table holds only hex and the public code id, never a code or the password.
  // code_id 'vault-check' is the password check row. A new seal for the same code is a new row; the newest open row counts.
  // NEW table: the owner creates BLD-code_vaults.csv (header row only); own switch TABLE_ON_code_vaults, OFF by default.
  // Who may: OWNER codes today; BLD-permission rows (code_vault / open) once the script serves them (Grace: a person row).
  code_vaults: {
    key: 'code_vaults',
    file: 'BLD-code_vaults.csv',
    idPrefix: 'cv',
    columns: ['id', 'tenant_id', 'code_id', 'cipher', 'iv', 'salt', 'kdf', 'kdf_iter', 'from_date', 'to_date', 'set_by', 'set_on'],
    proposedColumns: ['code_id', 'cipher', 'iv', 'salt', 'kdf', 'kdf_iter', 'from_date', 'to_date', 'set_by', 'set_on'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      code_id:  { type: 'text', required: true },
      cipher:   { type: 'text', required: true },
      iv:       { type: 'text', required: true },
      salt:     { type: 'text', required: true },
      kdf:      { type: 'text', required: true },
      kdf_iter: { type: 'text', required: true }
    },
    dupKey: ['cipher'], dupTimeCol: null,
    stamp: function (row, ctx) { row.from_date = String(ctx.nowIso).slice(0, 10); row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!/^(sc-[a-z0-9]{6}|vault-check)$/.test(row.code_id || '')) errors.code_id = 'Say which code.';
      ['cipher', 'iv', 'salt'].forEach(function (k) { if (!/^([0-9a-f]{2})+$/.test(row[k] || '')) errors[k] = 'Only sealed text can be kept.'; });
      if ((row.iv || '').length !== 24) errors.iv = 'Only sealed text can be kept.';
      if ((row.salt || '').length < 32) errors.salt = 'Only sealed text can be kept.';
      if (row.kdf !== 'PBKDF2-SHA256/AES-GCM-256') errors.kdf = 'Only sealed text can be kept.';
      if (!(parseInt(row.kdf_iter, 10) >= 600000)) errors.kdf_iter = 'Only sealed text can be kept.';
    }
  },

  // ---------------------------------------------------------------- occupancy_check
  // The daily "All the rest unmoved" confirmation (16 Oct, S02-1). ONE row per tap: who confirmed, when,
  // and the list of dogs confirmed where they were last recorded. Moves are separate: they still append
  // BLD-occupancy rows. NEW table (not in the BLD design, not on Drive): the owner creates the file, and it has its
  // own switch (TABLE_ON_occupancy_check), OFF by default. confirmed_at and confirmed_by are set by the script.
  // dog_ids is pipe-separated (sorted); 500 dogs at most per row.
  occupancy_check: {
    key: 'occupancy_check',
    file: 'BLD-occupancy_check.csv',
    idPrefix: 'chk',
    columns: ['id', 'tenant_id', 'confirmed_at', 'confirmed_by', 'dog_ids', 'moved_count', 'note'],
    proposedColumns: ['confirmed_at', 'confirmed_by', 'dog_ids', 'moved_count', 'note'],
    computedColumns: [],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      dog_ids:     { type: 'idlist', lookup: 'subject', required: true },
      moved_count: { type: 'count', dflt: '0' },
      note:        { type: 'text' }
    },
    // the same set of dogs confirmed twice within DUP_WINDOW_MIN is a repeat tap
    dupKey: ['dog_ids'], dupTimeCol: 'confirmed_at',
    stamp: function (row, ctx) { row.confirmed_at = ctx.nowIso; row.confirmed_by = ctx.whoId || ctx.who; },
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- check_setting
  // How the owner records each check (settings steps 1 and 2). A change is a new row from a date, so a past
  // print uses the row in force that day. No row = today's behaviour: logged, the check's own how-often and one line
  // per dog where the check already says so. The live check_type row is the legal floor: more often is allowed, less
  // often is not, and some checks cannot be print only.
  check_setting: {
    key: 'check_setting',
    file: 'BLD-check_setting.csv',
    idPrefix: 'cks',
    columns: ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'],
    proposedColumns: ['type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      type_key:    { type: 'text', required: true },
      record_as:   { type: 'enum', values: ['logged', 'print', 'both'], required: true },
      every_days:  { type: 'count' },
      frequency:   { type: 'text' },
      site_scope:  { type: 'enum', values: ['one_line', 'per_dog'] },
      session_row: { type: 'bool', dflt: 'false' },
      from_date:   { type: 'date', required: true },
      to_date:     { type: 'date' },
      source:      { type: 'text' }
    },
    dupKey: ['type_key', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_at = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.to_date && !errors.from_date && row.to_date && row.from_date && row.to_date < row.from_date) errors.to_date = 'The end date cannot be before the start date.';
      if (!errors.type_key && row.type_key && !/^(round\.)?[a-z][a-z0-9_]{1,39}$/.test(row.type_key)) errors.type_key = 'Use the check\'s short name.';
      if (!errors.every_days && row.every_days === '0') errors.every_days = 'Use 1 or more, or leave blank for as needed.';
      var sessionOk = { 'round.presence': 1, 'round_presence': 1, 'health_check_all': 1, 'exercise_all': 1 };
      if (!errors.session_row && String(row.session_row) === 'true' && !sessionOk[row.type_key]) errors.session_row = 'One line for the round is only for Present, Health check: all dogs, and Exercise and play: all dogs.';
      if (errors.type_key || !row.type_key) return;
      var types = store_read_('BLD-check_type.csv', false);
      var live = checkTypeInForce_(types && types.records, row.type_key, row.from_date || '9999-12-31');
      if (!live) { errors.type_key = 'No check with that name is in force on that date.'; return; }
      var ban = checkPrintBan_(live);
      if (!errors.record_as && row.record_as === 'print' && ban) errors.record_as = ban;
      var floor = checkEvery_(live.every_days), want = checkEvery_(row.every_days);
      if (!errors.every_days && floor && (!want || want > floor)) errors.every_days = 'The legal minimum is every ' + floor + ' day' + (floor === 1 ? '' : 's') + '. It can be more often, not less.';
    },
    checkAgainst: function (clean, records, errors) {
      if (errors.type_key || errors.from_date) return;
      for (var i = 0; i < records.length; i++) {
        if (records[i].type_key === clean.type_key && (records[i].from_date || '') >= clean.from_date) {
          errors.from_date = 'This check already has a setting from ' + records[i].from_date + '. A change must start after that date.';
          return;
        }
      }
    }
  },

  // ---------------------------------------------------------------- retention_setting
  // How long a section's records are kept. User-set, else 6 years. Check records cannot be kept for less than 6 years.
  retention_setting: {
    key: 'retention_setting',
    file: 'BLD-retention_setting.csv',
    idPrefix: 'rtn',
    columns: ['id', 'tenant_id', 'section', 'keep_years', 'basis', 'set_by', 'set_on', 'from_date', 'to_date'],
    proposedColumns: ['section', 'keep_years', 'basis', 'set_by', 'set_on', 'from_date', 'to_date'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      section:    { type: 'text', required: true },
      keep_years: { type: 'count', required: true },
      basis:      { type: 'text' },
      from_date:  { type: 'date', required: true },
      to_date:    { type: 'date' }
    },
    dupKey: ['section', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.to_date && !errors.from_date && row.to_date && row.from_date && row.to_date < row.from_date) errors.to_date = 'The end date cannot be before the start date.';
      if (!errors.section && row.section && !/^[a-z][a-z0-9_]{0,40}$/.test(row.section)) errors.section = 'Use a short name such as checks.';
      var years = parseInt(row.keep_years, 10);
      if (!errors.keep_years && (row.section === 'checks' || row.section === 'jobs') && !(years >= 6)) errors.keep_years = 'Check records are kept at least 6 years.';
    },
    checkAgainst: function (clean, records, errors) {
      if (errors.section || errors.from_date) return;
      for (var i = 0; i < records.length; i++) {
        if (records[i].section === clean.section && (records[i].from_date || '') >= clean.from_date) {
          errors.from_date = 'This already has a period from ' + records[i].from_date + '. A change must start after that date.';
          return;
        }
      }
    }
  },

  // ---------------------------------------------------------------- breeding_rule
  // The breeder's own breeding limits (8 Nov 2026): typed in by the OWNER when setting up the app, never
  // hard-coded, because they differ by country, licence and kennel club. NEW table: the owner creates BLD-breeding_rule
  // (header row only); own switch TABLE_ON_breeding_rule, OFF by default.
  // A change is a NEW row with its own effective_from, never an edit, so an old litter is judged by the rule in
  // force on its own date. The rule for a date = the row for that key with the latest effective_from on or before it.
  breeding_rule: {
    key: 'breeding_rule',
    file: 'BLD-breeding_rule.csv',
    qrBaseDefault: 'https://ljoyrose.github.io/dashboard/cdhub/staff/',
    idPrefix: 'brl',
    // to_date (12 Nov 2026: every limit is a dated row): blank = no end; the last day the rule applies, inclusive.
    columns: ['id', 'tenant_id', 'rule_key', 'value', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'to_date'],
    proposedColumns: ['rule_key', 'value', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'to_date'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      // any key (overseer 12 Nov 2026 sweep): size_from_kg.*, size_colour.*, compliance.*, staffing.*, room.* are rows too.
      // Only the keys in BREEDING_RULE_LIMITS_ are checked as whole numbers with a usual range.
      rule_key:       { type: 'text', required: true },
      value:          { type: 'text', required: true },
      effective_from: { type: 'date', required: true },
      to_date:        { type: 'date' },
      source:         { type: 'text' },
      note:           { type: 'text' },
      // not a column: "yes" keeps a value outside the usual range (overseer 12 Nov 2026: a council may allow it)
      confirm_unusual: { type: 'enum', values: ['yes'] }
    },
    // SAME DAY (owner 4 Dec 2026: a setting could not be corrected on the day it was set). The same rule, date, value and end
    // again is a repeat: answered as saved, nothing written (dupRepeat). A different value from the same date is a new row;
    // every reader takes the later row on a tie (rows are appended), so the newest change wins from that date.
    // A change back the same day (90, then 180, then 90) is a new row: a repeat only when the newest row for the same rule,
    // date and end already has this value (dupRepeatSame).
    dupKey: ['rule_key', 'effective_from', 'value', 'to_date'], dupTimeCol: null, dupRepeat: true, dupRepeatSame: ['rule_key', 'effective_from', 'to_date'],
    stamp: function (row, ctx) { row.set_at = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (row.to_date && row.effective_from && !errors.to_date && !errors.effective_from && row.to_date < row.effective_from) {
        errors.to_date = 'The end date cannot be before the start date.';
      }
      // A role inside the key is in capitals (nav.home.OWNER.<card>, nav.tab.OWNER.*, nav.first.OWNER.*): allowed after the first letter.
      if (row.rule_key && !/^[a-z][A-Za-z0-9_.\-]{1,99}$/.test(row.rule_key)) errors.rule_key = 'Start with a lower-case letter; then letters, numbers, dots, dashes and underscores, e.g. size_from_kg.medium or nav.tab.OWNER.round.';
      var lim = BREEDING_RULE_LIMITS_[row.rule_key];
      if (lim && row.value !== '' && !errors.value) {
        if (!/^\d{1,3}$/.test(row.value)) errors.value = 'Use a whole number from 0 to 999.';
        else row.value = String(parseInt(row.value, 10));
      }
      if (lim && !errors.value && row.value !== '') {
        var n = parseInt(row.value, 10);
        if ((n < lim[0] || n > lim[1]) && row.confirm_unusual !== 'yes') {
          errors.value = 'Unusual value: the usual range is ' + lim[0] + ' to ' + lim[1] + ' ' + lim[2] + '. Check the number, or save anyway.';
          errors.confirm_unusual = 'Save anyway?';   // the page shows a "Save anyway" button and sends confirm_unusual = yes
        }
      }
    },
    // a new version starts on or after the latest one already saved for that rule (history is never rewritten: a change
    // dated before a later version is refused; the same date is a same-day change, 4 Dec 2026)
    checkAgainst: function (clean, records, errors) {
      if (errors.rule_key || errors.effective_from) return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.rule_key === clean.rule_key && (r.effective_from || '') > clean.effective_from) {
          errors.effective_from = 'This rule already has a version from ' + r.effective_from + '. A change must start on or after that date.';
          return;
        }
      }
    }
  },

  // ---------------------------------------------------------------- person
  // A buyer. Append only, and only by the owner. Always waits for approval. Nothing here is deleted or overwritten.
  // BLD-prospect is never a lookup and never a write target.
  person: {
    key: 'person',
    file: 'BLD-person.csv',
    idPrefix: 'per',
    columns: ['id', 'tenant_id', 'full_name', 'party_kind', 'title', 'first_name', 'last_name', 'pronouns', 'known_as', 'email', 'phone', 'phone_alt', 'email_alt', 'preferred_contact', 'best_time_to_call', 'address_line', 'address_line_2', 'address_locality', 'address_region', 'address_postal_code', 'address_country_code', 'is_vet', 'is_supplier_contact', 'marketing_consent', 'consent_basis', 'consent_recorded_on', 'source', 'effective_from', 'effective_to', 'date_of_birth', 'id_checked_on', 'do_not_contact', 'gdpr_erasure_requested_on', 'retention_review_on', 'notes', 'external_ref', 'external_ref_system', 'visibility', 'visible_from', 'visible_to', 'visibility_set_by'],   // 15 Nov 2026: the live header, column for column (owner-entered extras stay blank here)
    proposedColumns: [],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: true,
    defaultMode: 'pending',
    input: {
      full_name: { type: 'text', required: true },
      known_as:  { type: 'text' }
    },
    dupKey: ['full_name', 'known_as'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- household
  // stage is one of the four plain words. The owner approves every row before it is appended.
  household: {
    key: 'household',
    file: 'BLD-household.csv',
    idPrefix: 'hhd',
    columns: ['id', 'tenant_id', 'household_name', 'primary_person_id', 'address_line', 'postcode', 'country', 'home_type', 'garden', 'other_pets', 'children_at_home', 'hours_alone_typical', 'work_pattern', 'stage', 'first_enquiry_on', 'source', 'notes', 'visibility', 'visible_from', 'visible_to', 'visibility_set_by'],   // 15 Nov 2026: the live header, column for column (owner-entered extras stay blank here)
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'person', file: 'BLD-person.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: true,
    defaultMode: 'pending',
    input: {
      name: { type: 'text', required: true },
      primary_person_id: { type: 'ref', lookup: 'person', required: true },
      stage: { type: 'enum', values: ['enquiry', 'deposit', 'working to collection', 'after collection'], required: true }
    },
    dupKey: ['primary_person_id', 'stage'], dupTimeCol: null,
    stamp: function (row) { row.household_name = row.name; },   // the page sends name; the live column is household_name
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- household_member
  household_member: {
    key: 'household_member',
    file: 'BLD-household_member.csv',
    idPrefix: 'hhm',
    columns: ['id', 'tenant_id', 'household_id', 'person_id', 'role', 'is_decision_maker', 'is_primary_handler', 'relationship_note', 'from_date', 'to_date', 'visibility', 'visible_from', 'visible_to', 'visibility_set_by'],   // 15 Nov 2026: the live header, column for column (owner-entered extras stay blank here)
    proposedColumns: [],
    computedColumns: [],
    lookups: [
      { name: 'household', file: 'BLD-household.csv', idCol: 'id' },
      { name: 'person', file: 'BLD-person.csv', idCol: 'id' }
    ],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: true,
    defaultMode: 'pending',
    input: {
      household_id: { type: 'ref', lookup: 'household', required: true },
      person_id: { type: 'ref', lookup: 'person', required: true }
    },
    dupKey: ['household_id', 'person_id'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- subject_owner
  // role assigned when a pup is assigned, owner when the pup is collected. Append only.
  subject_owner: {
    key: 'subject_owner',
    file: 'BLD-subject_owner.csv',
    idPrefix: 'sow',
    columns: ['id', 'tenant_id', 'subject_id', 'person_id', 'household_id', 'role', 'from_date', 'to_date', 'transfer_document_id', 'microchip_transferred_on', 'registry_transferred_on', 'notes', 'visibility', 'visible_from', 'visible_to', 'visibility_set_by'],   // 15 Nov 2026: the live header, column for column (owner-entered extras stay blank here)
    proposedColumns: [],
    computedColumns: [],
    lookups: [
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' },
      { name: 'person', file: 'BLD-person.csv', idCol: 'id' },
      { name: 'household', file: 'BLD-household.csv', idCol: 'id' }
    ],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: true,
    defaultMode: 'pending',
    input: {
      subject_id: { type: 'ref', lookup: 'subject', required: true },
      person_id: { type: 'ref', lookup: 'person', required: true },
      household_id: { type: 'ref', lookup: 'household', required: true },
      role: { type: 'enum', values: ['assigned', 'owner'], required: true }
    },
    dupKey: ['subject_id', 'person_id', 'role'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- sale
  // sold_on and price only once the pup is collected. A deposit and its date may be sent earlier. Append only.
  sale: {
    key: 'sale',
    file: 'BLD-sale.csv',
    idPrefix: 'sal',
    columns: ['id', 'tenant_id', 'subject_id', 'person_id', 'household_id', 'sold_on', 'age_at_sale_days', 'microchip_number_at_sale', 'seen_with_dam', 'vet_record_given', 'price', 'deposit', 'deposit_date', 'contract_document_id', 'notes', 'visibility', 'visible_from', 'visible_to', 'visibility_set_by'],   // 15 Nov 2026: the live header, column for column (owner-entered extras stay blank here)
    proposedColumns: [],
    computedColumns: [],
    lookups: [
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' },
      { name: 'person', file: 'BLD-person.csv', idCol: 'id' },
      { name: 'household', file: 'BLD-household.csv', idCol: 'id' }
    ],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: true,
    defaultMode: 'pending',
    input: {
      subject_id: { type: 'ref', lookup: 'subject', required: true },
      person_id: { type: 'ref', lookup: 'person', required: true },
      household_id: { type: 'ref', lookup: 'household', required: true },
      deposit: { type: 'text' },
      deposit_date: { type: 'date' },
      sold_on: { type: 'date' },
      price: { type: 'text' }
    },
    dupKey: ['subject_id', 'person_id', 'deposit_date', 'sold_on'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- fit_to_breed
  // 29 Nov 2026: the vet's Fit to Breed form, one row per dog per vet check, so Breed Better can save what it scores
  // (clinical exam, conformation, history, body condition, handling). Columns are the live header, column for column.
  // Finding words are the owner's rule words (BLD-score_point answer_match), so they are kept as lower-case keys, not a
  // list here. Owner only; off until TABLE_ON_fit_to_breed is set. Rows are only added: a later row for the same dog wins.
  fit_to_breed: {
    key: 'fit_to_breed',
    file: 'BLD-fit_to_breed.csv',
    idPrefix: 'ftb',
    columns: ['id', 'tenant_id', 'subject_id', 'assessed_on', 'outcome', 'clinical_finding', 'conformation_meets', 'history_finding', 'bcs',
              'handling_finding', 'conditions', 'vet_name', 'practice', 'document_id', 'entered_by', 'entered_at', 'notes', 'axis', 'valid_until'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:         { type: 'ref', lookup: 'subject', required: true },
      assessed_on:        { type: 'date', required: true },
      outcome:            { type: 'text' },
      clinical_finding:   { type: 'text' },
      conformation_meets: { type: 'number' },
      history_finding:    { type: 'text' },
      bcs:                { type: 'number' },
      handling_finding:   { type: 'text' },
      conditions:         { type: 'text' },
      vet_name:           { type: 'text' },
      practice:           { type: 'text' },
      document_id:        { type: 'text' },
      notes:              { type: 'text' },
      valid_until:        { type: 'date' }
    },
    dupKey: ['subject_id', 'assessed_on', 'outcome', 'clinical_finding', 'conformation_meets', 'history_finding', 'bcs', 'handling_finding'], dupTimeCol: null,
    stamp: function (row, ctx) { row.entered_at = ctx.nowIso; row.entered_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      ['outcome', 'clinical_finding', 'history_finding', 'handling_finding'].forEach(function (c) { checkKindKey_(row, errors, c, 'normal'); });
      var n = row.conformation_meets;
      if (!errors.conformation_meets && n !== '' && !(/^\d+$/.test(n) && +n <= 10)) errors.conformation_meets = 'How many of the 10 points are met: a whole number from 0 to 10.';
      var b = row.bcs;
      if (!errors.bcs && b !== '' && !(/^\d+$/.test(b) && +b >= 1 && +b <= 9)) errors.bcs = 'Body condition is a whole number from 1 to 9.';
      if (!errors.valid_until && row.valid_until !== '' && !errors.assessed_on && row.valid_until < row.assessed_on) errors.valid_until = 'It cannot run out before the vet check.';
      if (!errors.document_id && row.document_id !== '' && !ID_RE_.test(row.document_id)) errors.document_id = 'That is not a valid id.';
    }
  },

  // ---------------------------------------------------------------- inspection
  // 29 Nov 2026 (evidence scope 2): an inspection the owner records (an outside one, or her own internal check), so the
  // Compliance page's Inspections list can be filled from the hub and its report kept with it (photo or PDF, a link row).
  // Columns are the live header, column for column. kind and visibility are the words the Compliance page reads.
  // Owner only; off until TABLE_ON_inspection is set. Rows are only added.
  inspection: {
    key: 'inspection',
    file: 'BLD-inspection.csv',
    idPrefix: 'insp',
    columns: ['id', 'tenant_id', 'kind', 'authority', 'inspection_date', 'outcome_summary', 'visibility', 'source'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      kind:            { type: 'enum', values: ['external', 'internal'], required: true },
      authority:       { type: 'text' },
      inspection_date: { type: 'date', required: true },
      outcome_summary: { type: 'text' },
      visibility:      { type: 'enum', values: ['private', 'disclosable'] },
      source:          { type: 'text' }
    },
    dupKey: ['kind', 'authority', 'inspection_date'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function (row, errors) {
      if (!errors.authority && row.kind === 'external' && row.authority === '') errors.authority = 'Say who inspected, e.g. the council.';
    }
  },

  // ---------------------------------------------------------------- finding
  // 29 Nov 2026 (evidence scope 2): one finding from an inspection, in the inspector's own words (wording_as_given) and
  // level (finding_kind, never mapped to a grade). Columns are the live header. Owner only; off until TABLE_ON_finding.
  finding: {
    key: 'finding',
    file: 'BLD-finding.csv',
    idPrefix: 'fnd',
    columns: ['id', 'tenant_id', 'inspection_id', 'declaration_id', 'outcome_id', 'authority', 'raised_on', 'wording_as_given', 'finding_kind',
              'tenant_response', 'action_agreed', 'due_on', 'closed_on', 'evidence_document_id', 'notes', 'corrects_id'],
    // corrects_id: 29 Nov 2026 (OVERSEER 13, finding close-later): the live file needs this one header cell added after notes.
    proposedColumns: ['corrects_id'],
    computedColumns: [],
    lookups: [{ name: 'inspection', file: 'BLD-inspection.csv', idCol: 'id' }],
    // Closing a finding later is a correction (29 Nov 2026): a new row with closed_on set and corrects_id pointing at the
    // open one. Owner only, saved at once, no reason asked (the note goes in notes). Both rows are kept; the page reads the newest.
    perms: { add: ['OWNER'], correct: ['OWNER'] },
    ownerCorrectDirect: true,
    correctReasonOptional: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      inspection_id:        { type: 'ref', lookup: 'inspection' },
      declaration_id:       { type: 'text' },
      outcome_id:           { type: 'text' },
      authority:            { type: 'text' },
      raised_on:            { type: 'date', required: true },
      wording_as_given:     { type: 'text', required: true },
      finding_kind:         { type: 'text' },
      tenant_response:      { type: 'text' },
      action_agreed:        { type: 'text' },
      due_on:               { type: 'date' },
      closed_on:            { type: 'date' },
      evidence_document_id: { type: 'text' },
      notes:                { type: 'text' }
    },
    dupKey: ['inspection_id', 'raised_on', 'wording_as_given'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function (row, errors) {
      if (!errors.inspection_id && !errors.declaration_id && row.inspection_id === '' && row.declaration_id === '') errors.inspection_id = 'Say which inspection this finding is from.';
      if (!errors.closed_on && row.closed_on !== '' && !errors.raised_on && row.closed_on < row.raised_on) errors.closed_on = 'It cannot be closed before it was raised.';
      ['declaration_id', 'outcome_id', 'evidence_document_id'].forEach(function (c) {
        if (!errors[c] && row[c] !== '' && !ID_RE_.test(row[c])) errors[c] = 'That is not a valid id.';
      });
    }
  },

  // ---------------------------------------------------------------- credential
  // 29 Nov 2026 (evidence scope 3): a licence or certificate held (the thing), so its renewals have something to belong to.
  // The live list was empty. Columns are the live header. Owner only; off until TABLE_ON_credential.
  credential: {
    key: 'credential',
    file: 'BLD-credential.csv',
    idPrefix: 'crd',
    columns: ['id', 'tenant_id', 'label', 'area_id', 'sop', 'crucial', 'issuer', 'source'],
    proposedColumns: [],   // not used: a BLD-requirement row credential.not_needed, never a new column here
    computedColumns: [],
    lookups: [{ name: 'area', file: 'BLD-area.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      label:   { type: 'text', required: true },
      area_id: { type: 'ref', lookup: 'area' },
      sop:     { type: 'text' },
      crucial: { type: 'enum', values: ['yes', 'no'] },
      issuer:  { type: 'text' },
      source:  { type: 'text' }
    },
    dupKey: ['label', 'area_id'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function () {}
  },

  // ---------------------------------------------------------------- credential_version
  // 29 Nov 2026 (evidence scope 3): one dated version (a renewal) of a licence or certificate: in force from_date to
  // to_date. The certificate itself is joined to this row with a link (photo or PDF). Columns are the live header.
  // Owner only; off until TABLE_ON_credential_version. Rows are only added; a later version is the one in force.
  credential_version: {
    key: 'credential_version',
    file: 'BLD-credential_version.csv',
    idPrefix: 'crv',
    columns: ['id', 'tenant_id', 'credential_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [{ name: 'credential', file: 'BLD-credential.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      credential_id: { type: 'ref', lookup: 'credential', required: true },
      from_date:     { type: 'date', required: true },
      to_date:       { type: 'date' },
      source:        { type: 'text' }
    },
    dupKey: ['credential_id', 'from_date', 'to_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.whoId || ctx.who; row.set_on = ctx.today || String(ctx.nowIso || '').slice(0, 10); },
    checkRow: function (row, errors) { checkDates_(row, errors); }
  },

  // ---------------------------------------------------------------- duty_assignment (rota)
  // 20 Dec 2026 (rota PR 2; spec AA_ROTA-DUTIES-RESEARCH section 11). Who is on DAY or OVERNIGHT. person_id is the
  // person's staff code id (sc-xxxxxx, or the owner's go- id): the owner chose staff codes as the rota's people (20 Dec 2026),
  // so a phone's own rows can be found on the server. A row with on_date is one day; without it, a weekly pattern row
  // (dow 1 Mon .. 7 Sun, repeat_week A or B or blank). Rows are only added: a later row with corrects_id replaces one.
  // Only the owner and the codes named in rule row rota.managers may save. Off until TABLE_ON_duty_assignment.
  duty_assignment: {
    key: 'duty_assignment',
    file: 'BLD-duty_assignment.csv',
    idPrefix: 'dty',
    columns: ['id', 'tenant_id', 'shift_code', 'person_id', 'on_date', 'repeat_week', 'dow', 'status', 'from_date', 'to_date', 'corrects_id', 'set_at', 'set_by'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },   // STAFF only when named in rota.managers (checkAgainst)
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      shift_code:  { type: 'enum', values: ['DAY', 'OVERNIGHT'], required: true },
      person_id:   { type: 'text', required: true },
      on_date:     { type: 'date' },
      repeat_week: { type: 'enum', values: ['A', 'B'] },
      dow:         { type: 'enum', values: ['1', '2', '3', '4', '5', '6', '7'] },
      status:      { type: 'enum', values: ['on', 'off'], required: true },
      from_date:   { type: 'date' },
      to_date:     { type: 'date' },
      corrects_id: { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_by = ctx.whoId || ctx.who; row.set_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      checkDates_(row, errors);
      if (!errors.person_id && !ROTA_PERSON_RE_.test(row.person_id)) errors.person_id = 'Say whose shift this is.';
      if (row.on_date === '' && row.dow === '' && !errors.dow) errors.dow = 'Give a date, or a day of the week for a pattern.';
      if (row.on_date !== '' && (row.dow !== '' || row.repeat_week !== '') && !errors.on_date) errors.on_date = 'A one-day change has a date only, not a weekday or week.';
    },
    checkAgainst: function (row, records, errors, ctx) {
      if (!rotaIsEditor_(ctx)) { errors.person_id = 'Only ' + ownerName_() + ' and the rota managers can change the rota.'; return; }
      rotaCheckCorrects_(row, records, errors, ctx);
    }
  },

  // ---------------------------------------------------------------- leave (rota)
  // 20 Dec 2026 (rota PR 2). Holiday and sickness, in hours (owner: holiday by hours; sickness in hours). person_id as on
  // duty_assignment. Rows are only added: an approval, a decline or a change is a new row with corrects_id.
  // Who may do what (owner decisions 20 Dec 2026), checked here, never only on the page:
  //   staff:    ask for their OWN holiday only (status requested); never sickness, never anyone else's.
  //   managers (rule row rota.managers): record sickness for anyone; record or approve others' holiday, but not their own,
  //             not another manager's and not the owner's (those wait for the owner).
  //   owner:    anything, their own holiday included.
  // Sick rows and notes are for the owner and managers only: give staff a self_rows&key_in=holiday read rule and no
  // note column. Off until TABLE_ON_leave.
  leave: {
    key: 'leave',
    file: 'BLD-leave.csv',
    idPrefix: 'lve',
    columns: ['id', 'tenant_id', 'person_id', 'leave_type', 'from_date', 'to_date', 'hours', 'status', 'approved_by', 'approved_at', 'note', 'corrects_id', 'set_at', 'set_by'],
    proposedColumns: [],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },   // what each may add is checked in checkAgainst
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      person_id:   { type: 'text', required: true },
      leave_type:  { type: 'enum', values: ['holiday', 'sick'], required: true },
      from_date:   { type: 'date', required: true },
      to_date:     { type: 'date' },
      hours:       { type: 'number', required: true },
      status:      { type: 'enum', values: ['requested', 'approved', 'declined'], required: true },
      note:        { type: 'text' },
      corrects_id: { type: 'text' }
    },
    dupKey: ['id'], dupTimeCol: null,
    stamp: function (row, ctx) {
      row.set_by = ctx.whoId || ctx.who; row.set_at = ctx.nowIso;
      if (row.status !== 'requested') { row.approved_by = ctx.whoId || ctx.who; row.approved_at = ctx.nowIso; }
    },
    checkRow: function (row, errors) {
      checkDates_(row, errors);
      if (!errors.person_id && !ROTA_PERSON_RE_.test(row.person_id)) errors.person_id = 'Say whose leave this is.';
      if (!errors.hours && !(parseFloat(row.hours) > 0)) errors.hours = 'Give the hours, more than 0.';
      if (!errors.status && row.leave_type === 'sick' && row.status === 'requested') errors.status = 'Sickness is recorded, not asked for.';
    },
    checkAgainst: function (row, records, errors, ctx) {
      var msg = rotaLeaveRefusal_(row, records, ctx);
      if (msg) { errors.status = msg; return; }
      var was = rotaCheckCorrects_(row, records, errors, ctx);
      if (!was) return;
      // review 20 Dec 2026: a change may only replace a row this person could have saved or approved themselves, and keeps
      // its kind (a sick row never turns into holiday or back), else a change could undo leave they may not touch.
      if (was.leave_type !== row.leave_type) { errors.leave_type = 'A change keeps the same kind of leave. Record new leave instead.'; return; }
      var old = {}; for (var k in was) if (Object.prototype.hasOwnProperty.call(was, k)) old[k] = was[k];
      old.corrects_id = '';
      if (rotaLeaveRefusal_(old, records, ctx)) errors.corrects_id = 'You cannot change that entry. ' + OwnerName_() + ' can.';
    }
  }
};

/* ---------------------------------------------------------------- rota rules (20 Dec 2026, rota PR 2)
 * The page copy of these rules is cdhub/rota-rules.js (canApprove, newStatus); the server decides. */
var ROTA_PERSON_RE_ = /^(sc|go)-[A-Za-z0-9_-]{4,64}$/;

/** The staff codes named in rule row rota.managers (pipe list of person:<code id>, or bare ids), in force today. */
function rotaManagers_(day) {
  var out = {};
  fileRule_('rota.managers', day).split('|').forEach(function (x) {
    var id = String(x || '').trim().replace(/^person:/, '');
    if (id) out[id] = true;
  });
  return out;
}
/** Is a rota person id the owner? The owner's Google sign-in (go-) or a code whose role is OWNER. */
function rotaIsOwnerId_(id) {
  if (/^go-/.test(String(id || ''))) return true;
  var reg = registry_();
  for (var h in reg) if (Object.prototype.hasOwnProperty.call(reg, h) && reg[h].id === id && reg[h].role === 'OWNER') return true;
  return false;
}
function rotaIsEditor_(ctx) {
  return ctx.role === 'OWNER' || (ctx.role === 'STAFF' && !!ctx.whoId && !!rotaManagers_(ctx.today)[ctx.whoId]);
}

/** Why this leave row may not be saved by this person, or '' when it may. */
function rotaLeaveRefusal_(row, records, ctx) {
  if (ctx.role === 'OWNER') return '';
  var me = ctx.whoId || '', managers = rotaManagers_(ctx.today), manager = ctx.role === 'STAFF' && !!me && !!managers[me];
  var own = row.person_id === me;
  if (!manager) {
    if (ctx.role !== 'STAFF' || !me) return 'Your role cannot record leave.';
    if (!own || row.leave_type !== 'holiday' || row.status !== 'requested') return 'You can ask for your own holiday. ' + OwnerName_() + ' or a manager records the rest.';
    return '';
  }
  if (row.leave_type === 'sick') return '';                                  // managers record and see sickness
  if (row.status === 'requested') return own || !rotaIsOwnerId_(row.person_id) ? '' : 'Only ' + ownerName_() + ' records ' + ownerName_() + '\'s holiday.';
  if (own) return 'You cannot approve your own holiday. ' + OwnerName_() + ' does that.';
  if (managers[row.person_id] || rotaIsOwnerId_(row.person_id)) return 'A manager\'s holiday is approved by ' + ownerName_() + ' only.';
  return '';
}

/**
 * A row with corrects_id must point at an earlier row of this kennel, for the same person, that has no change yet (as
 * Sink.gs does for corrections: two changes of one row would both count). Returns that row when all is well, else null.
 */
function rotaCheckCorrects_(row, records, errors, ctx) {
  if (!row.corrects_id) return null;
  if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return null; }
  var tenant = ctx && ctx.tenant;
  var was = records.filter(function (r) { return r.id === row.corrects_id && (!tenant || r.tenant_id === tenant); })[0];
  if (!was) { errors.corrects_id = 'The row this changes was not found.'; return null; }
  if (records.some(function (r) { return r.corrects_id === row.corrects_id; })) { errors.corrects_id = 'That entry already has a change saved. Change the newer one instead.'; return null; }
  if (was.person_id !== row.person_id) { errors.corrects_id = 'A change must be for the same person.'; return null; }
  return was;
}

/** Lowest above highest. The same words on the round, the staff page and the owner edit. */
function tempPairError_(min, max) {
  if (min !== '' && max !== '' && parseFloat(min) > parseFloat(max)) {
    return 'The lowest reading cannot be higher than the highest reading.';
  }
  return '';
}

/** A reading's camera fields: the "changed" flag only makes sense for a camera reading. */
function checkReadMethod_(row, errors) {
  if (row.camera_value_changed === 'true' && row.read_method !== 'camera' && !errors.read_method) {
    errors.camera_value_changed = 'Only a camera reading can have its number changed.';
  }
}

/** Usual bounds for each breeding rule, so a typo (e.g. 120 months) is caught: [lowest, highest, unit]. Outside them
 *  is a warning, not a stop: confirm_unusual = yes saves it (a council may allow other values). */
var BREEDING_RULE_LIMITS_ = {
  min_dam_age_months:          [6, 48, 'months'],
  max_litters_per_dam:         [1, 20, 'litters'],
  min_months_between_litters:  [1, 36, 'months']
};

/** Permanently not on site (16 Oct, S02-7): sold, owned_by_family, Collected or deceased. Such a dog is never asked to move. */
function permanentlyGone_(row) {
  if (!row) return false;
  var kind = String(row.off_site_kind || '').toLowerCase(), cls = String(row.classification || '').toLowerCase();
  return kind === 'sold' || kind === 'owned_by_family' || kind === 'deceased' || cls === 'collected' || cls === 'deceased';
}

/**
 * Latest occupancy row for a dog: the highest moved_in. A row with no moved_in ranks below any dated row,
 * and a tie goes to the later row in the file. Nothing is ever edited, so "current" is always computed.
 */
function occupancyLatest_(records, subjectId) {
  var best = null, bestKey = '', bestIdx = -1;
  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (r.subject_id !== subjectId) continue;
    var key = r.moved_in || '';
    if (best === null || key > bestKey || (key === bestKey && i >= bestIdx)) { best = r; bestKey = key; bestIdx = i; }
  }
  return best;
}

/**
 * The occupancy row in force for a dog on a day, as the hub reads it (staff/lib/occupancy.js recordOn + rowOn): the
 * latest moved_in on or before the day (no moved_in ranks lowest; a tie goes to the later row), unless its moved_out is
 * before the day. Only a known stay counts: a room, an off-site kind, or collected/deceased. A row with none of these
 * says the room is not known, and a dated stay may be placed over it without changing any other day.
 */
function occupancyStayOn_(rows, day) {
  var best = null, bestKey = '', bestIdx = -1;
  for (var i = 0; i < rows.length; i++) {
    var mi = String(rows[i].moved_in || '').slice(0, 10);
    if (mi && mi > day) continue;
    if (best === null || mi > bestKey || (mi === bestKey && i >= bestIdx)) { best = rows[i]; bestKey = mi; bestIdx = i; }
  }
  if (!best) return null;
  var mo = String(best.moved_out || '').slice(0, 10);
  if (mo && mo < day) return null;
  return (best.area_id || best.off_site_kind || permanentlyGone_(best)) ? best : null;
}

function nextDay_(iso) {
  var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + 1));
  return d.toISOString().slice(0, 10);
}

var OCC_STAY_MAX_DAYS_ = 3660;   // one dated past stay: at most about ten years

/**
 * An OWNER's dated occupancy add (moved_in and/or moved_out sent). Checks it and marks a past stay closed. Returns true
 * when it is a past stay (the usual "already in that room" and "no longer on site" checks do not apply: it never moves
 * the dog). Throws STAY_OVERLAP when it would cover a day the dog already has a stay for.
 */
function occupancyDated_(clean, records, errors, ctx) {
  var today = String(ctx.today || ''), mi = clean.moved_in, mo = clean.moved_out;
  if (!mi) { errors.moved_out = 'A moved-out date needs a moved-in date.'; return true; }
  if (today && mi > today) { errors.moved_in = 'That date is in the future.'; return true; }
  if (mo && mo < mi) { errors.moved_out = 'The moved-out date is before the moved-in date.'; return true; }
  if (mo && today && mo > today) { errors.moved_out = 'That date is in the future.'; return true; }
  var mine = records.filter(function (r) { return r.subject_id === clean.subject_id; });
  var latest = occupancyLatest_(mine, clean.subject_id), lastIn = latest ? String(latest.moved_in || '').slice(0, 10) : '';
  if (latest && !lastIn) { errors.moved_in = 'This dog\'s room on file has no moved-in date, so a dated stay cannot be placed before or after it.'; return true; }
  var clash = null, day;
  if (latest && mi < lastIn) {
    // a past stay: closed, so it is never the latest row and the dog's room stays as it is
    if (!mo) mo = clean.moved_out = mi;
    var n = 0;
    for (day = mi; day <= mo; day = nextDay_(day)) {
      if (++n > OCC_STAY_MAX_DAYS_) { errors.moved_out = 'A past stay can be at most ' + OCC_STAY_MAX_DAYS_ + ' days.'; return true; }
      clash = occupancyStayOn_(mine, day);
      if (clash) throw occupancyClash_(clash, day, clean);
    }
    return true;
  }
  if (latest && mi === lastIn && mi !== today) { errors.moved_in = 'This dog already has a move on that day, so a dated move cannot be placed there.'; return true; }
  // the newest stay: a move as usual (it becomes the dog's room), so it has no moved-out date
  if (mo) { errors.moved_out = 'Only a stay before the dog\'s latest move can have a moved-out date.'; return true; }
  mine.forEach(function (r) {
    var rmo = String(r.moved_out || '').slice(0, 10);
    if (!clash && rmo && rmo >= mi && (r.area_id || r.off_site_kind || permanentlyGone_(r))) clash = r;
  });
  if (clash) throw occupancyClash_(clash, mi, clean);
  return false;
}

function occupancyClash_(row, day, clean) {
  var same = row.area_id && row.area_id === clean.area_id;
  var msg = same ? 'This dog is already recorded in that room on ' + day + '. Nothing was saved.'
    : 'This dog already has a stay recorded on ' + day + ' (' + (row.area_id || row.off_site_kind || 'off site') + '). Nothing was saved.';
  return err_('STAY_OVERLAP', msg, { fields: { moved_in: msg } });
}

/**
 * PROPOSED tables. NOT on the allow-list: the script refuses these files today, whatever switches are set.
 * They are kept here, complete and tested, so a later decision (Q&A slip) is a one-line change:
 * move an entry from PROPOSED_TABLES into TABLES. Until then nothing can write to them.
 */
var PROPOSED_TABLES = {

  // ---------------------------------------------------------------- staff
  // Staff roster. Columns from the `staff` design table. File ABSENT on Drive.
  // Roster changes are OWNER-only and always go through the pending queue.
  staff: {
    key: 'staff',
    file: 'BLD-staff.csv',
    idPrefix: 'stf',
    columns: ['id', 'tenant_id', 'person_id', 'role', 'employment', 'started_on', 'ended_on', 'corrects_id'],
    proposedColumns: ['corrects_id'],
    computedColumns: [],
    lookups: [{ name: 'person', file: 'BLD-person.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: ['OWNER'] },
    alwaysPending: true,
    input: {
      person_id:  { type: 'ref', lookup: 'person', required: true },
      role:       { type: 'text', required: true },
      employment: { type: 'enum', values: ['full_time', 'part_time'], required: true },
      started_on: { type: 'date', required: true },
      ended_on:   { type: 'date' }
    },
    dupKey: ['person_id', 'started_on'], dupTimeCol: null,
    stamp: function () {},
    checkRow: function (row, errors) {
      if (row.ended_on && row.started_on && row.ended_on < row.started_on && !errors.ended_on) {
        errors.ended_on = 'The end date cannot be before the start date.';
      }
    }
  },

  // ================================================================ BLD schema v2 (15 Nov 2026, the owner Q5, Q6, Q8)
  // Designed only. Refused today whatever switches say; promoting one is a one-line move into TABLES plus its own
  // TABLE_ON_ switch, OFF, plus the owner's yes for the live file. Neutral names, plural (13 Nov), S4.15 dates, S4.3 reserved
  // names. Kinds of thing (dose types, certificate kinds, party roles) are row values, never column names.

  // ---------------------------------------------------------------- parties (Q6)
  // Reference lists with permanent ids: vets, practices, makers, suppliers, registries. What a party is TO you
  // (vet, practice, manufacturer...) is a links row (role), dated; never a column. A person in an organisation = a links row.
  parties: {
    key: 'parties',
    file: 'BLD-parties.csv',
    idPrefix: 'pty',
    columns: ['id', 'tenant_id', 'kind', 'name', 'country_iso', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'kind', 'name', 'country_iso', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      kind:        { type: 'enum', values: ['person', 'organisation'], required: true },
      name:        { type: 'text', required: true },   // editable name; the id never changes (Q4)
      country_iso: { type: 'text' },
      note:        { type: 'text' },
      source:      { type: 'text' }
    },
    dupKey: ['kind', 'name'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (!errors.country_iso && row.country_iso !== '' && !/^[A-Z]{2}$/.test(row.country_iso)) errors.country_iso = 'Use the two-letter country code, e.g. GB.';
    }
  },

  // ---------------------------------------------------------------- products (Q5 stock chain)
  // A medicine, vaccine, wormer or any other product given in doses. dose_type is a row value (vaccine, wormer, medicine...).
  products: {
    key: 'products',
    file: 'BLD-products.csv',
    idPrefix: 'prd',
    columns: ['id', 'tenant_id', 'name', 'dose_type', 'maker_party_id', 'form', 'strength', 'unit_id', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'name', 'dose_type', 'maker_party_id', 'form', 'strength', 'unit_id', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'party', file: 'BLD-parties.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      name:           { type: 'text', required: true },
      dose_type:      { type: 'text', required: true },
      maker_party_id: { type: 'ref', lookup: 'party' },
      form:           { type: 'text' },
      strength:       { type: 'text' },
      unit_id:        { type: 'text' },
      note:           { type: 'text' },
      source:         { type: 'text' }
    },
    dupKey: ['name', 'dose_type', 'maker_party_id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) { checkKindKey_(row, errors, 'dose_type', 'vaccine'); }
  },

  // ---------------------------------------------------------------- lots (Q5)
  lots: {
    key: 'lots',
    file: 'BLD-lots.csv',
    idPrefix: 'lot',
    columns: ['id', 'tenant_id', 'product_id', 'batch', 'expires_on', 'quantity', 'unit_id', 'supplier_party_id', 'received_on', 'note', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'product_id', 'batch', 'expires_on', 'quantity', 'unit_id', 'supplier_party_id', 'received_on', 'note', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'product', file: 'BLD-products.csv', idCol: 'id' }, { name: 'party', file: 'BLD-parties.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      product_id:        { type: 'ref', lookup: 'product', required: true },
      batch:             { type: 'text', required: true },
      expires_on:        { type: 'date' },
      quantity:          { type: 'number', required: true },   // as received; what is left = stock_movements, worked out, never stored
      unit_id:           { type: 'text' },
      supplier_party_id: { type: 'ref', lookup: 'party' },
      received_on:       { type: 'date' },
      note:              { type: 'text' }
    },
    dupKey: ['product_id', 'batch'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (!errors.quantity && row.quantity !== '' && Number(row.quantity) <= 0) errors.quantity = 'A lot starts with more than nothing.';
    }
  },

  // ---------------------------------------------------------------- stock_movements (Q5)
  // Every change in a lot: received, given, wasted, returned, counted (row values). Given = written with its dose row.
  stock_movements: {
    key: 'stock_movements',
    file: 'BLD-stock_movements.csv',
    idPrefix: 'stm',
    columns: ['id', 'tenant_id', 'lot_id', 'quantity', 'reason', 'dose_id', 'note', 'at', 'by', 'sign_in_id', 'corrects_id', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'lot_id', 'quantity', 'reason', 'dose_id', 'note', 'at', 'by', 'sign_in_id', 'corrects_id', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'lot', file: 'BLD-lots.csv', idCol: 'id' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      lot_id:      { type: 'ref', lookup: 'lot', required: true },
      quantity:    { type: 'number', required: true },   // + in, - out
      reason:      { type: 'text', required: true },
      dose_id:     { type: 'text' },
      note:        { type: 'text' },
      corrects_id: { type: 'text' }
    },
    dupKey: ['lot_id', 'quantity', 'reason', 'dose_id'], dupTimeCol: 'at',
    stamp: function (row, ctx) { row.at = ctx.nowIso; row.by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      checkKindKey_(row, errors, 'reason', 'given');
      if (!errors.quantity && row.quantity !== '' && Number(row.quantity) === 0) errors.quantity = 'A movement of nothing is not a movement.';
      if (!errors.dose_id && row.dose_id !== '' && !ID_RE_.test(row.dose_id)) errors.dose_id = 'That is not a valid id.';
    }
  },

  // ---------------------------------------------------------------- courses (Q5)
  // SUPERSEDED 1 Dec 2026 (OVERSEER 13, option A): medicine courses are the live table med_course (TABLES, above), with
  // doses on dispense (course_id, planned_at). Kept here only as the record of the Q5 proposal; do not promote it.
  // A planned run of doses of any type (e.g. a two-shot vaccine course). Steps are counted, dates come from the doses.
  courses: {
    key: 'courses',
    file: 'BLD-courses.csv',
    idPrefix: 'crs',
    columns: ['id', 'tenant_id', 'subject_id', 'product_id', 'dose_type', 'steps', 'from_date', 'to_date', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'product_id', 'dose_type', 'steps', 'from_date', 'to_date', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'product', file: 'BLD-products.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id: { type: 'text', required: true },
      product_id: { type: 'ref', lookup: 'product' },
      dose_type:  { type: 'text', required: true },
      steps:      { type: 'count', required: true },
      from_date:  { type: 'date', required: true },
      to_date:    { type: 'date' },
      note:       { type: 'text' },
      source:     { type: 'text' }
    },
    dupKey: ['subject_id', 'dose_type', 'product_id', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      checkKindKey_(row, errors, 'dose_type', 'vaccine');
      if (!errors.subject_id && !ID_RE_.test(row.subject_id)) errors.subject_id = 'That is not a valid id.';
      if (!errors.steps && row.steps !== '' && Number(row.steps) < 1) errors.steps = 'A course has at least one dose.';
      checkDates_(row, errors);
    }
  },

  // ---------------------------------------------------------------- doses (Q5)
  // ONE table for vaccines, wormers and medicines (dose_type is a row value). Ticking a dose writes this row with its lot,
  // and one stock_movements row (reason given). next_due_on feeds the calendar, compliance, jobs and rounds: they read it here.
  doses: {
    key: 'doses',
    file: 'BLD-doses.csv',
    idPrefix: 'dos',
    columns: ['id', 'tenant_id', 'subject_id', 'dose_type', 'product_id', 'lot_id', 'course_id', 'course_step', 'given_at', 'given_by', 'sign_in_id', 'route', 'amount', 'unit_id', 'next_due_on', 'due_source', 'note', 'corrects_id', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'dose_type', 'product_id', 'lot_id', 'course_id', 'course_step', 'given_at', 'given_by', 'sign_in_id', 'route', 'amount', 'unit_id', 'next_due_on', 'due_source', 'note', 'corrects_id', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'product', file: 'BLD-products.csv', idCol: 'id' }, { name: 'lot', file: 'BLD-lots.csv', idCol: 'id', valCol: 'product_id' },
      { name: 'course', file: 'BLD-courses.csv', idCol: 'id', valCol: 'steps' }],
    perms: { add: ['OWNER', 'STAFF'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:  { type: 'text', required: true },
      dose_type:   { type: 'text', required: true },
      product_id:  { type: 'ref', lookup: 'product', required: true },
      lot_id:      { type: 'ref', lookup: 'lot' },
      course_id:   { type: 'ref', lookup: 'course' },
      course_step: { type: 'count' },
      given_at:    { type: 'datetime', required: true },
      route:       { type: 'text' },
      amount:      { type: 'number' },
      unit_id:     { type: 'text' },
      next_due_on: { type: 'date' },
      due_source:  { type: 'text' },
      note:        { type: 'text' },
      corrects_id: { type: 'text' }
    },
    dupKey: ['subject_id', 'product_id', 'given_at', 'corrects_id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.given_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors, lookups) {
      checkKindKey_(row, errors, 'dose_type', 'wormer');
      if (!errors.subject_id && !ID_RE_.test(row.subject_id)) errors.subject_id = 'That is not a valid id.';
      if (!errors.lot_id && row.lot_id !== '' && lookups && lookups.lot && lookups.lot[row.lot_id] !== row.product_id) errors.lot_id = 'That lot is of another product.';
      if (!errors.course_step && row.course_step !== '' && row.course_id === '') errors.course_step = 'A step needs its course.';
      if (!errors.course_step && row.course_step !== '' && row.course_id !== '' && lookups && lookups.course) {
        var steps = Number(lookups.course[row.course_id]);
        if (Number(row.course_step) < 1 || (steps && Number(row.course_step) > steps)) errors.course_step = 'That course has ' + steps + ' doses.';
      }
      if (!errors.next_due_on && row.next_due_on !== '' && !errors.given_at && row.next_due_on < row.given_at.slice(0, 10)) errors.next_due_on = 'Next due cannot be before the dose was given.';
      if (!errors.corrects_id && row.corrects_id !== '' && !ID_RE_.test(row.corrects_id)) errors.corrects_id = 'That is not a valid id.';
    }
  },

  // ---------------------------------------------------------------- prescriptions (Q5)
  // SUPERSEDED 1 Dec 2026 (OVERSEER 13, option A): vet prescriptions become the live table prescription (medicines build
  // PR 3), linked from med_course and dispense by prescription_id. Kept only as the record of the Q5 proposal; do not promote it.
  prescriptions: {
    key: 'prescriptions',
    file: 'BLD-prescriptions.csv',
    idPrefix: 'rx',
    columns: ['id', 'tenant_id', 'subject_id', 'product_id', 'prescriber_party_id', 'instructions', 'from_date', 'to_date', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_id', 'product_id', 'prescriber_party_id', 'instructions', 'from_date', 'to_date', 'note', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'product', file: 'BLD-products.csv', idCol: 'id' }, { name: 'party', file: 'BLD-parties.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_id:          { type: 'text', required: true },
      product_id:          { type: 'ref', lookup: 'product', required: true },
      prescriber_party_id: { type: 'ref', lookup: 'party' },
      instructions:        { type: 'text' },
      from_date:           { type: 'date', required: true },
      to_date:             { type: 'date' },
      note:                { type: 'text' },
      source:              { type: 'text' }
    },
    dupKey: ['subject_id', 'product_id', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors) {
      if (!errors.subject_id && !ID_RE_.test(row.subject_id)) errors.subject_id = 'That is not a valid id.';
      checkDates_(row, errors);
    }
  },

  // ---------------------------------------------------------------- product_dose_bands (Q5)
  // How much by weight: dated rows with a source (no hard-coded doses).
  product_dose_bands: {
    key: 'product_dose_bands',
    file: 'BLD-product_dose_bands.csv',
    idPrefix: 'pdb',
    columns: ['id', 'tenant_id', 'product_id', 'weight_from', 'weight_to', 'weight_unit_id', 'amount', 'unit_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    proposedColumns: ['id', 'tenant_id', 'product_id', 'weight_from', 'weight_to', 'weight_unit_id', 'amount', 'unit_id', 'from_date', 'to_date', 'source', 'set_by', 'set_on'],
    computedColumns: [],
    lookups: [{ name: 'product', file: 'BLD-products.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      product_id:     { type: 'ref', lookup: 'product', required: true },
      weight_from:    { type: 'number' },
      weight_to:      { type: 'number' },
      weight_unit_id: { type: 'text' },
      amount:         { type: 'number', required: true },
      unit_id:        { type: 'text', required: true },
      from_date:      { type: 'date', required: true },
      to_date:        { type: 'date' },
      source:         { type: 'text', required: true }
    },
    dupKey: ['product_id', 'weight_from', 'weight_to', 'from_date'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) {
      if (!errors.weight_to && row.weight_from !== '' && row.weight_to !== '' && Number(row.weight_to) <= Number(row.weight_from)) errors.weight_to = 'The top of the band must be above its bottom.';
      checkDates_(row, errors);
    }
  },

  // ---------------------------------------------------------------- certificate_kinds (Q8)
  // What kinds of certificate there are, per industry (owner rows): e.g. hips, elbows, eyes, gas_safety, fire_risk.
  certificate_kinds: {
    key: 'certificate_kinds',
    file: 'BLD-certificate_kinds.csv',
    idPrefix: 'ckd',
    columns: ['id', 'tenant_id', 'kind_key', 'label', 'issuer_hint', 'grades_shape', 'source', 'set_by', 'set_on'],
    proposedColumns: ['id', 'tenant_id', 'kind_key', 'label', 'issuer_hint', 'grades_shape', 'source', 'set_by', 'set_on'],
    computedColumns: [],
    lookups: [],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      kind_key:     { type: 'text', required: true },
      label:        { type: 'text', required: true },
      issuer_hint:  { type: 'text' },
      grades_shape: { type: 'enum', values: ['none', 'pass_fail', 'grade', 'score', 'pair'] },   // pair = left and right (e.g. hips)
      source:       { type: 'text' }
    },
    dupKey: ['kind_key', 'label'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; },
    checkRow: function (row, errors) { checkKindKey_(row, errors, 'kind_key', 'gas_safety'); }
  },

  // ---------------------------------------------------------------- certificates (Q8)
  // ONE cross-industry table for issued certificates about any record (subject_table + subject_id): an animal's hip
  // score, a building's gas safety check. The file itself is a files row joined by a links row (role certificate).
  // Breed Better reads OFA rows from here. credential / credential_version stay for licences a person or site holds.
  certificates: {
    key: 'certificates',
    file: 'BLD-certificates.csv',
    idPrefix: 'crt',
    columns: ['id', 'tenant_id', 'subject_table', 'subject_id', 'cert_kind_key', 'issuer_party_id', 'number', 'issued_on', 'result', 'grades', 'expires_on', 'note', 'corrects_id', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    proposedColumns: ['id', 'tenant_id', 'subject_table', 'subject_id', 'cert_kind_key', 'issuer_party_id', 'number', 'issued_on', 'result', 'grades', 'expires_on', 'note', 'corrects_id', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'],
    computedColumns: [],
    lookups: [{ name: 'cert_kind', file: 'BLD-certificate_kinds.csv', idCol: 'kind_key' }, { name: 'party', file: 'BLD-parties.csv', idCol: 'id' }],
    perms: { add: ['OWNER'], correct: [] },
    noCorrect: true,
    alwaysPending: false,
    defaultMode: 'direct',
    input: {
      subject_table:   { type: 'text', required: true },
      subject_id:      { type: 'text', required: true },
      cert_kind_key:   { type: 'text', required: true },
      issuer_party_id: { type: 'ref', lookup: 'party' },
      number:          { type: 'text' },
      issued_on:       { type: 'date', required: true },
      result:          { type: 'text' },
      grades:          { type: 'text' },   // as printed, e.g. 4/5 or Excellent; shape from the kind row
      expires_on:      { type: 'date' },
      note:            { type: 'text' },
      corrects_id:     { type: 'text' },
      source:          { type: 'text' }
    },
    dupKey: ['subject_table', 'subject_id', 'cert_kind_key', 'issued_on', 'number', 'corrects_id'], dupTimeCol: null,
    stamp: function (row, ctx) { row.set_on = ctx.nowIso; row.set_by = ctx.whoId || ctx.who; row.created_at = ctx.nowIso; },
    checkRow: function (row, errors, lookups) {
      if (!errors.subject_table && !/^[a-z][a-z0-9_]{1,39}$/.test(row.subject_table)) errors.subject_table = 'Use the table\'s name, e.g. subjects or areas.';
      if (!errors.subject_id && !ID_RE_.test(row.subject_id)) errors.subject_id = 'That is not a valid id.';
      if (!errors.cert_kind_key && lookups && lookups.cert_kind && !lookups.cert_kind[row.cert_kind_key]) errors.cert_kind_key = 'No certificate kind with that name. Add it to the kinds first.';
      if (!errors.expires_on && row.expires_on !== '' && !errors.issued_on && row.expires_on < row.issued_on) errors.expires_on = 'It cannot expire before it was issued.';
      if (!errors.corrects_id && row.corrects_id !== '' && !ID_RE_.test(row.corrects_id)) errors.corrects_id = 'That is not a valid id.';
    }
  }
};

/** A kind word sent as a row value (dose_type, reason, kind_key): lower case, never free text. */
/** Breed Better set-up (S1): set_on is a UTC date-time ending in Z (master BLD-SCHEMA section 14, 13 Nov 21:4x: datetime stored UTC). */
function setupUtc_(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? String(iso || '') : d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
/** Breed Better set-up (S1): a to_date is not before the row's own start date. */
function setupDates_(row, errors, fromCol) {
  if (!errors.to_date && row.to_date && row[fromCol] && row.to_date < row[fromCol]) errors.to_date = 'The end date cannot be before the start date.';
}
/** Breed Better set-up (S1): a key is a short lower-case name the versions of one check (or section) share. */
function setupKey_(row, errors) {
  if (!errors.key && row.key && !/^[a-z0-9][a-z0-9_\-]{0,39}$/.test(row.key)) errors.key = 'Use lower-case letters, numbers and _ only.';
}
/** field=value pairs joined by ; (the calculator's evidence_match and applies_to form). */
function setupPairs_(v) {
  return String(v).split(';').every(function (p) { var at = p.indexOf('='); return at > 0 && at < p.length - 1 && /^[A-Za-z][A-Za-z0-9_]*$/.test(p.slice(0, at).trim()); });
}
/**
 * Breed Better set-up (S1), the append-only rules shared by the four tables:
 *  - corrects_id hides one earlier row of the same table, once, with a change_reason (3+ characters);
 *  - a change_reason with no corrects_id is refused;
 *  - two live versions of one key from the same date are refused (amend the first instead);
 *  - a removal (end_reason) needs a live row of that key to remove, when the table has keys.
 */
var VIS_SHAREABLE_ = ['records', 'grades', 'due_dates', 'must_pass'];
var VIS_NEVER_SHARED_ = ['points', 'target', 'ranking', 'notes', 'programme'];
var VIS_NEVER_AUDIENCE_ = ['aud-staff', 'aud-admin', 'aud-platform'];
/* HARD LOCK (overseer ruling A, 4 Dec 2026), not switch-dependent: the permissions file is append-only for every path.
   No edit, archive, delete or replace of any row, ever; and an appended row must be a score_view row for an outside
   viewer. A staff, owner or platform row (they decide what a staff code may read) can never be written by the script. */
var APPEND_ONLY_FILES_ = ['BLD-field_visibility.csv', 'BLD-subject_status.csv'];
function appendOnly_(title) { return APPEND_ONLY_FILES_.indexOf(String(title || '')) >= 0; }
function visRowRefused_(title, header, values) {
  if (String(title || '') !== 'BLD-field_visibility.csv') return false;
  var a = header.indexOf('audience_id'), t = header.indexOf('table_name');
  var aud = a < 0 ? '' : String(values[a] || '').trim(), tab = t < 0 ? '' : String(values[t] || '').trim();
  return !aud || VIS_NEVER_AUDIENCE_.indexOf(aud) >= 0 || tab !== 'score_view';
}
function setupAgainst_(row, records, errors, what, keyCol) {
  var hidden = {};
  records.forEach(function (r) { if (r.corrects_id) hidden[r.corrects_id] = true; });
  var fromCol = row.from_date !== undefined ? 'from_date' : 'effective_from';
  // R5: remove means end. An end is a new row naming the live row it ends (corrects_id), with its to_date and a reason.
  if (row.end_reason && !row.to_date && !errors.to_date) errors.to_date = 'Say the last day it applies.';
  if (row.end_reason && !row.corrects_id && !errors.corrects_id) errors.corrects_id = 'Say which ' + what + ' this ends.';
  if (!row.corrects_id) {
    if (row.change_reason) errors.change_reason = 'Say which ' + what + ' row this hides.';
    if (keyCol && row[keyCol]) {
      var same = records.filter(function (r) { return r[keyCol] === row[keyCol] && (r.scheme_id || '') === (row.scheme_id || '') && !hidden[r.id] && !r.corrects_id; });
      if (!errors[fromCol] && same.some(function (r) { return (r[fromCol] || '') === row[fromCol]; })) errors[fromCol] = 'There is already a version from that date. Amend it instead.';
    }
    return;
  }
  if (!ID_RE_.test(row.corrects_id)) { errors.corrects_id = 'That is not a valid id.'; return; }
  var orig = records.filter(function (r) { return r.id === row.corrects_id; })[0];
  if (!orig) errors.corrects_id = 'That ' + what + ' row was not found.';
  else if (hidden[row.corrects_id]) errors.corrects_id = 'That row has already been amended. Amend the newer one.';
  else if (keyCol && orig[keyCol] && row[keyCol] && orig[keyCol] !== row[keyCol]) errors.corrects_id = 'That row is for another ' + what + '.';
}
function checkKindKey_(row, errors, col, eg) {
  if (!errors[col] && row[col] !== '' && !/^[a-z][a-z0-9_]{1,39}$/.test(row[col])) errors[col] = 'Use lower-case letters, numbers and underscores, e.g. ' + eg + '.';
}
/** S4.15: to_date, when given, is not before from_date. */
function checkDates_(row, errors) {
  if (!errors.to_date && row.to_date && row.from_date && row.to_date < row.from_date) errors.to_date = 'The end date cannot be before the start date.';
}

/**
 * RETIRED tables. Kept for the record, never written to, refused like the proposed ones. Nothing was deleted.
 * round_event (16 Oct 2026, the owner): replaced by occupancy_check (now on the allow-list, own switch) + the live occupancy table.
 */
var RETIRED_TABLES = {

  // ---------------------------------------------------------------- round_event
  // Placement / cabin-access log from "The round". DESIGN ONLY: not in the BLD design,
  // not on Drive. Proposed by this job. Switched off until the owner creates the file.
  round_event: {
    key: 'round_event',
    file: 'BLD-round_event.csv',
    idPrefix: 'rnd',
    columns: [
      'id', 'tenant_id',
      'round_date', 'area_id', 'subject_id', 'event_type', 'access_type',
      'recorded_by', 'recorded_at', 'corrects_id'
    ],
    proposedColumns: ['round_date', 'area_id', 'subject_id', 'event_type', 'access_type',
                      'recorded_by', 'recorded_at', 'corrects_id'],
    computedColumns: [],
    lookups: [
      { name: 'area', file: 'BLD-area.csv', idCol: 'id' },
      { name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }
    ],
    perms: { add: ROLE_ALL, correct: ROLE_ALL },
    alwaysPending: false,
    input: {
      round_date:  { type: 'date', required: true },
      area_id:     { type: 'ref', lookup: 'area', required: true },
      subject_id:  { type: 'ref', lookup: 'subject' },
      event_type:  { type: 'enum', values: ['placed', 'removed', 'access_set'], required: true },
      access_type: { type: 'enum', values: ['free', 'limited'] }
    },
    dupKey: ['round_date', 'area_id', 'subject_id', 'event_type', 'access_type'], dupTimeCol: 'recorded_at',
    stamp: function (row, ctx) { row.recorded_at = ctx.nowIso; row.recorded_by = ctx.who; },
    checkRow: function (row, errors) {
      if ((row.event_type === 'placed' || row.event_type === 'removed') && !row.subject_id && !errors.subject_id) {
        errors.subject_id = 'Say which dog was placed or removed.';
      }
      if (row.event_type === 'access_set' && !row.access_type && !errors.access_type) {
        errors.access_type = 'Say whether the flap was free or limited.';
      }
    }
  }
};

/** dogId:not_here | dogId:concern[:words] | dogId:note[:words]. Words are optional (the owner 17 Dec 2026). Returns the cleaned text. */
function checkExceptions_(raw, errors, lookups) {
  var parts = String(raw || '').split('|'), out = [], seen = {}, i;
  for (i = 0; i < parts.length; i++) {
    var bit = parts[i].trim();
    if (!bit) continue;
    var bits = bit.split(':'), id = bits[0].trim(), kind = String(bits[1] || '').trim(), text = bits.slice(2).join(':').trim();
    if (!ID_RE_.test(id)) { errors.exceptions = 'Each exception starts with the dog\'s id.'; return raw; }
    if (kind !== 'not_here' && kind !== 'concern' && kind !== 'note') { errors.exceptions = 'An exception is not here, a concern, or a note.'; return raw; }
    if (seen[id]) { errors.exceptions = 'A dog can only have one exception on a round.'; return raw; }
    if (lookups && lookups.subject && !lookups.subject[id]) { errors.exceptions = 'That dog was not found.'; return raw; }
    seen[id] = 1;
    out.push(text ? (id + ':' + kind + ':' + text) : (id + ':' + kind));
  }
  return out.join('|');
}

/** The check_type row in force on a day (latest effective_from on or before it, still active). */
function checkTypeInForce_(records, typeKey, day) {
  var best = null;
  (records || []).forEach(function (r) {
    if (r.type_key !== typeKey || !r.effective_from || r.effective_from > day) return;
    if (!best || r.effective_from >= best.effective_from) best = r;
  });
  if (best && String(best.active).toLowerCase() === 'false') return null;
  return best;
}

/** Why this check cannot be print-only, or ''. Medicines, incidents, required evidence, and yearly vet, fitness or screening. */
function checkPrintBan_(type) {
  if (!type) return '';
  if (String(type.evidence || '') === 'required') return 'Evidence is required, so this check cannot be print only.';
  var blob = (String(type.type_key || '') + ' ' + String(type.label || '')).toLowerCase();
  if (/\bmedicine\b|medicines/.test(blob) || blob.indexOf('medicine') >= 0) return 'Medicines cannot be print only.';
  if (blob.indexOf('incident') >= 0) return 'Incidents cannot be print only.';
  var every = parseInt(type.every_days, 10), freq = String(type.frequency || '').toLowerCase();
  var yearly = (every >= 300) || /year|annual/.test(freq);
  if (yearly && /vet|fitness|screen/.test(blob)) return 'A yearly vet, fitness or screening check cannot be print only.';
  return '';
}

/** Whole days between checks. Blank = as needed (no floor). A bigger number is less often. */
function checkEvery_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!/^\d+$/.test(s)) return null;
  var n = parseInt(s, 10);
  return n > 0 ? n : null;
}

/** Resolve a table key or an exact file name to a spec. Anything else is refused. */
function specFor_(keyOrFile) {
  var k;
  for (k in TABLES) {
    if (!Object.prototype.hasOwnProperty.call(TABLES, k)) continue;
    if (TABLES[k].key === keyOrFile || TABLES[k].file === keyOrFile) return TABLES[k];
  }
  return null;
}

/** The complete list of file names the sink can ever write to (proposed tables are NOT in it). */
function allowedFiles_() {
  var out = [BLD.PENDING_FILE].concat(inspectFiles_()).concat(dogcardFiles_()).concat(codeRegisterFiles_()).concat(visitFiles_()).concat(linksFiles_()).concat(editFiles_()).concat(scoresFiles_());   // each extra list is empty until its own switch is on
  for (var k in TABLES) if (Object.prototype.hasOwnProperty.call(TABLES, k) && out.indexOf(TABLES[k].file) < 0) out.push(TABLES[k].file);
  return out;
}

/**
 * Lists a staff code may READ, through the read action (Read.gs), and only as far as BLD-field_visibility.csv allows.
 * `vis` is the table_name used in BLD-field_visibility.csv rows. authorCol/dateCol let a row rule such as
 * own_rows_days<=14 work; a table without them cannot be narrowed that way (such a rule is refused, not guessed).
 */
var READABLE = {
  area:            { file: 'BLD-area.csv',            vis: 'area',            authorCol: '',            dateCol: '' },
  subject:         { file: 'BLD-subject.csv',         vis: 'subject',         authorCol: '',            dateCol: '' },
  subject_status:  { file: 'BLD-subject_status.csv',  vis: 'subject_status',  authorCol: '',            dateCol: '' },
  occupancy:       { file: 'BLD-occupancy.csv',       vis: 'occupancy',       authorCol: '',            dateCol: '' },
  area_reading:    { file: 'BLD-area_reading.csv',    vis: 'area_reading',    authorCol: 'taken_by',    dateCol: 'taken_at' },
  occupancy_check: { file: 'BLD-occupancy_check.csv', vis: 'occupancy_check', authorCol: 'confirmed_by', dateCol: 'confirmed_at' },
  breeding_rule:   { file: 'BLD-breeding_rule.csv',   vis: 'breeding_rule',   authorCol: 'set_by',      dateCol: 'set_at', keyCol: 'rule_key' },   // keyCol: a key_prefix=job. row-rule shows only those settings
  code_register:   { file: 'BLD-code_register.csv',   vis: 'code_register',   authorCol: '',            dateCol: '' },   // who has a code: never a code or hash
  code_vaults:     { file: 'BLD-code_vaults.csv',     vis: 'code_vaults',     authorCol: '',            dateCol: '' },   // sealed hex only (vault page); aud-admin rows only
  guest_reading:   { file: 'BLD-guest_reading.csv',   vis: 'guest_reading',   authorCol: 'taken_by',    dateCol: 'taken_at' },
  check_type:      { file: 'BLD-check_type.csv',      vis: 'check_type',      authorCol: 'set_by',      dateCol: 'set_at' },
  check_log:       { file: 'BLD-check_log.csv',       vis: 'check_log',       authorCol: 'taken_by',    dateCol: 'taken_at', keepLatest: true },
  // 1 Dec 2026 (medicines PR 2b): staff phones show course doses due today (The Board). Read only as far as visibility
  // rows allow; the planned rows are aud-staff: med_course all rows, dispense rows_days<=14.
  med_course:      { file: 'BLD-med_course.csv',      vis: 'med_course',      authorCol: 'set_by',      dateCol: 'set_at' },
  dispense:        { file: 'BLD-dispense.csv',        vis: 'dispense',        authorCol: 'given_by',    dateCol: 'given_on' },
  // 3 Dec 2026 (feeding PR 1): what each dog eats, for staff feeding sheets. Read only as far as visibility rows allow.
  diet:            { file: 'BLD-diet.csv',            vis: 'diet',            authorCol: 'set_by',      dateCol: 'set_at' },
  feed_products:   { file: 'BLD-feed_products.csv',   vis: 'feed_products',   authorCol: 'set_by',      dateCol: 'set_on' },
  feeding_plans:   { file: 'BLD-feeding_plans.csv',   vis: 'feeding_plans',   authorCol: 'set_by',      dateCol: 'set_on' },
  feeding_plan_lines: { file: 'BLD-feeding_plan_lines.csv', vis: 'feeding_plan_lines', authorCol: 'set_by', dateCol: 'set_on' },
  check_setting:   { file: 'BLD-check_setting.csv',   vis: 'check_setting',   authorCol: 'set_by',      dateCol: 'set_at' },
  retention_setting: { file: 'BLD-retention_setting.csv', vis: 'retention_setting', authorCol: 'set_by', dateCol: 'set_on' },
  check_field:     { file: 'BLD-check_field.csv',     vis: 'check_field',     authorCol: 'set_by',      dateCol: 'set_at' },
  check_value:     { file: 'BLD-check_value.csv',     vis: 'check_value',     authorCol: '',            dateCol: '' },
  qr_tag:          { file: 'BLD-qr_tag.csv',          vis: 'qr_tag',          authorCol: '',            dateCol: '' },
  area_capacity:   { file: 'BLD-area_capacity.csv',   vis: 'area_capacity',   authorCol: '',            dateCol: '' },
  area_access:     { file: 'BLD-area_access.csv',     vis: 'area_access',     authorCol: '',            dateCol: '' },
  litter:          { file: 'BLD-litter.csv',          vis: 'litter',          authorCol: '',            dateCol: '' },
  // health results (12 Nov 2026, for inspector links; staff and owner still need visibility rows, none planned)
  health_screen:   { file: 'BLD-health_screen.csv',   vis: 'health_screen',   authorCol: '',            dateCol: '' },
  fit_to_breed:    { file: 'BLD-fit_to_breed.csv',    vis: 'fit_to_breed',    authorCol: '',            dateCol: '' },
  // 12 Nov 2026 (DOGCARD): the kennel print card shows Colour and Microchip. Read only as far as visibility rows
  // allow; the planned rows are for aud-admin (the owner) only.
  coat_colour:     { file: 'BLD-coat_colour.csv',     vis: 'coat_colour',     authorCol: '',            dateCol: '' },
  coat_pattern:    { file: 'BLD-coat_pattern.csv',    vis: 'coat_pattern',    authorCol: '',            dateCol: '' },
  nose_pigment:    { file: 'BLD-nose_pigment.csv',    vis: 'nose_pigment',    authorCol: '',            dateCol: '' },
  microchip:       { file: 'BLD-microchip.csv',       vis: 'microchip',       authorCol: '',            dateCol: '' },
  // temperature limits by age (and, if area_id is filled, for one room): rows the owner enters, read by the staff page
  temperature_band: { file: 'BLD-temperature_band.csv', vis: 'temperature_band', authorCol: '',          dateCol: '' },
  sensor_reading:  { file: 'BLD-sensor_reading.csv',  vis: 'sensor_reading',  authorCol: 'taken_by',    dateCol: 'taken_at' },
  thermometer:     { file: 'BLD-thermometer.csv',     vis: 'thermometer',     authorCol: 'made_by',     dateCol: 'made_at' },
  requirement:     { file: 'BLD-requirement.csv',     vis: 'requirement',     authorCol: 'set_by',      dateCol: 'set_on' },
  area_link:       { file: 'BLD-area_link.csv',       vis: 'area_link',       authorCol: 'set_by',      dateCol: 'set_on' },
  // the owner types rows here in the Sheet (over_capacity_action = refuse or reason); no row = a reason is required
  capacity_setting: { file: 'BLD-capacity_setting.csv', vis: 'capacity_setting', authorCol: '',          dateCol: '' },
  // 12 Nov 2026 (the owner): size is worked out from the latest weight, never kept as its own field. The room scan needs
  // the weights to do that; read only as far as visibility rows allow (one row: table_name weight, staff, all rows).
  weight:          { file: 'BLD-weight.csv',          vis: 'weight',          authorCol: '',            dateCol: 'performed_on' },
  // 13 Nov 2026 (DOGCARD): BFFs / Fren. links between two dogs; read only as far as visibility rows allow
  subject_link:    { file: 'BLD-subject_link.csv',    vis: 'subject_link',    authorCol: 'set_by',      dateCol: 'set_at' },
  subject_video:   { file: 'BLD-subject_video.csv',   vis: 'subject_video',   authorCol: '',            dateCol: 'created_at' },
  // 14 Nov 2026 (ITEMS): the item list and its kinds, read only as far as visibility rows allow (staff phones read items to open an item's tests)
  items:           { file: 'BLD-items.csv',           vis: 'items',           authorCol: 'created_by',  dateCol: 'created_at' },
  item_kinds:      { file: 'BLD-item_kinds.csv',      vis: 'item_kinds',      authorCol: 'set_by',      dateCol: 'set_on' },
  links:           { file: 'BLD-links.csv',           vis: 'links',           authorCol: 'set_by',      dateCol: 'set_on', joinList: true, keyCol: 'role' },   // keyCol: key_in=member_of shows staff only dog groups
  // 22 Nov 2026 (DOGCARD, the owner: printed dog cards showed an empty Photo box): the files a main-photo link points at,
  // read only as far as visibility rows allow (owner print rows exist; no staff rows)
  files:           { file: 'BLD-files.csv',           vis: 'files',           authorCol: 'set_by',      dateCol: 'set_on', joinList: true },
  // 20 Dec 2026 (rota PR 2): personCol lets a self_rows rule show a phone its own rows. Staff: self_rows on
  // duty_assignment; self_rows&key_in=holiday and no note column on leave. Managers: person:<code id> rows, all rows.
  duty_assignment: { file: 'BLD-duty_assignment.csv', vis: 'duty_assignment', authorCol: 'set_by', dateCol: 'set_at', personCol: 'person_id' },
  leave:           { file: 'BLD-leave.csv',           vis: 'leave',           authorCol: 'set_by',      dateCol: 'set_at', personCol: 'person_id', keyCol: 'leave_type' }
};

/* TEMPERATURE COMPLIANCE ON SAVE (3 Dec 2026, owner request 3: "out-of-range temps trigger no action"). Each room reading
 * is judged as it is saved, by the same rule the staff page shows (cdhub/staff/modules/temperature/module.js limitFor and
 * cdhub/staff/lib/temp-judge.js, the owner's "Temps A" of 17 Nov 2026), and the four computed columns are filled:
 *   applied_limit_id     the BLD-temperature_band row that applied (in force on the reading's day; the youngest dog in
 *                        the room that day picks the age row; a row for this room beats one for every room)
 *   in_range             N when the room or the bed spot is outside it (below, over, or a puppy bed spot out), else Y
 *   compliant            N only for a breach: below the room minimum, or a puppy bed spot outside its row. Over the room
 *                        maximum is cooling action, not a breach (temp-judge.js), so it stays Y
 *   mitigation_required  Y whenever in_range is N (the staff page asks "What was done?" for each of these), else N
 * A room-empty row, a row with no reading, or no band row that fits leaves all four blank. Judging never stops a save.
 * The rooms' dogs are counted once and kept under the change times of the three files they come from (TEMP YOUNG BY
 * CHANGE TIME below), so a round of readings, or the first one of the morning after the warm-up, reads them once. */
var TEMP_BAND_FILE_ = 'BLD-temperature_band.csv', TEMP_YOUNG_KEEP_S_ = 21600;
// TEMP YOUNG BY CHANGE TIME (8 Dec 2026, overseer; live 1.5.43: the first room reading of the morning took 11.3 s, 5.2 s
// of it counting the rooms' dogs again from three whole files because the count was kept only 5 minutes, and a dog's
// details or status changed inside those 5 minutes were not seen). The count is now kept up to 6 hours under the change
// times of occupancy, subject and subject_status, the same rule as the lookup sets: it is used only when all three
// change times are had and match; any change, or any change time that cannot be had, counts again. A write by this
// script to any of the three clears today's count at once; the warm-up (Admin.gs 9) counts today ahead of the first save.
var TEMP_YOUNG_FILES_ = ['BLD-occupancy.csv', 'BLD-subject.csv', 'BLD-subject_status.csv'];
/** The three files' change times joined, or null when any of them cannot be had (the count is then made again). */
function tempYoungAt_() {
  try {
    return TEMP_YOUNG_FILES_.map(function (t) { var f = store_findOne_(t); return f ? store_changeTime_(t, f) : 'none'; }).join('|');
  } catch (e) { return null; }
}
// MOVED WHILE WAITING (1.5.68, overseer; live 1.5.66 09:41:28: a room reading came 2 s after a room move and waited 1.4 s
// for the lock; harness drill: a move saved between the read-ahead and the lock was not seen, and the reading was judged
// on the rooms as they were before the move). The read-ahead notes the three files' write marks (lkgen, set by every
// write of this script before the row is written). Inside the lock they are read again in one cache trip. A mark that
// moved (a room move, a dog's details or status saved meanwhile, by another save or earlier in this list) means the
// dogs are counted again from the files for the rest of this save: not from the kept count, not from this save's earlier
// copies, and that count is not kept (the writer clears today's count after its own lock).
// The marks are read inside the lock in the same cache trip as the save's own resend check (tempYoungMarkKeys_ and
// tempYoungSeen_, Sink.gs), so this adds no trip; a write by this save later in the lock updates what was seen.
var TEMP_YOUNG_GEN_ = null, TEMP_YOUNG_FRESH_ = null, TEMP_YOUNG_SEEN_ = null;
function tempYoungGens_(fromMemo) {
  var keys = TEMP_YOUNG_FILES_.map(function (t) { return 'lkgen:' + t; }), got = null;
  if (fromMemo && CMEMO_ && keys.every(function (k) { return Object.prototype.hasOwnProperty.call(CMEMO_, k); })) got = CMEMO_;
  else { try { got = CacheService.getScriptCache().getAll(keys) || {}; } catch (e) { return null; } }
  return keys.map(function (k) { return got[k] || '0'; }).join('|');
}
/** Read-ahead: the marks the rooms' dogs are read under (once per save). */
function tempYoungNote_() { if (READ_ONCE_ && TEMP_YOUNG_GEN_ === null) TEMP_YOUNG_GEN_ = tempYoungGens_(true); }
/** The mark keys to add to the in-lock resend check (none when no reading was read ahead in this save). */
function tempYoungMarkKeys_() { return TEMP_YOUNG_GEN_ === null ? [] : TEMP_YOUNG_FILES_.map(function (t) { return 'lkgen:' + t; }); }
/** What that trip returned for the mark keys (got: the getAll answer; null when the trip failed). */
function tempYoungSeen_(got) {
  if (TEMP_YOUNG_GEN_ === null || !got) return;
  TEMP_YOUNG_SEEN_ = {};
  TEMP_YOUNG_FILES_.forEach(function (t) { TEMP_YOUNG_SEEN_['lkgen:' + t] = got['lkgen:' + t] || '0'; });
}
/** Inside the lock: a mark moved (or cannot be read) since the read-ahead, so this save counts again from the files. */
function tempYoungCheck_() {
  if (TEMP_YOUNG_GEN_ === null) return;
  var t0 = Date.now(), now = TEMP_YOUNG_SEEN_ ? TEMP_YOUNG_FILES_.map(function (t) { return TEMP_YOUNG_SEEN_['lkgen:' + t]; }).join('|') : tempYoungGens_(false);
  if (!TEMP_YOUNG_SEEN_) timing_('in_young_marks', Date.now() - t0);   // only when the shared trip did not carry them
  if (now !== null && now === TEMP_YOUNG_GEN_) return;
  TEMP_YOUNG_FILES_.forEach(function (t) { store_forget_(t); if (LKAT_) delete LKAT_[t]; });
  if (now !== null) TEMP_YOUNG_GEN_ = now;
  TEMP_YOUNG_FRESH_ = {};
  timing_('young_recount', 1);
}
/** The three files' write marks joined (WRITE MARKS ON KEPT COPIES, Store.gs), or null when one cannot be had. */
function tempYoungMarks_() {
  var m = TEMP_YOUNG_FILES_.map(function (t) { return store_markOf_(t); });
  return m.indexOf(null) >= 0 ? null : m.join('|');
}
/** A save to this table changes who is in which room, or a dog's details or status. */
function tempYoungTouched_(table) { var sp = TABLES[table]; return !!sp && TEMP_YOUNG_FILES_.indexOf(sp.file) >= 0; }
var TEMP_GONE_KIND_ = { sold: true, owned_by_family: true, deceased: true }, TEMP_GONE_STATE_ = { sold: true, collected: true, deceased: true };

function tempNum_(v) { if (v === '' || v === null || v === undefined) return null; var s = String(v).trim(); return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null; }

/** temp-judge.js judge(), the same rule: 'ok' | 'cold' | 'warm' | 'spotcold' | 'spothot' | 'nospot' | 'unknown'. */
function tempJudge_(r, band, adult, puppy) {
  var lo = tempNum_(r && r.min), hi = tempNum_(r && r.max), sp = tempNum_(r && r.spot);
  puppy = !!(puppy && band && adult && band !== adult);
  var roomRow = puppy ? adult : (band || adult);
  if (!roomRow) return 'unknown';
  var room = lo !== null && lo < roomRow.min ? 'cold' : (hi !== null && hi > roomRow.max ? 'warm' : 'ok');
  if (room === 'cold') return 'cold';
  if (puppy) {
    if (sp === null) return room === 'warm' ? 'warm' : 'nospot';
    if (sp < band.min) return 'spotcold';
    if (sp > band.max) return 'spothot';
  }
  return room;
}

/** module.js limitFor(): the band for one room on a day from the rows in force and the youngest dog's age in days. */
function tempLimitFor_(areaId, bands, young, day) {
  bands = rowsInForce_(bands || [], day);
  if (!bands.length) return null;
  var fits = bands.filter(function (b) {
    if (b.area_id && b.area_id !== areaId) return false;
    var from = tempNum_(b.age_from_days), to = tempNum_(b.age_to_days), lo = tempNum_(b.min_temp), hi = tempNum_(b.max_temp);
    if (lo === null || hi === null) return false;
    if (from === null && to === null) return true;
    if (young === null) return to === null;
    return young >= (from || 0) && (to === null || young <= to);
  });
  if (!fits.length) return null;
  fits.sort(function (a, b) { return (b.area_id ? 1 : 0) - (a.area_id ? 1 : 0) || (tempNum_(b.age_from_days) || 0) - (tempNum_(a.age_from_days) || 0) || String(b.from_date || '').localeCompare(String(a.from_date || '')); });
  var f = fits[0];
  var adult = bands.filter(function (b) { return (!b.area_id || b.area_id === areaId) && tempNum_(b.age_to_days) === null && tempNum_(b.min_temp) !== null && tempNum_(b.max_temp) !== null; })
    .sort(function (a, b) { return (b.area_id ? 1 : 0) - (a.area_id ? 1 : 0) || String(b.from_date || '').localeCompare(String(a.from_date || '')); })[0];
  var band = { min: tempNum_(f.min_temp), max: tempNum_(f.max_temp) };
  var puppy = tempNum_(f.age_to_days) !== null && !!adult && adult !== f;
  return { id: f.id || '', band: band, adult: adult ? (adult === f ? band : { min: tempNum_(adult.min_temp), max: tempNum_(adult.max_temp) }) : null, puppy: puppy };
}

/** Age in whole days on `day` (YYYY-MM-DD) from a date of birth, or null. */
function tempAgeDays_(dob, day) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dob || '')) return null;
  return Math.floor((Date.parse(day.slice(0, 10) + 'T00:00:00Z') - Date.parse(String(dob).slice(0, 10) + 'T00:00:00Z')) / 86400000);
}

/** {areaId: youngest age in days} for the dogs on site in each room on `day`, as the staff page's daily list counts them
 *  (staff/lib/occupancy.js dailyList: not sold/collected/deceased, not away, the stay in force that day). Kept under the
 *  three files' change times (TEMP YOUNG BY CHANGE TIME). */
function tempYoungest_(tenant, day, renew) {
  if (TEMP_YOUNG_FRESH_) {   // MOVED WHILE WAITING: counted from the files, once per day per save, never kept
    if (!Object.prototype.hasOwnProperty.call(TEMP_YOUNG_FRESH_, day)) TEMP_YOUNG_FRESH_[day] = tempYoungCount_(tenant, day);
    return TEMP_YOUNG_FRESH_[day];
  }
  var cache = null, key = 'tempyoung:' + day, at = tempYoungAt_(), g = tempYoungMarks_();   // 1.5.69: marks before the read
  try {
    cache = CacheService.getScriptCache();
    var hit = at && cache && cache.get(key), o = hit ? JSON.parse(hit) : null;
    if (o && o.at === at && g !== null && (o.g || '0|0|0') === g && o.out && typeof o.out === 'object') {
      // 1.5.66 (overseer yes; live 08:03Z young_ms 5.1 s after 0.4 s at 04:03): a hit was never put again, so the count
      // lapsed 6 hours after it was made and every second warm-up counted again. The warm-up (renew) keeps it 6 more
      // hours, same change times; a save never re-puts it.
      if (renew) { try { cache.put(key, hit, 21600); } catch (e2) { /* only a speed-up */ } }
      return o.out;
    }
  } catch (e) { cache = null; }
  var out = tempYoungCount_(tenant, day);
  try { if (cache && at && g !== null) cache.put(key, JSON.stringify({ at: at, g: g, out: out }), TEMP_YOUNG_KEEP_S_); } catch (e) { /* only a speed-up */ }
  return out;
}
/** The youngest dog's age in days per room on that day, counted from the three files. */
function tempYoungCount_(tenant, day) {
  var occ = store_readOnce_(TABLES.occupancy.file, false), subj = store_readOnce_('BLD-subject.csv', false), st = store_readOnce_('BLD-subject_status.csv', false);
  var mine = function (f) { return f ? f.records.filter(function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; }) : []; };
  var state = {}, byDog = {}, out = {};
  mine(st).forEach(function (s) { state[s.subject_id] = String(s.state || '').toLowerCase(); });
  mine(occ).forEach(function (r) { if (r.subject_id) (byDog[r.subject_id] = byDog[r.subject_id] || []).push(r); });
  mine(subj).forEach(function (s) {
    var stt = state[s.id];
    if (stt !== undefined && TEMP_GONE_STATE_[stt]) return;
    if (stt === 'off_site_temp') return;                                     // away: not counted in the room
    var best = null, bestKey = '', rows = byDog[s.id] || [];
    for (var i = 0; i < rows.length; i++) {
      var mi = String(rows[i].moved_in || '').slice(0, 10);
      if (mi && mi > day) continue;
      if (best === null || mi >= bestKey) { best = rows[i]; bestKey = mi; }
    }
    if (!best || !best.area_id) return;
    var kind = String(best.off_site_kind || '').toLowerCase(), cls = String(best.classification || '').toLowerCase();
    if (TEMP_GONE_KIND_[kind] || cls === 'collected' || cls === 'deceased' || kind === 'temporary') return;
    var mo = String(best.moved_out || '').slice(0, 10);
    if (mo && mo < day) return;
    var a = tempAgeDays_(s.dob, day);
    if (a === null || a < 0) return;
    if (!Object.prototype.hasOwnProperty.call(out, best.area_id) || a < out[best.area_id]) out[best.area_id] = a;
  });
  return out;
}
/** A room move or a dog's details changed: the next reading counts the rooms' dogs again. */
function tempYoungestForget_(day) { try { CacheService.getScriptCache().remove('tempyoung:' + day); } catch (e) { /* a changed file still counts again */ } }

/** Fills the four computed columns on an area_reading row (see above). Never throws. */
function tempJudgeRow_(row, tenant) {
  ['applied_limit_id', 'in_range', 'compliant', 'mitigation_required'].forEach(function (c) { row[c] = ''; });
  try {
    if (String(row.room_empty || '') === 'yes') return;
    if (tempNum_(row.min_c) === null && tempNum_(row.max_c) === null) return;
    var when = Date.parse(row.period_start || row.taken_at || '');
    if (isNaN(when)) return;
    var day = store_isoOf_(new Date(when)).slice(0, 10);
    var bf = store_readSetting_(TEMP_BAND_FILE_, false);
    var bands = bf ? bf.records.filter(function (b) { return !tenant || !b.tenant_id || b.tenant_id === tenant; }) : [];
    if (!bands.length) return;
    tempYoungCheck_();   // MOVED WHILE WAITING: a room move saved since the read-ahead is seen
    var young = tempYoungest_(tenant, day), y = Object.prototype.hasOwnProperty.call(young, row.area_id) ? young[row.area_id] : null;
    var lim = tempLimitFor_(row.area_id, bands, y, day);
    if (!lim) return;
    var k = tempJudge_({ min: row.min_c, max: row.max_c, spot: row.spot_c }, lim.band, lim.adult, lim.puppy);
    if (k === 'unknown') return;
    var out = k === 'cold' || k === 'warm' || k === 'spotcold' || k === 'spothot';
    var breach = k === 'cold' || k === 'spotcold' || k === 'spothot';
    row.applied_limit_id = lim.id;
    row.in_range = out ? 'N' : 'Y';
    row.compliant = breach ? 'N' : 'Y';
    row.mitigation_required = out ? 'Y' : 'N';
  } catch (e) {
    ['applied_limit_id', 'in_range', 'compliant', 'mitigation_required'].forEach(function (c) { row[c] = ''; });
  }
}

/** A lookup's value as text: a kept column is its text, a blank one is kept as true (Store.gs), a missing row is undefined. */
function lkVal_(v) { return v === true || v == null ? '' : String(v); }
