/* ---------------------------------------------------------------------------------------------------------------
 * One file store (13 Nov 2026; DOGCARD plan AA_DOGCARD_2026-11-14-0055; STAFF agreed AA_STAFF_2026-11-14-0104).
 *   action 'file_add'  Who may: owner rule row file.who_may (pipe list of roles OWNER|STAFF and/or person:<code id>);
 *                      no row or blank = owner only (13 Nov 2026: who may do X is an owner setting). Adds one BLD-files row: a photo or uploaded file (bytes stored in the
 *                      private folder named by Script Property FILES_FOLDER_ID) or a link (url only).
 *                      Returns {status, id}. What the file belongs to is a separate link row (link_add, decision C):
 *                      the page adds the gallery / main link after this save.
 * A file whose bytes are already stored (same sha256) is not stored twice: the existing row's id comes back with
 * already: true, so the page can link it again.
 * Limits and types are owner rule rows in BLD-breeding_rule, never fixed here:
 *   file.types      pipe list of mime types allowed for photo/upload (e.g. image/jpeg|image/png|application/pdf)
 *   file.max_bytes  largest file in bytes
 * With no file.types row a photo or upload is refused (links still work). The only fixed cap is the platform's request
 * size (BLD.LIMITS.MAX_FILE_B64).
 * Rows are never edited or deleted. set_on is the London day (S4.15); created_at is UTC; updated_at is blank on create.
 * set_by is the code's public id (sc-xxxxxx), not a name. A photo or upload must start with the bytes of the type it
 * claims (JPEG, PNG, GIF, WebP, PDF are checked; other allowed types are not).
 * Switch: TABLE_ON_files, OFF by default.
 * --------------------------------------------------------------------------------------------------------------- */
DOGCARD_.files = { file: 'BLD-files.csv', on: 'files', idPrefix: 'fil', owner: false,
  need: ['id', 'tenant_id', 'kind', 'drive_file_id', 'url', 'mime', 'name', 'size_bytes', 'taken_on', 'sha256', 'source', 'set_by', 'set_on', 'created_at', 'updated_at'] };
var FILE_KINDS_ = ['photo', 'upload', 'link'];

/** BLD-files is on the write list only while TABLE_ON_files is true. */
function filesStoreFiles_() {
  return prop_(BLD.PROP.TABLE_ON_PREFIX + DOGCARD_.files.on) === 'true' ? [DOGCARD_.files.file] : [];
}

function filesFolder_() {
  var id = prop_(BLD.PROP.FILES_FOLDER);
  if (!id) throw err_('NOT_CONFIGURED', 'The file store is not set up yet. Create the folder on the Shared Drive and set its id in the script.');
  if (id === prop_(BLD.PROP.FOLDER_ID)) throw err_('NOT_CONFIGURED', 'The file store needs its own Shared Drive folder, not the tables folder.');
  try { return DriveApp.getFolderById(id); }
  catch (e) { throw err_('FOLDER_UNREACHABLE', 'The file store folder could not be opened. Check the Shared Drive folder id.'); }
}

/** The value of one rule row in force today (latest effective_from wins), or ''. */
function fileRule_(key, day) {
  var rules, best = null, tenant = prop_(BLD.PROP.TENANT_ID);
  // 1 Dec 2026: read through the small-list cache (kept under the file's last change time), not 3 times per photo save
  try { rules = store_readSmall_('BLD-breeding_rule.csv'); } catch (e) { return ''; }
  if (!rules) return '';
  rules.records.forEach(function (r) {
    if (String(r.rule_key || '') !== key || (tenant && r.tenant_id && r.tenant_id !== tenant)) return;
    var from = String(r.effective_from || ''), to = String(r.to_date || '');
    if (!from || from > day || (to && to < day) || !String(r.value || '').trim()) return;
    if (!best || from >= String(best.effective_from)) best = r;
  });
  return best ? String(best.value).trim() : '';
}

