/**
 * Dog card saves (12 Nov 2026, DRAFT): Add weight, Add vaccination, and Remove the newest vaccination.
 *
 *   action 'weighing'          adds one row to BLD-weight.csv. A correction sends corrects_id and adds a new row
 *                              pointing at the old one; the old row is never overwritten. The weight file needs a
 *                              corrects_id column for that, and this script has to be published before it takes effect.
 *   action 'vaccination'       adds one row to BLD-vaccination.csv (one row per vaccination; a dog can have many)
 *   action 'vaccination_void'  OWNER ONLY (17 Nov 2026: "Archive"). Hides ANY one vaccination row of the dog by filling
 *                              voided_on, voided_by. The row stays in the sheet.
 *   action 'vaccination_delete' OWNER ONLY (17 Nov 2026: "Delete forever"; the records are the owner's). Takes ONE
 *                              vaccination row of the dog out of the sheet. Every other row must read back unchanged.
 *   action 'dog_details'       OWNER ONLY. Changes the dog card header in place: name, sex, date of birth, colour,
 *                              entire/neutered (BLD-subject.csv) and the microchip number (BLD-microchip.csv).
 *                              Switch: TABLE_ON_dog_details. Size is NOT here: it is worked out from the latest weight.
 *   action 'subject_create'    OWNER ONLY (13 Nov 2026, field list agreed by DOGCARD + BB). Adds one dog: one BLD-subject row,
 *                              an optional BLD-microchip row and one BLD-subject_status row (Active, from today).
 *                              Switch: TABLE_ON_subject_create. No photo and no room here: Photo.gs and the occupancy
 *                              action do those afterwards. Sex and kind come from rows, never a list in this file.
 *
 * Every one needs SAVE_ENABLED = true AND its own switch: TABLE_ON_weighing or TABLE_ON_vaccination = true. Both are OFF
 * until the owner sets them. Columns are found by header NAME, never by position; a missing column is refused, not guessed.
 * The page sends the same staff code as The round. Nothing here makes anything public.
 */
var DOGCARD_ = {
  weighing:    { file: 'BLD-weight.csv',      on: 'weighing',    idPrefix: 'wt',  need: ['id', 'subject_id', 'performed_on', 'weight_kg'] },
  vaccination: { file: 'BLD-vaccination.csv', on: 'vaccination', idPrefix: 'vax', need: ['id', 'subject_id', 'given_on', 'product'] },
  dog_details: { file: 'BLD-subject.csv',     on: 'dog_details', idPrefix: 'mc',  need: ['id', 'name', 'sex', 'dob'], owner: true },
  subject_create: { file: 'BLD-subject.csv',  on: 'subject_create', idPrefix: 'sub', need: ['id', 'name', 'sex', 'dob', 'species', 'kind', 'source'], owner: true }
};
var STATUS_FILE_ = 'BLD-subject_status.csv';
var SPECIES_FILE_ = 'BLD-species.csv';
var CHIP_FILE_ = 'BLD-microchip.csv';
var DETAIL_COLS_ = ['name', 'sex', 'dob', 'coat_colour_id', 'neuter_status'];
var VOID_COLS_ = ['voided_on', 'voided_by'];

/** Files these saves may write. The dog record and microchip files are only on the list while TABLE_ON_dog_details is true. */
function dogcardFiles_() {
  var out = [DOGCARD_.weighing.file, DOGCARD_.vaccination.file];
  if (prop_(BLD.PROP.TABLE_ON_PREFIX + DOGCARD_.dog_details.on) === 'true') out.push(DOGCARD_.dog_details.file, CHIP_FILE_);
  if (prop_(BLD.PROP.TABLE_ON_PREFIX + DOGCARD_.subject_create.on) === 'true') {
    [DOGCARD_.subject_create.file, CHIP_FILE_, STATUS_FILE_].forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
  }
  return out.concat(subjectLinkFiles_(), subjectVideoFiles_(), typeof filesStoreFiles_ === 'function' ? filesStoreFiles_() : []);
}

function dogcardText_(v, name, errors, max) {
  v = String(v == null ? '' : v).trim();
  if (!v) return '';
  if (v.length > (max || BLD.LIMITS.MAX_TEXT_CHARS) || CONTROL_RE_.test(v)) { errors[name] = 'Please use plain text on one line.'; return ''; }
  if (/^[=+\-@\t]/.test(v)) { errors[name] = 'Please do not start with = + - or @.'; return ''; }
  return v;
}

function dogcardHeader_(read, cols, file) {
  var miss = cols.filter(function (c) { return read.header.indexOf(c) < 0; });
  if (miss.length) throw err_('HEADER_MISMATCH', file + ' has no ' + miss.join(', ') + ' column, so nothing was saved. Add the column and try again.');
}

/** The dog (or dogs) must be in BLD-subject. 1.5.90 (live 17 Dec 2026: an owner dog link opened the dog list twice, inside
 *  the lock): one check for every id, against the kept subject id set a job save uses (store_lookups_: kept 6 h under the
 *  file's change time, read again at once when it lacks an id). Same answers; timed as dc_subjects. */
