'use strict';
/**
 * Loads the REAL Apps Script files (code/apps-script/*.gs) into a Node sandbox with a fake Drive,
 * fake properties, fake cache and a controllable clock. Nothing here touches a real Google account
 * or the owner's files.
 */
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fx = require('./fixtures');

// Works in the repo layout (cdhub-write/apps-script) and in the zip layout (code/apps-script).
const CODE = fs.existsSync(path.join(__dirname, '..', 'code')) ? path.join(__dirname, '..', 'code') : path.join(__dirname, '..');
const GS_DIR = path.join(CODE, 'apps-script');
const ORDER = ['Config', 'Csv', 'Specs', 'Validate', 'Auth', 'Store', 'Photo', 'Dogcard', 'Files', 'Links', 'QrTag', 'Edit', 'Scores', 'Sink', 'Read', 'Inspect', 'Codes', 'Visit', 'Delegate', 'Web', 'Admin', 'Switches'];

// 2026-10-15 22:30:00 UTC = 23:30 BST (London is +01:00 until 25 Oct 2026)
const DEFAULT_NOW = Date.UTC(2026, 9, 15, 22, 30, 0);

function londonParts(ms) {
  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset'
  });
  const o = {};
  dtf.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = p.value; });
  let off = (o.timeZoneName || 'GMT').replace('GMT', '');
  if (off === '') off = 'Z'; // Java's XXX prints Z for a zero offset
  return { y: o.year, mo: o.month, d: o.day, h: o.hour, mi: o.minute, s: o.second, off };
}