/**
 * The owner's name in staff messages (the owner 29 Nov 2026, option C): rule row owner.display_name in BLD-breeding_rule,
 * the row in force today. No row, a blank one, or a list that cannot be read: "the owner". The code never holds a name.
 * Read once per request. OwnerName_() is the same with a capital first letter, for the start of a sentence.
 */
var OWNER_NAME_ = null;
function ownerName_() {
  if (OWNER_NAME_ === null) {
    try { OWNER_NAME_ = fileRule_('owner.display_name', todayLondon_(new Date())); } catch (e) { OWNER_NAME_ = ''; }
  }
  return OWNER_NAME_ || 'the owner';
}
function OwnerName_() { var n = ownerName_(); return n.charAt(0).toUpperCase() + n.slice(1); }

/** file.who_may in force today: roles (STAFF) and/or person:<code id>, pipe separated, added to the owner. Blank = owner only. */
function fileMayAdd_(who, day) {
  var list = fileRule_('file.who_may', day).split('|').map(function (x) { return x.trim(); }).filter(String);
  if (who.role === 'OWNER' || !list.length) return who.role === 'OWNER';   // the owner always may; the row widens it
  return list.some(function (x) { return x.toUpperCase() === who.role || (who.id && x === 'person:' + who.id); });
}

/** The first bytes match the claimed type, for the types with a known signature; others pass. */
function fileBytesMatch_(bytes, mime) {
  var b = function (i) { return (bytes[i] + 256) % 256; };
  var ascii = function (i, s) { for (var k = 0; k < s.length; k++) if (b(i + k) !== s.charCodeAt(k)) return false; return true; };
  if (mime === 'image/jpeg') return b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF;
  if (mime === 'image/png') return b(0) === 0x89 && ascii(1, 'PNG');
  if (mime === 'image/gif') return ascii(0, 'GIF8');
  if (mime === 'image/webp') return ascii(0, 'RIFF') && ascii(8, 'WEBP');
  if (mime === 'application/pdf') return ascii(0, '%PDF');
  return true;
}