function dogcardSubject_(ids) {
  ids = [].concat(ids);
  ids.forEach(function (id) { if (!ID_RE_.test(id)) throw err_('INVALID', 'Say which dog this is for.'); });
  var t0 = Date.now(), tenant = prop_(BLD.PROP.TENANT_ID), set = null;
  try {
    if (tenant) set = store_lookups_({ lookups: [{ name: 'subject', file: 'BLD-subject.csv', idCol: 'id' }], input: { s: { lookup: 'subject' } } }, tenant, { s: ids.join('|') }).subject;
  } catch (e) { set = null; }
  if (!set) {   // no tenant, or the kept set could not be had: the list itself, as before
    var subj = store_read_('BLD-subject.csv', true); set = {};
    subj.records.forEach(function (r) { if (!tenant || !r.tenant_id || r.tenant_id === tenant) set[r.id] = true; });
  }
  timing_('dc_subjects', Date.now() - t0);
  ids.forEach(function (id) { if (!Object.prototype.hasOwnProperty.call(set, id)) throw err_('NOT_FOUND', 'That dog was not found, so nothing was saved.'); });
}

/** Shared entry: switches, code, repeat-tap guard, one lock. */
/** pre(spec, f, who, now) runs before the lock (1.5.88): it returns {done} to answer at once, or a ctx handed to fn as its
 *  5th argument; ctx.onFail() runs when the locked step throws (BUSY too), so nothing made before the lock is left. */
function sinkDogcard_(req, kind, fn, pre) {
  if (!saveEnabled_()) throw err_('SAVE_OFF', 'Saving is switched off.');
  if (!req || typeof req !== 'object') throw err_('BAD_REQUEST', 'That request was not understood.');
  var spec = DOGCARD_[kind];
  if (prop_(BLD.PROP.TABLE_ON_PREFIX + spec.on) !== 'true') throw err_('TABLE_OFF', 'Saving to ' + spec.file + ' is switched off.');
  var rid = String(req.request_id || '');
  if (!/^[A-Za-z0-9_\-]{8,64}$/.test(rid)) throw err_('BAD_REQUEST', 'The request had no valid reference.');
  var tAuth = Date.now();
  var who = authSaver_(req);
  timing_('sign_in', Date.now() - tAuth);   // 1 Dec 2026: photo proof and dog card saves are timed by step too
  if (who.role !== 'OWNER' && (spec.owner || who.role !== 'STAFF')) throw err_('NOT_ALLOWED', 'Your role is not allowed to do this. Ask ' + ownerName_() + '.');
  var cache = CacheService.getScriptCache(), cached = cache.get('rid:' + rid);
  if (cached) { var again = JSON.parse(cached); again.repeat = true; return again; }
  var f = req.fields && typeof req.fields === 'object' ? req.fields : {};
  var ctx = pre ? pre(spec, f, who, new Date()) : null;
  if (ctx && ctx.done) { cache.put('rid:' + rid, JSON.stringify(ctx.done), BLD.LIMITS.REQUEST_CACHE_SEC); return ctx.done; }
  var tLock = Date.now(), tIn = 0, result;
  try { result = withLock_(function () { tIn = Date.now(); return fn(spec, f, who, new Date(), ctx); }, spec.on); }
  catch (e) { if (ctx && ctx.onFail) { try { ctx.onFail(); } catch (x) { /* the first error is the one to report */ } } throw e; }
  timing_('lock_wait', tIn - tLock); timing_('work', Date.now() - tIn);
  cache.put('rid:' + rid, JSON.stringify(result), BLD.LIMITS.REQUEST_CACHE_SEC);
  return result;
}

function dogcardAppend_(spec, values, readNow) {
  var read = readNow || store_read_(spec.file, true);   // readNow: the caller's read of this table, taken inside this lock
  if (!readNow) dogcardHeader_(read, spec.need, spec.file);
  var ids = {}; read.records.forEach(function (r) { ids[r.id] = 1; });
  ((read.full && read.full.id) || []).forEach(function (x) { ids[x] = 1; });   // a tail read: every row's id (1.5.86)
  var now = new Date(), id = newId_(spec.idPrefix, now);
  while (ids[id]) id = newId_(spec.idPrefix, now);
  values.id = id;
  if (read.header.indexOf('tenant_id') >= 0 && !values.tenant_id) values.tenant_id = prop_(BLD.PROP.TENANT_ID);
  var row = read.header.map(function (h) { return values[h] == null ? '' : String(values[h]); });
  store_append_(spec.file, read.header, row, read);
  return id;
}

function sinkWeighing_(req) {
  return sinkDogcard_(req, 'weighing', function (spec, f, who, now) {
    var errors = {}, subjectId = String(f.subject_id || '').trim();
    var on = String(f.performed_on || '').trim(), kg = String(f.weight_kg || '').trim(), bcs = String(f.body_condition_score || '').trim();
    var corrects = String(f.corrects_id || '').trim();
    if (!isRealDate_(on)) errors.performed_on = 'Use a real date as YYYY-MM-DD.';
    else if (on > todayLondon_(now)) errors.performed_on = 'That date is in the future.';
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(kg) || +kg < 0.1 || +kg > 150) errors.weight_kg = 'Type the weight in kg, e.g. 12.4';
    if (bcs && !/^[1-9]$/.test(bcs)) errors.body_condition_score = 'BCS is a whole number from 1 to 9.';
    if (corrects && !ID_RE_.test(corrects)) errors.corrects_id = 'Say which weight this corrects.';
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
    dogcardSubject_(subjectId);
    if (corrects) {
      var read = store_read_(spec.file, true), why = '';
      if (read.header.indexOf('corrects_id') < 0) {
        throw err_('HEADER_MISMATCH', 'BLD-weight.csv has no corrects_id column, so the correction was not saved. Add the column and try again.');
      }
      var orig = null;
      read.records.forEach(function (r) { if (r.id === corrects) orig = r; });
      if (!orig || orig.subject_id !== subjectId) why = 'That weight was not found for this dog.';
      else if (read.records.some(function (r) { return r.corrects_id === corrects; })) why = 'That weight already has a correction. Correct the newer one instead.';
      if (why) throw err_('INVALID', why, { fields: { corrects_id: why } });
    }
    var values = { subject_id: subjectId, performed_on: on, weight_kg: kg, unit: 'kg',
      body_condition_score: bcs, bcs_scale: bcs ? '9' : '', source: 'App, ' + who.who };
    if (corrects) values.corrects_id = corrects;
    var id = dogcardAppend_(spec, values);
    return { status: 'saved', id: id, subject_id: subjectId };
  });
}

