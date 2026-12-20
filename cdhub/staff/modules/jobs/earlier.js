/*!
 * Staff Jobs: "Earlier, several days" (BLDJobsEarlier), loaded on the first press so the Jobs page stays as light as before
 * (8 Dec 2026). jobs/module.js hands over what the screen already has; E.logs() is the job records as they are now and
 * E.addLog() adds a saved one, so a row saved here counts on the Jobs list too.
 */
(function (root) {
  'use strict';
  function open(E) {
    var c = E.c, h = E.h, list = E.list, say = E.say, dueBox = E.dueBox, today = E.today, site = E.site, target = E.target, title = E.title, types = E.types, inForce = E.inForce, d = E.d, nameOf = E.nameOf, sp1 = E.sp1, spCap = E.spCap, dueOpts = E.dueOpts, keyOf = E.keyOf, oldestDay = E.oldestDay, paperTime = E.paperTime, draw = E.draw, dmy = E.dmy, addDays = E.addDays, londonIso = E.londonIso, byFrequency = E.byFrequency, DUE_BATCH = E.DUE_BATCH, BULK_HOW = E.BULK_HOW;
    /* Earlier, several days at once: one job, a day or a week; a row per dog, room or site per day;
       each row is judged by the job as it was set up on its own day, and ticks when its save lands */
    function lineOn(key, tg, day) {
      var undone = {};   // 1.5.89: an Undo (needed) and the not_needed it undoes are no line
      E.logs().forEach(function (l) { if (l.outcome === 'needed') undone[l.id] = undone[l.note_for_id || l.id] = 1; });
      return E.logs().filter(function (l) {
        if (undone[l.id] || keyOf[l.check_type_id] !== key || l.outcome === 'not_done' || l.outcome === 'note' || l.outcome === 'part_done') return false;
        if (BLDDue.londonDate(l.happened_at || l.taken_at) !== day) return false;
        if (tg.dog) return l.subject_id === tg.dog;
        return ['subject_id', 'area_id', 'litter_id'].every(function (k) { return !tg.fields[k] || l[k] === tg.fields[k]; });
      })[0];
    }
    /* the dogs and rooms as they were on that day, from the occupancy rows (not today's list) */
    var onDayMemo = {};
    function onDay(day) {
      if (!onDayMemo[day]) onDayMemo[day] = d.raw && typeof BLDOccupancy !== 'undefined' ? BLDOccupancy.dailyList(d.raw, day) : { dogs: d.dogs, areas: d.areas };
      return onDayMemo[day];
    }
    function targetsFor(t, day) {
      var on = onDay(day), here = on.dogs.filter(function (x) { return !x.away && x.areaId; });
      if (BLDDue.perDogSite(t) || BLDDue.perDogRoom(t)) {
        var dogs = target.subject_id ? here.filter(function (x) { return x.id === target.subject_id; }) : target.area_id ? here.filter(function (x) { return x.areaId === target.area_id; }) : here;
        var list2 = dogs.map(function (x) { return { id: x.id, area_id: x.areaId }; });
        if (BLDDue.perDogSite(t)) list2 = BLDDue.dogsFor(t, { dogs: list2 });
        return list2.map(function (x) { return { label: nameOf[x.id] || spCap(sp1), dog: x.id, fields: BLDDue.perDogRoom(t) ? { area_id: x.area_id } : {} }; });
      }
      if (t.target === 'dog' && !target.subject_id) {
        return here.filter(function (x) { return site || x.areaId === target.area_id; }).map(function (x) { return { label: nameOf[x.id] || x.label || spCap(sp1), fields: { subject_id: x.id } }; });
      }
      if (t.target === 'area' && !target.area_id) {
        return (on.areas || []).filter(function (a) { return BLDDue.forTarget([t], [], { area_id: a.id }, day, null, dueOpts).length; })
          .map(function (a) { return { label: a.label, fields: { area_id: a.id } }; });
      }
      if (target.subject_id && !target.litter_id && !here.some(function (x) { return x.id === target.subject_id; })) return [];   // not here that day
      var f = {};
      ['subject_id', 'area_id', 'litter_id'].forEach(function (k) { if (target[k]) f[k] = target[k]; });
      if (t.target === 'none') delete f.area_id;
      return [{ label: site ? 'Site' : title, fields: f }];
    }
    function gridRow(t, day, tg) {
      var a = BLDChecks.askedFields(t), inputs = {}, rid = null;
      var btn = h('button', { class: 'btn', type: 'button', 'data-done-btn': '1', text: 'Done', 'aria-label': 'Done: ' + tg.label + ', ' + dmy(day) });
      var kids = [h('div', { class: 'job-head' }, [h('div', { class: 'job-txt' }, [h('div', { class: 'nm', text: tg.label }), h('div', { class: 'ds', text: dmy(day) })]), btn])];
      function field(k, label) { inputs[k] = h('input', { class: 'inp', 'aria-label': label, placeholder: label, oninput: function () { rid = null; } }); kids.push(inputs[k]); }
      if (a.item) field('item', t.item_label || 'What');
      if (a.amount) field('amount', t.amount_unit ? 'Amount (' + t.amount_unit + ')' : 'Amount');
      if (a.noteRequired) field('note', t.note_label || 'Note');
      var row = h('div', { class: 'card job job-row', 'data-day': day }, kids);
      var prior = lineOn(t.type_key, tg, day);
      if (prior) { row._saved = true; BLDDone.mark(row, { outcome: prior.outcome, at: prior.happened_at || prior.taken_at, who: prior.taken_by }); }
      /* the save this row would send ({fields, requestId, action}), or null: saved already, or not right (said on the row) */
      row._item = function () {
        if (row._saved) return null;
        var entry = Object.assign({ check_type_id: t.id, outcome: a.outcome ? 'ok' : 'recorded', how_recorded: BULK_HOW, time_given: 'false', happened_at: londonIso(day, paperTime(t.type_key, day)), confirm_unusual: 'yes' }, tg.fields);
        if (Date.parse(entry.happened_at) > Date.now()) entry.happened_at = new Date().toISOString();   // today, the default time still to come: now (19 Dec 2026, live refused as future)
        Object.keys(inputs).forEach(function (k) { entry[k] = inputs[k].value.trim(); });
        var check = Object.assign({}, entry, tg.dog ? { subject_id: tg.dog } : {});
        delete check.confirm_unusual;
        var bad = BLDChecks.checkEntry(t, check), first = Object.keys(bad)[0];
        if (first) { BLDDone.fail(row, bad[first]); return null; }
        if (tg.dog) entry.dog_ids = tg.dog;
        BLDDone.saving(row);
        return { fields: entry, requestId: rid = rid || c.save.newRequestId(), action: tg.dog || t.target === 'none' ? 'add_site' : undefined };
      };
      /* its save's answer */
      row._answer = function (it, r) {
        if (!r.ok && r.code === 'DUPLICATE') { row._saved = true; rid = null; BLDDone.mark(row, { outcome: it.fields.outcome, at: it.fields.happened_at, note: 'Already in the records, so not saved twice.' }); return; }
        if (!r.ok) {
          BLDDone.fail(row, 'Not saved: ' + (r.message || 'try again.'));
          if (r.code !== 'NETWORK') rid = null;
          return;
        }
        var entry = it.fields;
        row._saved = true;
        E.addLog(Object.assign({}, entry, { id: r.id, taken_at: r.at || new Date().toISOString(), taken_by: r.who || '' }, tg.dog ? { subject_id: tg.dog } : {}));
        BLDDone.mark(row, { outcome: entry.outcome, at: entry.happened_at, who: r.who || '' });
      };
      btn.onclick = function () {
        var it = row._item();
        if (it) c.save.submit('check_log', it.fields, { requestId: it.requestId, action: it.action, onTurn: function (n) { BLDDone.saving(row, BLDDone.turn(n)); } }).then(function (r) { row._answer(it, r); });
      };
      return row;
    }
    function catchUp() {
      /* on the whole-site screen every job (rooms and dogs too, a row each); on a dog, room or litter screen that one's jobs */
      var jobs = (site ? inForce.filter(function (t) { return t.target !== 'litter'; }) : BLDDue.forTarget(types, E.logs(), target, today, null, dueOpts)).slice();
      jobs.sort(byFrequency(jobs));
      list.textContent = ''; say(''); dueBox.hidden = true;
      list.appendChild(h('button', { class: 'back', type: 'button', text: '← All jobs', onclick: function () { draw(); } }));
      list.appendChild(h('h3', { text: 'Earlier' }));
      /* a job group (the owner's group on the job rows) enters every job in it, day by day */
      var groups = [];
      jobs.forEach(function (j) { if (j.group && groups.indexOf(j.group) < 0) groups.push(j.group); });
      var pick = h('select', { class: 'inp', 'aria-label': 'Job' }, groups.sort().map(function (g) { return h('option', { value: 'group:' + g, text: g + ' (all)' }); })
        .concat(jobs.map(function (j) { return h('option', { value: j.type_key, text: j.label }); })));
      if (groups.length) pick.value = jobs[0].type_key;
      var from = h('input', { class: 'inp', type: 'date', max: today, 'aria-label': 'First day' });
      var span = h('select', { class: 'inp', 'aria-label': 'Days' }, [1, 7, 14, 31].map(function (n) { return h('option', { value: String(n), text: n + (n > 1 ? ' days' : ' day') }); })), gen = 0;
      var rows = h('div', { class: 'cards job-grid' });
      list.appendChild(h('div', { class: 'job-paper' }, [pick, from, span, h('button', { class: 'btn', type: 'button', text: 'Show', onclick: build })]));
      list.appendChild(rows);
      function build() {
        rows.textContent = '';
        var g = pick.value.indexOf('group:') === 0 ? pick.value.slice(6) : '', first = from.value, made = [], my = ++gen;
        var keys = g ? jobs.filter(function (j) { return j.group === g; }).map(function (j) { return j.type_key; }) : [pick.value];
        function note(text, cls) { return rows.appendChild(h('p', { class: cls || 'sub', text: text })); }
        if (!first) { note('Pick the first day.', 'msg bad'); return; }
        if (first > today) { note('Pick today or an earlier day.', 'msg bad'); return; }
        keys = keys.filter(function (key) { var oldest = oldestDay(key, today); return !(oldest && first < oldest); });
        if (!keys.length) { note('Too far back for this job.', 'msg bad'); return; }
        for (var i = 0; i < Number(span.value); i++) {
          var day = addDays(first, i);
          if (day > today) break;
          keys.forEach(function (key) {
            var t = BLDDue.jobsInForce(types, day).filter(function (x) { return x.type_key === key; })[0];
            if (!t) { if (!g) note(dmy(day) + ': not set up then.'); return; }
            targetsFor(t, day).forEach(function (tg) { made.push([t, day, g ? Object.assign({}, tg, { label: t.label + ': ' + tg.label }) : tg]); });
          });
        }
        if (!made.length) { note('Nothing to enter.'); return; }
        /* 8 Dec 2026: up to 31 days; rows go DUE_BATCH at a time (page never freezes) and DUE_BATCH to a request
           (one list save), saying how many have landed and the time left */
        var n = made.length, k = 0;
        (function more() {
          if (my !== gen) return;   // Show pressed again: the newer list wins
          made.slice(k, k += DUE_BATCH).forEach(function (m) { rows.appendChild(gridRow(m[0], m[1], m[2])); });
          if (k < n) { setTimeout(more, 0); return; }
          var tell = note('Done all saves ' + n + ' records, ' + DUE_BATCH + ' at a time.' + (n > 100 ? ' That is a lot: it can take several minutes. Keep this page open.' : ''), n > 100 ? 'msg warn' : 'sub');
          rows.appendChild(h('button', { class: 'btn', type: 'button', text: 'Done all: ' + n, onclick: function () {
            var t0 = Date.now(), done = 0, ok = 0, who = {}, items = [];
            [].slice.call(rows.querySelectorAll('.job-row')).forEach(function (r) { var it = r._item(); if (it) { who[it.requestId] = r; items.push(it); } });
            var all = items.length;
            if (!all) { tell.textContent = 'Nothing sent: each row is saved already or says what it needs.'; return; }
            E.sendBatches(items, function (it, res) {
              who[it.requestId]._answer(it, res);
              if (res.ok || res.code === 'DUPLICATE') ok++;   // only a confirmed save counts as Saved (19 Dec 2026: refused rows were counted)
              var left = Math.round((Date.now() - t0) / ++done * (all - done) / 60000);
              tell.textContent = 'Saved ' + ok + ' of ' + all + (done < all && done >= DUE_BATCH ? ', about ' + (left < 1 ? 'a minute' : left + ' min') + ' left.' : '.') + (done > ok ? ' Not saved: ' + (done - ok) + ' (each says why).' : '');
            });
          } }));
        })();
      }
    }
    catchUp();
  }
  root.BLDJobsEarlier = { open: open };
})(typeof window !== 'undefined' ? window : this);
