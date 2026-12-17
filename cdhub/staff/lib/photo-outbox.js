/*!
 * BLDPhotoOutbox - job evidence photos kept on this phone until they are kept in Drive and joined to their records.
 *
 * The owner 4 Dec 2026 ("never lose the tap"): a photo taken at a job's Done is stored in this phone's IndexedDB first,
 * then sent through the save script: file_add (one file), then link_add from each saved row (role evidence). A photo whose
 * save is still kept on this phone (no signal) waits for it by request id; once that save is delivered (ridSaved) the photo
 * joins the rows it made. A save that left the box without a row (refused) keeps its photos aside, never deleted (the owner
 * 17 Dec 2026: nothing lost silently): marked refused, named on the page, and box.again(rids, rid) gives them the save sent
 * again. Every send uses the same
 * request ids each time, so a repeat after a lost answer is answered from the script's cache.
 * A photo is too big for the save outbox (one localStorage value), which is why it has its own store.
 *
 *   var box = BLDPhotoOutbox.create({ db, send: {fileAdd(fields, rid), linkAdd(fields, rid)}, inBox(rid), onChange(n) })
 *   box.add({ fromTable, ids, rids, awaits, date, file })   ids: rows saved now; rids: request ids of saves kept on this phone;
 *                                                    awaits: [{table, id, day}] rows waiting for the owner's approval
 *   box.ridSaved(rid, ids)                           a kept save was delivered: the rows it made
 *   box.run()  box.count()  box.load()
 * HELD (8 Dec 2026, "a photo picked must never be lost"): add({hold: true, key, thumb, ...}) keeps a photo picked before Done here
 * and sends nothing; box.release(key, {ids, rids, awaits}) gives it the rows its Done made; box.drop(id) takes one out.
 * send.* resolve {ok, id, code, kept, message}; DUPLICATE on a link counts as joined.
 * WAITING FOR APPROVAL (the owner 4 Dec 2026: "never lose a tap or a photo"): a save that goes to the owner's approvals queue
 * already has the id its row will have. Its photos wait for that row: o.rowThere(table, id, day) -> Promise true / false / null
 * is asked at most every 10 minutes; once the row is in the records the photos join it. A save that is rejected never gets
 * its row: its photos stay kept here, marked as waiting for approval, and are never deleted by this box.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDPhotoOutbox = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function create(o) {
    o = o || {};
    var DB = o.db || 'staff-photo-outbox', RID_KEY = DB + '.rids', idb = o.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    var store = o.localStorage || (typeof localStorage !== 'undefined' ? localStorage : null);
    var jobs = [], busy = null, timer = 0, AWAIT_MS = o.awaitMs != null ? o.awaitMs : 10 * 60000;
    function changed() { if (o.onChange) try { o.onChange(jobs.length); } catch (e) { /* a screen's listener must not stop sending */ } }
    function open() {
      return new Promise(function (res, rej) {
        if (!idb) { rej(new Error('none')); return; }
        var r; try { r = idb.open(DB, 1); } catch (e) { rej(e); return; }
        r.onupgradeneeded = function () { r.result.createObjectStore('jobs', { keyPath: 'id' }); };
        r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
      });
    }
    function tx(mode, fn) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var t = db.transaction('jobs', mode), q = fn(t.objectStore('jobs'));
          t.oncomplete = function () { db.close(); res(q && 'result' in q ? q.result : undefined); };
          t.onerror = t.onabort = function () { db.close(); rej(t.error); };
        });
      });
    }
    function put(j) { return tx('readwrite', function (st) { st.put(j); }).then(function () { j.mem = false; }, function () { j.mem = true; }); }
    function del(id) { return tx('readwrite', function (st) { st.delete(id); }).catch(function () {}); }
    function ridMap() { try { var m = JSON.parse((store && store.getItem(RID_KEY)) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
    function newId() { return 'po' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

    function add(a) {
      var j = { id: a.id || newId(), at: new Date().toISOString(), fromTable: a.fromTable || 'check_log', ids: (a.ids || []).filter(Boolean), rids: (a.rids || []).filter(Boolean),
        awaits: (a.awaits || []).filter(function (w) { return w && w.id; }), date: a.date || '', file: a.file, fileId: '', linked: [], err: '', checkedAt: 0,
        key: a.key || '', hold: !!a.hold, thumb: a.thumb || '' };
      jobs.push(j); changed();
      return put(j).then(function () { return run(); }).then(function () { return j; });
    }
    function release(key, a) {
      jobs.forEach(function (j) { if (j.hold && j.key === key) { j.hold = false; ['ids', 'rids', 'awaits'].forEach(function (f) { j[f] = (a[f] || []).filter(Boolean); }); put(j); } });
      return run();
    }
    function drop(id) { for (var i = jobs.length - 1; i >= 0; i--) if (jobs[i].id === id) jobs.splice(i, 1); changed(); return del(id); }
    function ridSaved(rid, ids) {
      if (!rid) return;
      var m = ridMap(), now = Date.now(); m[rid] = { ids: (ids || []).filter(Boolean), at: now };
      Object.keys(m).forEach(function (k) { if (now - (m[k].at || 0) > 14 * 864e5) delete m[k]; });
      try { if (store) store.setItem(RID_KEY, JSON.stringify(m)); } catch (e) { /* the photo keeps waiting; the next delivery tries again */ }
      if (jobs.some(function (j) { return j.rids.indexOf(rid) >= 0; })) run();
    }
    function ok(r) { return !!(r && (r.ok || r.code === 'DUPLICATE')); }
    function why(r) { return r && !r.kept && r.code !== 'NETWORK' && r.code !== 'NO_CODE' ? String(r.message || '') : ''; }
    async function one(j) {
      if (j.hold || j.refused) return false;   // picked before Done: waits for release(); refused: kept aside for again()
      if (j.rids.length) {
        var m = ridMap(), left = [];
        j.lost = j.lost || [];
        j.rids.forEach(function (r) { var s = m[r]; if (s && s.ids) s.ids.forEach(function (x) { if (x && j.ids.indexOf(x) < 0) j.ids.push(x); }); else if (!o.inBox || o.inBox(r)) left.push(r); else j.lost.push(r); });
        if (left.length !== j.rids.length) { j.rids = left; await put(j); }
      }
      j.awaits = j.awaits || [];
      if (j.awaits.length && o.rowThere && Date.now() - (j.checkedAt || 0) >= AWAIT_MS) {   // rows waiting for the owner's approval
        j.checkedAt = Date.now(); var still = [];
        for (var w = 0; w < j.awaits.length; w++) {
          var there = null; try { there = await o.rowThere(j.awaits[w].table || j.fromTable, j.awaits[w].id, j.awaits[w].day || j.date); } catch (e) { there = null; }
          if (there === true) { if (j.ids.indexOf(j.awaits[w].id) < 0) j.ids.push(j.awaits[w].id); } else still.push(j.awaits[w]);
        }
        j.awaits = still; await put(j);
      }
      if (!j.ids.length) {   // nothing to join yet (waiting), or never: every save refused, so the photo is kept aside
        if (!j.rids.length && !j.awaits.length) { j.refused = true; j.err = 'its save was not saved, so the photo is kept aside on this device'; await put(j); changed(); }
        return false;
      }
      if (!j.fileId) {
        var f = await o.send.fileAdd(j.file, j.id + '-f');
        if (!(f && f.ok && f.id)) { j.err = why(f); changed(); return false; }
        j.fileId = f.id; j.err = ''; await put(j);
      }
      for (var k = 0; k < j.ids.length; k++) {
        if (j.linked.indexOf(j.ids[k]) >= 0) continue;
        var l = await o.send.linkAdd({ from_table: j.fromTable, from_id: j.ids[k], role: 'evidence', to_table: 'files', to_id: j.fileId, from_date: j.date }, j.id + '-l' + (k || ''));
        if (!ok(l)) { j.err = why(l); changed(); return false; }
        j.linked.push(j.ids[k]); await put(j);
      }
      return !j.rids.length && !(j.awaits || []).length;   // rows still to come: the photo stays
    }
    function run() {
      if (busy) return busy;
      busy = (async function () {
        for (var i = 0; i < jobs.length; i++) {
          var j = jobs[i], done = false;
          try { done = await one(j); } catch (e) { done = false; }
          if (done) { var at = jobs.indexOf(j); if (at >= 0) { jobs.splice(at, 1); if (at <= i) i--; } await del(j.id); changed(); }
        }
      })().catch(function () {}).then(function () {
        busy = null;
        if (jobs.some(function (j) { return !j.hold && !j.refused; }) && !timer && typeof setTimeout === 'function') { timer = setTimeout(function () { timer = 0; run(); }, 60000); if (timer && timer.unref) timer.unref(); }
      });
      return busy;
    }
    function load() {
      return tx('readonly', function (st) { return st.getAll(); }).then(function (all) {
        (all || []).forEach(function (j) { if (!jobs.some(function (x) { return x.id === j.id; })) jobs.push(j); });
        changed(); if (jobs.length) run();
      }, function () {});
    }
    /** photos kept for saves still waiting for the owner's approval (a rejected save's photos stay counted here) */
    /** a refused save sent again under rid: its kept-aside photos wait for that save */
    function again(rids, rid) {
      jobs.forEach(function (j) {
        if (!j.refused || !(j.lost || []).some(function (r) { return rids.indexOf(r) >= 0; })) return;
        j.refused = false; j.err = ''; j.lost = []; j.rids = [rid]; put(j);
      });
      changed(); return run();
    }
    function aside() { return jobs.filter(function (j) { return j.refused; }).length; }
    function awaiting() { return jobs.filter(function (j) { return (j.awaits || []).length; }).length; }
    return { add: add, release: release, drop: drop, again: again, aside: aside, ridSaved: ridSaved, run: run, load: load, awaiting: awaiting, count: function () { return jobs.length; }, jobs: function () { return jobs.slice(); } };
  }
  return { create: create };
}));