function sinkVaccination_(req) {
  return sinkDogcard_(req, 'vaccination', function (spec, f, who, now) {
    var errors = {}, subjectId = String(f.subject_id || '').trim(), on = String(f.given_on || '').trim();
    if (!isRealDate_(on)) errors.given_on = 'Use a real date as YYYY-MM-DD.';
    else if (on > todayLondon_(now)) errors.given_on = 'That date is in the future.';
    var product = dogcardText_(f.product, 'product', errors, 120);
    if (!product && !errors.product) errors.product = 'Say which vaccine.';
    var covers = String(f.diseases_covered || '').trim();
    if (covers && !/^[a-z_]{2,40}(;[a-z_]{2,40}){0,11}$/.test(covers)) errors.diseases_covered = 'Tick what it protects against.';
    var vet = dogcardText_(f.practice, 'practice', errors, 120);
    var card = String(f.certificate_link || '').trim();
    if (card && !(/^https:\/\/\S{4,500}$/.test(card) || /^[A-Za-z0-9_-]{20,}$/.test(card))) errors.certificate_link = 'The card link must start with https://';
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
    // 1.5.89 (the owner 17 Dec 2026): "next dose not needed" is its own dated row, event_kind next_dose_not_needed, for
    // this product from given_on (the day it was marked). The dose rows stay as they are; nothing is hidden.
    var kind = String(f.event_kind || '').trim() || 'vaccination';
    if (kind !== 'vaccination' && kind !== 'next_dose_not_needed') throw err_('INVALID', 'Please check the highlighted fields.', { fields: { event_kind: 'A dose given, or next dose not needed.' } });
    // the due date a "not needed" covers (optional): next_due_on_card, as a real date
    var covers_due = kind === 'vaccination' ? '' : String(f.next_due_on_card || '').trim();
    if (covers_due && !isRealDate_(covers_due)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { next_due_on_card: 'Use a real date as YYYY-MM-DD.' } });
    dogcardSubject_(subjectId);
    var rd = store_read_(spec.file, true);
    dogcardHeader_(rd, spec.need.concat(kind === 'vaccination' ? [] : ['event_kind']).concat(covers_due ? ['next_due_on_card'] : []), spec.file);   // never dropped silently
    var id = dogcardAppend_(spec, { subject_id: subjectId, event_kind: kind, product: product, product_shorthand: product,
      diseases_covered: covers, given_on: on, practice: vet, certificate_media_id: card, next_due_on_card: covers_due, source: 'App, ' + who.who }, rd);
    return { status: 'saved', id: id, subject_id: subjectId };
  });
}

/** The row index of one vaccination of one dog (owner only), or a plain refusal. */
function vaxOwnRow_(spec, f, who, cols, staffUndo) {
  // staffUndo (1.5.89): staff may archive a "next dose not needed" row, which is its Undo; doses stay owner only
  if (who.role !== 'OWNER' && !(staffUndo && who.role === 'STAFF')) throw err_('NOT_ALLOWED', 'Only the owner can archive or delete a vaccination.');
  var subjectId = String(f.subject_id || '').trim(), rowId = String(f.id || '').trim();
  if (!ID_RE_.test(subjectId) || !ID_RE_.test(rowId)) throw err_('INVALID', 'Say which vaccination this is.');
  var read = store_read_(spec.file, true);
  dogcardHeader_(read, spec.need.concat(cols), spec.file);
  var at = -1;
  read.records.forEach(function (r, i) { if (r.id === rowId && r.subject_id === subjectId) at = i; });
  if (at < 0) throw err_('NOT_FOUND', 'That vaccination was not found for this dog, so nothing was changed.');
  if (who.role !== 'OWNER' && String(read.records[at].event_kind || '') !== 'next_dose_not_needed') throw err_('NOT_ALLOWED', 'Only the owner can archive or delete a vaccination.');
  return { read: read, at: at, subjectId: subjectId, rowId: rowId };
}

