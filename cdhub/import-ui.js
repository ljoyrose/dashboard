/*!
 * CDImports - More > Import and export (owner only). Loads the first time the page opens (LAZY.imp in index.html), with
 * import-engine.js; the rules (import-specs.json) are fetched only when a template is asked for. Nothing here is on the
 * page's first load.
 *   page(v)        Import (open) and Export (closed). Choose CSV files (one or more): each file is one record type, named by its heading row; several are checked one at a time.
 *                  Templates sit in a closed fold. Export gives records on file in their template's layout, and the
 *                  items' test history (CDItems.history)
 *   bind(root, v)  the download buttons, and Import: choose, detect, every row checked and shown, one press saves the
 *                  ready rows through the save script's normal add (rows that wait for approval are sent as requests)
 * v: {T, esc, today, saveBlob, compFold, gapsPreview, GAPS, status, sink: {send, rid, bulk, fail, many}}
 * Templates: one per record type the engine imports (BLDImportEngine.kinds), and one per job type, built from the
 * owner's own job rows (BLD-check_type), so a job's template asks only for what that job records.
 */
(function (root) {
  'use strict';
  /* Plain names for the record types. A type the engine adds before it is named here shows its key. */
  var LABELS = {
    check_log: 'Job records', items: 'Items', item_kinds: 'Item kinds', breeding_rule: 'Settings',
    diet: 'Diets', dispense: 'Medicines given', med_batch: 'Medicine batches', med_course: 'Medicine courses', prescription: 'Prescriptions',
    feed_products: 'Feed products', feeding_plans: 'Feeding plans', feeding_plan_lines: 'Feeding plan lines',
    area_reading: 'Room temperatures', readings: 'Readings', sensor_reading: 'Sensor readings', area_access: 'Room access',
    occupancy: 'Who is where', occupancy_check: 'Headcounts', fit_to_breed: 'Fit to breed', inspection: 'Inspections', finding: 'Inspection findings',
    person: 'People (wait for your approval)', household: 'Households (wait for your approval)',
    household_member: 'Household members (wait for your approval)', subject_owner: 'Owners (wait for your approval)',
    sale: 'Sales (wait for your approval)', occupancy_out: 'Moves off site (wait for your approval)'
  };
  /* Two record types share one file: a room move has a room, a move off site has its kind (and no room). */
  var ROWS_OF = {
    occupancy: function (r) { return !String(r.off_site_kind || '').trim(); },
    occupancy_out: function (r) { return !!String(r.off_site_kind || '').trim(); }
  };
  function onFile(T, t, key) { var all = T[t.file]; return all && ROWS_OF[key] ? all.filter(ROWS_OF[key]) : all; }
  /* The save script version a type needs: before it, a move off site was dated today whatever the file said. */
  var NEEDS = { occupancy_out: '1.5.41' };
  function older(v, need) {
    var a = String(v || '').split('.').map(Number), b = need.split('.').map(Number);
    for (var i = 0; i < b.length; i++) { if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i]; }
    return false;
  }
  /* Which record a job is about (check_type.target), so its template asks for that and nothing else. */
  var TARGET = { area: ['area_id'], dog: ['subject_id'], either: ['area_id', 'subject_id'], optional: ['area_id', 'subject_id'], litter: ['litter_id'], item: ['item_id'], none: [] };
  var REFS = ['area_id', 'subject_id', 'litter_id', 'item_id'];
  var NOT_ASKED = ['covered_ids', 'exceptions', 'time_given', 'note_for_id', 'photo'];   // set by the daily round and the app, not by a file
  var SPEC = null;
  var RUN = { plan: null, busy: false, stop: false, msg: '', seq: 0 };   // the checked file: kept while the page is open, never stored. seq drops a late check
  var NAME_COLS = ['name', 'label', 'code', 'item_no', 'full_name', 'known_as', 'type_key', 'kind_key', 'title', 'tag'];

  function yes(x) { return /^(true|yes|1)$/i.test(String(x == null ? '' : x).trim()); }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'job'; }

  /** The owner's job types in force today: the latest row of each type_key from on or before today, not switched off. */
  function jobs(T, today) {
    var by = {};
    (T['BLD-check_type.csv'] || []).forEach(function (r) {
      if (!r || !r.id || !r.type_key || (r.effective_from && r.effective_from > today)) return;
      var p = by[r.type_key];
      if (!p || String(r.effective_from || '') >= String(p.effective_from || '')) by[r.type_key] = r;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (r) { return !/^(false|no|0)$/i.test(String(r.active || '').trim()); })
      .sort(function (a, b) { return String(a.label || a.type_key).localeCompare(String(b.label || b.type_key)); });
  }
  /** Template options for one job: its id fixed, only its own record column, item and amount only when it asks for them. */
  function jobOpts(r) {
    var keep = TARGET[r.target] || REFS;
    var drop = REFS.filter(function (c) { return keep.indexOf(c) < 0; }).concat(NOT_ASKED);
    if (!yes(r.asks_item)) drop.push('item');
    if (!yes(r.asks_amount)) drop.push('amount');
    var name = r.label || r.type_key;
    return { title: 'Job: ' + name, fixed: { check_type_id: r.id }, drop: drop, file: 'import-job-' + slug(name) + '.csv' };
  }
  function label(k) { return LABELS[k] || k; }

  function fold(id, key, title, body, open) {
    return '<section class="card" id="' + id + '"><details class="compfold" data-fold="' + key + '"' + (open ? ' open' : '') + '><summary><h3>' + title + '</h3></summary>' + body + '</details></section>';
  }
  var GAPS_LABEL = { daily: 'Daily jobs', nondaily: 'Non-daily jobs', itemjobs: 'Item jobs', presence: 'Presence', temps: 'Temperatures', location: 'Location' };
  function expectText() {
    return 'A Temperatures file starts with date, room, thermometer, slot, min, max. Daily jobs start with date and job. Non-daily jobs start with done_on and job. Presence and Location use the heading row from their templates. Location may use last_known_room in place of room. Other record types use the heading row from their template.';
  }

  function page(v) {
    var E = root.BLDImportEngine, esc = v.esc;
    var kinds = E ? E.kinds({ tables: (SPEC || {}).tables || fallbackTables(E) }) : [];
    var js = jobs(v.T, v.today);
    var pick = Object.keys(GAPS_LABEL).map(function (k) { return '<option value="gaps:' + k + '">' + esc(GAPS_LABEL[k]) + '</option>'; }).join('')
      + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k)) + '</option>'; }).join('');
    return '<h2>Import &amp; export</h2><p class="sub help">Choose one or more CSV files. The heading row of each file names its record type: one record type per file. Nothing is saved until you press Import.</p>'
      + fold('impImport', 'impImport', 'Import',
        '<p><label class="btn">Choose CSV files<input type="file" accept=".csv,text/csv" multiple data-imp-file hidden></label></p>'
        + '<div data-imp-queue>' + queueHtml(v) + '</div>'
        + '<div data-gaps-preview>' + v.gapsPreview() + '</div>'
        + '<div data-imp-preview>' + previewHtml(v) + '</div>'
        + '<div data-imp-unknown' + (RUN.unknown ? '' : ' hidden') + '>' + unknownHtml(v, pick) + '</div>'
        + '<p class="msg" data-gaps-msg role="status">' + v.GAPS.msg + '</p>'
        + '<p class="msg" data-imp-run-msg role="status">' + RUN.msg + '</p>'
        + fold('impTpl', 'impTpl', 'Templates (optional)',
          '<p class="mut help">A template is optional. Line 1 says what is needed. Fill in one row per record and save it as CSV.</p>'
          + '<p class="gaps-go">Missing records:' + 'Daily jobs,Non-daily jobs,Item jobs,Presence,Temperatures,Location'.replace(/([^,]+),?/g, '<button class="btn" data-gaps-tpl>$1</button>') + '</p>'
          + '<p><label for="impKind">Record type</label> <select id="impKind" data-imp-kind>'
          + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k)) + '</option>'; }).join('')
          + '</select> <button type="button" class="btn" data-imp-dl>Download</button></p>'
          + (js.length ? '<p><label for="impJob">One job</label> <select id="impJob" data-imp-job>'
            + js.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label || r.type_key) + '</option>'; }).join('')
            + '</select> <button type="button" class="btn" data-imp-job-dl>Download</button></p>' : '')
          + '<p class="msg" data-imp-msg role="status"></p>', false),
        true)
      + fold('impExp', 'impExp', 'Export',
        '<p class="mut help">Records on file, in the same layout as their template. The file goes to your downloads only.</p>'
        + '<p><label for="expKind">Record type</label> <select id="expKind" data-exp-kind>'
        + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k).replace(/ \(.*\)$/, '')) + '</option>'; }).join('')
        + '</select> <button type="button" class="btn" data-exp-dl>Export</button></p>'
        + '<p><button type="button" class="btn" data-exp-items>Items: test history</button></p>'
        + '<p class="msg" data-exp-msg role="status"></p>', false);
  }
  function unknownHtml(v, pick) {
    var u = RUN.unknown; if (!u) return '';
    var found = (u.heads || []).length ? ' The heading row found was: ' + u.heads.join(', ') + '.' : '';
    return '<p class="pill w" data-imp-unknown-msg>' + v.esc(expectText() + found) + '</p>'
      + '<p><label for="impPick">Record type</label> <select id="impPick" data-imp-pick>' + (pick || '') + '</select> '
      + '<button type="button" class="btn" data-imp-pick-go>Check this type</button> '
      + '<button type="button" class="btn quiet" data-imp-cancel>Cancel</button></p>';
  }
  /** The name shown beside a ref id in an export: the looked-up row's first name-like column. */
  function namer(t, T) {
    return function (lookup, id) {
      var L = (t.lookups || {})[lookup]; if (!L) return '';
      var r = (T[L.file] || []).filter(function (x) { return String(x[L.idCol || 'id']) === id; })[0]; if (!r) return '';
      for (var i = 0; i < NAME_COLS.length; i++) if (r[NAME_COLS[i]] != null && String(r[NAME_COLS[i]]).trim()) return String(r[NAME_COLS[i]]).trim();
      return '';
    };
  }
  function exportKind(main, v, say) {
    var E = root.BLDImportEngine, k = (main.querySelector('[data-exp-kind]') || {}).value;
    say('Getting the records…');
    specs().then(function (S) {
      var t = S.tables[k]; if (!t) return say('No export for that.');
      if (!v.T[t.file]) return say('Those records have not loaded yet. Try again in a moment.');
      var x = E.exportCsv(S, k, onFile(v.T, t, k), namer(t, v.T), { title: label(k).replace(/ \(.*\)$/, '') });
      if (!x) return say('No export for that.');
      var file = x.file.replace(/\.csv$/, '-' + v.today + '.csv');
      v.saveBlob(new Blob([demo() + x.text], { type: 'text/csv' }), file);
      say('Downloaded ' + file + ': ' + x.count + ' record' + (x.count === 1 ? '' : 's') + '.');
    }).catch(function () { say('The export could not load. Check the connection and try again.'); });
  }
  /* The Items code (items-view.js) loads only when this is pressed, as Items and Compliance load it. */
  function exportItems(v, say) {
    say('Getting the items…');
    (root.CDItems ? Promise.resolve() : root.BLDLazy.load(['items-view.js'])).then(function () {
      if (!v.T['BLD-items.csv']) return say('Items have not loaded yet. Try again in a moment.');
      var file = 'items-test-history-' + v.today + '.csv';
      v.saveBlob(new Blob([demo() + root.CDItems.history(v.T, v.today)], { type: 'text/csv' }), file);
      say('Downloaded ' + file + '.');
    }).catch(function () { say('The items report could not load. Check the connection and try again.'); });
  }
  function demo() { return root.CD_DEMO ? 'DEMO: pretend data, not real records\r\n' : ''; }
  /* Before the rules arrive, the list is the engine's own: kinds() only needs the table names to exist. */
  function fallbackTables(E) {
    var t = {}; E.CLASS.IMPORT.concat(E.CLASS.IMPORT_PENDING || []).forEach(function (k) { t[k] = 1; }); return t;
  }

  function specs() {
    if (SPEC) return Promise.resolve(SPEC);
    return fetch((typeof BLDVer === 'object' && BLDVer ? BLDVer.src('import-specs.json') : 'import-specs.json'), { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { SPEC = j; return j; });
  }

  function bind(main, v) {
    if (main.dataset.impBound) return;
    main.dataset.impBound = '1';
    main.addEventListener('change', function (ev) {
      var inp = ev.target.closest && ev.target.closest('[data-imp-file]');
      if (!inp || !inp.files || !inp.files[0] || RUN.busy || (v.GAPS && v.GAPS.busy)) return;
      var files = [].slice.call(inp.files);
      RUN.queue = files.length > 1 ? { files: files, i: 0, log: [] } : null;   // several files: checked one at a time, each with its own Import
      choose(main, v, files[0]);
    });
    main.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('[data-gaps-cancel]')) RUN.seq = (RUN.seq || 0) + 1;
      var g = ev.target.closest && ev.target.closest('[data-imp-go]'), c = ev.target.closest && ev.target.closest('[data-imp-cancel]');
      var nx = ev.target.closest && ev.target.closest('[data-imp-next]');
      if (nx) { if (!RUN.busy && !(v.GAPS && v.GAPS.busy)) next(main, v); return; }
      var pickGo = ev.target.closest && ev.target.closest('[data-imp-pick-go]');
      if (pickGo && RUN.unknown && RUN.unknown.text) { checkChosen(main, v, (main.querySelector('[data-imp-pick]') || {}).value); return; }
      if (g && !g.disabled) { g.disabled = true; return save(main, v); }
      if (c) {
        if (RUN.busy) { RUN.stop = true; c.disabled = true; c.textContent = 'Stopping…'; return; }
        RUN.seq = (RUN.seq || 0) + 1;
        // Cancel after an import keeps what the import said, so the file log never reads "nothing saved"
        var rd = main.querySelector('[data-imp-run-msg][data-imp-done]'), gd = main.querySelector('[data-gaps-msg][data-gaps-done]');
        if (rd || gd) { RUN.plan = null; RUN.unknown = null; if (v.GAPS) v.GAPS.plan = null; draw(main, v); if (v.gapsDraw) v.gapsDraw(); return; }
        RUN.plan = null; RUN.unknown = null; RUN.msg = 'Cancelled. Nothing was saved' + (moreFiles() ? ' from this file.' : '. Choose another file.');
        if (v.GAPS) { v.GAPS.plan = null; v.GAPS.msg = ''; }
        draw(main, v); if (v.gapsDraw) v.gapsDraw();
        var mm = main.querySelector('[data-imp-run-msg]'); if (mm) mm.textContent = RUN.msg;
        var gm = main.querySelector('[data-gaps-msg]'); if (gm) gm.textContent = '';
        var f = main.querySelector('[data-imp-file]'); if (f) f.value = '';
        return;
      }
      var xb = ev.target.closest && ev.target.closest('[data-exp-dl],[data-exp-items]');
      if (xb) {
        var xm = main.querySelector('[data-exp-msg]'), xs = function (t) { if (xm) xm.textContent = t; };
        if (!root.BLDImportEngine) return xs('Not loaded. Try again.');
        return xb.hasAttribute('data-exp-items') ? exportItems(v, xs) : exportKind(main, v, xs);
      }
      var kb = ev.target.closest && ev.target.closest('[data-imp-dl]'), jb = ev.target.closest && ev.target.closest('[data-imp-job-dl]');
      if (!kb && !jb) return;
      var m = main.querySelector('[data-imp-msg]'), E = root.BLDImportEngine;
      var say = function (t) { if (m) m.textContent = t; };
      if (!E) return say('Not loaded. Try again.');
      say('Getting the template…');
      specs().then(function (S) {
        var t;
        if (kb) { var k = (main.querySelector('[data-imp-kind]') || {}).value; t = E.template(S, k, { title: label(k).replace(/ \(.*\)$/, '') }); }
        else {
          var id = (main.querySelector('[data-imp-job]') || {}).value, r = jobs(v.T, v.today).filter(function (x) { return x.id === id; })[0];
          t = r && E.template(S, 'check_log', jobOpts(r));
        }
        if (!t) return say('No template for that.');
        v.saveBlob(new Blob([t.text], { type: 'text/csv' }), t.file);
        say('Downloaded ' + t.file + '.');
      }).catch(function () { say('The template could not load. Check the connection and try again.'); });
    });
  }


  /* ---- Import a file ---- */
  function low(x) { return String(x == null ? '' : x).trim().toLowerCase(); }
  /** One finder per lookup the table names: the id wins; a name must match one record only. Rows on file are approved rows. */
  function finders(t, T) {
    var f = {};
    Object.keys(t.lookups || {}).forEach(function (name) {
      var L = t.lookups[name], rows = T[L.file] || [];
      f[name] = function (id, nm) {
        if (id) { var hit = rows.filter(function (r) { return String(r[L.idCol || 'id']) === id; })[0]; return hit ? { hit: { id: id } } : {}; }
        var want = low(nm), ids = {};
        rows.forEach(function (r) { if (NAME_COLS.concat(L.valCol ? [L.valCol] : []).some(function (c) { return r[c] != null && low(r[c]) === want; })) ids[r[L.idCol || 'id']] = 1; });
        var k = Object.keys(ids);
        return k.length === 1 ? { hit: { id: k[0] } } : k.length > 1 ? { why: nm + ' matches ' + k.length + ' records: give its id' } : {};
      };
    });
    return f;
  }
  function previewHtml(v) {
    var p = RUN.plan, esc = v.esc; if (!p) return '';
    var E = root.BLDImportEngine, n = E.counts(p), bad = p.rows.filter(function (x) { return x.state === 'bad' || x.state === 'blank'; });
    var stop = p.error || p.off, go = !stop && n.ready && !p.done;
    var old = p.rows.filter(function (x) { return x.state === 'ready' && x.fields && x.fields.confirm_unusual === 'yes'; }).length;
    return '<p data-imp-counts><b>' + esc(label(p.key).replace(/ \(.*\)$/, '')) + '</b>: <span data-n="ready"><b>' + n.ready + '</b> ready</span> · <span data-n="have"><b>' + n.have + '</b> already on file</span> · <span data-n="bad"><b>' + (n.bad + n.blank) + '</b> with a problem</span>'
      + (n.held ? ' · <span data-n="held"><b>' + n.held + '</b> held</span>' : '') + '</p>'
      + (stop ? '<p class="pill w" data-imp-stop>' + esc(stop) + '</p>' : '')
      + (p.examples && p.examples.length ? '<p class="mut" data-imp-example>' + esc((p.examples.length === 1 ? 'Row ' + p.examples[0] + ' is' : 'Rows ' + p.examples.join(', ') + ' are') + " the template's example: not imported.") + '</p>' : '')
      + (p.note && !stop ? '<p data-imp-note>' + esc(p.note) + '</p>' : '')
      + (p.unmatched ? '<p class="pill w" data-imp-unmatched>Not imported: ' + (p.unmatched.length === 1 ? 'column ' : p.unmatched.length + ' columns ') + p.unmatched.slice(0, 12).map(esc).join(', ') + (p.unmatched.length > 12 ? ' and ' + (p.unmatched.length - 12) + ' more' : '') + '. The template does not have ' + (p.unmatched.length === 1 ? 'it' : 'them') + '; what is in ' + (p.unmatched.length === 1 ? 'it' : 'them') + ' is not saved.</p>' : '')
      + (p.same && !stop ? '<p class="pill w" data-imp-same>' + p.same + (p.same === 1 ? ' row is' : ' rows are') + ' the same as an earlier row in this file (' + p.rows.filter(function (x) { return x.same; }).slice(0, 10).map(function (x) { return 'row ' + x.line + ' = row ' + x.same; }).join(', ') + '). Each is saved as its own record: remove a copy before importing.</p>' : '')
      + (old && !stop ? '<p data-imp-old>' + (old === 1 ? '1 row is' : old + ' rows are') + ' dated more than 7 days ago; saving confirms ' + (old === 1 ? 'it' : 'them') + '</p>' : '')
      + (bad.length ? '<ul data-imp-bad>' + bad.slice(0, 50).map(function (x) { return '<li>Row ' + x.line + (/^needed: /.test(x.why) ? ' has no ' + esc(x.why.slice(8).toLowerCase().replace(/, ([^,]*)$/, ' or $1')) + '. Add ' + (/,/.test(x.why) ? 'them' : 'one') + ' to import it.' : ': ' + esc(x.why)) + '</li>'; }).join('') + (bad.length > 50 ? '<li>and ' + (bad.length - 50) + ' more</li>' : '') + '</ul>' : '')
      + '<p>' + (go ? '<button type="button" class="btn primary" data-imp-go>Import ' + n.ready + ' row' + (n.ready === 1 ? '' : 's') + '</button> ' : '')
      + '<button type="button" class="btn" data-imp-cancel>' + (RUN.busy ? 'Stop' : p.done ? 'Close' : 'Cancel') + '</button></p>';
  }
  function draw(main, v) {
    var o = main.querySelector('[data-imp-preview]'); if (o) o.innerHTML = previewHtml(v);
    var qd = main.querySelector('[data-imp-queue]'); if (qd) qd.innerHTML = queueHtml(v);
    var u = main.querySelector('[data-imp-unknown]');
    if (u) { u.hidden = !RUN.unknown; u.innerHTML = unknownHtml(v, pickOptions(v)); }
  }
  function pickOptions(v) {
    var E = root.BLDImportEngine, esc = v.esc;
    var kinds = E ? E.kinds({ tables: (SPEC || {}).tables || fallbackTables(E) }) : [];
    return Object.keys(GAPS_LABEL).map(function (k) { return '<option value="gaps:' + k + '">' + esc(GAPS_LABEL[k]) + '</option>'; }).join('')
      + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k)) + '</option>'; }).join('');
  }
  function headsOf(text) {
    var E = root.BLDImportEngine, rows = E ? E.csvRows(text) : [];
    for (var i = 0; i < Math.min(rows.length, 5); i++) {
      var names = rows[i].map(function (c) { return String(c || '').trim(); }).filter(Boolean);
      if (names.length >= 2) return names;
    }
    return [];
  }
  function clearPlans(v) {
    RUN.plan = null; RUN.unknown = null;
    if (v.GAPS) { v.GAPS.plan = null; v.GAPS.msg = ''; }
    if (v.gapsDraw) v.gapsDraw();
  }

  /* ---- Several files: one file is checked at a time, with its own preview and Import; Next file moves on.
     What happened to each earlier file stays listed, so a file passed over unimported reads as nothing saved, never as saved. */
  function moreFiles() { var q = RUN.queue; return !!(q && q.i < q.files.length - 1); }
  function queueHtml(v) {
    var q = RUN.queue, esc = v.esc; if (!q) return '';
    var f = q.files[q.i];
    return (q.log.length ? '<ul data-imp-files>' + q.log.map(function (x) { return '<li><b>' + esc(x.name) + '</b>: ' + esc(x.text) + '</li>'; }).join('') + '</ul>' : '')
      + '<p data-imp-file-n>File ' + (q.i + 1) + ' of ' + q.files.length + ': <b>' + esc(f.name) + '</b></p>'
      + (moreFiles() ? '<p><button type="button" class="btn" data-imp-next>Next file (' + (q.i + 2) + ' of ' + q.files.length + ')</button></p>' : '');
  }
  function fileOutcome(main) {
    var g = main.querySelector('[data-gaps-msg]'), r = main.querySelector('[data-imp-run-msg]');
    if (g && g.hasAttribute('data-gaps-done')) return g.textContent;
    if (r && r.hasAttribute('data-imp-done')) return r.textContent;
    return 'not imported, nothing saved';
  }
  function next(main, v) {
    var q = RUN.queue; if (!moreFiles()) return;
    q.log.push({ name: q.files[q.i].name, text: fileOutcome(main) });
    q.i++;
    choose(main, v, q.files[q.i]);
  }
  /** Heading rows in the file, each {line, kind}: more than one means the file mixes sections (or repeats a heading). */
  function headRows(text, G, S) {
    var E = root.BLDImportEngine, rows = E ? E.csvRows(text) : [], out = [];
    rows.forEach(function (r, i) {
      if (r.filter(function (c) { return String(c == null ? '' : c).trim(); }).length < 2) return;
      var line = r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
      var k = (G && G.detect(line).kind) || (S && E.detect(S, line).key) || '';
      if (k) out.push({ line: i + 1, kind: k });
    });
    return out;
  }
  function mixedText(h) {
    return 'This file has ' + h.length + ' heading rows (rows ' + h.map(function (x) { return x.line; }).join(', ') + '), so it holds more than one section. Nothing was checked or saved. Put each section in its own file, then choose the files together.';
  }

  function choose(main, v, file) {
    var E = root.BLDImportEngine, m = main.querySelector('[data-imp-run-msg]');
    var say = function (t) { RUN.msg = t; if (m) m.textContent = t; };
    var seq = RUN.seq = (RUN.seq || 0) + 1;   // a refused file still drops a check already running
    clearPlans(v); draw(main, v);
    var gm = main.querySelector('[data-gaps-msg]'); if (gm) { gm.textContent = ''; gm.removeAttribute('data-gaps-done'); }
    var rm0 = main.querySelector('[data-imp-run-msg]'); if (rm0) rm0.removeAttribute('data-imp-done');
    if (!E) return say('Not loaded. Try again.');
    if (file.size > 5 * 1024 * 1024) return say('That file is too big (5 MB at most).');
    say('Reading the file…');
    var loadGaps = v.gapsLoad || function () { return Promise.resolve(null); };
    Promise.all([file.text(), loadGaps('gaps-import.js', 'BLDGapsImport'), loadGaps('staff/modules/temperature/readings-import.js', 'BLDTempImport')]).then(function (a) {
      if (seq !== RUN.seq) return;
      var text = a[0], G = a[1] || root.BLDGapsImport;
      var gaps = G && G.detect(text);
      if (gaps && gaps.kind) {
        var h0 = headRows(text, G, SPEC);   // the record-type rules when already here: a missing-record file never waits on them
        if (h0.length > 1) return say(mixedText(h0));   // never a part of the file imported as if it were all of it
        return runGaps(main, v, text, gaps.kind, G, seq);
      }
      return specs().then(function (S) {
        if (seq !== RUN.seq) return;
        var h = headRows(text, G, S);
        if (h.length > 1) return say(mixedText(h));
        var found = E.detect(S, text);
        if (found.key) return runEngine(main, v, text, found.key, S, seq);
        RUN.unknown = { text: text, heads: (gaps && gaps.heads && gaps.heads.length) ? gaps.heads : headsOf(text) };
        clearMsgs(main, v); draw(main, v);
      }).catch(function () {
        if (seq !== RUN.seq) return;
        RUN.unknown = { text: text, heads: (gaps && gaps.heads && gaps.heads.length) ? gaps.heads : headsOf(text) };
        say('The other record types could not load. Choose a missing-record type, or try again.');
        draw(main, v);
      });
    }).catch(function () { if (seq === RUN.seq) say('The file could not be checked. Check the connection and try again.'); });
  }
  function checkChosen(main, v, value) {
    if (!RUN.unknown || !value) return;
    var text = RUN.unknown.text, seq = RUN.seq = (RUN.seq || 0) + 1, m = main.querySelector('[data-imp-run-msg]'), say = function (t) { RUN.msg = t; if (m) m.textContent = t; };
    say('Checking the file…');
    if (String(value).indexOf('gaps:') === 0) {
      var kind = String(value).slice(5);
      var loadGaps = v.gapsLoad || function () { return Promise.resolve(null); };
      return Promise.all([loadGaps('gaps-import.js', 'BLDGapsImport'), loadGaps('staff/modules/temperature/readings-import.js', 'BLDTempImport')]).then(function (a) {
        if (seq !== RUN.seq) return;
        return runGaps(main, v, text, kind, a[0] || root.BLDGapsImport, seq);
      }).catch(function () { if (seq === RUN.seq) say('The file could not be checked. Check the connection and try again.'); });
    }
    return specs().then(function (S) { if (seq !== RUN.seq) return; return runEngine(main, v, text, value, S, seq); }).catch(function () { if (seq === RUN.seq) say('The file could not be checked. Check the connection and try again.'); });
  }
  function clearMsgs(main, v) {
    RUN.msg = '';
    if (v.GAPS) v.GAPS.msg = '';
    var gm = main.querySelector('[data-gaps-msg]'), rm = main.querySelector('[data-imp-run-msg]');
    if (gm) gm.textContent = '';
    if (rm) rm.textContent = '';
  }
  function runGaps(main, v, text, kind, G, seq) {
    var m = main.querySelector('[data-gaps-msg]'), rm = main.querySelector('[data-imp-run-msg]');
    var say = function (t) { if (v.GAPS) v.GAPS.msg = t; if (m) m.textContent = t; RUN.msg = t; if (rm) rm.textContent = t; };
    if (!G) return say('The import could not load. Check the connection and try again.');
    var held = RUN.unknown;
    var ready = kind === 'location' && v.status ? v.status().then(function (j) { if (v.GAPS) v.GAPS.version = String((j || {}).version || ''); }) : Promise.resolve();
    return ready.then(function () {
      if (seq != null && seq !== RUN.seq) return;
      var p = G.plan(v.gapsV ? v.gapsV() : {}, text, kind);
      if (p.error && held) {
        RUN.unknown = held; RUN.plan = null;
        if (v.GAPS) v.GAPS.plan = null;
        say(p.error); draw(main, v); if (v.gapsDraw) v.gapsDraw();
        return;
      }
      RUN.unknown = null; RUN.plan = null; draw(main, v);
      if (v.GAPS) v.GAPS.plan = p;
      clearMsgs(main, v); if (v.gapsDraw) v.gapsDraw();
    });
  }
  function runEngine(main, v, text, key, S, seq) {
    var E = root.BLDImportEngine, m = main.querySelector('[data-imp-run-msg]'), say = function (t) { RUN.msg = t; if (m) m.textContent = t; };
    var t0 = S.tables[key], L = t0 && t0.lookups || {};
    var need = t0 ? [t0.file].concat(Object.keys(L).map(function (n) { return L[n].file; })).filter(function (f, i, all) { return f && !v.T[f] && all.indexOf(f) === i; }) : [];
    var load = !need.length ? Promise.resolve({}) : (!v.read || !(root._driveFiles || []).length) ? Promise.resolve({ unread: 1 }) : Promise.all(need.map(function (f) { return v.read(f); })).then(function (got) { need.forEach(function (f, i) { v.T[f] = got[i] || []; }); return {}; }, function () { return { unread: 1 }; });
    return Promise.all([load, v.status()]).then(function (a) {
      if (seq != null && seq !== RUN.seq) return;
      var st = a[1] || {}, t = S.tables[key];
      var on = {}; (st.tables || []).forEach(function (x) { on[x.key] = !!x.on; });
      var ctx = { today: v.today, find: t ? finders(t, v.T) : {}, existing: t ? onFile(v.T, t, key) || [] : [],
        isOn: function (k) { return st.tables ? !!on[k] : false; } };   // no answer from the save script: nothing is saved
      RUN.unknown = null; RUN.plan = E.check(S, key, text, ctx);
      if (v.GAPS) { v.GAPS.plan = null; if (v.gapsDraw) v.gapsDraw(); }
      if ((a[0].unread || t && !v.T[t.file]) && !RUN.plan.error) RUN.plan.off = 'The records on file for these could not be read, so the file cannot be checked against them: nothing will be saved. Check the connection and try again.';   // H1: never save unchecked
      else if (!st.tables && !RUN.plan.error) RUN.plan.off = 'The save script did not answer: nothing will be saved. Check the connection and try again.';
      else if (NEEDS[key] && !RUN.plan.error && !RUN.plan.off && older(st.version, NEEDS[key])) RUN.plan.off = 'The save script needs updating (to ' + NEEDS[key] + ') before these can be saved with their own dates: nothing will be saved.';
      clearMsgs(main, v); draw(main, v);
    });
  }

  /** What the save script said about one row (17 Dec 2026, owner rule: "Saved" only when the script confirmed it).
   *  saved: status saved; waits: queued for approval ('pending' kept for older scripts); dup: the script found it already
   *  on file (DUPLICATE); kept: not sent yet, waiting on this device; bad: refused, or an answer that says neither. */
  function outcome(r) {
    if (r && r.kept) return 'kept';
    if (r && r.code === 'DUPLICATE') return 'dup';
    var st = r && r.ok && r.result && r.result.status;
    if (st === 'saved') return 'saved';
    if (st === 'queued' || st === 'pending') return 'waits';
    return 'bad';
  }
  /** One line, every count named, refused rows listed by row. */
  function summary(n, bad, total) {
    var left = total - n.saved - n.waits - n.dup - n.kept - bad.length;
    return 'Saved ' + n.saved + (n.waits ? ', waiting for your approval ' + n.waits : '') + (n.dup ? ', already on file ' + n.dup : '')
      + ', not saved ' + bad.length + (n.kept ? ', not sent yet ' + n.kept + ' (kept on this device, sent by itself)' : '')
      + (left > 0 ? '. Stopped: ' + left + ' not sent' : '') + '.'
      + (bad.length ? ' ' + bad.slice(0, 20).join('; ') + (bad.length > 20 ? '; and ' + (bad.length - 20) + ' more' : '') + '.' : '');
  }

  async function save(main, v) {
    var p = RUN.plan, m = main.querySelector('[data-imp-run-msg]'); if (!p || RUN.busy || p.error || p.off) return;
    var ready = p.rows.filter(function (x) { return x.state === 'ready'; }), n = { saved: 0, waits: 0, dup: 0, kept: 0 }, bad = [], file = (SPEC.tables[p.key] || {}).file, have = v.T[file] || (v.T[file] = []);
    RUN.busy = true; RUN.stop = false; draw(main, v);
    for (var i = 0; i < ready.length && !RUN.stop; i += v.sink.many) {
      var part = ready.slice(i, i + v.sink.many);
      if (m) m.textContent = 'Saving ' + (i + 1) + (part.length > 1 ? '–' + (i + part.length) : '') + ' of ' + ready.length + '…';
      await Promise.all(part.map(function (x) {
        var rid = v.sink.rid(); v.sink.bulk[rid] = 1;
        return v.sink.send({ request_id: rid, table: p.key, action: 'add', fields: Object.assign({}, x.fields) }).then(function (r) {
          delete v.sink.bulk[rid];
          var k = outcome(r);
          if (k === 'bad') { var why = v.sink.fail(r || {}); bad.push('row ' + x.line + ' (' + why + ')'); x.state = 'bad'; x.why = 'not saved: ' + why; return; }
          n[k]++; x.state = { kept: 'kept', dup: 'have', waits: 'waits' }[k] || 'saved';
          if (k === 'saved') have.push(Object.assign({ id: r.result.id || '' }, x.fields));
        });
      }));
    }
    RUN.busy = false; RUN.stop = false; p.done = true;
    RUN.msg = summary(n, bad, ready.length);
    draw(main, v); if (m) { m.textContent = RUN.msg; m.setAttribute('data-imp-done', ''); }
  }

  root.CDImports = { page: page, bind: bind, jobs: jobs, jobOpts: jobOpts, finders: finders, LABELS: LABELS, expectText: expectText, outcome: outcome, summary: summary };
}(typeof self !== 'undefined' ? self : this));