function makeEnv(opts = {}) {
  const env = {
    nowMs: opts.nowMs || DEFAULT_NOW,
    props: Object.assign({}, opts.props || {}),
    fetches: [], google: opts.google || null, ranges: [],
    cache: {}, cacheCalls: { get: 0, put: 0, remove: 0, getAll: 0, putAll: 0 },
    email: opts.email || '',
    drive: [],          // [{id,title,content}]
    writes: [],         // every setContent: {title, old, next}
    created: [],        // every createFile title
    copies: [],         // every makeCopy {from,name}
    subfolders: {},     // name -> {files:[]}
    triggers: [],       // time-driven triggers created
    brokeOnce: false,
    logs: [],
    breakSetContent: false
  };
  let idc = 0;
  const addFile = (title, content) => { const f = { id: 'file' + (++idc), title, content }; env.drive.push(f); return f; };
  env.addFile = addFile;
  env.file = (title) => env.drive.filter((f) => f.title === title);
  env.text = (title) => env.file(title)[0].content;

  // A fake Google Sheet: f.sheet is an array of rows (arrays of strings, as shown in the cells).
  const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
  const addSheet = (title, rows) => { const f = { id: 'sheet' + (++idc), title, sheet: rows.map((r) => r.map(String)), fmt: {}, maxRows: Math.max(rows.length, 1) }; env.drive.push(f); return f; };
  env.addSheet = addSheet;
  env.rows = (title) => env.file(title)[0].sheet;
  env.sheetWrites = [];
  const lastRow = (f) => { for (let i = f.sheet.length - 1; i >= 0; i--) if ((f.sheet[i] || []).some((x) => x !== '')) return i + 1; return 0; };
  const lastCol = (f) => f.sheet.reduce((m, r) => { let c = 0; (r || []).forEach((x, j) => { if (x !== '') c = j + 1; }); return Math.max(m, c); }, 0);
  // London wall-clock text of a real date, as a Sheet in Europe/London shows yyyy-mm-dd hh:mm
  const london = (d) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value])); return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute; };
  const shown = (v, fm) => {
    if (v === undefined || v === null || v === '') return '';
    if (v instanceof Date) return london(v);
    if (typeof v === 'number') return fm === '0.0' ? v.toFixed(1) : fm === '0' ? v.toFixed(0) : String(v);
    return String(v);
  };
  const tabOf = (f) => {
    f.cfmt = f.cfmt || {};
    const cell = (rr, cc) => (f.sheet[rr - 1] || [])[cc - 1];
    return {
    getLastRow: () => lastRow(f), getLastColumn: () => lastCol(f), getMaxRows: () => Math.max(f.maxRows, f.sheet.length),
    // f.maxCols (opt-in, 9 Dec 2026): a grid exactly that wide, as Sheets has; a range past it throws until columns are inserted
    getMaxColumns: () => (f.maxCols != null ? f.maxCols : Math.max(26, lastCol(f))),
    insertColumnsAfter: (after, n) => { if (f.maxCols != null) f.maxCols += n; },
    getFilter: () => (f.filter ? { pretend: 'filter' } : null),
    insertRowsAfter: (after, n) => { f.maxRows = Math.max(f.maxRows, after + n); },
    deleteRow: (n) => { if (env.breakDeleteRow) return; f.sheet.splice(n - 1, 1); },   // breakDeleteRow: the delete does nothing (for the verify test)
    insertRowBefore: (n) => { f.sheet.splice(n - 1, 0, []); },
    setName: (n) => { f.tabName = n; },
    getRange: (r, c, nr, nc) => { env.ranges.push([f.title, r, c, nr || 1, nc || 1]);
      if (f.maxCols != null && c + (nc || 1) - 1 > f.maxCols) throw new Error('Those coordinates are outside the dimensions of the sheet.');
      // 1.5.67: rows past the sheet's size are refused too, as Sheets does (the save grows the sheet first)
      if (f.sheet && r + (nr || 1) - 1 > Math.max(f.maxRows || 0, f.sheet.length)) throw new Error('Those coordinates are outside the dimensions of the sheet.'); const grid = (fn) => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(fn(i, j)); out.push(row); } return out; }; return {
      // cells may hold text, real numbers or real dates (as Sheets does); shown the way the cell's number format says
      getDisplayValues: () => grid((i, j) => shown(cell(r + i, c + j), f.cfmt[(r + i) + ':' + (c + j)])),
      // 19 Dec 2026 (L2-L4): a TextFinder over this range, whole-cell matches on the shown text, in row order; env.breakTextFinder
      // makes it throw (the save then falls back to the full read); env.finders counts the searches made
      createTextFinder: (text) => {
        if (env.breakTextFinder) throw new Error('TextFinder failed');
        (env.finderRanges = env.finderRanges || []).push([f.title, r, c, nr || 1, nc || 1].join('|'));   // a search, not a read of the cells
        let whole = false;
        const tf = { matchEntireCell: (b) => { whole = !!b; return tf; }, matchCase: () => tf, useRegularExpression: () => tf,
          findAll: () => { env.finders = (env.finders || 0) + 1; const out = [];
            for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const v = shown(cell(r + i, c + j), f.cfmt[(r + i) + ':' + (c + j)]); const t = String(text);
              if (whole ? v === t : String(v).indexOf(t) >= 0) out.push({ getRow: () => r + i, getColumn: () => c + j }); }
            return out; } };
        return tf;
      },
      getValues: () => grid((i, j) => { const v = cell(r + i, c + j); return v === undefined ? '' : v; }),
      getNumberFormats: () => grid((i, j) => f.cfmt[(r + i) + ':' + (c + j)] || 'General'),
      setNumberFormats: (fs) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f.cfmt[(r + i) + ':' + (c + j)] = fs[i][j]; },
      setNumberFormat: (fm) => { for (let i = 0; i < nr; i++) { f.fmt[r + i] = fm; for (let j = 0; j < nc; j++) f.cfmt[(r + i) + ':' + (c + j)] = fm; } },
      clearContent: () => { for (let i = 0; i < nr; i++) if (f.sheet[r - 1 + i]) f.sheet[r - 1 + i] = f.sheet[r - 1 + i].map(() => ''); },
      setValues: (vals) => {
        env.sheetWrites.push({ title: f.title, row: r, vals });
        const hit = !env.breakTitle || env.breakTitle === f.title;
        const bad = hit && (env.breakSetValues === true || (env.breakSetValues === 'once' && !env.brokeOnce && (env.brokeOnce = true)));
        for (let i = 0; i < nr; i++) {
          while (f.sheet.length < r + i) f.sheet.push([]);
          const row = f.sheet[r - 1 + i];
          for (let j = 0; j < nc; j++) { const v = vals[i][j]; row[c - 1 + j] = (typeof v === 'number' || v instanceof Date) ? v : String(v); }
          if (bad && i === 0) row[c - 1] = row[c - 1] + 'X';
        }
      }
    }; }
    };
  };
  env.tabOf = tabOf;

  const wrap = (f) => ({
    getName: () => f.title, getId: () => f.id,
    // Drive's "last changed" time: any change to the file's text or cells gives a different time
    // f.frozenAt (1.5.69, TEST 10 Dec 2026): Drive kept the change time of an earlier write after a later one (coalesced)
    getLastUpdated: () => (f.frozenAt ? new Date(f.frozenAt) : new Date(parseInt(crypto.createHash('sha256').update(JSON.stringify([f.content, f.sheet, f.title])).digest('hex').slice(0, 10), 16))),
    getMimeType: () => (f.sheet ? SHEET_MIME : 'text/csv'),
    moveTo(dest) { f.parent = 'folder'; return this; },
    getSize: () => Buffer.byteLength(f.content, 'utf8'),
    getBlob: () => ({ getDataAsString: () => f.content, getBytes: () => (f.bytes || Buffer.from(f.content || '')), getContentType: () => f.mime || 'text/csv' }),
    getThumbnail: () => (f.thumb ? { getBytes: () => f.thumb, getContentType: () => 'image/png' } : null),
    setContent(s) {
      env.writes.push({ title: f.title, old: f.content, next: s });
      const hit = !env.breakTitle || env.breakTitle === f.title;
      const bad = hit && (env.breakSetContent === true || (env.breakSetContent === 'once' && !env.brokeOnce && (env.brokeOnce = true)));
      f.content = bad ? s.slice(0, -1) : s;
    },
    setName(n) { f.title = n; return this; },
    setTrashed(v) { if (f.failTrash) throw new Error('trash failed'); f.trashed = !!v; return this; },
    isTrashed: () => !!f.trashed,
    makeCopy(name, dest) { env.copies.push({ from: f.title, name }); const c = { id: 'copy' + (++idc), title: name, content: f.content }; dest.files.push(c); return wrap(c); }
  });
  const subFolderObj = (sf) => ({
    files: sf.files,
    getFiles() { const m = sf.files.map(wrap); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
    getFilesByName(t) { const m = sf.files.filter((f) => f.title === t).map(wrap); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; }
  });
  const folder = {
    getFoldersByName(n) { const m = env.subfolders[n] ? [subFolderObj(env.subfolders[n])] : []; let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
    createFolder(n) { env.subfolders[n] = { files: [] }; return subFolderObj(env.subfolders[n]); },
    getFilesByName(t) {
      const m = env.drive.filter((f) => f.title === t).map(wrap); let i = 0;
      return { hasNext: () => i < m.length, next: () => m[i++] };
    },
    createFile(t, c) { env.created.push(t); return wrap(addFile(t, c)); }
  };

  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(env.nowMs); else super(...a); }
    static now() { return env.nowMs; }
  }

  const ctx = {
    Date: FakeDate, console, Math, JSON, parseInt, parseFloat, isNaN, Object, Array, String, Number, RegExp, Error,
    Logger: { log: (m) => env.logs.push(String(m)) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in env.props ? env.props[k] : null),
      getProperties: () => Object.assign({}, env.props),
      setProperty: (k, v) => { env.props[k] = String(v); }
    }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => { env.cacheCalls.get++; return k in env.cache ? env.cache[k] : null; },
      put: (k, v) => { env.cacheCalls.put++; env.cache[k] = String(v); },
      remove: (k) => { env.cacheCalls.remove++; delete env.cache[k]; },
      // 4 Dec 2026: one round trip for many keys, as Apps Script's CacheService.getAll / putAll
      getAll: (keys) => { env.cacheCalls.getAll++; const o = {}; keys.forEach((k) => { if (k in env.cache) o[k] = env.cache[k]; }); return o; },
      putAll: (o) => { env.cacheCalls.putAll++; Object.keys(o).forEach((k) => { env.cache[k] = String(o[k]); }); },
      removeAll: (keys) => { env.cacheCalls.removeAll = (env.cacheCalls.removeAll || 0) + 1; keys.forEach((k) => { delete env.cache[k]; }); }
    }) },
    ScriptApp: {
      getProjectTriggers: () => env.triggers,
      deleteTrigger: (t) => { env.triggers.splice(env.triggers.indexOf(t), 1); },
      newTrigger: (fn) => ({ timeBased() { return this; }, everyDays() { return this; }, everyHours(h) { this.h = h; return this; }, atHour() { return this; }, after(ms) { this.ms = ms; return this; }, create() {
        // 19 Dec 2026 (trigger refresh): each trigger has its own id, as Apps Script's do; env.breakNewTrigger = a handler name whose create throws
        if (env.breakNewTrigger && env.breakNewTrigger === fn) throw new Error('Too many triggers');
        env.triggerSeq = (env.triggerSeq || 0) + 1; const uid = 'trg-' + env.triggerSeq; const t = { getHandlerFunction: () => fn, getUniqueId: () => uid, hours: this.h }; env.triggers.push(t); return t; } })
    },
    LockService: { getScriptLock: () => ({ waitLock() { if (env.lockBusy) throw new Error('lock busy'); }, releaseLock() {} }) },
    Session: { getActiveUser: () => ({ getEmail: () => env.email }), getScriptTimeZone: () => 'Europe/London' },   // the project setting
    // Google's answers for the owner sign-in check (Auth.gs authOwnerGoogle_). Tests set env.google; none = Google unreachable.
    UrlFetchApp: { fetch: (url, o) => {
      env.fetches.push({ url, headers: (o && o.headers) || {} });
      if (!env.google) throw new Error('no network in tests');
      const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
      if (url.indexOf('https://oauth2.googleapis.com/tokeninfo?access_token=') === 0) {
        if (env.googleBusy) return resp(503, { error: 'backend_error' });   // Google answered, but only "try later"
        const t = env.google.tokens[decodeURIComponent(url.split('=')[1])];
        return t ? resp(200, { aud: t.aud, azp: t.aud, expires_in: String(t.expires_in == null ? 3000 : t.expires_in) }) : resp(400, { error: 'invalid_token' });
      }
      if (url.indexOf('https://www.googleapis.com/drive/v3/about') === 0) {
        const t = env.google.tokens[String((o && o.headers && o.headers.Authorization) || '').replace('Bearer ', '')];
        return t ? resp(200, { user: { emailAddress: t.email, displayName: t.name } }) : resp(401, {});
      }
      return resp(404, {});
    } },
    DriveApp: {
      getFolderById: (id) => {
        if (id === 'FOLDER-TEST') return folder;
        if (id && id === env.props.DOG_PHOTOS_FOLDER_ID) {
          if (!env.photos) env.photos = [];
          return {
            createFile(blob) {
              const name = blob && blob.getName ? blob.getName() : String(blob);
              const bytes = blob && blob.getBytes ? Buffer.from(blob.getBytes()) : Buffer.alloc(0);
              const f = { id: 'photo' + (++idc), title: name, content: '', bytes, mime: blob && blob.getContentType ? blob.getContentType() : '', parent: 'photos' };
              env.photos.push(f);
              env.created.push(name);
              return wrap(f);
            }
          };
        }
        if (id && id === env.props.FILES_FOLDER_ID) {
          if (!env.stored) env.stored = [];
          return {
            createFile(blob) {
              const f = { id: 'stored' + (++idc), title: blob.getName(), content: '', bytes: Buffer.from(blob.getBytes()), mime: blob.getContentType(), parent: 'files' };
              env.stored.push(f); env.drive.push(f); env.created.push(f.title);
              return wrap(f);
            }
          };
        }
        throw new Error('no folder');
      },
      getFileById: (id) => { env.fileFetches = (env.fileFetches || 0) + 1; const f = env.drive.find((x) => x.id === id); if (!f) throw new Error('no file'); return wrap(f); },
      // 4 Dec 2026: Drive's search, for the files named by title in the BLD folder (one call, files with their details)
      searchFiles: (q) => {
        (env.driveSearches = env.driveSearches || []).push(q);
        if (env.breakSearch) throw new Error('search failed');
        // a title as Drive's query language writes it: backslash and apostrophe escaped with a backslash
        const titles = Array.from(String(q).matchAll(/title = '((?:[^'\\]|\\.)*)'/g)).map((m) => m[1].replace(/\\(.)/g, '$1'));
        const m = env.drive.filter((f) => titles.includes(f.title) && !f.trashed).map(wrap); let i = 0;
        return { hasNext: () => i < m.length, next: () => m[i++] };
      }
    },
    SpreadsheetApp: {
      flush() {},
      // f.extraTabs (opt-in): more tabs after the first, e.g. a removed-rows tab; the save system uses the first tab only
      openById: (id) => { const f = env.drive.find((x) => x.id === id && x.sheet); if (!f) throw new Error('no sheet'); return { getSheets: () => [tabOf(f)].concat((f.extraTabs || []).map(tabOf)), getId: () => f.id }; },
      create: (title, rows, cols) => { env.created.push(title); const f = addSheet(title, []); f.maxRows = rows; return { getSheets: () => [tabOf(f)], getId: () => f.id }; }
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ text: s, setMimeType() { return this; }, getContent() { return s; } })
    },
    HtmlService: {
      createHtmlOutput: (s) => ({ html: s, setTitle() { return this; } }),
      createHtmlOutputFromFile: (n) => ({ html: '[file ' + n + ']', setTitle() { return this; } })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
      computeDigest: (alg, str) => Array.from(crypto.createHash('sha256').update(Buffer.isBuffer(str) ? str : String(str), 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      getUuid: () => crypto.randomUUID(),
      base64Decode(s) {
        const str = String(s || '');
        if (!/^[A-Za-z0-9+/]+=*$/.test(str)) throw new Error('bad base64');
        return Buffer.from(str, 'base64');
      },
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob(data, mime, name) {
        const bytes = Buffer.from(data);
        return { getName: () => name, getContentType: () => mime, getBytes: () => bytes, getDataAsString: () => bytes.toString('utf8') };
      },
      formatDate(d, tz, pattern) {
        const p = londonParts(d.getTime());
        if (tz === 'UTC') {
          const u = new Date(d.getTime()).toISOString();
          if (pattern === "yyyy-MM-dd'T'HH:mm:ss'Z'") return u.slice(0, 19) + 'Z';
          if (pattern === 'yyyyMMdd-HHmmss') return u.slice(0, 10).replace(/-/g, '') + '-' + u.slice(11, 19).replace(/:/g, '');
        }
        if (pattern === 'yyyy-MM-dd') return `${p.y}-${p.mo}-${p.d}`;
        if (pattern === 'yyyyMMdd-HHmmss') return `${p.y}${p.mo}${p.d}-${p.h}${p.mi}${p.s}`;
        if (pattern === "yyyy-MM-dd'T'HH:mm:ssXXX") return `${p.y}-${p.mo}-${p.d}T${p.h}:${p.mi}:${p.s}${p.off}`;
        throw new Error('pattern not mocked: ' + pattern);
      }
    }
  };
  vm.createContext(ctx);
  ORDER.forEach((n) => {
    const file = path.join(GS_DIR, n + '.gs');
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  });
  env.ctx = ctx;
  return env;
}