/** Archive one vaccination (owner only): fills voided_on and voided_by in that row only. The row stays. */
function sinkVaccinationVoid_(req) {
  return sinkDogcard_(req, 'vaccination', function (spec, f, who, now) {
    var x = vaxOwnRow_(spec, f, who, VOID_COLS_, true), rec = x.read.records[x.at];
    if (String(rec.voided_on || '').trim()) return { status: 'saved', id: x.rowId, subject_id: x.subjectId, voided: true };
    var row = x.read.header.map(function (h) {
      if (h === 'voided_on') return Utilities.formatDate(now, BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
      if (h === 'voided_by') return who.who;
      return rec[h] == null ? '' : String(rec[h]);
    });
    store_replaceRow_(spec.file, x.read.header, x.at, row, x.read);
    return { status: 'saved', id: x.rowId, subject_id: x.subjectId, voided: true };
  });
}

/** Delete one vaccination for good (owner only): the row leaves the sheet; nothing else may change. */
function sinkVaccinationDelete_(req) {
  return sinkDogcard_(req, 'vaccination', function (spec, f, who) {
    var x = vaxOwnRow_(spec, f, who, []);
    store_deleteRow_(spec.file, x.read.header, x.at, x.read);
    return { status: 'deleted', id: x.rowId, subject_id: x.subjectId, deleted: true };
  });
}

/**
 * Change the header of one dog card (owner only). Only the fields sent are looked at; a field equal to what is there
 * is left alone. The subject row is replaced in place by header name. The chip goes in the dog's microchip row
 * (replaced in place if there is one, otherwise one new row).
 */
function sinkDogDetails_(req) {
  return sinkDogcard_(req, 'dog_details', function (spec, f, who, now) {
    var errors = {}, subjectId = String(f.subject_id || '').trim(), want = {}, tenant = prop_(BLD.PROP.TENANT_ID);
    if (!ID_RE_.test(subjectId)) throw err_('INVALID', 'Say which dog this is for.');
    if (f.name != null) { want.name = dogcardText_(f.name, 'name', errors, 80); if (!want.name && !errors.name) errors.name = 'The dog needs a name.'; }
    if (f.sex != null) { want.sex = String(f.sex).trim(); if (want.sex !== 'Female' && want.sex !== 'Male') errors.sex = 'Pick Female or Male.'; }
    if (f.dob != null) {
      want.dob = String(f.dob).trim();
      if (want.dob && !isRealDate_(want.dob)) errors.dob = 'Use a real date as YYYY-MM-DD.';
      else if (want.dob > todayLondon_(now)) errors.dob = 'That date is in the future.';
    }
    if (f.neuter_status != null) { want.neuter_status = String(f.neuter_status).trim(); if (['entire', 'neutered', 'spayed', ''].indexOf(want.neuter_status) < 0) errors.neuter_status = 'Pick entire, neutered or spayed.'; }
    if (f.coat_colour_id != null) {
      want.coat_colour_id = String(f.coat_colour_id).trim();
      if (want.coat_colour_id) {
        var cols = store_read_('BLD-coat_colour.csv', false).records;
        if (!cols.some(function (c) { return c.id === want.coat_colour_id; })) errors.coat_colour_id = 'Pick a colour from the list.';
      }
    }
    var chip = f.chip_number == null ? null : String(f.chip_number).replace(/\s+/g, '');
    if (chip !== null && chip && !/^\d{15}$/.test(chip)) errors.chip_number = 'A microchip number is 15 digits.';
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });

    var read = store_read_(spec.file, true), idx = -1;
    read.records.forEach(function (r, i) { if (r.id === subjectId && (!tenant || !r.tenant_id || r.tenant_id === tenant)) idx = i; });
    if (idx < 0) throw err_('NOT_FOUND', 'That dog was not found, so nothing was saved.');
    dogcardHeader_(read, spec.need.concat(Object.keys(want)), spec.file);
    var cur = read.records[idx], changed = [];
    DETAIL_COLS_.forEach(function (c) { if (Object.prototype.hasOwnProperty.call(want, c) && want[c] !== String(cur[c] || '')) changed.push(c); });
    if (changed.length) {
      var row = read.header.map(function (h) { var v = changed.indexOf(h) >= 0 ? want[h] : cur[h]; return v == null ? '' : String(v); });
      store_replaceRow_(spec.file, read.header, idx, row, read);
    }
    if (chip !== null) {
      var mc = store_read_(CHIP_FILE_, true), at = -1;
      dogcardHeader_(mc, ['id', 'subject_id', 'chip_number'], CHIP_FILE_);
      mc.records.forEach(function (r, i) { if (r.subject_id === subjectId) at = i; });
      if (at >= 0 && String(mc.records[at].chip_number || '') !== chip) {
        var m = mc.records[at];
        store_replaceRow_(CHIP_FILE_, mc.header, at, mc.header.map(function (h) { return h === 'chip_number' ? chip : (m[h] == null ? '' : String(m[h])); }), mc);
        changed.push('chip_number');
      } else if (at < 0 && chip) {
        dogcardAppend_({ file: CHIP_FILE_, need: ['id', 'subject_id', 'chip_number'], idPrefix: 'mc' }, { subject_id: subjectId, chip_number: chip, source: 'App, ' + who.who });
        changed.push('chip_number');
      }
    }
    if (!changed.length) throw err_('NOTHING_CHANGED', 'Nothing was different, so nothing was changed.');
    return { status: 'edited', id: subjectId, changed: changed };
  });
}

/** The rows of a lookup file for this tenant (rows with no tenant_id count for everyone). Missing file = []. */
function dogcardRows_(file) {
  var r = store_read_(file, false), tenant = prop_(BLD.PROP.TENANT_ID);
  if (!r) return [];
  return r.records.filter(function (x) { return !tenant || !x.tenant_id || x.tenant_id === tenant; });
}

/** The word as the rows spell it, matched without caring about case; '' if no row has it. */
function dogcardPick_(word, allowed) {
  var w = String(word || '').trim().toLowerCase(), hit = '';
  allowed.forEach(function (a) { if (!hit && String(a).trim().toLowerCase() === w) hit = String(a).trim(); });
  return hit;
}