function sinkFileAdd_(req) {
  // 1.5.88 (live 17 Dec 2026: drive_create 2.6 s of a 9.2 s file_add, inside the save lock): the file is checked against the
  // last rows and made in Drive BEFORE the lock; inside it the duplicate check runs again on the rows as they are then, and
  // a file that turns out to be a repeat, or whose lock cannot be had, is renamed ZZ_DUP_<its name> and left in its folder,
  // never linked and never trashed (the owner 17 Dec 2026: nothing is deleted unless the owner says so). Same answers as before.
  return sinkDogcard_(req, 'files', fileAddIn_, fileAddPre_);
}
/** file_add inside the lock (1.5.88; 1.5.93: shared with file_add_link): the duplicate check again on the rows as they are now, then the row. */
function fileAddIn_(spec, f, who, now, c) {
    var tRead = Date.now();
    var read = fileReadInLock_(spec, c);
    timing_('files_read', Date.now() - tRead);
    var same = fileSame_(read, c.sha, c.url);
    if (same) { c.onFail(); return { status: 'saved', id: same.id, already: true, drive_file_id: same.drive_file_id || '' }; }
    var createdAt = Utilities.formatDate(now, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
    var id, tWrite = Date.now();
    // 1 Dec 2026: the table is read once in the lock and that read is used for the append, which still checks nothing changed
    c.appending = spec;   // an append can write its row and then throw: onFail looks before renaming
    id = dogcardAppend_(spec, { kind: c.kind, drive_file_id: c.driveId, url: c.url, mime: c.mime, name: c.name,
      size_bytes: c.bytes ? String(c.bytes.length) : '', taken_on: c.takenOn, sha256: c.sha,
      source: c.source || ('App, ' + who.who + ', ' + c.today), set_by: who.id || who.who, set_on: c.today,
      created_at: createdAt, updated_at: '' }, read);
    c.linked = true;   // from here the row points at the file: it is never renamed
    timing_('write', Date.now() - tWrite);
    return { status: 'saved', id: id, drive_file_id: c.driveId };
}
/** file_add before the lock (1.5.88; 1.5.93: shared with file_add_link): the checks, the last rows, and the file made in Drive. */
function fileAddPre_(spec, f, who, now, noDrive) {   // noDrive (1.5.93): the file is made inside the lock instead (fileMakeDrive_)
    var c = fileCheck_(f, who, now);
    var tPre = Date.now(), pre = fileReadLight_(spec, c), same = fileSame_(pre, c.sha, c.url);
    timing_('pre_check', Date.now() - tPre);
    c.pre = pre.tail && !pre.complete ? { lastRow: pre.lastRow, full: pre.light ? null : pre.full } : null;   // A: the lock reuses these columns (L2: none to reuse)
    if (same) return { done: { status: 'saved', id: same.id, already: true, drive_file_id: same.drive_file_id || '' } };
    c.driveId = '';
    c.onFail = function () {
      if (!c.driveId || c.linked || c.renamed) return;
      try {
        if (c.appending && store_readTail_(c.appending.file, BLD.LIMITS.SAVE_TAIL_ROWS, []).records.some(function (r) { return r.drive_file_id === c.driveId; })) return;   // its row is there
        var d = DriveApp.getFileById(c.driveId);
        if (!/^ZZ_DUP_/.test(d.getName())) d.setName('ZZ_DUP_' + d.getName());
        c.renamed = true;
      } catch (x) { /* the file stays under its own name */ }
    };
    if (c.bytes && !noDrive) fileMakeDrive_(c, now);
    return c;
}
function fileMakeDrive_(c, now) {
  var ext = (c.name.match(/\.([A-Za-z0-9]{1,8})$/) || [])[1] || (c.mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '');
  var stored = 'file-' + Utilities.formatDate(now, 'UTC', 'yyyyMMdd-HHmmss') + '-' + c.sha.slice(0, 8) + '.' + ext;   // never a dog's name
  var tDrive = Date.now();
  c.driveId = filesFolder_().createFile(Utilities.newBlob(c.bytes, c.mime, stored)).getId();
  timing_('drive_create', Date.now() - tDrive);
}

/**
 * PHOTO KEPT AND LINKED IN ONE CALL (1.5.93, overseer; TEST drill on 1.5.86: a proof photo took 18.4 s from file_add to link,
 * two round trips of about 2-3 s each on top of the work, two sign-ins, the settings read twice).
 *   action 'file_add_link'  fields: the file_add fields, plus link: {from_table, from_ids: [1-20 ids], role, from_date}.
 * Before the lock: the links are checked first (kind in force, who may, each record there), then the file as file_add does
 * (made in Drive). One lock: the file row (or the row already holding the same bytes), then one link per from_id; a link
 * already there counts as done. Same refusals as the two calls; a link refused leaves nothing in Drive. Answer:
 * {status:'saved', id, drive_file_id, already, links:[{from_id, id, already}]}. Repeats are answered from the request id.
 */
var FILE_LINK_MAX_ = 20;
function sinkFileAddLink_(req) {
  if (!linksOn_()) throw err_('TABLE_OFF', 'Saving to ' + LINKS_.file + ' is switched off.');
  return sinkDogcard_(req, 'files', function (spec, f, who, now, c) {
    // every record not certain to be there is looked for first, so a refused link leaves no file row (and, made late, no file)
    c.links.forEach(function (lc) {
      if (lc.reFrom && !linkRecordExists_(lc.ft, lc.fid)) throw err_('NOT_FOUND', 'That record was not found, so nothing was saved.');
      lc.reFrom = false;
    });
    if (c.late && c.bytes) fileMakeDrive_(c, now);   // a record was not there before the lock: the file is made only now
    // a link from a file to itself is refused before any row is written (only the already-kept file can match a from_id)
    if (c.found && c.links.some(function (lc) { return (lc.ft === 'files' || lc.ft === 'file') && lc.fid === c.found.id; })) {
      throw err_('INVALID', 'Please check the highlighted fields.', { fields: { to_id: 'Choose a different record.' } });
    }
    var file = c.found ? { id: c.found.id, drive_file_id: c.found.drive_file_id || '', already: true } : fileAddIn_(spec, f, who, now, c);
    var links = c.links.map(function (lc) {
      lc.tid = file.id;
      try { var r = linkAddIn_(lc, who, now); return { from_id: lc.fid, id: r.id, already: false }; }
      catch (e) { if (e && e.code === 'DUPLICATE') return { from_id: lc.fid, id: e.duplicate_of || '', already: true }; throw e; }
    });
    return { status: 'saved', id: file.id, drive_file_id: file.drive_file_id || '', already: !!file.already, links: links };
  }, function (spec, f, who, now) {
    var l = f.link && typeof f.link === 'object' ? f.link : {}, ids = Array.isArray(l.from_ids) ? l.from_ids : [];
    if (!ids.length || ids.length > FILE_LINK_MAX_) throw err_('INVALID', 'Please check the highlighted fields.', { fields: { from_id: 'Say which record this is from.' } });
    var links = ids.map(function (fid) {
      return linkAddCheck_({ from_table: l.from_table, from_id: fid, role: l.role, to_table: 'files', from_date: l.from_date, note: l.note, source: l.source || f.source }, who, now, true);
    });
    var late = links.some(function (lc) { return lc.missing; });   // e.g. the reading's own save holds the lock this moment
    var c = fileAddPre_(spec, f, who, now, late);
    if (c.done) return { found: c.done, links: links };   // the same bytes are kept already: link to that row
    c.links = links; c.late = late;
    return c;
  });
}

/** The checks of a file_add, before the lock: {kind, url, mime, bytes, sha, name, source, takenOn, today} or INVALID. */
function fileCheck_(f, who, now) {
  var errors = {}, today = todayLondon_(now);
  if (!fileMayAdd_(who, today)) throw err_('NOT_ALLOWED', 'Your role is not allowed to add files. The owner can change this.');
  var kind = String(f.kind || '').trim();
  if (FILE_KINDS_.indexOf(kind) < 0) errors.kind = 'Choose photo, file or link.';
  var takenOn = String(f.taken_on || '').trim();
  if (takenOn && !isRealDate_(takenOn)) errors.taken_on = 'Use a real date as YYYY-MM-DD.';
  else if (takenOn && takenOn > today) errors.taken_on = 'That date is in the future.';
  var name = dogcardText_(f.name, 'name', errors, 200), source = dogcardText_(f.source, 'source', errors, 200);
  var url = '', mime = '', bytes = null;
  if (kind === 'link') {
    url = String(f.url || '').trim();
    if (!/^https:\/\/[^\s"'<>]{3,2000}$/i.test(url)) errors.url = 'Paste a web address starting https://';
  } else if (kind) {
    mime = String(f.mime || '').toLowerCase().trim();
    var types = fileRule_('file.types', today).toLowerCase().split('|').map(function (t) { return t.trim(); }).filter(String);
    if (!types.length) errors.mime = 'No file types are set up yet (file.types row).';
    else if (types.indexOf(mime) < 0) errors.mime = 'That kind of file is not on the allowed list.';
    var b64 = String(f.data_base64 || '').replace(/\s/g, '');
    if (!b64) errors.data_base64 = 'Choose a file.';
    else if (b64.length > BLD.LIMITS.MAX_FILE_B64) errors.data_base64 = 'That file is too large.';
    else {
      try { bytes = Utilities.base64Decode(b64); } catch (e) { errors.data_base64 = 'That file could not be read.'; }
      var max = +fileRule_('file.max_bytes', today);
      if (bytes && max > 0 && bytes.length > max) errors.data_base64 = 'That file is too large.';
      if (bytes && bytes.length < 8) errors.data_base64 = 'That file could not be read.';
      else if (bytes && !fileBytesMatch_(bytes, mime)) errors.data_base64 = 'That file is not the kind it says it is.';
    }
  }
  if (Object.keys(errors).length) throw err_('INVALID', 'Please check the highlighted fields.', { fields: errors });
  var sha = bytes ? hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)) : '';
  return { kind: kind, url: url, mime: mime, bytes: bytes, sha: sha, name: name, source: source, takenOn: takenOn, today: today };
}
/** 1.5.86: the last rows in full, and for every row only the columns the duplicate and id checks need. */
function fileRead_(spec, bytes) {
  var read = store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, bytes ? ['id', 'tenant_id', 'sha256', 'drive_file_id'] : ['id', 'tenant_id', 'kind', 'url']);   // 1.5.93: drive_file_id so a repeat answers with it
  dogcardHeader_(read, spec.need, spec.file);
  return read;
}
/** The row already holding this file (same sha256) or this link (same url), or null. */
/* A (19 Dec 2026, overseer; live 1.5.100 15:59Z: files_read 1.6 s inside the save lock read id, tenant, drive_file_id and
   sha256 of every files row again, 3 s after the check before the lock had read them). Rows are only ever added at the
   end, so inside the lock only the last rows are read; the every-row columns from just before the lock stand in for the
   rows above them. More rows added meanwhile than the last rows hold: every row is read again, as before. */
