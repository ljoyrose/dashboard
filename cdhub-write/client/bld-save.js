/*!
 * BLDSave - the browser side of the BLD write path.
 *
 * Checks an entry, then sends ONE request to the Apps Script, which checks again and writes. Never touches Drive.
 * Ships OFF: no Script URL, or saving off, refuses every save. No data, codes or URLs live in this file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDSave = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var URL_OK = /^https:\/\/script\.google\.com\/(a\/macros\/[A-Za-z0-9.\-]+|macros)\/s\/[A-Za-z0-9_\-]+\/exec$/;
  var URL_KEY = 'bld.scriptUrl';
  var CODE_KEY = 'bld.staffCode';
  var WORDS_KEY = 'bld.words';   // species words from the last read that had them; a miss keeps them
  var OWNER_SKIP_KEY = 'bld.owner.skip';   // this tab chose "Use a staff code instead" (sessionStorage)
  var READ_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
  var TIMEOUT_MS = 150000;  // live saves took 17-127 s; a shorter wait said "could not reach" for saves that landed
  /* A FILE WAITS LONGER (a PDF's file_add took 15 s and its link 10 s on the script, plus the upload on 4G).
     A body that carries file bytes waits TIMEOUT_MS plus 40 ms for each KB sent (about 25 KB/s up). */
  var WAIT_PER_KB = 40;
  function waitMs(body) { var d = body && body.fields && body.fields.data_base64; return TIMEOUT_MS + (typeof d === 'string' ? Math.ceil(d.length / 1024) * WAIT_PER_KB : 0); }

  /* ----- mirror of the server rules, for instant feedback only. The server is the judge. ----- */
  var TEMP_RE = /^-?\d{1,2}(\.\d)?$/;   // 1 decimal place
  var TABLES = {
    area_reading: {
      label: 'Room temperatures', file: 'BLD-area_reading.csv',
      fields: {
        area_id: { type: 'ref', lookup: 'area', required: true, label: 'Room' },
        min_c: { type: 'temp', label: 'Lowest (min) C' },    // needed unless room_empty = yes (as the save, Specs.gs)
        max_c: { type: 'temp', label: 'Highest (max) C' },
        spot_c: { type: 'temp', label: 'Spot reading C' },
        mitigation_note: { type: 'text', label: 'What was done about it' },
        room_empty: { type: 'enum', values: ['yes'], label: 'Room empty' },   // no dog; a reading is optional
        thermometer_id: { type: 'ref', lookup: 'thermometer', ifLoaded: true, label: 'Thermometer' }   // checked only when the thermometer list is loaded
      }
    },
    occupancy: {
      label: 'Where the dogs are', file: 'BLD-occupancy.csv',
      fields: {
        subject_id: { type: 'ref', lookup: 'subject', required: true, label: 'Dog' },
        area_id: { type: 'ref', lookup: 'area', required: true, label: 'Room' }
      }
    },
    occupancy_check: {
      label: 'All the rest unmoved', file: 'BLD-occupancy_check.csv',
      fields: {
        dog_ids: { type: 'idlist', lookup: 'subject', required: true, max: 500, label: 'Dogs confirmed where they were' },
        moved_count: { type: 'count', label: 'Dogs moved today' },
        note: { type: 'text', label: 'Note' }
      }
    },
    code_vaults: {
      // Codes vault: sealed in the browser (lib/code-vault.js). Hex and public ids only: never a code or the password.
      label: 'Codes vault', file: 'BLD-code_vaults.csv',
      fields: {
        code_id: { type: 'text', required: true, label: 'Code' },
        cipher: { type: 'text', required: true, label: 'Sealed code' },
        iv: { type: 'text', required: true, label: 'IV' },
        salt: { type: 'text', required: true, label: 'Salt' },
        kdf: { type: 'text', required: true, label: 'Sealed with' },
        kdf_iter: { type: 'text', required: true, label: 'Rounds' }
      }
    },
    staff: {
      label: 'Staff roster', file: 'BLD-staff.csv',
      fields: {
        person_id: { type: 'ref', lookup: 'person', required: true, label: 'Person' },
        role: { type: 'text', required: true, label: 'Role' },
        employment: { type: 'enum', values: ['full_time', 'part_time'], required: true, label: 'Full or part time' },
        started_on: { type: 'date', required: true, label: 'Started' },
        ended_on: { type: 'date', label: 'Ended' }
      }
    }
  };

  function safeStorage(kind) {
    try { var s = root_()[kind]; var k = '__bs_t'; s.setItem(k, '1'); s.removeItem(k); return s; } catch (e) { return null; }
  }
  function root_() { return (typeof window !== 'undefined') ? window : {}; }

  /**
   * Board A: an owner uses the SAME Google sign-in as CD Hub (auth.js keeps it in this browser),
   * so no code is needed. Returns the live access token, or '' when there is none, it has expired, or this tab chose to
   * use a staff code. The save script decides who is an owner (ADMIN_EMAILS); a token alone never grants anything.
   */
  function ownerToken() {
    var g = root_(), A = g.DashAuth;
    if (!A || typeof A.valid !== 'function') return '';
    try { if (g.sessionStorage && g.sessionStorage.getItem(OWNER_SKIP_KEY)) return ''; } catch (e) { /* no storage: carry on */ }
    var s = A.valid();
    if (!s || (A.hasScope && !A.hasScope(s, READ_SCOPE))) return '';
    return s.access_token || '';
  }
  /** An owner sign-in is kept in this browser but has run out (about an hour): it can be renewed quietly. */
  function ownerExpired() {
    var g = root_(), A = g.DashAuth;
    if (!A || typeof A.read !== 'function') return false;
    try { if (g.sessionStorage && g.sessionStorage.getItem(OWNER_SKIP_KEY)) return false; } catch (e) { /* carry on */ }
    var s = A.read();
    return !!(s && (!A.hasScope || A.hasScope(s, READ_SCOPE)) && Date.now() >= s.expires_at);
  }
  /* (owner saves: "only 1 of my readings saved"): a token that runs out mid-round is renewed quietly and the
     request is sent again, instead of the tab being switched to staff codes. The page registers how to renew
     (setOwnerRefresher); refreshOwnerToken() resolves the new token, or '' when Google could not renew it within 10 s.
     One renewal at a time: every caller waiting shares it. Also used by the save outbox (#737) before a resend. */
  var ownerRefresher = null, ownerRefreshing = null, OWNER_REFRESH_MS = 10000;
  function setOwnerRefresher(fn) { ownerRefresher = typeof fn === 'function' ? fn : null; }
  function refreshOwnerToken() {
    if (!ownerRefresher) return Promise.resolve(ownerToken());
    if (ownerRefreshing) return ownerRefreshing;
    ownerRefreshing = new Promise(function (done) {
      var t = setTimeout(function () { done(ownerToken()); }, OWNER_REFRESH_MS);
      try { Promise.resolve(ownerRefresher()).then(function () { clearTimeout(t); done(ownerToken()); }, function () { clearTimeout(t); done(ownerToken()); }); }
      catch (e) { clearTimeout(t); done(ownerToken()); }
    });
    ownerRefreshing.then(function () { ownerRefreshing = null; });
    return ownerRefreshing;
  }
  /** Stop (true) or allow again (false) the owner sign-in on this tab. */
  function ownerSkip(on) {
    try { var ss = root_().sessionStorage; if (ss) { if (on) ss.setItem(OWNER_SKIP_KEY, '1'); else ss.removeItem(OWNER_SKIP_KEY); } } catch (e) { /* ignore */ }
  }

  function create(opts) {
    opts = opts || {};
    var doFetch = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root_()) : null);
    var local = opts.localStorage !== undefined ? opts.localStorage : safeStorage('localStorage');
    var session = opts.sessionStorage !== undefined ? opts.sessionStorage : safeStorage('sessionStorage');
    var lookups = {};
    var status = { checked: false, reachable: null, saveEnabled: false, readEnabled: false, tables: {}, proposed: [], version: '' };
    var scriptUrl = '';

    function get(store, k) { try { return store ? (store.getItem(k) || '') : ''; } catch (e) { return ''; } }
    function put(store, k, v) { try { if (store) { if (v) store.setItem(k, v); else store.removeItem(k); } } catch (e) { /* ignore */ } }

    function setScriptUrl(u, remember) {
      u = String(u || '').trim();
      if (!u) { scriptUrl = ''; if (remember) put(local, URL_KEY, ''); status = { checked: false, reachable: null, saveEnabled: false, tables: {}, version: '' }; return { ok: true }; }
      if (!URL_OK.test(u)) {
        return { ok: false, message: 'That does not look like a Script URL. It should start https://script.google.com/macros/s/ and end /exec.' };
      }
      scriptUrl = u;
      if (remember) put(local, URL_KEY, u);
      return { ok: true };
    }
    if (opts.scriptUrl) setScriptUrl(opts.scriptUrl, false);
    else { var saved = get(local, URL_KEY); if (saved) setScriptUrl(saved, false); }

    function setCode(c, keepForTab) { c = String(c || '').trim(); if (c !== inMemoryCode && typeof dropCache === 'function') dropCache(undefined, true); /* the phone copy is tied to the code, so it stays for the same code */ lastRole = ''; lastName = ''; lastId = ''; if (keepForTab !== false) put(session, CODE_KEY, c); inMemoryCode = c; if (c && typeof scheduleRetry === 'function') scheduleRetry(1000); }
    var inMemoryCode = get(session, CODE_KEY);
    function getCode() { return inMemoryCode; }
    var googleFn = typeof opts.google === 'function' ? opts.google : (opts.google === false ? function () { return ''; } : ownerToken);
    /** A staff code, or an owner's Google sign-in. */
    function hasAuth() { return !!getCode() || !!googleFn() || (googleFn === ownerToken && ownerExpired()); }
    /* owner sign-in only (no code): renew a run-out token before sending, so the request goes with Google */
    function ownerMode() { return !getCode() && googleFn === ownerToken; }
    function freshGoogle() { return ownerMode() && !googleFn() && ownerExpired() ? refreshOwnerToken() : Promise.resolve(googleFn()); }
    /* the script refused the Google sign-in (run out or not checkable just now): renew once and send again. Nothing was
       saved by the refused request, and the same request id goes again, so it can never save twice. */
    function googleRefused(j) { return ownerMode() && j && j.ok === false && (j.code === 'GOOGLE_NOT_OWNER' || j.code === 'GOOGLE_SIGNIN_EXPIRED' || j.code === 'NO_CODE' || j.code === 'GOOGLE_UNREACHABLE'); }
    function sendJson(body) {
      return freshGoogle().then(function () {
        withGoogle(body);
        return withTimeout(doFetch(scriptUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }))
          .then(function (r) { return r.json(); });
      });
    }
    function sendWithRenew(body) {
      return sendJson(body).then(function (j) {
        if (!googleRefused(j)) return j;
        var before = body.google_token || '';
        return refreshOwnerToken().then(function (t) { if (!t || t === before) return j; delete body.google_token; return sendJson(body); });
      });
    }
    /** Adds the owner's Google token to a request body when there is one (the code still goes too, as the fallback). */
    function withGoogle(body) { var g = googleFn(); if (g) body.google_token = g; else delete body.google_token; return body; }
    var lastName = '';   // the name held against this code, from the last read (Welcome line only)
    var lastId = '';     // this code's own id (sc-...), from the last read: the person_id of its own rows
    var lastRole = '';   // the role the script reported for this code on the last read: OWNER, STAFF, GUEST... ('' until a read). For showing buttons only; the script still decides.
    var lastWords = {}; try { lastWords = JSON.parse(get(local, WORDS_KEY) || '{}') || {}; } catch (e) { lastWords = {}; }
    function clearCode() { dropCache(); inMemoryCode = ''; lastRole = ''; lastName = ''; lastId = ''; put(session, CODE_KEY, ''); }

    function setLookups(l) { lookups = l || {}; }
    function lookupSize(name) { var l = lookups[name]; return !l ? 0 : (Array.isArray(l) ? l.length : Object.keys(l).length); }

    /** Is saving on? Reads switches only, no data. */
    function checkStatus() {
      if (!scriptUrl) { status = { checked: true, reachable: null, saveEnabled: false, tables: {}, version: '' }; return Promise.resolve(status); }
      if (!doFetch) return Promise.resolve(status);
      return withTimeout(doFetch(scriptUrl, { method: 'GET', redirect: 'follow' }))
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var t = {};
          (j.tables || []).forEach(function (x) { t[x.key] = { on: !!x.on, mode: x.mode, file: x.file }; });
          status = { checked: true, reachable: true, saveEnabled: !!j.saveEnabled, readEnabled: !!j.readEnabled, tables: t, proposed: j.proposed || [], version: j.version || '' };
          // the tenant's time zone (locale row); London until the first status check
          if (typeof j.timeZone === 'string' && /^[A-Za-z]+(\/[A-Za-z0-9_+\-]+){1,2}$|^UTC$/.test(j.timeZone)) {
            status.timeZone = j.timeZone;
            if (typeof self !== 'undefined') self.BLD_TZ = j.timeZone;
          }
          return status;
        })
        .catch(function () {
          status = { checked: true, reachable: false, saveEnabled: false, tables: {}, version: '' };
          return status;
        });
    }

    // Saves from this device go one at a time (the round sent every room at once, the script lets one
    // save write at a time, and the rest gave up after its wait with "Someone else is saving right now"). The time limit
    // starts when a save is actually sent, not while it waits its turn. Reads are not queued: they never wait for a save.
    // (OV12: a round of saves all said "Saving..." for minutes): each save can be told its place in the
    // line. onTurn(n) is called with n = how many saves are ahead of it on this device, again whenever that changes,
    // and with 0 when it is actually being sent. Screens show "Waiting, n ahead" until 0, then "Saving...".
    var saveTurn = Promise.resolve(), sending = 0, line = [];
    function tellLine() {
      line.forEach(function (e, i) {
        if (e.onTurn && e.told !== i) { e.told = i; try { e.onTurn(i); } catch (x) { /* a screen's own error never stops a save */ } }
      });
    }
    function oneAtATime(send, onTurn) {
      sending++;
      var me = { onTurn: typeof onTurn === 'function' ? onTurn : null, told: -1 };
      line.push(me);
      tellLine();
      var p = saveTurn.then(send, send);
      saveTurn = p.then(function () {}, function () {});
      var done = function () { sending--; var i = line.indexOf(me); if (i >= 0) line.splice(i, 1); tellLine(); };
      p.then(done, done);
      return p;
    }
    // Leaving the page while saves are still waiting their turn would drop them: the browser asks
    // "Leave site?" first. Nothing is kept on the device: the staff code never goes into storage for this.
    var win = root_();
    if (win.addEventListener) win.addEventListener('beforeunload', function (e) {
      if (sending > 0) { e.preventDefault(); e.returnValue = ''; return ''; }
    });

    // Two people saving at once: the script lets one save write at a time and answers BUSY to a save
    // that waited too long. Nothing was written, so the same save (same request id) is sent again after a short,
    // random pause, up to BUSY_TRIES times, before the person is told.
    var BUSY_TRIES = 3;
    var BUSY_PAUSE_MS = opts && typeof opts.busyPauseMs === 'number' ? opts.busyPauseMs : null;   // tests only
    function busyRetry(sendOnce, tries) {
      return sendOnce().then(function (j) {
        if (j && j.ok === false && j.code === 'BUSY' && (tries || 0) < BUSY_TRIES) {
          return new Promise(function (r) { setTimeout(r, BUSY_PAUSE_MS != null ? BUSY_PAUSE_MS : 1500 + Math.floor(Math.random() * 2500)); })
            .then(function () { return busyRetry(sendOnce, (tries || 0) + 1); });
        }
        return j;
      });
    }

    function withTimeout(p, ms) {
      return new Promise(function (resolve, reject) {
        var t = setTimeout(function () { reject(new Error('timeout')); }, ms || TIMEOUT_MS);
        p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
      });
    }

    /* NEVER LOSE AN ENTRY (most of a temperature round was still waiting its turn
       when the app closed, and nothing was kept). Every save is kept on this device the moment it is pressed, before
       it waits its turn, and leaves only when the save script answers. With no answer (no signal, timeout, script busy,
       saving switched off for a moment) it stays kept and is sent again by itself with the SAME request id: soon after
       the page opens, every minute while anything waits, when the signal returns, and on "Send now".
       - The script remembers each request id for 6 hours and answers a repeat with the first answer, so a resend never
         saves twice. After 5 hours a kept entry is no longer sent by itself (the script may have forgotten it): it is
         shown as "not confirmed" and the person checks the records, then sends it or removes it.
       - A save the script refuses (a check failed) leaves the box and is listed as "Not saved" with the reason.
       - The staff code and any Google token are never kept with an entry: they are added again when it is sent. */
    var OUTBOX_KEY = 'bld.outbox', REFUSED_KEY = 'bld.outbox.refused', ASIDE_KEY = 'bld.outbox.aside';
    /* STOP AFTER BUSY: an entry the save script answers "busy" 3 times in a row is
       not sent by itself again: each resend could take the script's lock and keep every other save waiting. The stop is
       kept on this phone (a reload or another tab does not start again) until Send now. The entry stays kept. */
    var STOP_KEY = 'bld.outbox.stopped', BUSY_STOP = 3;
    function stoppedNow() { return get(local, STOP_KEY) || ''; }
    function setStopped(why) { put(local, STOP_KEY, why || ''); }
    var OUTBOX_AUTO_MS = 23 * 3600000;   // sent again by itself for 23 h; after 6 h (the script's longest memory of request ids) each is checked against the records first (kept-check.js)
    // Answers that mean "not this time" (no signal, script busy or switched off, not set up yet): the entry stays kept
    // and is tried again. No answer at all, or one with no code, counts the same. Every other answer from the script is
    // a refusal (the entry or the code is wrong): it leaves the box and is listed as "Not saved" with the reason.
    var RETRY_ON = { NETWORK: 1, UNREACHABLE: 1, BAD_ANSWER: 1, TIMEOUT: 1, BUSY: 1, CHANGED_DURING_WRITE: 1, LOG_FAILED: 1, SAVE_OFF: 1, TABLE_OFF: 1, NOT_CONFIGURED: 1, NOT_SET_UP: 1, GOOGLE_UNREACHABLE: 1, FOLDER_UNREACHABLE: 1, NO_CODE: 1 };
    /* SIGN IN AGAIN: a Google sign-in lasts about an hour. When it has ended, or the
       script says this sign-in may not save (or no one is signed in), nothing was wrong with the entry, so it is never refused for
       that: it stays kept and waits until someone signs in again or enters a code, then goes by itself. It is not sent
       again with the same sign-in. A wrong staff code is still refused and said plainly ("not recognised"). */
    var SIGN_IN = { GOOGLE_NOT_OWNER: 1, GOOGLE_SIGNIN_EXPIRED: 1, NO_CODE: 1 };   // GOOGLE_SIGNIN_EXPIRED: the script's "sign in again"
    var SIGNIN_MSG = 'Not sent yet: sign in again (or enter your code). It is kept on this device and goes by itself once you do, so do not type it again.';
    var authWait = null;   // the sign-in that was turned down; nothing is sent with it again
    function authNow() { return getCode() + '|' + googleFn(); }
    function refused(j) { return !!(j && !j.ok && j.code && !RETRY_ON[j.code] && !SIGN_IN[j.code]); }
    var outboxFns = [], inFlight = {}, deliveredFns = [];
    /* a kept entry has been sent and saved: tell the screens (job evidence photos wait for their save by request id) */
    function delivered(item, j) { deliveredFns.forEach(function (f) { try { f(item, j); } catch (e) { /* a screen's listener must not stop saving */ } }); }
    function jsonList(k) { try { var a = JSON.parse(get(local, k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function outboxRead() { return jsonList(OUTBOX_KEY); }
    function outboxNotify() { outboxFns.forEach(function (f) { try { f(outboxRead().length, jsonList(REFUSED_KEY)); } catch (e) { /* a screen's listener must not stop saving */ } }); }
    function outboxWrite(a) { put(local, OUTBOX_KEY, a.length ? JSON.stringify(a) : ''); outboxNotify(); }
    /* a photo or PDF (file_add) is too big to keep on the phone. The whole box is one localStorage value,
       so a few kept photos could fill the phone's storage, and then nothing new could be kept at all. Like the CD Hub
       outbox, an entry over KEEP_MAX is not kept: with no answer it says so plainly instead of claiming it is kept.
       Resolves true only when the entry is really in the box (a full store is caught, not hidden). */
    var KEEP_MAX = 60000;
    function keepEntry(body) {
      var b = JSON.parse(JSON.stringify(body)); delete b.code; delete b.google_token;
      if (JSON.stringify(b).length > KEEP_MAX) return false;
      var all = outboxRead(), was = all.filter(function (x) { return x.id === b.request_id; })[0];
      var a = all.filter(function (x) { return x.id !== b.request_id; });
      var item = { id: b.request_id, body: b, at: new Date().toISOString() };
      if (was && was.unsure) item.unsure = true;
      a.push(item);
      outboxWrite(a);
      return outboxRead().some(function (x) { return x.id === b.request_id; });
    }
    var NOT_KEPT_MSG = 'No answer, and this is too big to keep on this device, so it was not saved. Try again when there is signal.';
    /** A result that would say "kept" for an entry that is not in the box says it was not saved instead. */
    function unkept(r) { return r && r.kept ? { ok: false, code: r.code === 'NETWORK' ? 'NOT_KEPT' : r.code, kept: false, requestId: r.requestId, message: NOT_KEPT_MSG } : r; }
    /* SAVED, NOT "NOT SAVED" (live saves took 19-60 s; the first try saved, its answer never came,
       the resend was answered DUPLICATE and the page said Not saved). A try that got no answer may have saved. When
       an entry sent again after such a try is answered DUPLICATE, its first try saved it: it counts as saved, with a
       tick. A DUPLICATE for an entry whose every try was answered is still shown as before (a different entry). */
    function markUnsure(id) {
      var a = outboxRead(), hit = false;
      a.forEach(function (x) { if (x.id === id && !x.unsure) { x.unsure = true; hit = true; } });
      if (hit) put(local, OUTBOX_KEY, JSON.stringify(a));
    }
    function answerFor(id, j) {
      if (!(j && j.ok === false && j.code === 'DUPLICATE')) return j;
      var item = outboxRead().filter(function (x) { return x.id === id; })[0];
      return item && item.unsure ? { ok: true, result: { status: 'saved', repeat: true, earlier_try: true, was: j.duplicate_of || '' } } : j;
    }
    function dropEntry(id) { var a = outboxRead(), b = a.filter(function (x) { return x.id !== id; }); if (b.length !== a.length) outboxWrite(b); }
    /* REMOVED MEANS KEPT ASIDE: what the person removes, dismisses or what no longer fits the refused list is
       kept aside on this phone (ASIDE_KEY), whole, never sent from there and never dropped. Undo puts back what was set
       aside in the last ASIDE_UNDO_MS; older stays kept, out of sight. */
    var ASIDE_UNDO_MS = 8 * 86400000;
    function setAside(list, from) {
      if (!list.length) return;
      var at = new Date().toISOString();
      put(local, ASIDE_KEY, JSON.stringify(jsonList(ASIDE_KEY).concat(list.map(function (x) { var y = JSON.parse(JSON.stringify(x)); y.asideAt = at; y.asideFrom = from; return y; }))));
    }
    function asideRecent() { var now = Date.now(); return jsonList(ASIDE_KEY).filter(function (x) { return !x.coveredAt && now - Date.parse(x.asideAt) < ASIDE_UNDO_MS; }); }
    /* RESENT AND SAVED (the owner 17 Dec 2026): once the same reading (room, thermometer, day and half day) is saved again,
       its removed copy is marked covered: it leaves the line and Undo (Undo would send it twice) and stays kept, never dropped. */
    /* A blank thermometer matches any (older and one-thermometer readings leave it out). Only a reading in the records
       counts: saved, DUPLICATE (already there) or found by the records look-up; a queued one waits for approval. */
    function sameSlot(a, b) {
      a = a || {}; b = b || {};
      return !!(a.area_id && a.period_start && a.area_id === b.area_id && String(a.period_start).slice(0, 13) === String(b.period_start || '').slice(0, 13)
        && (!a.thermometer_id || !b.thermometer_id || a.thermometer_id === b.thermometer_id));
    }
    function inRecords(j) { return !!(j && ((j.ok && !(j.result && j.result.status === 'queued')) || j.code === 'DUPLICATE')); }
    function coverAside(body) {
      if (!(body && body.table === 'area_reading' && body.fields && body.fields.area_id && body.fields.period_start)) return;
      var all = jsonList(ASIDE_KEY), at = new Date().toISOString(), hit = false;
      all.forEach(function (x) {
        var t = x.body ? x.body.table : x.table, f = x.body ? x.body.fields : x.fields;
        if (!x.coveredAt && t === 'area_reading' && sameSlot(body.fields, f)) { x.coveredAt = at; hit = true; }
      });
      if (hit) { put(local, ASIDE_KEY, JSON.stringify(all)); outboxNotify(); }
    }
    function undoAside() {
      var all = jsonList(ASIDE_KEY), now = Date.now(), back = all.filter(function (x) { return !x.coveredAt && now - Date.parse(x.asideAt) < ASIDE_UNDO_MS; });
      [[OUTBOX_KEY, 'box'], [REFUSED_KEY, 'refused']].forEach(function (p) {
        var have = {}, cur = jsonList(p[0]); cur.forEach(function (x) { have[x.id] = 1; });
        var add = back.filter(function (x) { return x.asideFrom === p[1] && !have[x.id]; }).map(function (x) { var y = JSON.parse(JSON.stringify(x)); delete y.asideAt; delete y.asideFrom; if (p[1] === 'box') { y.checkFirst = true; y.undone = true; delete y.onFile; delete y.tried; delete y.removed; } return y; });
        if (add.length) put(local, p[0], JSON.stringify(cur.concat(add)));
      });
      put(local, ASIDE_KEY, JSON.stringify(all.filter(function (x) { return back.indexOf(x) < 0; })));
      outboxNotify();
    }
    function refuseEntry(id, j) {
      var item = outboxRead().filter(function (x) { return x.id === id; })[0];
      if (!item) return;
      var rf = jsonList(REFUSED_KEY).filter(function (x) { return x.id !== id; });
      rf.push({ id: id, at: item.at, table: item.body.table || '', action: item.body.action || '', fields: item.body.fields || {}, code: (j && j.code) || '', message: (j && j.message) || '' });
      if (rf.length > 50) setAside(rf.slice(0, rf.length - 50), 'refused');   // the list shows 50; the rest are kept aside, not dropped
      put(local, REFUSED_KEY, JSON.stringify(rf.slice(-50)));
    }
    /** After an answer: saved (or already saved) and refused leave the box; anything else keeps it for another try. */
    function alreadyEnded(j) { return !!(j && !j.ok && j.code === 'NOT_ALLOWED' && /already ended/i.test(j.message || '')); }
    /* MAY OR MAY NOT HAVE SAVED (a live job save came back UNEXPECTED). It is never refused (the row may be
       in the records) and never sent again blindly (a second row): it stays kept, and before the next try it is looked
       up in the records (kept-check.js). Found = saved. */
    function markCheckFirst(id) {
      var a = outboxRead(), hit = false;
      a.forEach(function (x) { if (x.id === id && !x.checkFirst) { x.checkFirst = true; x.unsure = true; hit = true; } });
      if (hit) put(local, OUTBOX_KEY, JSON.stringify(a));
    }
    function busyCount(id, j) {
      var a = outboxRead(), n = 0;
      a.forEach(function (x) { if (x.id === id) { x.busyN = j && j.code === 'BUSY' ? (x.busyN || 0) + 1 : 0; n = x.busyN; } });
      outboxWrite(a);
      return n;
    }
    function settle(id, j, auth) {
      if (j && (j.ok || j.code === 'DUPLICATE' || alreadyEnded(j))) {
        authWait = null;
        if (inRecords(j)) coverAside((outboxRead().filter(function (x) { return x.id === id; })[0] || {}).body);
        dropEntry(id); return true;
      }
      if (j && !j.ok && busyCount(id, j) >= BUSY_STOP) { setStopped('busy'); if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; } outboxNotify(); return false; }
      if (j && !j.ok && j.code === 'UNEXPECTED') { markCheckFirst(id); scheduleRetry(60000); return false; }
      if (refused(j)) { refuseEntry(id, j); dropEntry(id); return true; }
      if (j && !j.ok && SIGN_IN[j.code] && auth != null) { authWait = auth; outboxNotify(); }
      scheduleRetry(60000);
      return false;
    }
    /* While entries wait for the owner to sign in again: if the page has the shared quiet renewal
       (BLDSave.refreshOwnerToken), try it at most every 5 minutes and send once it gives a new
       sign-in. Without it, or when Google cannot renew quietly, they stay kept and the line asks to sign in again. */
    var renewAt = 0;
    function quietRenew() {
      var B = root_().BLDSave;
      if (googleFn !== ownerToken || !B || typeof B.refreshOwnerToken !== 'function' || Date.now() - renewAt < 300000 || !outboxRead().length) return;
      renewAt = Date.now();
      try { Promise.resolve(B.refreshOwnerToken()).then(function (t) { if (t && hasAuth() && authNow() !== authWait) flush({ auto: true }); }, function () { /* stays kept */ }); }
      catch (e) { /* stays kept */ }
    }
    /** true while kept entries wait for someone to sign in again (or enter a code). */
    function needsSignIn() { return outboxRead().length > 0 && (!hasAuth() || authWait === authNow()); }
    /** An entry pressed while no one is signed in: kept, not sent, and goes once someone signs in. */
    function keptForSignIn(body) {
      if (!keepEntry(body)) return Promise.resolve({ ok: false, code: 'NO_CODE', kept: false, signIn: true, requestId: body.request_id, message: 'Sign in again, then send this again: it is too big to keep on this device.' });
      scheduleRetry(60000);
      return Promise.resolve({ ok: false, code: 'NO_CODE', kept: true, signIn: true, requestId: body.request_id, message: SIGNIN_MSG });
    }
    function keptAnswer(j) { return SIGN_IN[j.code] ? { ok: false, code: j.code, kept: true, signIn: true, message: SIGNIN_MSG } : { ok: false, code: j.code, kept: true, message: KEPT_MSG }; }
    function postOnce(body) {
      return busyRetry(function () { return withTimeout(doFetch(scriptUrl, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps it a "simple" request: no pre-flight needed
        body: JSON.stringify(body)
      }), waitMs(body)).then(function (r) { return r.json(); }); });
    }
    /* CHECK BEFORE RESEND (62 kept readings "not confirmed"). The script remembers a request id for
       6 hours at most, so an entry first pressed longer ago may already be saved and a resend would save it twice.
       kept-check.js looks for it in the records first: found = it leaves the box as saved, nothing is sent; could not
       check = it stays kept and is not sent this time. */
    function keptLib() {
      if (typeof module === 'object' && module.exports) {
        var tries = ['./kept-check.js', '../../cdhub/staff/lib/kept-check.js'];
        for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e0) { /* the other copy of this file */ } }
      }
      var g = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this);
      return (g && g.BLDKeptCheck) || null;
    }
    /** One kept entry, sent with its own request id and the code held now. Never sent twice at once from this page. */
    function markOnFile(id, tried, removed) {
      var a = outboxRead(); a.forEach(function (x) { if (x.id === id) { x.onFile = true; x.tried = !!tried; if (removed != null) x.removed = !!removed; } });
      outboxWrite(a); outboxNotify();
    }
    function pointAtNewest(item, id) {
      if (!id || id === item.body.fields.corrects_id) return;
      item.body.fields.corrects_id = id;
      outboxWrite(outboxRead().map(function (x) { return x.id === item.id ? Object.assign({}, x, { body: item.body }) : x; }));
    }
    function sendKept(item, byHand, sendOld) {
      if (inFlight[item.id]) return inFlight[item.id];
      var hit = { asks: true }, K = keptLib(), checkFirst = !(byHand && item.body.table === 'dispense') && !!(K && K.needsCheck(item, Date.now()));
      var p = (checkFirst ? K.check(item, function (t, f) { return readOnce(t, f); }, '', hit) : Promise.resolve('missing')).then(function (state) {
        if (state === 'found') { authWait = null; coverAside(item.body); dropEntry(item.id); dropCache(item.body.table); delivered(item, { ok: true, result: { status: 'saved', repeat: true, earlier_try: true, ids: hit.ids || [] } }); return; }
        if (state === 'alike' && !byHand) { markOnFile(item.id, false, hit.removed); return; }
        if (state === 'alike') pointAtNewest(item, hit.newest);
        if (state === 'unknown' && !(hit.far && (byHand || sendOld))) { scheduleRetry(60000); return; }
        var auth = authNow(), body = withGoogle(Object.assign({}, item.body, { code: getCode() }));
        return oneAtATime(function () { return postOnce(body); })
          .then(function (j) { var a = answerFor(item.id, j); settle(item.id, a, auth); if (a && a.ok) delivered(item, a); }, function () { markUnsure(item.id); scheduleRetry(60000); });
      }).then(function () { if (byHand && outboxRead().some(function (x) { return x.id === item.id; })) markOnFile(item.id, true); });
      inFlight[item.id] = p;
      var off = function () { delete inFlight[item.id]; };
      p.then(off, off);
      return p;
    }
    // signal back mid-send tries again once that send settles, not on the minute timer (same request id).
    var flushing = null, again = false;
    function onOnline() { if (flushing || Object.keys(inFlight).length) again = true; flush({ auto: true }); }
    function flushEnd() { flushing = null; if (again) { again = false; if (outboxRead().length) flush({ auto: true }); } }
    /** Send every kept entry younger than 5 hours again, oldest first. Resolves to how many are still kept. */
    function flush(o) {
      if (flushing) return flushing;
      var now = Date.now(), all = outboxRead();
      if (o && o.auto) { if (stoppedNow()) return Promise.resolve(all.length); }
      else if (stoppedNow()) setStopped('');   // Send now: the person asked, so the stop ends
      var due = all.filter(function (x) { return !x.onFile && ((o && o.old) || now - Date.parse(x.at) < OUTBOX_AUTO_MS); });
      // temps first: kept temperature readings are sent before any other kept entry, each group oldest first
      var hot = function (x) { return !!(x.body && x.body.table === 'area_reading'); };
      due = due.filter(hot).concat(due.filter(function (x) { return !hot(x); }));
      if (!due.length || !scriptUrl || !doFetch) return Promise.resolve(all.length);
      if (!hasAuth() || authWait === authNow()) { quietRenew(); return Promise.resolve(all.length); }
      flushing = due.reduce(function (p, item) { return p.then(function () { return sendKept(item, false, !!(o && o.old)); }); }, Promise.resolve())
        .then(function () { var n = outboxRead().length; flushEnd(); outboxNotify(); return n; }, function () { var n = outboxRead().length; flushEnd(); return n; });
      return flushing;
    }
    function isOld(x) { return Date.now() - Date.parse(x.at) >= OUTBOX_AUTO_MS; }
    var outbox = {
      count: function () { return outboxRead().length; },
      items: function () { return outboxRead().map(function (x) { return { id: x.id, at: x.at, table: x.body.table || '', action: x.body.action || '', fields: x.body.fields || {}, old: isOld(x), onFile: !!x.onFile, tried: !!x.tried, removed: !!x.removed }; }); },
      sendAnyway: function (id) { var it = outboxRead().filter(function (x) { return x.id === id; })[0]; return it ? sendKept(it, true).then(outboxNotify, outboxNotify) : Promise.resolve(); },
      refused: function () { return jsonList(REFUSED_KEY); },
      /** true while kept entries wait for someone to sign in again (or enter a code). */
      needsSignIn: needsSignIn,
      /** 'busy' while sending is stopped after the script was busy 3 times in a row; '' otherwise. Send now ends it. */
      stopped: stoppedNow,
      dismissRefused: function (id) { var rf = jsonList(REFUSED_KEY); setAside(rf.filter(function (x) { return x.id === id; }), 'refused'); put(local, REFUSED_KEY, JSON.stringify(rf.filter(function (x) { return x.id !== id; }))); outboxNotify(); },
      /** What was removed or dismissed in the last 8 days (kept aside on this phone, never sent), and Undo for it. */
      aside: asideRecent,
      undoAside: undoAside,
      /** Send now. {old: true} also sends entries past 5 hours, after the person has checked the records. */
      flush: flush,
      /** The person checked the records and the entry is there (or not wanted): take it out of the box. */
      remove: function (id) { setAside(outboxRead().filter(function (x) { return x.id === id; }), 'box'); dropEntry(id); },
      onChange: function (fn) { if (typeof fn === 'function') outboxFns.push(fn); },
      /** fn(item, answer) when a kept entry is sent again and saved (item.id = its request id, answer.result = the save's result). */
      onDelivered: function (fn) { if (typeof fn === 'function') deliveredFns.push(fn); },
      /** true while the entry with this request id is still kept on this phone. */
      has: function (id) { return outboxRead().some(function (x) { return x.id === id; }); }
    };
    // On a real page: try the box soon after opening, then every minute while something waits (none when empty or in tests).
    var autoOn = opts.autoFlush !== false && !opts.fetch && typeof document !== 'undefined', retryTimer = null;
    function scheduleRetry(ms) {
      if (!autoOn || retryTimer || !outboxRead().length || stoppedNow()) return;
      retryTimer = setTimeout(function () { retryTimer = null; flush({ auto: true }).then(function (n) { if (n > 0 && !stoppedNow()) scheduleRetry(60000); }); }, ms);
    }
    if (autoOn) scheduleRetry(4000);
    // a hidden page stops its timers, so kept entries are sent at once when it is shown again or the
    // signal comes back. flush() sends each entry at most once at a time, so this never doubles a save.
    var wakeDoc = opts.document || (autoOn ? document : null), wakeWin = opts.window || (autoOn ? win : null);
    if (wakeDoc && wakeDoc.addEventListener) wakeDoc.addEventListener('visibilitychange', function () { if (!wakeDoc.hidden) flush({ auto: true }); });
    if (wakeWin && wakeWin.addEventListener) { wakeWin.addEventListener('pageshow', function () { flush({ auto: true }); }); wakeWin.addEventListener('online', onOnline); }
    /* SEND ON HIDE: a save in flight when the phone locks or the page goes to the background can be dropped,
       and nothing else is sent until the page is shown again. As the page is hidden, every kept entry is handed to the
       browser with keepalive, which it delivers even after the page is hidden. Same request id, so the script answers a
       repeat with the first answer and never saves twice. Nothing is taken out of the box here: the entry is marked as
       "may have saved" and leaves on the next normal send. Only small entries go (no photos), under the browser's
       64 KB keepalive limit, as plain text like every save (no pre-flight). A keepalive that fails changes nothing. */
    var HIDE_ONE_MAX = 8000, HIDE_ALL_MAX = 60000;
    // The script remembers a request id for 6 h at most (Apps Script's cache limit), so an older entry sent blind could
    // save twice. Those wait for the next normal send, which checks the records first (kept-check.js).
    var HIDE_MAX_AGE_MS = 6 * 3600000;
    function sendOnHide() {
      if (!scriptUrl || !doFetch || !hasAuth() || authWait === authNow() || stoppedNow()) return 0;
      var now = Date.now(), a = outboxRead(), total = 0, n = 0, marked = false;
      a.forEach(function (x) {
        if (now - Date.parse(x.at) >= Math.min(OUTBOX_AUTO_MS, HIDE_MAX_AGE_MS)) return;
        var text = JSON.stringify(withGoogle(Object.assign({}, x.body, { code: getCode() })));
        if (text.length > HIDE_ONE_MAX || total + text.length > HIDE_ALL_MAX) return;   // waits for the next normal send
        total += text.length; n++;
        if (!x.unsure) { x.unsure = true; marked = true; }
        try {
          Promise.resolve(doFetch(scriptUrl, { method: 'POST', keepalive: true, redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: text }))
            .then(null, function () { /* stays kept */ });
        } catch (e) { /* stays kept */ }
      });
      if (marked) put(local, OUTBOX_KEY, JSON.stringify(a));
      return n;
    }
    outbox.sendOnHide = sendOnHide;
    if (wakeDoc && wakeDoc.addEventListener) wakeDoc.addEventListener('visibilitychange', function () { if (wakeDoc.hidden) sendOnHide(); });
    if (wakeWin && wakeWin.addEventListener) wakeWin.addEventListener('pagehide', function () { sendOnHide(); });
    var KEPT_MSG = 'No answer yet. It is kept on this device and sent again by itself, so do not type it again.';

    /** Banner state, also for disabling buttons. */
    function word(k, d) { var v = lastWords[k]; return typeof v === 'string' && v ? v : d; }
    function tableLabel(k) {   // in the species words; unchanged without
      var one = String(word('n', 'dog')).toLowerCase(), many = String(word('p', one + 's')).toLowerCase();
      return String((TABLES[k] || {}).label || k).replace(/\b([Dd])og(s?)\b/g, function (x, d, pl) { var t = pl ? many : one; return d === 'D' ? t.charAt(0).toUpperCase() + t.slice(1) : t; });
    }
    function banner(tableKey) {
      var tb = status.tables[tableKey];
      if (!scriptUrl) return { kind: 'off', canSave: false, text: 'Saving is off. Nothing you type here is kept. The owner switches it on when it is ready.' };
      if (status.checked && status.reachable === false) return { kind: 'off', canSave: false, text: 'Cannot reach the save service right now, so nothing can be saved. Try again in a moment.' };
      if (!status.checked) return { kind: 'checking', canSave: false, text: 'Checking whether saving is on...' };
      if (!status.saveEnabled) return { kind: 'off', canSave: false, text: 'Saving is off. Nothing you type here is kept. The owner switches it on when it is ready.' };
      if (tableKey && !tb && status.proposed && status.proposed.indexOf(tableKey) >= 0) {
        return { kind: 'off', canSave: false, text: '"' + tableLabel(tableKey) + '" is only a proposal so far. Nothing can be saved to it until the owner agrees it.' };
      }
      if (tableKey && (!tb || !tb.on)) {
        return { kind: 'off', canSave: false, text: 'Saving to "' + tableLabel(tableKey) + '" is not switched on yet.' };
      }
      if (tb && tb.mode !== 'direct') return { kind: 'pending', canSave: true, text: 'Saving on. The owner approves each entry.' };
      return { kind: 'on', canSave: true, text: 'If a room is wrong, tell the owner.' };
    }

    /** As tempPairError_ in Specs.gs (the shared file when loaded). */
    function pairLib() {
      if (typeof module === 'object' && module.exports) {
        var tries = ['./temp-pair.js', '../../cdhub/staff/lib/temp-pair.js'];
        for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e0) { /* the other copy of this file */ } }
      }
      var g = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this);
      return (g && g.BLDTempPair) || null;
    }
    function pairError(min, max) {
      var lib = pairLib();
      if (lib && lib.error) return lib.error(min, max);
      var a = min === undefined || min === null ? '' : String(min).trim();
      var b = max === undefined || max === null ? '' : String(max).trim();
      var lo = parseFloat(a), hi = parseFloat(b);
      if (a !== '' && b !== '' && !isNaN(lo) && !isNaN(hi) && lo > hi) return 'The lowest reading cannot be higher than the highest reading.';
      return '';
    }

    /** Check the fields on the page. */
    function validate(tableKey, fields) {
      var spec = TABLES[tableKey], errors = {};
      if (!spec) return { ok: false, errors: { _: 'Unknown table.' } };
      Object.keys(spec.fields).forEach(function (name) {
        var def = spec.fields[name], raw = fields[name], v = (raw === undefined || raw === null) ? '' : (Array.isArray(raw) ? raw.join('|') : String(raw)).trim();
        if (v === '') { if (def.required) errors[name] = 'This is needed.'; return; }
        if (def.type === 'temp') {
          if (!TEMP_RE.test(v)) errors[name] = 'Type degrees C with at most 1 decimal, e.g. 21.4.';
          // an unusual temperature is a warning the script gives (confirm_unusual "Save anyway?"), not a stop here
        } else if (def.type === 'text') {
          if (v.length > 500) errors[name] = 'Too long (500 characters at most).';
          else if (/^[=+\-@\t]/.test(v)) errors[name] = 'Please do not start with = + - or @.';
        } else if (def.type === 'enum') {
          if (def.values.indexOf(v) < 0) errors[name] = 'Choose one of: ' + def.values.join(', ') + '.';
        } else if (def.type === 'date') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[name] = 'Use a date as YYYY-MM-DD.';
        } else if (def.type === 'count') {
          if (!/^\d{1,3}$/.test(v)) errors[name] = 'Use a whole number from 0 to 999.';
        } else if (def.type === 'idlist') {
          var ids = (Array.isArray(raw) ? raw : String(raw).split('|')).map(function (x) { return String(x).trim(); }).filter(String);
          if (!ids.length) errors[name] = 'This is needed.';
          else if (ids.length > (def.max || 500)) errors[name] = 'Too many ' + String(word('p', String(word('n', 'dog')).toLowerCase() + 's')).toLowerCase() + ' in one list (the limit is ' + (def.max || 500) + ').';
          else if (lookupSize(def.lookup) === 0) errors[name] = 'The ' + def.lookup + ' list is not loaded, so this cannot be checked.';
          else {
            var bad = ids.filter(function (id) { return !hasId(lookups[def.lookup], id); });
            if (bad.length) errors[name] = 'Not found in the ' + def.lookup + ' list: ' + bad.slice(0, 3).join(', ') + (bad.length > 3 ? ' and ' + (bad.length - 3) + ' more' : '') + '.';
          }
        } else if (def.type === 'ref') {
          if (lookupSize(def.lookup) === 0) { if (!def.ifLoaded) errors[name] = 'The ' + def.lookup + ' list is not loaded, so this cannot be checked.'; }
          else if (!hasId(lookups[def.lookup], v)) errors[name] = 'Not found in the ' + def.lookup + ' list.';
        }
      });
      if (spec.fields.room_empty && !errors.min_c && !errors.max_c && !errors.room_empty) {
        var blank = function (k) { var x = fields[k]; return x === undefined || x === null || String(x).trim() === ''; };
        if (String(fields.room_empty || '').trim() !== 'yes') {
          if (blank('min_c')) errors.min_c = 'This is needed.';
          if (blank('max_c')) errors.max_c = 'This is needed.';
        } else if (blank('min_c') !== blank('max_c')) {
          errors[blank('min_c') ? 'min_c' : 'max_c'] = 'Fill in both lowest and highest, or neither.';
        }
      }
      if (!errors.min_c && !errors.max_c) {
        var pairMsg = pairError(fields.min_c, fields.max_c);
        if (pairMsg) errors.min_c = pairMsg;
      }
      return { ok: Object.keys(errors).length === 0, errors: errors };
    }
    function hasId(l, id) {
      if (Array.isArray(l)) return l.some(function (x) { return (x && x.id !== undefined ? x.id : x) === id; });
      return !!l[id];
    }

    function newRequestId() {
      try { if (root_().crypto && root_().crypto.randomUUID) return 'r-' + root_().crypto.randomUUID(); } catch (e) { /* fall through */ }
      var s = 'r-'; for (var i = 0; i < 24; i++) s += 'abcdefghjkmnpqrstuvwxyz23456789'.charAt(Math.floor(Math.random() * 31));
      return s;
    }

    /**
     * Send one entry. Resolves (never rejects) with:
     *   {ok:true, status:'saved'|'queued', id, pending_id?, message}
     *   {ok:false, code, message, fields?}
     * Pass the SAME requestId when retrying after a network failure: the server will not save twice.
     */
    /* KEPT WHILE SAVING IS OFF (staff-codes audit: a tap while the page was still checking, the script could
       not be reached, or saving or the list was switched off was answered "off" and not kept, though the same answer
       from the script is kept). Such a tap is now kept on this phone and sent by itself later. Not kept: a list that is
       only a proposal, and a phone with no save address set up ("Nothing you type here is kept" stays true there). */
    var QUEUED_MSG = 'Sent. It is in the approvals queue until the owner approves it; then it joins the records.';
    function invalid(v) { return { ok: false, code: 'INVALID', message: 'Some details need fixing before this can be sent.', fields: v.errors }; }
    var OFF_KEPT_MSG = 'Not sent yet: saving is off. Kept on this device and sent by itself when it is on, so do not type it again.';
    function keepWhileOff(tableKey) {
      if (!scriptUrl) return false;
      if (status.proposed && status.proposed.indexOf(tableKey) >= 0 && !status.tables[tableKey]) return false;
      return true;
    }
    function plainPersonFields(fields) {
      if (!fields || typeof BLDPlain === 'undefined') return fields;
      Object.keys(fields).forEach(function (k) {
        if (/(?:^|_)by$|^who$|^attributed_to$/.test(k) && typeof fields[k] === 'string') fields[k] = BLDPlain.plain(fields[k]);
      });
      return fields;
    }
    function submit(tableKey, fields, o) {
      o = o || {};
      fields = plainPersonFields(fields);
      var spec = TABLES[tableKey];
      if (!spec) return Promise.resolve({ ok: false, code: 'BAD_REQUEST', message: 'Unknown table.' });
      var b = banner(tableKey);
      if (!b.canSave && !keepWhileOff(tableKey)) return Promise.resolve({ ok: false, code: 'SAVE_OFF', message: b.text });
      var signedIn = hasAuth();
      var v = validate(tableKey, fields);
      if (!v.ok) return Promise.resolve(invalid(v));
      var action = o.action === 'correct' || o.action === 'add_site' || o.action === 'add_session' ? o.action : 'add';
      var body = {
        v: 1, request_id: o.requestId || newRequestId(), code: getCode(), table: tableKey, action: action, fields: fields
      };
      if (action === 'correct') { body.corrects_id = o.correctsId || ''; body.reason = o.reason || ''; }
      if (o.values && action === 'add') body.values = o.values;   // a check's form answers {field_key: value}, saved with the record
      if (!b.canSave) {
        if (!keepEntry(body)) return Promise.resolve({ ok: false, code: 'SAVE_OFF', message: b.text });
        scheduleRetry(60000);
        return Promise.resolve({ ok: false, code: 'SAVE_OFF', kept: true, requestId: body.request_id, message: OFF_KEPT_MSG });
      }
      if (!doFetch) return Promise.resolve({ ok: false, code: 'NETWORK', message: 'This browser cannot send the save.' });
      // the Google token is added when the save is SENT, not when it joins the line: a save waiting its turn behind
      // slow ones could otherwise go with a token that ran out meanwhile. text/plain: no pre-flight needed.
      if (!signedIn) return keptForSignIn(body);
      var auth = authNow();
      keepEntry(body);
      var sent = oneAtATime(function () { return busyRetry(function () { return sendWithRenew(body); }); }, o.onTurn);
      inFlight[body.request_id] = sent;
      var off = function () { delete inFlight[body.request_id]; };
      sent.then(off, off);
      return sent.then(function (j) {
        j = answerFor(body.request_id, j);
        if (!settle(body.request_id, j, auth) && j && j.ok === false) j = keptAnswer(j);
        if (j && j.ok) {
          var res = j.result || {};
          res.ok = true;
          dropCache(tableKey);   // the kept list copy is stale now
          res.requestId = body.request_id;
          res.message = res.status === 'queued' ? QUEUED_MSG : 'Saved.';
          return res;
        }
        return { ok: false, code: (j && j.code) || 'UNEXPECTED', kept: !!(j && j.kept), signIn: !!(j && j.signIn), message: (j && j.message) || 'Something went wrong.', fields: j && j.fields, duplicate_of: j && j.duplicate_of, requestId: body.request_id };
      }).catch(function () {
        markUnsure(body.request_id);
        scheduleRetry(60000);
        return { ok: false, code: 'NETWORK', kept: true, requestId: body.request_id, message: KEPT_MSG };
      });
    }

    /**
     * MANY ADDS IN ONE REQUEST (an import of missed readings sent one row per request, and a
     * live save takes 17-37 s). list: [{fields, requestId, action?: 'add_site'}] for one table, sent as the save script's add_many (it takes up
     * to 200; screens send about 25 at a time). Every item is checked here and kept on this device first, exactly like a
     * single save, so nothing is lost: an item with no answer stays kept and is sent again by itself with its own request
     * id. Resolves (never rejects) to one answer per item, in the order given, shaped like submit's answers. A script
     * that has no list save yet answers BAD_REQUEST for the whole list: then the same items go one at a time.
     */
    function submitMany(tableKey, list, o) {
      o = o || {}; list = Array.isArray(list) ? list : [];
      var out = [], spec = TABLES[tableKey];
      var all = function (a) { return Promise.resolve(list.map(function () { return Object.assign({}, a); })); };
      if (!spec) return all({ ok: false, code: 'BAD_REQUEST', message: 'Unknown table.' });
      var b = banner(tableKey);
      if (!b.canSave && !keepWhileOff(tableKey)) return all({ ok: false, code: 'SAVE_OFF', message: b.text });
      if (!b.canSave) {   // kept while saving is off (see keepWhileOff): each item checked, then kept with its own id
        list.forEach(function (x, i) {
          if (x) x.fields = plainPersonFields(x.fields);
          var v = validate(tableKey, (x && x.fields) || {});
          if (!v.ok) { out[i] = invalid(v); return; }
          var body = { v: 1, request_id: (x && x.requestId) || newRequestId(), code: getCode(), table: tableKey, action: x.action || 'add', fields: x.fields };
          out[i] = keepEntry(body) ? { ok: false, code: 'SAVE_OFF', kept: true, requestId: body.request_id, message: OFF_KEPT_MSG } : { ok: false, code: 'SAVE_OFF', message: b.text };
        });
        scheduleRetry(60000);
        return Promise.resolve(out);
      }
      if (!doFetch) return all({ ok: false, code: 'NETWORK', message: 'This browser cannot send the save.' });
      var go = [];
      list.forEach(function (x, i) {
        if (x) x.fields = plainPersonFields(x.fields);
        var v = validate(tableKey, (x && x.fields) || {});
        if (!v.ok) { out[i] = invalid(v); return; }
        go.push({ i: i, body: { v: 1, request_id: (x && x.requestId) || newRequestId(), code: getCode(), table: tableKey, action: x.action || 'add', fields: x.fields } });
      });
      if (!go.length) return Promise.resolve(out);
      if (!hasAuth()) {
        return Promise.all(go.map(function (g) { return keptForSignIn(g.body).then(function (j) { out[g.i] = j; }); })).then(function () { return out; });
      }
      var auth = authNow();
      go.forEach(function (g) { keepEntry(g.body); });
      var many = { v: 1, request_id: newRequestId(), code: getCode(), action: 'add_many',
        items: go.map(function (g) { return { request_id: g.body.request_id, table: tableKey, action: g.body.action, fields: g.body.fields }; }) };
      var sent = oneAtATime(function () { return busyRetry(function () { return sendWithRenew(many); }); }, o.onTurn);
      go.forEach(function (g) { inFlight[g.body.request_id] = sent; });
      var off = function () { go.forEach(function (g) { delete inFlight[g.body.request_id]; }); };
      sent.then(off, off);
      return sent.then(function (j) {
        if (j && j.ok === false && j.code === 'BAD_REQUEST') {
          // no list save on this script: the same entries (still kept, same ids) go one at a time
          return go.reduce(function (p, g) { return p.then(function () { return submit(tableKey, g.body.fields, { requestId: g.body.request_id, action: g.body.action }).then(function (r) { out[g.i] = r; }); }); }, Promise.resolve()).then(function () { return out; });
        }
        var by = {};
        if (j && j.ok && j.result && Array.isArray(j.result.items)) j.result.items.forEach(function (x) { if (x && x.request_id) by[x.request_id] = x; });
        var anyOk = false;
        go.forEach(function (g) {
          var id = g.body.request_id, x = by[id];
          var one = x ? (x.ok ? { ok: true, result: x.result } : { ok: false, code: x.code, message: x.message, fields: x.fields })
            : (j && j.ok === false ? j : { ok: false, code: 'NETWORK' });
          one = answerFor(id, one);
          if (!settle(id, one, auth) && one && one.ok === false) one = keptAnswer(one);
          if (one && one.ok) {
            anyOk = true;
            var res = Object.assign({}, one.result || {}); res.ok = true; res.requestId = id;
            res.message = res.status === 'queued' ? QUEUED_MSG : 'Saved.';
            out[g.i] = res;
          } else out[g.i] = { ok: false, code: (one && one.code) || 'UNEXPECTED', kept: !!(one && one.kept), signIn: !!(one && one.signIn), message: (one && one.message) || 'Something went wrong.', fields: one && one.fields, requestId: id };
        });
        if (anyOk) dropCache(tableKey);
        return out;
      }).catch(function () {
        go.forEach(function (g) { markUnsure(g.body.request_id); out[g.i] = { ok: false, code: 'NETWORK', kept: true, requestId: g.body.request_id, message: KEPT_MSG }; });
        scheduleRetry(60000);
        return out;
      });
    }

    /**
     * Send one named save that is not a table row (e.g. link_add, link_end). Same code, same no-double-save reference.
     * Resolves (never rejects): {ok:true, ...result, message:'Saved.'} or {ok:false, code, message, fields}.
     */
    function act(action, fields, requestId, onTurn) {
      if (!scriptUrl) return Promise.resolve({ ok: false, code: 'SAVE_OFF', message: 'Saving is off.' });
      if (!doFetch) return Promise.resolve({ ok: false, code: 'NETWORK', message: 'This browser cannot send the save.' });
      var body = withGoogle({ v: 1, request_id: requestId || newRequestId(), code: getCode(), action: action, fields: fields || {} });
      if (!hasAuth()) return keptForSignIn(body);
      var auth = authNow();
      var inBox = keepEntry(body);
      var sent = oneAtATime(function () { return busyRetry(function () { return sendWithRenew(body); }); }, onTurn);
      inFlight[body.request_id] = sent;
      var off = function () { delete inFlight[body.request_id]; };
      sent.then(off, off);
      return sent.then(function (j) {
        j = answerFor(body.request_id, j);
        if (!settle(body.request_id, j, auth) && j && j.ok === false) j = keptAnswer(j);
        if (j && j.ok) { dropCache(); var res = j.result || {}; res.ok = true; res.requestId = body.request_id; res.message = 'Saved.'; return res; }
        var out = { ok: false, code: (j && j.code) || 'UNEXPECTED', kept: !!(j && j.kept), signIn: !!(j && j.signIn), message: (j && j.message) || 'Something went wrong.', fields: j && j.fields, requestId: body.request_id };
        return inBox ? out : unkept(out);
      }).catch(function () {
        markUnsure(body.request_id);
        if (!inBox) return unkept({ kept: true, code: 'NETWORK', requestId: body.request_id });
        scheduleRetry(60000);
        return { ok: false, code: 'NETWORK', kept: true, requestId: body.request_id, message: KEPT_MSG };
      });
    }
    /** Record-to-record links: {from_table, from_id, role, to_table, to_id, sort?, note?, from_date?}. */
    function linkAdd(fields, requestId) { return act('link_add', fields, requestId); }
    /** End one link: {id, to_date?} (blank = today). */
    function linkEnd(fields, requestId) { return act('link_end', fields, requestId); }

    /**
     * Read one list through the script, as far as the owner has allowed THIS staff code (no Google sign-in).
     * Optional filter {area_id, from, to} (London days YYYY-MM-DD) narrows the rows; it never widens them.
     * Resolves (never rejects): {ok:true, table, fields, rows, count, scope} or {ok:false, code, message}.
     * (staff Temps 45-110 s on every open): lists that change slowly (rooms, dogs, bands, thermometers...)
     * are kept IN THIS PAGE'S MEMORY for the session, so a list is read once and every screen shares it; never stored
     * on the phone. Lists that change often (SHORT: readings, job records) are kept for 2 minutes only, so reopening a
     * screen straight away is instant; any save to a list from this page forgets its copy at once. The same read
     * asked twice at once is sent once. A new code or dropCache() forgets every kept copy. A read gives up after 45 s.
     */
    var READ_TIMEOUT_MS = opts && typeof opts.readTimeoutMs === 'number' ? opts.readTimeoutMs : 45000;
    var SHORT_MS = 120000, SHORT = { area_reading: 1, check_log: 1, guest_reading: 1, sensor_reading: 1, check_value: 1 };
    var kept = {}, inflight = {};
    /* (the owner, answer A): the room, thermometer and tag lists are ALSO kept on the phone, so the first
       screen after the page was closed shows at once on a poor signal. The phone copy is shown first and a fresh read
       replaces it on every open, so a retired room drops off at the next open. It is tied to this staff code (a short
       fingerprint, never the code), is forgotten on a new code, sign out or any save to that list, and is not used
       after 7 days. Only these three lists; never readings, records or anything about a dog or a person. */
    var PHONE = { area: 1, thermometer: 1, qr_tag: 1 }, PHONE_PREFIX = 'bld.lists.v1.', PHONE_MAX_MS = 7 * 86400000;
    function codeTag() {
      var c = getCode(), h = 5381;
      if (!c) return 'google';
      for (var i = 0; i < c.length; i++) h = ((h * 33) ^ c.charCodeAt(i)) >>> 0;
      return h.toString(36);
    }
    function phoneGet(tableKey) {
      var raw = get(local, PHONE_PREFIX + tableKey), e = null;
      try { e = raw ? JSON.parse(raw) : null; } catch (x) { e = null; }
      if (!e || e.tag !== codeTag() || !e.res || !(Date.now() - e.at < PHONE_MAX_MS)) return null;
      return e;
    }
    function phonePut(tableKey, res) {
      if (!PHONE[tableKey]) return;
      // the list only: never the staff member's name or role, which ride on the same reply
      var keep = { ok: true, table: res.table, fields: res.fields, rows: res.rows, count: res.count, scope: res.scope };
      try { put(local, PHONE_PREFIX + tableKey, JSON.stringify({ tag: codeTag(), at: Date.now(), res: keep })); } catch (x) { /* full: skip */ }
    }
    function phoneDrop(tableKey) { Object.keys(PHONE).forEach(function (t) { if (!tableKey || t === tableKey) put(local, PHONE_PREFIX + t, ''); }); }
    function cacheKey(tableKey, filter) { return tableKey + '|' + (filter ? JSON.stringify(filter) : ''); }
    function dropCache(tableKey, keepPhone) {
      if (!keepPhone) phoneDrop(tableKey);
      if (!tableKey) { kept = {}; return; }
      Object.keys(kept).forEach(function (k) { if (k.split('|')[0] === tableKey) delete kept[k]; });
    }
    /** When the kept copy of a list was read (ms), or 0. */
    function keptAt(tableKey, filter) { var e = kept[cacheKey(tableKey, filter)]; return e ? e.at : 0; }
    function readTimeout(p) {
      return new Promise(function (resolve, reject) {
        var t = setTimeout(function () { reject(new Error('timeout')); }, READ_TIMEOUT_MS);
        p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
      });
    }
    function readOnce(tableKey, filter) {
      var body = filter ? { v: 1, action: 'read', code: getCode(), table: tableKey, filter: filter } : { v: 1, action: 'read', code: getCode(), table: tableKey };
      function send() {
        return freshGoogle().then(function () {
          withGoogle(body);
          return readTimeout(doFetch(scriptUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }))
            .then(function (r) { return r.json(); });
        });
      }
      return send().then(function (j) {
        if (!googleRefused(j)) return j;
        var before = body.google_token || '';
        return refreshOwnerToken().then(function (t) { return t && t !== before ? send() : j; });
      }).then(function (j) {
        if (j && j.ok && j.result) { var res = j.result; res.ok = true; if (typeof res.role === 'string') lastRole = res.role; if (typeof res.name === 'string') lastName = res.name; if (typeof res.who_id === 'string') lastId = res.who_id; if (res.words && typeof res.words === 'object') { lastWords = res.words; put(local, WORDS_KEY, JSON.stringify(res.words)); } return res; }
        return { ok: false, code: (j && j.code) || 'UNEXPECTED', message: (j && j.message) || 'Something went wrong.' };
      }).catch(function (e) {
        if (e && e.message === 'timeout') return { ok: false, code: 'TIMEOUT', message: 'The records did not answer in time. Try again.' };
        return { ok: false, code: 'NETWORK', message: 'Could not reach the records right now. Try again in a moment.' };
      });
    }
    function read(tableKey, filter, o) {
      if (!scriptUrl) return Promise.resolve({ ok: false, code: 'READ_OFF', message: 'Reading is off. The owner switches it on when it is ready.' });
      if (status.checked && status.reachable && !status.readEnabled) return Promise.resolve({ ok: false, code: 'READ_OFF', message: 'Reading from the records is switched off.' });
      if (!hasAuth()) return Promise.resolve({ ok: false, code: 'NO_CODE', message: 'Enter your staff code.' });
      if (!doFetch) return Promise.resolve({ ok: false, code: 'NETWORK', message: 'This browser cannot reach the records.' });
      var k = cacheKey(tableKey, filter), e = kept[k];
      if (e && !(o && o.fresh) && (!SHORT[tableKey] || Date.now() - e.at < SHORT_MS)) return Promise.resolve(e.res);
      if (inflight[k]) return inflight[k];
      // the phone copy answers at once (and for every screen this session) while the fresh read below replaces it
      var ph = !filter && PHONE[tableKey] && !(o && o.fresh) ? phoneGet(tableKey) : null;
      if (ph) kept[k] = { res: Object.assign({}, ph.res, { fromPhone: true }), at: ph.at };
      var p = readOnce(tableKey, filter).then(function (res) {
        delete inflight[k];
        if (res.ok) { kept[k] = { res: res, at: Date.now() }; if (!filter) phonePut(tableKey, res); }
        else if (res.code !== 'NETWORK' && res.code !== 'TIMEOUT') { phoneDrop(tableKey); if (ph) delete kept[k]; }   // refused (e.g. code no longer allowed): forget the phone copy
        return res;
      });
      inflight[k] = p;
      return ph ? Promise.resolve(kept[k].res) : p;
    }

    /**
     * Read the lists the daily location check needs. area, subject and occupancy are required;
     * subject_status is optional (the check still works without it). Resolves {ok, tables} or {ok:false, message}.
     */
    /* Codes vault: is this typed code the one held for this public id? Sent once, like a sign-in; the reply is
       { ok, match } only. The script never logs or echoes it; misses count towards the sign-in limit. */
    function codeCheck(codeId, typed) {
      if (!scriptUrl || !doFetch) return Promise.resolve({ ok: false, code: 'SAVE_OFF', message: 'The save script is not set up on this device.' });
      if (!getCode()) return Promise.resolve({ ok: false, code: 'NO_CODE', message: 'Enter your staff code.' });
      return withTimeout(doFetch(scriptUrl, {
        method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ v: 1, action: 'code_check', code: getCode(), code_id: codeId, typed: typed })
      })).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok && j.result) return { ok: true, match: j.result.match === true };
        return { ok: false, code: (j && j.code) || 'UNEXPECTED', message: (j && j.message) || 'Something went wrong.' };
      }).catch(function () { return { ok: false, code: 'NETWORK', message: 'Could not reach the records right now. Try again in a moment.' }; });
    }

    function readMany(keys, optional) {
      var out = {}, optionalSet = {};
      (optional || ['subject_status']).forEach(function (k) { optionalSet[k] = true; });
      var take = function (k, r) {
        if (r.ok) { out[k] = r.rows; return { ok: true }; }
        if (optionalSet[k] && (r.code === 'NOT_ALLOWED' || r.code === 'FILE_MISSING' || r.code === 'FILE_NOT_ALLOWED'))   /* FILE_NOT_ALLOWED: the script does not know this list yet */ { out[k] = []; return { ok: true }; }
        return r;
      };
      if (!keys.length) return Promise.resolve({ ok: true, tables: out });
      // Speed (the owner 13/11): the first list goes alone, so a wrong or ended code costs one try, not one per list
      // (each wrong try counts toward the lock-out). The rest go together; the first refusal in list order is
      // reported, exactly as when they went one after another.
      return read(keys[0]).then(function (first) {
        var r0 = take(keys[0], first);
        if (!r0.ok) return r0;
        var rest = keys.slice(1);
        return Promise.all(rest.map(function (k) { return read(k); })).then(function (rs) {
          for (var i = 0; i < rest.length; i++) { var r = take(rest[i], rs[i]); if (!r.ok) return r; }
          return { ok: true, tables: out };
        });
      });
    }

    /**
     * Optional: read the Script URL from a small Drive file the owner owns, so every signed-in device
     * picks it up. Uses the readonly token the page already has. The URL is checked against the
     * Google Apps Script address pattern, so a wrong or tampered file cannot send staff codes elsewhere.
     */
    function loadConfigFromDrive(accessToken, folderId, fileName) {
      fileName = fileName || 'BLD-_save-config.json';
      var q = "'" + folderId + "' in parents and trashed = false and name = '" + fileName + "'";
      var h = { headers: { Authorization: 'Bearer ' + accessToken } };
      return doFetch('https://www.googleapis.com/drive/v3/files?fields=files(id)&q=' + encodeURIComponent(q), h)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var f = (j.files || []);
          if (f.length === 0) return { ok: false, message: 'No save config file in the folder, so saving stays off.' };
          if (f.length > 1) return { ok: false, message: 'Two save config files were found, so saving stays off.' };
          return doFetch('https://www.googleapis.com/drive/v3/files/' + f[0].id + '?alt=media', h)
            .then(function (r) { return r.json(); })
            .then(function (cfg) {
              if (!cfg || cfg.saving !== 'on') return { ok: false, message: 'The save config says saving is off.' };
              var res = setScriptUrl(cfg.scriptUrl, false);
              return res.ok ? { ok: true } : res;
            });
        })
        .catch(function () { return { ok: false, message: 'Could not read the save config, so saving stays off.' }; });
    }

    return {
      TABLES: TABLES,
      setScriptUrl: setScriptUrl, getScriptUrlSet: function () { return !!scriptUrl; },
      setCode: setCode, getCode: getCode, clearCode: clearCode, hasAuth: hasAuth, usingGoogle: function () { return !getCode() && !!googleFn(); },
      role: function () { return lastRole; },
      name: function () { return lastName; },
      whoId: function () { return lastId; },
      w: word,
      setLookups: setLookups, lookupSize: lookupSize,
      checkStatus: checkStatus, status: function () { return status; },
      timeZone: function () { return status.timeZone || ''; },
      banner: banner, validate: validate, submit: submit, submitMany: submitMany, newRequestId: newRequestId,
      outbox: outbox,
      sending: function () { return sending; },
      loadConfigFromDrive: loadConfigFromDrive,
      act: act, linkAdd: linkAdd, linkEnd: linkEnd,
      read: read, readMany: readMany, dropCache: dropCache, keptAt: keptAt, codeCheck: codeCheck, canRead: function () { return !!scriptUrl && status.reachable === true && !!status.readEnabled; }
    };
  }

  return { create: create, TABLES: TABLES, URL_OK: URL_OK, ownerToken: ownerToken, ownerSkip: ownerSkip,
    ownerExpired: ownerExpired, setOwnerRefresher: setOwnerRefresher, refreshOwnerToken: refreshOwnerToken };
}));