/** A new dog's id: sub- and random letters (Q4, 15 Nov 2026), never the name. Unique against the ids already in the file. */
function dogcardSubjectId_(ids) {
  var id = newId_('sub');
  while (ids[id]) id = newId_('sub');
  return id;
}

/**
 * Add one dog (owner only). Required: name, sex, species, kind. dob is required for a pup (a birth litter, or a kind
 * equal to the species row's young_word). Optional: breed, neuter_status (default entire), coat_type, coat_colour_id,
 * coat_pattern_id, nose_pigment_id, birth_litter_id, chip_number. Every id must be an existing row.
 * Sex: a value the dog rows already use, or the species row's adult_female_word / adult_male_word.
 * Kind: a value the dog rows already use. Refused (DUPLICATE) when an active dog has the same name and date of birth.
 */
function sinkSubjectCreate_(req) {
  return sinkDogcard_(req, 'subject_create', function (spec, f, who, now) {
    var errors = {}, tenant = prop_(BLD.PROP.TENANT_ID), today = todayLondon_(now);
    var read = store_read_(spec.file, true);
    dogcardHeader_(read, spec.need, spec.file);
    var dogs = read.records.filter(function (r) { return !tenant || !r.tenant_id || r.tenant_id === tenant; });
    var used = function (col) { var o = []; dogs.forEach(function (r) { var v = String(r[col] || '').trim(); if (v && o.indexOf(v) < 0) o.push(v); }); return o; };

    var name = dogcardText_(f.name, 'name', errors, 80);
    if (!name && !errors.name) errors.name = 'The dog needs a name.';

    var sp = null, spWord = String(f.species || '').trim().toLowerCase();
    dogcardRows_(SPECIES_FILE_).forEach(function (r) {
      if (sp || String(r.active || 'yes').toLowerCase() === 'no') return;
      if ([r.id, r.code, r.common_name].some(function (v) { return String(v || '').trim().toLowerCase() === spWord; })) sp = r;
    });
    if (!spWord || !sp) errors.species = 'Pick a species from the list.';
    // keep the spelling the dog rows already use for this species
    var species = '';
    if (sp) {
      var names = [sp.id, sp.code, sp.common_name].map(function (v) { return String(v || '').trim().toLowerCase(); });
      dogs.some(function (r) { var v = String(r.species || '').trim(); if (v && names.indexOf(v.toLowerCase()) >= 0) { species = v; return true; } return false; });
      if (!species) species = String(sp.common_name || sp.code || sp.id).trim();
    }

    var sexAllowed = used('sex');
    if (sp) [sp.adult_female_word, sp.adult_male_word].forEach(function (w) { w = String(w || '').trim(); if (w) sexAllowed.push(w); });
    var sex = dogcardPick_(f.sex, sexAllowed);
    if (!sex) errors.sex = sexAllowed.length ? 'Pick ' + sexAllowed.join(' or ') + '.' : 'Pick the sex.';

    var kindAllowed = used('kind');
    var kind = dogcardPick_(f.kind, kindAllowed);
    if (!kind) errors.kind = kindAllowed.length ? 'Pick ' + kindAllowed.join(' or ') + '.' : 'No dog has a kind yet: add one in the Sheet first.';

    var litterId = String(f.birth_litter_id || '').trim();
    if (litterId) {
      var lit = dogcardRows_('BLD-litter.csv');
      if (!ID_RE_.test(litterId) || !lit.some(function (r) { return r.id === litterId; })) errors.birth_litter_id = 'Pick a litter from the list.';
    }
    var isYoung = !!litterId || (sp && kind && String(sp.young_word || '').trim().toLowerCase() === kind.toLowerCase());

    var dob = String(f.dob || '').trim();
    if (dob && !isRealDate_(dob)) errors.dob = 'Use a real date as YYYY-MM-DD.';
    else if (dob && dob > today) errors.dob = 'That date is in the future.';
    else if (!dob && isYoung) errors.dob = 'A ' + (sp && sp.young_word || 'young one') + ' needs a date of birth.';

    var neuter = String(f.neuter_status == null || f.neuter_status === '' ? 'entire' : f.neuter_status).trim();
    if (['entire', 'neutered', 'spayed'].indexOf(neuter) < 0) errors.neuter_status = 'Pick entire, neutered or spayed.';
    var breed = dogcardText_(f.breed, 'breed', errors, 80);
    var coatType = dogcardText_(f.coat_type, 'coat_type', errors, 80);

    var ids = {};
    [['coat_colour_id', 'BLD-coat_colour.csv', 'colour'], ['coat_pattern_id', 'BLD-coat_pattern.csv', 'pattern'], ['nose_pigment_id', 'BLD-nose_pigment.csv', 'nose colour']].forEach(function (t) {
      var v = String(f[t[0]] || '').trim();
      ids[t[0]] = v;
      if (v && !(ID_RE_.test(v) && dogcardRows_(t[1]).some(function (r) { return r.id === v; }))) errors[t[0]] = 'Pick a ' + t[2] + ' from the list.';
    });

    var chip = String(f.chip_number || '').replace(/\s+/g, '');
    if (chip && !/^\d{15}$/.test(chip)) errors.chip_number = 'A microchip number is 15 digits.';
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });

    // an active dog with the same name and date of birth = a second copy of the same dog
    var st = store_read_(STATUS_FILE_, false), latest = {};
    if (st) st.records.forEach(function (r) {
      var cur = latest[r.subject_id];
      if (!cur || String(r.from_date || '') >= String(cur.from_date || '')) latest[r.subject_id] = r;
    });
    var dup = dogs.filter(function (r) {
      if (String(r.name || '').trim().toLowerCase() !== name.toLowerCase() || String(r.dob || '').trim() !== dob) return false;
      var s = latest[r.id];
      return !s || String(s.state || '').trim().toLowerCase() === 'active';
    });
    if (dup.length) throw err_('DUPLICATE', name + (dob ? ' born ' + dob : '') + ' is already on the list, so nothing was saved.', { duplicate_of: dup[0].id });

    if (st) dogcardHeader_(st, ['id', 'subject_id', 'state', 'from_date'], STATUS_FILE_);
    else throw err_('HEADER_MISMATCH', STATUS_FILE_ + ' was not found, so nothing was saved.');
    if (chip) {
      var mc = store_read_(CHIP_FILE_, true);
      dogcardHeader_(mc, ['id', 'subject_id', 'chip_number'], CHIP_FILE_);
      if (mc.records.some(function (r) { return String(r.chip_number || '') === chip; })) throw err_('DUPLICATE', 'That microchip number is already on another dog, so nothing was saved.');
    }

    var allIds = {}; read.records.forEach(function (r) { allIds[r.id] = 1; });
    var id = dogcardSubjectId_(allIds);
    var host = dogcardText_(f.host, 'host', {}, 40) || 'App';
    var values = { id: id, tenant_id: tenant, name: name, sex: sex, dob: dob, size_band: '', coat_type: coatType, kind: kind,
      neuter_status: neuter, species: species, breed: breed, coat_colour_id: ids.coat_colour_id, coat_pattern_id: ids.coat_pattern_id,
      nose_pigment_id: ids.nose_pigment_id, birth_litter_id: litterId,
      source: 'added in ' + host + ' by ' + who.role + ', ' + today };
    dogcardHeader_(read, Object.keys(values).filter(function (k) { return values[k] !== '' && k !== 'tenant_id'; }), spec.file);
    store_append_(spec.file, read.header, read.header.map(function (h) { return values[h] == null ? '' : String(values[h]); }), read);

    var activeWord = 'Active';
    st.records.some(function (r) { var v = String(r.state || '').trim(); if (v.toLowerCase() === 'active') { activeWord = v; return true; } return false; });
    dogcardAppend_({ file: STATUS_FILE_, need: ['id', 'subject_id', 'state', 'from_date'], idPrefix: 'sst' },
      { subject_id: id, state: activeWord, from_date: today, to_date: '', reason: 'added in ' + host });
    if (chip) dogcardAppend_({ file: CHIP_FILE_, need: ['id', 'subject_id', 'chip_number'], idPrefix: 'mc' }, { subject_id: id, chip_number: chip, source: 'App, ' + who.who });
    // 15 Nov 2026 (BB): a pup gets its parents' open links of kinds the owner set to inherit at birth (e.g. a scheme)
    var inherited = litterId ? linkInheritAtBirth_(id, litterId, dob, who, now) : [];
    // 15 Nov 2026 (print job, Addendum 2): the dog's QR code is made now when the owner's qr.on_add.subject rule says yes (QrTag.gs)
    var qr = qrOnAdd_('subject', id, '', who, now);
    var out = inherited.length ? { status: 'saved', id: id, links: inherited } : { status: 'saved', id: id };
    out.qr = qr.qr;
    return out;
  });
}