function fileReadInLock_(spec, c) {
  if (!c.pre) return fileRead_(spec, c.bytes);
  var read = store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, []);
  dogcardHeader_(read, spec.need, spec.file);
  if (read.complete || !read.tail) return read;
  if (read.tailFrom > c.pre.lastRow + 1 || read.lastRow < c.pre.lastRow) return fileRead_(spec, c.bytes);   // a gap the last rows do not cover, or rows taken out by hand
  if (!c.pre.full) { read.light = true; return read; }   // L2: the rows above were searched before the lock; only the new ones count
  var n = read.tailFrom - 2, full = {};   // rows 2..tailFrom-1 come from the read before the lock
  Object.keys(c.pre.full).forEach(function (k) { full[k] = c.pre.full[k].slice(0, n); });
  read.full = full;
  return read;
}
/* L2 (19 Dec 2026, overseer; live 21:48Z one-call photo: in_full_cols 5.8 s before the lock): the last rows, plus one search
   for the rows holding this picture's sha256 (a link: its url), never whole columns. A failed search: every row's checked
   columns, as before, and tf_fallback in the save's timings. A missed match could only add a visible second row. */
function fileReadLight_(spec, c) {
  var read = store_readTail_(spec.file, BLD.LIMITS.SAVE_TAIL_ROWS, []);
  dogcardHeader_(read, spec.need, spec.file);
  if (!read.tail || read.complete) return read;
  try { read.found = store_findRows_(read, c.bytes ? 'sha256' : 'url', c.bytes ? c.sha : c.url); }
  catch (e) { timing_('tf_fallback', 1); return fileRead_(spec, c.bytes); }
  read.light = true;
  return read;
}
function fileSame_(read, sha, url) {
  var tenant = prop_(BLD.PROP.TENANT_ID);
  var mine = function (r) {
    if (tenant && r.tenant_id && r.tenant_id !== tenant) return false;
    return sha ? r.sha256 === sha : (r.kind === 'link' && r.url === url);
  };
  var same = read.records.filter(mine)[0] || (read.found || []).filter(mine)[0];   // L2: rows the search found
  if (!same && read.tail && !read.complete) {
    var F = read.full, ids = F.id || [];
    for (var i = 0; i < ids.length && !same; i++) {
      var r = { id: ids[i], tenant_id: (F.tenant_id || [])[i] || '', sha256: (F.sha256 || [])[i] || '', kind: (F.kind || [])[i] || '', url: (F.url || [])[i] || '', drive_file_id: (F.drive_file_id || [])[i] || '' };
      if (r.id && mine(r)) same = r;
    }
  }
  return same || null;
}
