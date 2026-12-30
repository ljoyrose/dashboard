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
 * Now done by notSent/aside and unhold (ridSaved, ridQueued), not box.again.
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
 * NO ROW (18 Dec 2026): a photo left with no row id, no save waiting and no fields to find its row by is never let go: it is kept aside on this device (why 'no row'), named on the page, and moves only by the person's Undo or Remove.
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
      var had = a.id && jobs.filter(function (x) { return x.id === a.id; })[0];   // one job per id
      if (had) return Promise.resolve(had);
      var j = { id: a.id || newId(), at: new Date().toISOString(), fromTable: a.fromTable || 'check_log', ids: (a.ids || []).filter(Boolean), rids: (a.rids || []).filter(Boolean),
        awaits: (a.awaits || []).filter(function (w) { return w && w.id; }), date: a.date || '', file: a.file, fileId: '', linked: [], err: '', checkedAt: 0,
        key: a.key || '', hold: !!a.hold, thumb: a.thumb || '', label: a.label || '', match: a.match || null };
      jobs.push(j); changed();
      return put(j).then(function () { return run(); }).then(function () { return j; });
    }
    function release(key, a) {
      jobs.forEach(function (j) { if (j.hold && j.key === key) { j.hold = false; ['ids', 'rids', 'awaits'].forEach(function (f) { j[f] = (a[f] || []).filter(Boolean); }); put(j); } });
      return run();
    }
    /* Remove / Undo (M16, 17 Dec 2026): set aside on this phone, never dropped or sent; Undo (last 8 days) sends on */
    function aside(id) { jobs.forEach(function (j) { if (j.id === id) { j.aside = new Date().toISOString(); j.why = 'removed'; put(j); } }); changed(); }   // by the person: only Undo brings it back
    function asideList() { var now = Date.now(); return jobs.filter(function (j) { return j.aside && now - Date.parse(j.aside) < 8 * 864e5; }); }
    function undoAside(id) { asideList().forEach(function (j) { if (!id || j.id === id) { delete j.aside; delete j.why; put(j); } }); changed(); return busy ? busy.then(run) : run(); }
    /** no row to join, nothing waiting and no fields to look it up by: kept aside on this device, never deleted (17 Dec 2026, "nothing lost silently") */
    function noRow(j) { if (!j.aside && !j.hold) { j.aside = new Date().toISOString(); j.why = 'no row'; changed(); } }   // the screens are told at once
    function drop(id) { for (var i = jobs.length - 1; i >= 0; i--) if (jobs[i].id === id) jobs.splice(i, 1); changed(); return del(id); }
    function ridSaved(rid, ids) {
      if (!rid) return;
      var m = ridMap(), now = Date.now(); ids = (ids || []).filter(Boolean);
      unhold(rid);
      if (!ids.length) { if (jobs.some(function (j) { return j.rids.indexOf(rid) >= 0; })) run(); return; }   // no row id in the answer: a photo with a match finds its row
      m[rid] = { ids: ids, at: now };
      Object.keys(m).forEach(function (k) { if (now - (m[k].at || 0) > 14 * 864e5) delete m[k]; });
      try { if (store) store.setItem(RID_KEY, JSON.stringify(m)); } catch (e) { /* the photo keeps waiting; the next delivery tries again */ }
      if (jobs.some(function (j) { return j.rids.indexOf(rid) >= 0; })) run();
    }
    /** a save whose photo was kept aside as not sent was sent again and answered: the photo goes on */
    function unhold(rid) {
      jobs.forEach(function (j) {
        if (j.rids.indexOf(rid) < 0 || !j.ns || !j.ns[rid]) return;
        delete j.ns[rid];
        if (j.why === 'not sent') { delete j.aside; delete j.why; }   // never a photo the person removed
        put(j);
      });
    }
    /* a kept save delivered as queued for the owner's approval: its rows are not in the records yet. Noted like a delivered
       save (RID_KEY), as rows to wait for, so a photo added or released later waits for every one of them (Bugbot, PR 1499) */
    function ridQueued(rid, table, ids) {
      unhold(rid);
      ids = (ids || []).filter(Boolean);
      if (!ids.length) {   // no pending id: a photo that knows its row's fields finds it once approved; any other with no row left is kept aside
        jobs.forEach(function (j) {
          if (j.rids.indexOf(rid) < 0) return;
          j.rids = j.rids.filter(function (x) { return x !== rid; });
          if (j.match) { j.awaits = (j.awaits || []).concat([{ table: table || j.fromTable, match: j.match, day: j.date }]); j.checkedAt = 0; }
          else if (!j.ids.length && !j.rids.length && !(j.awaits || []).length) { j.rids = [rid]; noRow(j); }   // its save is named with it
          else if ((j.lost = j.lost || []).indexOf(rid) < 0) j.lost.push(rid);   // other rows to join first: then kept aside for this save, never deleted (Bugbot, PR 1504)
          put(j);
        });
        return run();
      }
      var m = ridMap(); m[rid] = { awaits: ids.map(function (id) { return { table: table, id: id }; }), at: Date.now() };
      try { if (store) store.setItem(RID_KEY, JSON.stringify(m)); } catch (e) { /* the photo keeps waiting */ }
      return jobs.some(function (j) { return j.rids.indexOf(rid) >= 0; }) ? run() : Promise.resolve();
    }
    function ok(r) { return !!(r && (r.ok || r.code === 'DUPLICATE')); }
    function why(r) { return r && !r.kept && r.code !== 'NETWORK' && r.code !== 'NO_CODE' ? String(r.message || '') : ''; }
    async function one(j) {
      if (j.hold || j.aside) return false;   // picked before Done: waits for release(); removed: kept aside
      /* saves of this photo with no row known (lost) are looked at again on each run after an Undo: joined once noted */
      if ((j.lost || []).length) { j.rids = j.rids.concat(j.lost.filter(function (r) { return j.rids.indexOf(r) < 0; })); j.lost = []; }
      if (j.rids.length) {
        var m = ridMap(), left = [], lost = [];
        j.rids.forEach(function (r) {
          var s = m[r];
          if (s && s.awaits) { j.awaits = (j.awaits || []).concat(s.awaits.map(function (w) { return { table: w.table || j.fromTable, id: w.id, day: j.date }; })); j.checkedAt = 0; }
          else if (s && s.ids && s.ids.length) s.ids.forEach(function (x) { if (x && j.ids.indexOf(x) < 0) j.ids.push(x); });
          else if (!o.inBox || o.inBox(r)) left.push(r);
          /* refused or removed in the save outbox: never sent, so never joined to another reading of that slot by its fields.
             The photo is kept aside with its request id (Bugbot, PR 1499); if that save is sent again and saved, it goes on. */
          /* remembered on the photo (ns), so it holds after the save outbox's removed list moves on (8 days, or covered) */
          else if ((j.ns && j.ns[r]) || (o.notSent && o.notSent(r))) { left.push(r); j.ns = j.ns || {}; j.ns[r] = 1; if (!j.aside) { j.aside = new Date().toISOString(); j.why = 'not sent'; } }
          /* left the box with no row id known (saved before this photo was added, found in the records, a duplicate): a photo
             that knows its row's fields (match) looks the row up instead of being let go (Bugbot, PR 1499) */
          else if (j.match) { j.awaits = (j.awaits || []).concat([{ table: j.fromTable, match: j.match, day: j.date }]); j.checkedAt = 0; }
          /* no row id known and no fields (its note on this device lost, over 14 days old, noted with no id, or the save outbox cleared) */
          else lost.push(r);
        });
        /* nothing else to join: kept aside with its request ids, so an Undo after that save is noted joins its own row only */
        if (lost.length && !j.ids.length && !left.length && !(j.awaits || []).length) { left = lost; noRow(j); }
        else if (lost.length) j.lost = lost;   // joined to its known rows first, then kept aside for these (below)
        if (left.length !== j.rids.length || j.why) { j.rids = left; await put(j); }
        if (j.aside) return false;
      }
      j.awaits = j.awaits || [];
      if (j.awaits.length && (o.rowThere || o.findRow) && Date.now() - (j.checkedAt || 0) >= AWAIT_MS) {   // rows waiting for the owner's approval
        j.checkedAt = Date.now(); var still = [];
        for (var w = 0; w < j.awaits.length; w++) {
          var aw = j.awaits[w], there = null;
          try { there = aw.match ? (o.findRow ? await o.findRow(aw.table || j.fromTable, aw.match, aw.day || j.date) : null) : await o.rowThere(aw.table || j.fromTable, aw.id, aw.day || j.date); } catch (e) { there = null; }
          var rowId = aw.match ? there : (there === true ? aw.id : '');
          if (rowId && typeof rowId === 'string') { if (j.ids.indexOf(rowId) < 0) j.ids.push(rowId); } else still.push(aw);
        }
        j.awaits = still; await put(j);
      }
      if (!j.ids.length) {   // nothing to join yet (waiting), or no row at all: kept aside, never let go
        if (!j.rids.length && !j.awaits.length) { noRow(j); await put(j); }
        return false;
      }
      if (!j.fileId) {
        var f = await o.send.fileAdd(j.file, j.id + '-f');
        if (!(f && f.ok && f.id)) { j.err = why(f); changed(); return false; }
        j.fileId = f.id; j.err = ''; await put(j);
      }
      if (j.aside) return false;   // removed while sending: no link, kept aside
      for (var k = 0; k < j.ids.length; k++) {
        if (j.linked.indexOf(j.ids[k]) >= 0) continue;
        if (j.aside) return false;
        var l = await o.send.linkAdd({ from_table: j.fromTable, from_id: j.ids[k], role: 'evidence', to_table: 'files', to_id: j.fileId, from_date: j.date }, j.id + '-l' + (k || ''));
        if (!ok(l)) { j.err = why(l); changed(); return false; }
        j.linked.push(j.ids[k]); await put(j);
      }
      if (j.rids.length || (j.awaits || []).length) return false;   // rows still to come: the photo stays
      if ((j.lost || []).length) { noRow(j); await put(j); return false; }   // joined where known; a save with no row known keeps it aside
      return true;
    }
    function run() {
      if (busy) return busy;
      busy = (async function () {
        for (var i = 0; i < jobs.length; i++) {
          var j = jobs[i], done = false, was = j.aside;
          try { done = await one(j); } catch (e) { done = false; }
          if (!done && j.aside !== was) changed();   // set aside by the box (not sent, no row): the screens say so at once (Bugbot, PR 1504)
          if (done) { var at = jobs.indexOf(j); if (at >= 0) { jobs.splice(at, 1); if (at <= i) i--; } await del(j.id); changed(); }
        }
      })().catch(function () {}).then(function () {
        busy = null;
        if (jobs.some(function (j) { return !j.hold && !j.aside; }) && !timer && typeof setTimeout === 'function') { timer = setTimeout(function () { timer = 0; run(); }, 60000); if (timer && timer.unref) timer.unref(); }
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
    function awaiting() { return jobs.filter(function (j) { return (j.awaits || []).length; }).length; }
    return { add: add, release: release, drop: drop, ridSaved: ridSaved, ridQueued: ridQueued, run: run, load: load, awaiting: awaiting, aside: aside, asideList: asideList, undoAside: undoAside,
      count: function () { return jobs.length; }, jobs: function () { return jobs.slice(); } };
  }
  /* One box per page (M16): Jobs, Temps and the outbox line share it, so a photo is never sent by two. listen(fn) redraws */
  var one1 = null;
  function shared(save) {
    if (one1 || !save || !save.outbox) return one1;
    var fns = [];
    one1 = create({ db: 'staff-photo-outbox',
      send: { fileAdd: function (f, rid) { return save.act('file_add', f, rid); }, linkAdd: function (f, rid) { return save.linkAdd(f, rid); } },
      inBox: function (rid) { return save.outbox.has ? save.outbox.has(rid) : true; },
      notSent: function (rid) {
        var hit = function (x) { return x && x.id === rid; };
        return !!((save.outbox.refused && save.outbox.refused().some(hit)) || (save.outbox.aside && save.outbox.aside().some(hit)));
      },
      onChange: function (n) { fns.forEach(function (fn) { try { fn(n); } catch (e) { /* a screen's redraw never stops sending */ } }); },
      // a save waiting for approval: is its row in the records yet?
      rowThere: function (table, id, day) {
        return save.read(table, { from: day, to: day }, { fresh: true }).then(function (r) { return r && r.ok ? (r.rows || []).some(function (x) { return x.id === id; }) : null; }, function () { return null; });
      },
      /* a kept save that left with no row id: its row by the fields it saved. A period start is compared by day and hour: the
         page sends "2026-11-17T12:00:00+00:00", the records read it back as shown, "2026-11-17 12:00" (as Temps' slotId) */
      findRow: function (table, match, day) {
        function v(k, x) { x = String(x == null ? '' : x); return k === 'period_start' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}/.test(x) ? x.slice(0, 10) + ' ' + x.slice(11, 13) : x; }
        return save.read(table, { from: day, to: day }, { fresh: true }).then(function (r) {
          var hit = r && r.ok ? (r.rows || []).filter(function (x) { return Object.keys(match).every(function (k) { return v(k, x[k]) === v(k, match[k]); }); }).pop() : null;
          return hit ? hit.id : null;
        }, function () { return null; });
      } });
    one1.listen = function (fn) { fns.push(fn); };
    if (save.outbox.onDelivered) save.outbox.onDelivered(function (item, j) {
      if (!item || !item.body) return;
      var waited = one1.jobs().some(function (x) { return (x.rids || []).indexOf(item.id) >= 0; });
      if (item.body.table !== 'check_log' && item.body.table !== 'area_reading' && !waited) return;   // a reading's photo may be added after it is delivered
      var r = (j && j.result) || {};
      /* queued for the owner's approval: the row is not in the records yet, so its photos wait for that row (awaits); a photo
         added later finds it by its fields once approved (Bugbot, PR 1499) */
      if (r.status === 'queued') { one1.ridQueued(item.id, item.body.table, r.ids && r.ids.length ? r.ids : [r.id]); return; }
      one1.ridSaved(item.id, r.ids && r.ids.length ? r.ids : [r.id || r.was]);
    });
    one1.ready = one1.load();
    return one1;
  }
  return { create: create, shared: shared };
}));