/* ---------------------------------------------------------------------------------------------------------------
 * Dog links (13 Nov 2026, DOGCARD plan AA_DOGCARD_2026-11-13-1500): "BFFs" / "Fren." on the dog card and print card.
 *   action 'subject_link'      OWNER ONLY. Adds one BLD-subject_link row: subject_id, other_subject_id, kind, from_date
 *                              (blank = today), source, note. One row per pair, read both ways.
 *   action 'subject_link_end'  OWNER ONLY. Ends one link by filling its to_date (blank = today). Never deletes.
 * kind is a link_kind.<kind> row in BLD-breeding_rule in force today (e.g. link_kind.bff = BFFs), never a list here.
 * A second open link of the same kind for the same pair (either way round) is refused as DUPLICATE;
 * an open bff/not_with link for the pair blocks the opposite kind (LINK_CONFLICT).
 * Switch: TABLE_ON_subject_link, OFF by default.
 * --------------------------------------------------------------------------------------------------------------- */
DOGCARD_.subject_link = { file: 'BLD-subject_link.csv', on: 'subject_link', idPrefix: 'slk', owner: true,
  need: ['id', 'tenant_id', 'subject_id', 'other_subject_id', 'kind', 'from_date', 'to_date', 'source', 'note', 'set_at', 'set_by'] };

function subjectLinkFiles_() {
  return prop_(BLD.PROP.TABLE_ON_PREFIX + DOGCARD_.subject_link.on) === 'true' ? [DOGCARD_.subject_link.file] : [];
}

