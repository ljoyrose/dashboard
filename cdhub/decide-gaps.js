/*!
 * BLDDecideGaps - register gaps on Decide (the owner, 17 Dec 2026 via the overseer: "YES, gaps show on Decide"). One list of
 * register records with no date or missing a required detail, each named, with Fill (the record's own editor) and Not
 * needed (the owner's hub-wide rule). A record marked not needed never counts as missing.
 *  - What a gap is comes from the registers themselves, so the list and the print never disagree: a record the yearly
 *    print leaves out for having no date (BLDYearlyPrint build().gaps, with its table and id); a medicine missing one of
 *    the register's required fields (BLDMedsRegister line.missing: date, animal, medicine, dose); a check whose owed column says "not
 *    recorded" (BLDChecksRegister). A time the owner's default filled in ("time not recorded") is the owner's own choice, not
 *    a gap.
 *  - Not needed is a BLD-requirement row, need_type work.not_needed for target_table/target_id. Undo is a NEW row,
 *    need_type work.needed, whose note_for_id names the not needed row (save script 1.5.89). Of a mark and the undo rows
 *    naming it, the latest (set_on) wins. Nothing is archived or deleted: the owner's rule, archive only a confirmed
 *    duplicate.
 * Read only: it builds HTML and the fields to save; the page saves them. Lazy: loaded when Decide opens.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDDecideGaps = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NN = 'work.not_needed', UNDO = 'work.needed';
  var MEDS = { date: 'Date', product: 'Medicine', dose: 'Dose' };   // the animal's heading is the species word (inp.animal)
  function str(v) { return v == null ? '' : String(v).trim(); }

  /**
   * in: { undated: [{label, fields, table, id}], meds: [meds register lines], checks: [checks register lines],
   *       checksCols, checksCell(line, key), NR, NO_TIME }
   * -> [{key, table, id, register, what, when, missing: [headings]}], in the order found, one per record.
   */
  function collect(inp) {
    inp = inp || {};
    var out = [], by = {}, animal = str(inp.animal) || 'Animal';
    animal = animal.charAt(0).toUpperCase() + animal.slice(1);
    function add(table, id, register, what, when, missing) {
      if (!table || !id || !missing.length) return;
      var k = table + ':' + id, x = by[k];
      if (!x) { x = by[k] = { key: k, table: table, id: id, register: register, what: what, when: when, missing: [] }; out.push(x); }
      missing.forEach(function (m) { if (x.missing.indexOf(m) < 0) x.missing.push(m); });
    }
    (inp.undated || []).forEach(function (g) { add(str(g.table), str(g.id), str(g.label), (g.fields || []).join(', '), '', ['Date']); });
    (inp.meds || []).forEach(function (l) {
      add(str(l.source) === 'staff job' ? 'check_log' : 'dispense', str(l.id), 'Medicines register',
        [l.dog, l.product].filter(Boolean).join(', ') || 'Medicine', str(l.date),
        (l.missing || []).map(function (k) { return k === 'dog' ? animal : MEDS[k] || k; }));
    });
    var cols = inp.checksCols || [], cell = inp.checksCell, NR = inp.NR || 'not recorded';
    (inp.checks || []).forEach(function (l) {
      if (typeof cell !== 'function') return;
      var miss = cols.filter(function (c) { return cell(l, c[0]) === NR; }).map(function (c) { return c[1]; });
      add('check_log', str(l.id).split('#')[0], 'Checks register', [l.check, l.subject].filter(Boolean).join(', ') || 'Check', str(l.date), miss);
    });
    return out;
  }

  /** The mark in force for each record: {'table:id': not needed row}. A later needed row naming it (note_for_id) undoes it;
      an ended mark (to_date before today) is not in force. */
  function marks(reqs, today) {
    var nn = {}, undo = {}, out = {};
    (reqs || []).forEach(function (r) {
      var t = str(r.need_type);
      if (t === NN) nn[str(r.id)] = r;
      else if (t === UNDO && str(r.note_for_id)) { var k = str(r.note_for_id); if (!undo[k] || str(r.set_on) > str(undo[k].set_on)) undo[k] = r; }
    });
    Object.keys(nn).forEach(function (id) {
      var r = nn[id], u = undo[id];
      if (u && str(u.set_on) >= str(r.set_on)) return;
      if (str(r.to_date) && today && str(r.to_date) < today) return;
      var k = str(r.target_table) + ':' + str(r.target_id), was = out[k];
      if (!was || str(r.set_on) > str(was.set_on)) out[k] = r;
    });
    return out;
  }

  /** {open: items still missing, removed: items marked not needed, each with .mark} */
  function split(items, reqs, today) {
    var m = marks(reqs, today), open = [], removed = [];
    (items || []).forEach(function (x) {
      if (m[x.key]) removed.push(Object.assign({}, x, { mark: m[x.key] }));
      else open.push(x);
    });
    return { open: open, removed: removed };
  }

  function removeFields(item, today) {
    return { need_type: NN, target_table: item.table, target_id: item.id, from_date: today, source: 'Decide: record gap not needed' };
  }
  function undoFields(mark, today) {
    return { need_type: UNDO, target_table: str(mark.target_table), target_id: str(mark.target_id), from_date: today, note_for_id: str(mark.id), source: 'Decide: undo not needed' };
  }

  function row(x, e, removed) {
    return '<li class="gap" data-gap="' + e(x.key) + '"><b>' + e(x.register) + '</b>: ' + e(x.what)
      + (x.when ? ' <span class="mut">' + e(x.when) + '</span>' : '')
      + '<br>Missing: <b>' + e(x.missing.join(', ')) + '</b>'
      + '<div class="frow">'
      + (removed
        ? '<button type="button" class="btn quiet" style="min-height:44px" data-gap-undo="' + e(str(x.mark.id)) + '">Undo</button>'
        : '<button type="button" class="btn" data-gap-fill>Fill</button> <button type="button" class="btn quiet" data-gap-nn>Not needed</button>')
      + ' <span class="msg" role="status" data-gap-msg></span></div></li>';
  }

  /** The Decide card. e: the page's HTML escaper. */
  function html(s, e) {
    var open = s.open || [], removed = s.removed || [];
    return '<section class="mcard" id="decideGaps"><h3>Register gaps <span class="cnt' + (open.length > 99 ? ' wide' : '') + (open.length ? ' need' : '') + '">' + open.length + '</span></h3>'
      + (open.length
        ? '<p class="mut help">Select Fill to add what is missing, or Not needed when it never applied.</p><ul class="gaps">' + open.map(function (x) { return row(x, e, false); }).join('') + '</ul>'
        : '<p class="mut">No gaps in the registers.</p>')
      + (removed.length
        ? '<details class="compfold" data-gap-removed><summary>Marked not needed <span class="cnt">' + removed.length + '</span></summary><ul class="gaps">' + removed.map(function (x) { return row(x, e, true); }).join('') + '</ul></details>'
        : '')
      + '</section>';
  }

  /* ---- on the page ------------------------------------------------------------------------------------------------ */
  /** Every month the rows touch, so each register is read whole (a gap in any month is listed). */
  function monthsOf(rows, keys) {
    var m = {};
    (rows || []).forEach(function (r) { keys.forEach(function (k) {
      var v = /^(\d{4})-(\d{2})/.exec(str(r[k])); if (!v) return;
      m[v[1] + '-' + v[2]] = 1;   // and the next month: a late-evening UTC time can be the 1st in London
      var y = +v[1], n = +v[2] + 1; if (n > 12) { n = 1; y++; } m[y + '-' + (n < 10 ? '0' : '') + n] = 1;
    }); });
    return Object.keys(m).sort();
  }
  /** The page's input. v: { T, ypCtx(R), regDog, named(), ckrSubject, ckrPart, today } with the three registers loaded. */
  function inputFrom(v, Y, R, C) {
    var T = v.T, undated = [], meds = [], checks = [], d = v.today;
    try {
      var ctx = v.ypCtx(R), ids = Y.catalogue(ctx).map(function (s) { return s.id; });
      undated = Y.build({ period: 'month', year: +d.slice(0, 4), month: +d.slice(5, 7) - 1, ids: ids, today: d }, ctx).gaps || [];
    } catch (e) { undated = []; }
    var dsp = R.combine(T['BLD-dispense.csv'] || [], T['BLD-check_log.csv'] || [], T['BLD-check_type.csv'] || [], d);
    monthsOf(dsp, ['given_on', 'given_at', 'happened_at', 'taken_at']).forEach(function (ym) { meds = meds.concat(R.build(dsp, { month: ym, dog: v.regDog, named: v.named() })); });
    var logs = T['BLD-check_log.csv'] || [], dogName = function (id) { var g = v.regDog(id); return g && g.name ? g.name : 'Not on the current list'; };
    monthsOf(logs, ['happened_at', 'taken_at']).forEach(function (ym) { checks = checks.concat(C.build(logs, { month: ym, types: T['BLD-check_type.csv'] || [], subject: v.ckrSubject, dogName: dogName, partLabel: v.ckrPart })); });
    return { animal: v.animal, undated: undated, meds: meds, checks: checks, checksCols: C.COLUMNS, checksCell: C.cell, NR: C.NR, NO_TIME: C.NO_TIME };
  }
  /** Fill opens the record's own editor: a dose's Amend on its dog card; any other dog record, that dog's card (its own
      Amend there); a record with no dog, Compliance, where its register is. */
  function fill(x, v) {
    var row = (v.T['BLD-' + x.table + '.csv'] || []).filter(function (r) { return str(r.id) === x.id; })[0] || {};
    var sid = str(row.subject_id) || str(row.dam_subject_id);
    if (!sid || !v.dog(sid)) { v.go('compliance'); return; }
    v.go('dogs/' + sid);
    if (x.table !== 'dispense') return;
    var n = 0;
    (function amend() {   // the card draws in its own time: look again for up to 3 seconds
      var m = document.querySelector('#rows details.meds[data-dog="' + sid + '"]');
      var a = m && m.querySelector('.med-dose[data-id="' + x.id + '"] [data-med-act="amend"]');
      if (!a) { if (++n < 30) setTimeout(amend, 100); return; }
      for (var d = a.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;   // each fold it sits in
      a.click(); a.scrollIntoView({ block: 'center' });
    })();
  }
  /**
   * Draw the list into el and answer its buttons. v: the page (see inputFrom) plus { esc, load(src, name), sinkPost,
   * bbSaved, go(route), dog(id) }. Not needed and Undo say Saved only when the save script confirmed it.
   */
  function mount(el, v) {
    var items = null;
    function draw() {
      if (!el.isConnected) return;
      el.innerHTML = html(split(items, v.T['BLD-requirement.csv'] || [], v.today), v.esc);
    }
    Promise.all([v.load('yearly-print.js', 'BLDYearlyPrint'), v.load('meds-register.js', 'BLDMedsRegister'), v.load('checks-register.js', 'BLDChecksRegister')]).then(function (L) {
      if (!L[0] || !L[1] || !L[2]) { el.innerHTML = '<section class="mcard" id="decideGaps"><h3>Register gaps</h3><p class="mut">The registers could not be read. <button type="button" class="btn" data-gap-retry>Try again</button></p></section>'; return; }
      items = collect(inputFrom(v, L[0], L[1], L[2]));
      draw();
    });
    if (el.__gapsOn) return; el.__gapsOn = 1;
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-gap-fill],[data-gap-nn],[data-gap-undo],[data-gap-retry]');
      if (!b) return;
      if (b.hasAttribute('data-gap-retry')) { el.innerHTML = '<p class="mut">Register gaps: loading\u2026</p>'; mount(el, v); return; }
      var li = b.closest('[data-gap]'), key = li && li.getAttribute('data-gap'), msg = li && li.querySelector('[data-gap-msg]');
      var x = (items || []).filter(function (y) { return y.key === key; })[0]; if (!x) return;
      var say = function (t) { if (msg) msg.textContent = t; };
      if (b.hasAttribute('data-gap-fill')) { fill(x, v); return; }
      var mark = b.getAttribute('data-gap-undo'), req = v.T['BLD-requirement.csv'] || [];
      var fields = mark ? undoFields(req.filter(function (r) { return str(r.id) === mark; })[0] || {}, v.today) : removeFields(x, v.today);
      li.querySelectorAll('button').forEach(function (y) { y.disabled = true; });
      say('Saving\u2026');
      v.sinkPost('requirement', fields).then(function (j) {
        var res = v.bbSaved(j);
        (v.T['BLD-requirement.csv'] = req).push(Object.assign({ id: res.id || '', set_on: new Date().toISOString() }, fields));
        draw();
        var at = el.querySelector('[data-gap="' + key.replace(/"/g, '') + '"] [data-gap-msg]');
        if (at && !at.closest('details:not([open])')) at.textContent = 'Saved.'; else { var h = el.querySelector('h3'); if (h) h.insertAdjacentHTML('afterend', '<p role="status" class="mut" data-gap-said>Saved: ' + v.esc(x.what) + (mark ? ' is back on the list.' : ' marked not needed.') + '</p>'); }
      }).catch(function (err) {
        li.querySelectorAll('button').forEach(function (y) { y.disabled = false; });
        say('Not saved: ' + String(err && err.message || err).replace(/^Not saved:\s*/, '').replace(/[.\s]*$/, '') + '. Nothing changed; try again.');
      });
    });
  }

  /* The CD Hub's own names (all page globals), so the page needs only a stub: a slot on Decide and ypOpen. */
  function hubV() {
    var w = self;
    return { T: w.T, animal: w.spW('common_name', 'animal'), today: w.todayLondon(), esc: w.esc, ypCtx: w.ypCtx, regDog: w.regDog, named: w.medsNamed,
      ckrSubject: w.ckrSubject, ckrPart: w.ckrPart, load: w.gapsLoad, sinkPost: w.sinkPost, bbSaved: w.bbSaved, go: w.go, dog: function (id) { return (w.CD._byId || {})[id]; } };
  }
  /** On the CD Hub: with g (the yearly print's undated list) -> g without the records marked not needed. Always: draws
      Decide's list into its slot if it is on screen, and redraws a yearly list already shown. */
  function hub(g) {
    var w = self, m = marks((w.T || {})['BLD-requirement.csv'] || [], w.todayLondon());
    var open = function (x) { return (x || []).filter(function (y) { return !m[y.table + ':' + y.id]; }); };
    setTimeout(function () {   // after the page has drawn (Decide calls this while it builds)
      var s = document.querySelector('[data-gaps-slot]');
      if (s && !s.__gapsOn) mount(s, hubV());
    }, 0);
    if (!g && w.YP && w.YP.gaps && w.BLDYearlyPrint) document.querySelectorAll('[data-yp-gaps]').forEach(function (el) { el.outerHTML = w.BLDYearlyPrint.gapsHtml(open(w.YP.gaps)); });
    return open(g);
  }

  return { hub: hub, NN: NN, UNDO: UNDO, collect: collect, marks: marks, split: split, removeFields: removeFields, undoFields: undoFields, html: html, mount: mount, fill: fill, _inputFrom: inputFrom };
}));
