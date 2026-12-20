/*!
 * Scan: a dog card opens the dog. After a room sign, "Filling this room" on makes each dog scan move the dog there
 * (one BLD-occupancy row, with Undo); off, a dog listed in another room asks first. The room is kept between scans.
 * The QR holds only a random id; BLD-qr_tag says what it means.
 */
(function () {
  'use strict';
  var ROOM_KEY = 'bld.move.room', ROOM_MINUTES = 30, ctxIcons = StaffPage.ctx.icons;
  StaffPage.ctx.addTable('occupancy', { label: 'Where the dogs are', file: 'BLD-occupancy.csv', fields: {
    subject_id: { type: 'ref', lookup: 'subject', required: true, label: 'Dog' }, area_id: { type: 'ref', lookup: 'area', required: true, label: 'Room' }, classification_note: { type: 'text', label: 'Reason' }
  } });
  StaffPage.ctx.addTable('area_access', { label: 'Flap setting', file: 'BLD-area_access.csv', fields: {
    area_id: { type: 'ref', lookup: 'area', required: true, label: 'Room' }, access_type: { type: 'enum', values: ['free', 'limited'], required: true, label: 'Flap' }
  } });
  StaffPage.ctx.addTable('occupancy_out', { label: 'Dog taken out', file: 'BLD-occupancy.csv', fields: {
    subject_id: { type: 'ref', lookup: 'subject', required: true, label: 'Dog' }, off_site_kind: { type: 'enum', values: ['temporary', 'sold', 'owned_by_family', 'deceased'], required: true, label: 'Why' }, classification_note: { type: 'text', label: 'Note' }
  } });

  function getRoom() {
    try {
      var r = JSON.parse(localStorage.getItem(ROOM_KEY) || 'null');
      if (r && Date.now() - r.at < ROOM_MINUTES * 60000) return r;
    } catch (e) { /* nothing remembered */ }
    return null;
  }
  function setRoom(r) { try { if (r) localStorage.setItem(ROOM_KEY, JSON.stringify(r)); else localStorage.removeItem(ROOM_KEY); } catch (e) { /* the page still works for one scan */ } }

  function loadFail(host, h, again) {
    host.textContent = '';
    host.appendChild(h('p', { class: 'msg bad', role: 'status', text: 'Could not load. Check signal.' }));
    host.appendChild(h('button', { class: 'btn', type: 'button', text: 'Try again', onclick: again }));
  }
  function open(host, c) {
    var h = c.h, tag = c.params.tag;
    var W = c.save.w || function (k, d) { return d; }, one = String(W('n', 'dog')).toLowerCase(), many = String(W('p', one + 's')).toLowerCase(), group = String(W('g', 'litter')).toLowerCase();
    function say(text, kind) { return h('p', { class: 'msg ' + (kind || ''), role: 'status', text: text }); }
    function stopCam() { if (host._bldScanStop) { try { host._bldScanStop(); } catch (e) { /* camera already stopped */ } host._bldScanStop = null; } }
    host.textContent = 'Loading...';
    Promise.all([c.data(), c.readOptional('qr_tag'), c.readOptional('area_capacity'), c.readOptional('area_access'), c.readOptional('litter'), c.readOptional('capacity_setting'), c.readOptional('weight'), c.readOptional('breeding_rule')]).then(function (v) {
      try { show(v); } catch (e) { loadFail(host, h, function () { open(host, c); }); }
    }).catch(function () { loadFail(host, h, function () { open(host, c); }); });
    return function () { stopCam(); };
    function show(v) {
      stopCam();
      var EP = window.BLDEvidencePhoto; if (EP && EP.useRows) EP.useRows((v[7] && v[7].rows) || [], c.today);   // proof spots follow file.types / file.max_bytes
      var d = v[0], tags = v[1], capacity = v[2].rows, access = v[3].rows, litters = v[4].rows, settings = v[5].rows;
      if (!d.ok && (d.code === 'NETWORK' || d.code === 'TIMEOUT')) { loadFail(host, h, function () { open(host, c); }); return; }
      // size from the latest weight (as the cards); else the size on the record
      host.textContent = '';
      if (!d.ok) { host.appendChild(say(d.message, 'bad')); return; }
      /* Refresh: re-reads occupancy only, then redraws */
      if (c.refreshOccupancy) {
        var refreshMsg = h('p', { role: 'status' });   // gets class msg only when it has words, so it is never the screen's first .msg
        host.appendChild(h('div', { class: 'moves-refresh', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, [
          h('button', { class: 'btn quiet', type: 'button', 'data-refresh-occupancy': '1', text: 'Refresh', onclick: function (e) {
            e.target.disabled = true; refreshMsg.className = 'msg'; refreshMsg.textContent = 'Reading where the ' + many + ' are...';
            c.refreshOccupancy().then(function (r) {
              if (r.ok) { show(v); return; }
              e.target.disabled = false; refreshMsg.className = 'msg bad'; refreshMsg.textContent = 'Not refreshed: ' + (r.message || 'try again.');
            });
          } }),
          h('span', { class: 'as-of', 'data-as-of': '1', text: 'as of ' + BLDDone.hhmm(d.asOf ? new Date(d.asOf) : null) })]));
        host.appendChild(refreshMsg);
      }
      var action = (settings.filter(function (s) { return s.setting_key === 'over_capacity_action'; }).pop() || {}).value === 'refuse' ? 'refuse' : 'reason';
      var subj = {}; d.raw.subject.forEach(function (s) { subj[s.id] = s; });
      var damOfLitter = {}; litters.forEach(function (l) { damOfLitter[l.id] = l.dam_subject_id; });
      var fact = BLDCapacity.facts({ subjects: d.raw.subject, litters: litters, weights: v[6].rows, weightsRead: v[6].ok, rules: v[7].rows, today: c.today() });
      function labelOf(id) { return (subj[id] || {}).name || id; }
      function area(id) { return d.areas.filter(function (a) { return a.id === id; })[0]; }
      function inRoom(areaId, extra) {
        var ids = d.dogs.filter(function (x) { return x.areaId === areaId && !x.away; }).map(function (x) { return x.id; });
        (extra || []).forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
        return ids;
      }
      /* judged by the rows in force today: capacity by from_date, flap by its dated row */
      var today = c.today();
      function flapOf(areaId) { return BLDCapacity.accessOn(access, areaId, today); }
      function checkRoom(areaId, ids) { return BLDCapacity.check({ areaId: areaId, access: flapOf(areaId), capacity: capacity, dogs: ids.map(fact), date: today, words: { one: one, many: many } }); }
      /* who may change a flap: the owner's setting rows (capacity_setting flap.who_may_change, a list of roles, the latest
         row wins). Starting default: the owner only. Anyone else sees the setting and who to ask. */
      var flapRoles = ((settings.filter(function (s) { return s.setting_key === 'flap.who_may_change'; }).pop() || {}).value || 'OWNER')
        .split(/[\s,;]+/).map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean);
      var myRole = c.save && typeof c.save.role === 'function' ? String(c.save.role() || '').toUpperCase() : '';
      var mayFlap = !!myRole && flapRoles.indexOf(myRole) >= 0;
      var capLine = BLDCapacity.summary;

      function drawHome() {
        var room = getRoom();
        var filling = room && room.fill;
        host.appendChild(h('h2', { text: filling ? 'Filling ' + room.label : 'Scan a room sign' }));
        host.appendChild(h('p', { class: 'sub', text: filling ? 'Each scan moves the ' + one + ' to ' + room.label + '.' : 'Point your device camera at a room sign, then at each ' + one + ' card.' }));
        if (room) host.appendChild(h('button', { class: 'btn quiet', type: 'button', text: 'Finished this room', onclick: function () { setRoom(null); c.go('home'); } }));
        if (!tags.ok) host.appendChild(say('QR codes are not switched on yet: ' + (tags.message || ''), 'warn'));
        if (window.BLDScan) host._bldScanStop = BLDScan.mount(host, c);
      }
      if (!tag) { drawHome(); return; }
      if (!tags.ok) { host.appendChild(say('QR codes are not switched on yet: ' + (tags.message || ''), 'bad')); return; }
      var row = tags.rows.filter(function (t) { return t.tag === tag && String(t.active).toLowerCase() !== 'false'; })[0];
      if (!row) { host.appendChild(say('This QR code is not recognised or has been retired.', 'bad')); return; }

      if (row.kind === 'area') drawRoom(row.ref_id);
      else if (row.kind === 'subject') drawDog(row.ref_id);
      else if (row.kind === 'litter') drawLitter(row.ref_id);
      else if (row.kind === 'thermometer') {   // the temperature round (NEW: TEMPS) opens at this thermometer's place
        try { localStorage.setItem('bld.temp.thermometer', JSON.stringify({ thermometerId: row.ref_id, at: Date.now() })); } catch (e) { /* the round still opens */ }
        c.go('m/temperature');
      }
      else host.appendChild(say('This QR code is not one the page knows.', 'bad'));

      function drawRoom(areaId) {
        var a = area(areaId);
        if (!a) { host.appendChild(say('That room is not in the room list.', 'bad')); return; }
        if (a.dogs === false) { host.appendChild(say(a.label + ': ' + many + ' are not placed here.', 'bad')); return; }   // a room.no_dogs row (e.g. a corridor)
        var prev = getRoom(), same = prev && prev.areaId === areaId, added = same ? prev.added || [] : [];
        var room = { areaId: areaId, label: a.label, at: Date.now(), added: added, fill: !!(same && prev.fill) };   // another room starts off
        setRoom(room);
        var ids = inRoom(areaId, added), r = checkRoom(areaId, ids);
        host.appendChild(h('h2', { text: a.label }));
        var sub = h('p', { class: 'sub' });
        function subLine() { sub.textContent = (room.fill ? 'Each scan moves the ' + one + ' here. ' : 'Scan a ' + one + ' card to open it. ') + capLine(r); }
        subLine();
        host.appendChild(h('button', { class: 'btn quiet', type: 'button', role: 'switch', 'aria-checked': String(room.fill), text: 'Filling this room', onclick: function (e) {
          room.fill = !room.fill; room.at = Date.now(); setRoom(room); e.currentTarget.setAttribute('aria-checked', String(room.fill)); subLine();
        } }));
        host.appendChild(sub);
        if (r.status === 'over') host.appendChild(say('This room is already over its limit.', 'bad'));
        var msg = say('');
        var flaps = {};   // the two flap buttons: the lit one moves only when a save has landed
        function flapBtn(mode) {
          var cur = flapOf(areaId) === mode;
          return flaps[mode] = h('button', { class: cur ? 'btn' : 'btn quiet', type: 'button', 'aria-pressed': String(cur), text: mode === 'free' ? 'Flap free' : 'Flap limited', onclick: function () {
            msg.className = 'msg'; msg.textContent = 'Saving...';
            c.save.submit('area_access', { area_id: areaId, access_type: mode }, { onTurn: function (n) { msg.textContent = BLDDone.turn(n); } }).then(function (res) {
              if (res.ok) { access = access.concat([{ area_id: areaId, access_type: mode, from_date: today }]); msg.className = 'msg good'; msg.textContent = res.status === 'queued' ? res.message : 'Flap saved as ' + mode + '. ' + BLDDone.by(res);
                if (res.status !== 'queued') Object.keys(flaps).forEach(function (m) { flaps[m].className = m === mode ? 'btn' : 'btn quiet'; flaps[m].setAttribute('aria-pressed', String(m === mode)); }); }
              else { msg.className = 'msg bad'; msg.textContent = res.message; }
            });
          } });
        }
        var flapNow = flapOf(areaId);
        host.appendChild(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, (mayFlap ? [flapBtn('free'), flapBtn('limited')]
          : [h('p', { class: 'sub', 'data-flap-locked': '1', text: (flapNow ? 'Flap ' + flapNow + '. ' : 'Flap not set. ') + 'Ask the owner to change it.' })]).concat([
          // the temperature screen opens this room first (it reads bld.move.room, set just above)
          h('button', { class: 'btn quiet', type: 'button', text: 'Temperature', onclick: function () { c.go('m/temperature'); } })])));
        host.appendChild(msg);
        host.appendChild(h('h3', { text: 'In this room' }));
        var list = h('div', { class: 'cards' });
        ids.forEach(function (id) { list.appendChild(h('button', { class: 'card', type: 'button', onclick: function () { host.textContent = ''; drawDog(id, true); } }, [h('div', { class: 'nm', text: labelOf(id) })])); });
        if (!ids.length) list.appendChild(h('p', { class: 'sub', text: 'No ' + many + ' recorded here.' }));
        host.appendChild(list);
      }

      function saveMove(dogId, room, note, done) {
        var f = { subject_id: dogId, area_id: room.areaId };
        if (note) f.classification_note = note;
        /* shown in the new room straight away; a refused save puts the dog back */
        var undo = c.noteMove ? c.noteMove({ id: 'local-' + Date.now() + '-' + dogId, subject_id: dogId, area_id: room.areaId, moved_in: today }) : function () {};
        c.save.submit('occupancy', f, { requestId: c.save.newRequestId() }).then(function (res) {
          if (res.ok) { room.added = (room.added || []).concat([dogId]); room.at = Date.now(); setRoom(room); }
          else undo();
          done(res);
        });
      }

      /** Warn or refuse if the move would break the limit; otherwise save straight away. */
      function moveOrWarn(ids, room, paint) {
        var would = inRoom(room.areaId, (room.added || []).concat(ids)), r = checkRoom(room.areaId, would);
        var names = ids.map(labelOf).join(', ');
        function send(note) {
          var i = 0, results = [];
          (function next() {
            if (i >= ids.length) { paint(results, r); return; }
            saveMove(ids[i], room, note, function (res) { results.push({ id: ids[i], res: res }); i++; next(); });
          }());
        }
        if (r.status !== 'over') { send(''); return; }
        host.appendChild(h('div', { class: 'card', role: 'alert', style: 'border-color:var(--bad);border-left:3px solid var(--bad)' }, [
          h('div', { class: 'nm', text: '⚠ Over the licence limit' }),
          h('p', { text: 'Moving ' + names + ' to ' + room.label + ': ' + r.message })
        ]));
        if (action === 'refuse') { host.appendChild(say('This move has not been saved. The owner can make it from CD Hub.', 'bad')); return; }
        var why = h('input', { class: 'inp', type: 'text', maxlength: '500', 'aria-label': 'Why this move is needed', placeholder: 'Why is this move needed?' });
        var err = say('');
        host.appendChild(why); host.appendChild(err);
        host.appendChild(h('button', { class: 'btn', type: 'button', text: 'Save with this reason', onclick: function (e) {
          if (!why.value.trim()) { err.className = 'msg bad'; err.textContent = 'Say why before saving.'; return; }
          e.target.disabled = true; err.textContent = '';
          send(why.value.trim());
        } }));
      }

      function outcome(results, room) {
        results.forEach(function (x) {
          var res = x.res, ok = res.ok;
          /* kept on this device for later is not "Not saved" (20 Dec 2026): it says when it goes; "sent for approval" only on the script's queued */
          if (!ok && res.kept) { host.appendChild(say(labelOf(x.id) + ': not sent yet. Will send ' + (res.signIn ? 'after sign-in.' : res.code === 'SAVE_OFF' || res.code === 'TABLE_OFF' ? 'when saving is on.' : 'when online.'))); return; }
          host.appendChild(say(ok ? labelOf(x.id) + (res.status === 'queued' ? ': sent for approval.' : ': moved' + (room ? ' to ' + room.label : '') + '. ' + BLDDone.by(res)) : labelOf(x.id) + ': Not saved: ' + (res.message || 'try again.') + (res.fields ? ' ' + Object.keys(res.fields).map(function (k) { return res.fields[k]; }).join(' ') : ''), ok ? 'good' : 'bad'));
        });
      }

      /* a dog listed in another room, scanned while not filling: nothing moves until Move to <room> */
      function listedIn(id, dog, room) {
        function to(f) { return function () { host.textContent = ''; f(); }; }
        host.appendChild(h('div', { class: 'card', 'data-listed-in': '1' }, [h('div', { class: 'nm', text: labelOf(id) + ' is not listed in ' + room.label + '.' }), h('p', { class: 'sub', text: 'Listed in ' + dog.areaLabel + '.' }),
          h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
            h('button', { class: 'btn', type: 'button', text: 'Move to ' + room.label, onclick: to(function () { drawDog(id, false, true); }) }),
            h('button', { class: 'btn quiet', type: 'button', text: 'Open card', onclick: to(function () { drawDog(id, true); }) }),
            h('button', { class: 'btn quiet', type: 'button', text: 'Dismiss', onclick: function () {   // back to the room sign's own address
              var t = tags.rows.filter(function (x) { return x.kind === 'area' && x.ref_id === room.areaId && String(x.active).toLowerCase() !== 'false'; })[0];
              if (t) c.go('mv/' + t.tag); else { host.textContent = ''; drawRoom(room.areaId); }
            } })])]));
      }

      /** Undo for a scan that moved a dog: a second move back to the room it was in, offered for 10 s; an Undo has no Undo. */
      function undoMove(id, room, back) {
        var msg = say(''), btn = h('button', { class: 'btn quiet', type: 'button', 'data-scan-undo': '1', text: 'Undo', onclick: function () {
          btn.remove(); msg.className = 'msg'; msg.textContent = 'Saving...';
          var row = { id: 'local-' + Date.now() + '-' + id, subject_id: id, area_id: back.areaId, moved_in: today };
          var put = c.noteMove ? c.noteMove(row) : function () {};
          c.save.submit('occupancy', { subject_id: id, area_id: back.areaId }, { requestId: c.save.newRequestId() }).then(function (res) {
            if (res.ok) { room.added = (room.added || []).filter(function (x) { return x !== id; }); setRoom(room); }
            else { put(); if (btn._live) msg.before(btn); }   // refused: the dog stays here and Undo comes back while its time lasts
            msg.className = 'msg ' + (res.ok ? 'good' : 'bad');
            msg.textContent = res.ok ? labelOf(id) + (res.status === 'queued' ? ': sent for approval.' : ': back in ' + back.label + '.') : labelOf(id) + ': Not saved: ' + (res.message || 'try again.');
            if (host._lastLine) host._lastLine();
          });
        } });
        btn._live = true; setTimeout(function () { btn._live = false; btn.remove(); }, 10000);
        host.appendChild(btn); host.appendChild(msg);
      }

      function drawDog(id, fromRoom, moveNow) {
        var dog = d.dogs.filter(function (x) { return x.id === id; })[0], room = fromRoom ? null : getRoom();
        if (room && dog && !moveNow && !room.fill && dog.known && dog.areaId !== room.areaId && (room.added || []).indexOf(id) < 0) { listedIn(id, dog, room); return; }
        host.appendChild(h('h2', { text: labelOf(id) }));
        var last = h('p', { class: 'sub', 'data-last-room': '1' });
        function lastLine() { var now = d.dogs.filter(function (x) { return x.id === id; })[0]; last.textContent = now ? (now.known ? 'Last recorded in ' + now.areaLabel : 'Room not recorded yet') : 'Not on the list of ' + many + ' on site.'; }
        lastLine(); host.appendChild(last); host._lastLine = lastLine;
        if (room && dog) {
          var back = dog.known ? { areaId: dog.areaId, label: dog.areaLabel } : null;
          if (dog.areaId === room.areaId || (room.added || []).indexOf(id) >= 0) host.appendChild(say('Already recorded in ' + room.label + '.', 'good'));
          else if (room.fill || moveNow) moveOrWarn([id], room, function (results, r) {
            lastLine(); outcome(results, room); host.appendChild(h('p', { class: 'sub', text: capLine(r) }));
            var res = results[0] && results[0].res;
            if (back && res && res.ok && res.status !== 'queued') undoMove(id, room, back);
          });
        } else if (!fromRoom) host.appendChild(say('Scan a room sign first to move this ' + one + '.', 'warn'));
        if (dog) host.appendChild(removeBox(id));
      }

      function removeBox(id) {
        var why = h('select', { class: 'inp', 'aria-label': 'Why is this ' + one + ' leaving' }, [['', 'Choose why'], ['temporary', 'Off-site'], ['sold', 'Sold'], ['owned_by_family', 'Gone to family'], ['deceased', 'Died']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        var msg = say(''), proofHost = h('div', { 'data-leaving-proof': '1' });
        var box = h('details', { class: 'card', style: 'margin-top:14px' }, [h('summary', { text: 'Take this ' + one + ' out of its room' }), why,
          h('button', { class: 'btn quiet', type: 'button', text: 'Save', onclick: function () {
            if (!why.value) { msg.className = 'msg bad'; msg.textContent = 'Choose why.'; return; }
            msg.className = 'msg'; msg.textContent = 'Saving...';
            c.save.submit('occupancy_out', { subject_id: id, off_site_kind: why.value }, { requestId: c.save.newRequestId(), onTurn: function (n) { msg.textContent = BLDDone.turn(n); } }).then(function (res) {
              msg.className = 'msg ' + (res.ok ? 'good' : 'bad'); msg.textContent = res.ok ? (res.status === 'queued' ? res.message : BLDDone.by(res)) : res.message;
              if (res.ok && why.value !== 'temporary') leavingProof(why.value);
            });
          } }), msg, proofHost]);
        /* a dog that has left for good (sold, gone to family, died): offer the sale, transfer or vet's paper as proof (the
           owner). The leaving row waits for the owner, so the file joins the dog itself, role evidence. */
        function leavingProof(kind) {
          var P = window.BLDEvidencePhoto; proofHost.textContent = '';
          if (!P) return;
          var words = { sold: 'the sale contract or receipt', owned_by_family: 'the transfer paper', deceased: 'the vet\u2019s note' };
          P.offer(proofHost, { send: P.staffSender(c.save), fromTable: 'subjects', fromIds: [id], day: c.today(), name: 'leaving-' + kind + '.jpg',
            source: 'Left: ' + kind, title: 'Add proof', hint: 'A photo or PDF of ' + (words[kind] || 'the paper') + ', or skip.' });
        }
        return box;
      }

      function drawLitter(litterId) {
        var dam = damOfLitter[litterId], pups = d.raw.subject.filter(function (s) { return s.birth_litter_id === litterId; }).map(function (s) { return s.id; });
        var onSite = d.dogs.map(function (x) { return x.id; }), ids = pups.concat(dam ? [dam] : []).filter(function (x) { return onSite.indexOf(x) >= 0; });
        host.appendChild(h('h2', { text: (group.charAt(0).toUpperCase() + group.slice(1)) + (dam ? ' of ' + labelOf(dam) : '') }));
        host.appendChild(h('p', { class: 'sub', text: ids.length + ' on site' }));
        var room = getRoom();
        if (!ids.length) { host.appendChild(say('This ' + group + ' has no ' + many + ' on site, or the ' + group + ' list is not switched on yet.', 'warn')); return; }
        if (!room) { host.appendChild(say('Scan a room sign first to move this ' + group + '.', 'warn')); return; }
        var moving = ids.filter(function (x) { var y = d.dogs.filter(function (q) { return q.id === x; })[0]; return !(y && y.areaId === room.areaId) && (room.added || []).indexOf(x) < 0; });
        if (!moving.length) { host.appendChild(say('Already recorded in ' + room.label + '.', 'good')); return; }
        host.appendChild(h('button', { class: 'btn', type: 'button', text: 'Move ' + moving.length + ' to ' + room.label, onclick: function (e) {
          e.target.disabled = true;
          moveOrWarn(moving, room, function (results, r) { outcome(results, room); host.appendChild(h('p', { class: 'sub', text: capLine(r) })); });
        } }));
      }
    }
  }
  StaffPage.register({ id: 'moves', title: 'Scan', icon: ctxIcons.scan, order: 10, open: open });
}());