/** The link kinds in force on `day`: { bff: 'BFFs', not_with: 'Fren.' } from link_kind.* rule rows. */
function linkKinds_(day) {
  var out = {}, best = {}, rules, t0 = Date.now();
  // 1.5.90: the kept small-list copy (as file_add's rules), not a whole read of the settings inside the lock
  try { rules = store_readSmall_('BLD-breeding_rule.csv'); } catch (e) { rules = null; }
  timing_('slk_rules', Date.now() - t0);
  if (!rules) return out;
  var tenant = prop_(BLD.PROP.TENANT_ID);
  rules.records.forEach(function (r) {
    var m = /^link_kind\.([a-z][a-z0-9_]{0,39})$/.exec(String(r.rule_key || ''));
    if (!m || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    var from = String(r.effective_from || ''), to = String(r.to_date || '');
    if (!from || from > day || (to && to < day)) return;
    if (best[m[1]] === undefined || from >= best[m[1]]) { best[m[1]] = from; out[m[1]] = String(r.value || '').trim(); }
  });
  Object.keys(out).forEach(function (k) { if (!out[k]) delete out[k]; });
  return out;
}

function linkOpenOn_(r, day) {
  return String(r.from_date || '') <= day && (!String(r.to_date || '') || String(r.to_date) >= day);
}

function sinkSubjectLink_(req) {
  return sinkDogcard_(req, 'subject_link', function (spec, f, who, now) {
    var errors = {}, today = todayLondon_(now);
    var a = String(f.subject_id || '').trim(), b = String(f.other_subject_id || '').trim(), kind = String(f.kind || '').trim();
    var from = String(f.from_date || '').trim() || today;
    if (!ID_RE_.test(a)) errors.subject_id = 'Say which dog this is for.';
    if (!ID_RE_.test(b)) errors.other_subject_id = 'Choose the other dog.';
    else if (a === b) errors.other_subject_id = 'Choose a different dog.';
    if (!isRealDate_(from)) errors.from_date = 'Use a real date as YYYY-MM-DD.';
    var kinds = linkKinds_(today);
    if (!Object.prototype.hasOwnProperty.call(kinds, kind)) errors.kind = Object.keys(kinds).length ? 'Choose BFFs, Fren. or another kind on the list.' : 'No link kinds are set up yet (link_kind rows).';
    var source = dogcardText_(f.source, 'source', errors, 200), note = dogcardText_(f.note, 'note', errors, 500);
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
    dogcardSubject_([a, b]);
    var tRead = Date.now(), read = store_read_(spec.file, true);
    dogcardHeader_(read, spec.need, spec.file);
    timing_('slk_read', Date.now() - tRead);
    var tenant = prop_(BLD.PROP.TENANT_ID);
    // one pass over the same read: an open row for the pair of the same kind (DUPLICATE) or the opposite kind (LINK_CONFLICT)
    var opposite = { bff: 'not_with', not_with: 'bff' }[kind], clash = null, conflict = null;
    read.records.forEach(function (r) {
      if (tenant && r.tenant_id && r.tenant_id !== tenant) return;
      var pair = (r.subject_id === a && r.other_subject_id === b) || (r.subject_id === b && r.other_subject_id === a);
      if (!pair || !(!String(r.to_date || '') || String(r.to_date) >= from)) return;
      if (r.kind === kind) clash = clash || r;
      else if (opposite && r.kind === opposite) conflict = conflict || r;
    });
    if (clash) throw err_('DUPLICATE', 'These two dogs already have that link.', { duplicate_of: clash.id });
    // 1.5.89 (the owner's bug, 17 Dec 2026: a pair saved as both BFFs and Fren.): an open link of the opposite kind, either
    // way round, is refused; end that one first
    if (conflict) throw err_('LINK_CONFLICT', 'These two are already linked the opposite way. End that link first.', { conflicts_with: conflict.id, kind: opposite });
    var id = dogcardAppend_(spec, { subject_id: a, other_subject_id: b, kind: kind, from_date: from, to_date: '',
      source: source || ('App, ' + who.who + ', ' + today), note: note,
      set_at: Utilities.formatDate(now, BLD.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"), set_by: who.who }, read);   // 1.5.90: the read above, not a second one
    return { status: 'saved', id: id, subject_id: a, other_subject_id: b, kind: kind };
  });
}

function sinkSubjectLinkEnd_(req) {
  return sinkDogcard_(req, 'subject_link', function (spec, f, who, now) {
    var rowId = String(f.id || '').trim(), today = todayLondon_(now), to = String(f.to_date || '').trim() || today;
    if (!ID_RE_.test(rowId)) throw err_('INVALID', 'Say which link to end.');
    if (!isRealDate_(to)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_date: 'Use a real date as YYYY-MM-DD.' } });
    var rerr = {}, reason = dogcardText_(f.reason, 'reason', rerr, 200);   // optional; logged with who and when
    if (Object.keys(rerr).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: rerr });
    var tRead = Date.now(), read = store_read_(spec.file, true);
    dogcardHeader_(read, spec.need, spec.file);
    timing_('slk_read', Date.now() - tRead);
    var tenant = prop_(BLD.PROP.TENANT_ID), idx = -1;
    read.records.forEach(function (r, i) { if (r.id === rowId && (!tenant || !r.tenant_id || r.tenant_id === tenant)) idx = i; });
    if (idx < 0) throw err_('NOT_FOUND', 'That link was not found.');
    var rec = read.records[idx];
    if (String(rec.to_date || '')) throw err_('NOT_ALLOWED', 'That link has already ended.');
    if (to < String(rec.from_date || '')) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_date: 'The end date cannot be before the start date.' } });
    var row = read.header.map(function (h) { return h === 'to_date' ? to : (rec[h] == null ? '' : String(rec[h])); });
    store_replaceRow_(spec.file, read.header, idx, row, read);
    return { status: 'saved', id: rowId, ended: to, logged: endEventsLog_('subject_link', [rowId], who, now, reason) };
  });
}