/** A ready-to-use environment: fake folder, lookups, header-only target + pending files, one staff code, saving ON. */
function standardEnv(over = {}) {
  const env = makeEnv(Object.assign({ props: {} }, over));
  const c = fx.csvFiles();
  Object.keys(c).forEach((t) => env.addFile(t, c[t]));
  if (over.noTargets !== true) {
    env.addFile('BLD-area_reading.csv', fx.headerOnly(fx.AREA_READING_HEADER));
    env.addFile('BLD-_pending.csv', fx.headerOnly(fx.PENDING_HEADER));
    env.addFile('BLD-occupancy_check.csv', fx.headerOnly(fx.OCCUPANCY_CHECK_HEADER));
  }
  Object.assign(env.props, {
    BLD_FOLDER_ID: 'FOLDER-TEST', TENANT_ID: fx.TENANT, ADMIN_EMAILS: 'owner@example.test',
    SAVE_ENABLED: 'true', TABLE_ON_area_reading: 'true'
  }, over.props || {});
  env.ctx.adminSetup();
  env.codes = {};
  // add codes through the real admin function by temporarily editing its constants
  const src = fs.readFileSync(path.join(GS_DIR, 'Admin.gs'), 'utf8');
  const mk = (name, role) => {
    const s = src.replace("var NAME = 'Example Name';", `var NAME = '${name}';`).replace("var ROLE = 'STAFF';", `var ROLE = '${role}';`);
    vm.runInContext(s.replace(/function admin(\w+)\(/g, 'function admin$1_t(') , env.ctx);
    return env.ctx.adminAddStaffCode_t();
  };
  env.codes.staff = mk('Sam Staff', 'STAFF');
  env.codes.owner = mk('Olive Owner', 'OWNER');
  // public ids (sc-xxxxxx) of the two codes, read from the registry; the ids are not secret
  env.ids = {};
  const reg = JSON.parse(env.props.STAFF_REGISTRY);
  Object.keys(reg).forEach((h) => { env.ids[reg[h].who === 'Sam Staff' ? 'staff' : 'owner'] = reg[h].id; });
  return env;
}

let rid = 0;
const nextRid = () => 'req-test-' + String(++rid).padStart(6, '0');

function req(env, over = {}) {
  return Object.assign({
    v: 1, request_id: nextRid(), code: env.codes.staff, table: 'area_reading', action: 'add',
    fields: { area_id: 'area-t1', min_c: '21.4', max_c: '24.1' }
  }, over);
}

/** Run a save and return {ok, result} or {ok:false, code, message, fields} - the same shape the web app sends. */
function save(env, r) {
  try { return { ok: true, result: env.ctx.sinkHandle_(r) }; }
  catch (e) { return env.ctx.errorBody_(e); }
}

module.exports = { makeEnv, standardEnv, req, save, nextRid, DEFAULT_NOW };