/* ---------------------------------------------------------------------------------------------------------------
 * Dog videos (25 Nov 2026). The picture stays with the video host. This list stores only the share link
 * (https://share.puppyclassroom.com/v/<id>), never a copy and never a Drive file.
 *   action 'subject_video'  Adds one row, or a new row whose corrects_id points at an older one.
 *                           Nothing is overwritten. Remove sets active to no. Make main sets is_main
 *                           on the chosen clip and clears it on the previous main, each as its own new row.
 * Switch: TABLE_ON_subject_video, OFF until the sheet exists and the owner turns it on.
 * --------------------------------------------------------------------------------------------------------------- */
DOGCARD_.subject_video = { file: 'BLD-subject_video.csv', on: 'subject_video', idPrefix: 'svd',
  need: ['id', 'subject_id', 'video_url', 'title', 'is_main', 'created_at', 'corrects_id', 'active'] };
var VIDEO_URL_RE_ = /^https:\/\/share\.puppyclassroom\.com\/v\/[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/;

function subjectVideoFiles_() {
  return prop_(BLD.PROP.TABLE_ON_PREFIX + DOGCARD_.subject_video.on) === 'true' ? [DOGCARD_.subject_video.file] : [];
}

function videoStamp_(now) { return Utilities.formatDate(now, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'"); }

function videoLive_(records, subjectId) {
  var replaced = {};
  records.forEach(function (r) { if (r.corrects_id) replaced[r.corrects_id] = 1; });
  return records.filter(function (r) {
    return r.subject_id === subjectId && r.id && !replaced[r.id] && String(r.active || '') !== 'no';
  });
}

function videoWrite_(spec, base, over) {
  var values = {
    subject_id: base.subject_id || '',
    video_url: base.video_url || '',
    title: over.title != null ? over.title : (base.title || ''),
    is_main: over.is_main != null ? over.is_main : (base.is_main || ''),
    created_at: over.created_at || base.created_at || '',
    corrects_id: over.corrects_id || '',
    active: over.active != null ? over.active : (base.active || 'yes')
  };
  values.id = dogcardAppend_(spec, values);
  return values;
}

function sinkSubjectVideo_(req) {
  return sinkDogcard_(req, 'subject_video', function (spec, f, who, now) {
    var errors = {}, subjectId = String(f.subject_id || '').trim();
    var corrects = String(f.corrects_id || '').trim();
    var url = String(f.video_url || '').trim(), title = dogcardText_(f.title, 'title', errors, 80);
    var wantMain = String(f.is_main || '') === 'yes', remove = String(f.active || '') === 'no';
    if (url && !VIDEO_URL_RE_.test(url)) errors.video_url = 'Paste the video\'s share link.';
    if (corrects && !ID_RE_.test(corrects)) errors.corrects_id = 'Say which video this changes.';
    if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
    dogcardSubject_(subjectId);
    var read = store_read_(spec.file, true);
    dogcardHeader_(read, spec.need, spec.file);
    var live = videoLive_(read.records, subjectId), wrote = [];
    if (corrects) {
      var orig = null;
      live.forEach(function (r) { if (r.id === corrects) orig = r; });
      if (!orig) {
        var gone = read.records.some(function (r) { return r.id === corrects && r.subject_id === subjectId; });
        throw err_('INVALID', gone ? 'That video already has a change. Use the newer one.' : 'That video was not found for this dog.', { fields: { corrects_id: 'That video was not found for this dog.' } });
      }
      if (remove) {
        wrote.push(videoWrite_(spec, orig, { active: 'no', is_main: '', corrects_id: orig.id }));
        if (String(orig.is_main) === 'yes') {
          var next = live.filter(function (r) { return r.id !== orig.id; }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); })[0];
          if (next) wrote.push(videoWrite_(spec, next, { is_main: 'yes', active: 'yes', corrects_id: next.id }));
        }
      } else if (wantMain) {
        if (String(orig.is_main) === 'yes') return { status: 'saved', id: orig.id, already: true, subject_id: subjectId, rows: [] };
        live.forEach(function (r) { if (r.id !== orig.id && String(r.is_main) === 'yes') wrote.push(videoWrite_(spec, r, { is_main: '', active: 'yes', corrects_id: r.id })); });
        wrote.push(videoWrite_(spec, orig, { is_main: 'yes', active: 'yes', corrects_id: orig.id }));
      } else throw err_('INVALID', 'Say whether to remove this video or make it the main one.');
    } else {
      if (!VIDEO_URL_RE_.test(url)) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { video_url: 'Paste the video\'s share link.' } });
      if (live.some(function (r) { return r.video_url === url; })) throw err_('DUPLICATE', 'That video is already on this dog.');
      var main = wantMain || !live.some(function (r) { return String(r.is_main) === 'yes'; });
      if (main) live.forEach(function (r) { if (String(r.is_main) === 'yes') wrote.push(videoWrite_(spec, r, { is_main: '', active: 'yes', corrects_id: r.id })); });
      wrote.push(videoWrite_(spec, { subject_id: subjectId, video_url: url, title: title, created_at: videoStamp_(now), active: 'yes' }, { is_main: main ? 'yes' : '', active: 'yes', created_at: videoStamp_(now) }));
    }
    return { status: 'saved', id: wrote.length ? wrote[wrote.length - 1].id : '', subject_id: subjectId, rows: wrote };
  });
}
