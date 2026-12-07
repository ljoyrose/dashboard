/*!
 * CDImports - More > Import and export (owner only). Loads the first time the page opens (LAZY.imp in index.html), with
 * import-engine.js; the rules (import-specs.json) are fetched only when a template is asked for. Nothing here is on the
 * page's first load.
 *   page(v)        the Import missing records card (moved from Compliance) and the template downloads
 *   bind(root, v)  the download buttons
 * v: {T, esc, today, saveBlob, compFold, gapsPreview, GAPS}
 * Templates: one per record type the engine imports (BLDImportEngine.kinds), and one per job type, built from the
 * owner's own job rows (BLD-check_type), so a job's template asks only for what that job records.
 */
(function (root) {
  'use strict';
  /* Plain names for the record types. A type the engine adds before it is named here shows its key. */
  var LABELS = {
    check_log: 'Job records', items: 'Items', item_kinds: 'Item kinds',
    diet: 'Diets', dispense: 'Medicines given', med_batch: 'Medicine batches', med_course: 'Medicine courses', prescription: 'Prescriptions',
    feed_products: 'Feed products', feeding_plans: 'Feeding plans', feeding_plan_lines: 'Feeding plan lines',
    area_reading: 'Room temperatures', readings: 'Readings', sensor_reading: 'Sensor readings', area_access: 'Room access',
    occupancy: 'Who is where', occupancy_check: 'Headcounts', fit_to_breed: 'Fit to breed', inspection: 'Inspections', finding: 'Inspection findings',
    person: 'People (wait for your approval)', household: 'Households (wait for your approval)',
    household_member: 'Household members (wait for your approval)', subject_owner: 'Owners (wait for your approval)'
  };
  /* Which record a job is about (check_type.target), so its template asks for that and nothing else. */
  var TARGET = { area: ['area_id'], dog: ['subject_id'], either: ['area_id', 'subject_id'], optional: ['area_id', 'subject_id'], litter: ['litter_id'], item: ['item_id'], none: [] };
  var REFS = ['area_id', 'subject_id', 'litter_id', 'item_id'];
  var NOT_ASKED = ['covered_ids', 'exceptions', 'time_given', 'note_for_id', 'photo'];   // set by the daily round and the app, not by a file
  var SPEC = null;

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

  function gapsCard(v) {
    return v.compFold('compGaps', 'gaps', 'Import missing records', '<p class="mut help">Fill in a template, save it as CSV, choose it here. Nothing saves until you press Import.</p>'
      + '<p class="gaps-go">Download a template:' + 'Daily jobs,Non-daily jobs,Item jobs,Presence,Temperatures,Location'.replace(/([^,]+),?/g, '<button class="btn" data-gaps-tpl>$1</button>') + '</p>'
      + '<p><label class="btn">Choose a CSV file<input type="file" accept=".csv,text/csv" data-gaps-file hidden></label></p>'
      + '<div data-gaps-preview>' + v.gapsPreview() + '</div><p class="msg" data-gaps-msg role="status">' + v.GAPS.msg + '</p>');
  }

  function page(v) {
    var E = root.BLDImportEngine, esc = v.esc;
    var kinds = E ? E.kinds({ tables: (SPEC || {}).tables || fallbackTables(E) }) : [];
    var js = jobs(v.T, v.today);
    return '<h2>Import &amp; export</h2><p class="sub help">Templates for your records. Each file is checked before anything is saved.</p>'
      + gapsCard(v)
      + '<section class="card" id="impTpl"><h3>Download a template</h3>'
      + '<p class="mut help">Line 1 of each file says what is needed. Fill in one row per record and save it as CSV.</p>'
      + '<p><label for="impKind">Record type</label> <select id="impKind" data-imp-kind>'
      + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k)) + '</option>'; }).join('')
      + '</select> <button type="button" class="btn" data-imp-dl>Download</button></p>'
      + (js.length ? '<p><label for="impJob">One job</label> <select id="impJob" data-imp-job>'
        + js.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label || r.type_key) + '</option>'; }).join('')
        + '</select> <button type="button" class="btn" data-imp-job-dl>Download</button></p>' : '')
      + '<p class="mut">Importing these files comes next. Until then, Import missing records above takes jobs, presence, temperatures and location.</p>'
      + '<p class="msg" data-imp-msg role="status"></p></section>';
  }
  /* Before the rules arrive, the list is the engine's own: kinds() only needs the table names to exist. */
  function fallbackTables(E) {
    var t = {}; E.CLASS.IMPORT.concat(E.CLASS.IMPORT_PENDING || []).forEach(function (k) { t[k] = 1; }); return t;
  }

  function specs() {
    if (SPEC) return Promise.resolve(SPEC);
    return fetch('import-specs.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { SPEC = j; return j; });
  }

  function bind(main, v) {
    if (main.dataset.impBound) return;
    main.dataset.impBound = '1';
    main.addEventListener('click', function (ev) {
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

  root.CDImports = { page: page, bind: bind, jobs: jobs, jobOpts: jobOpts, LABELS: LABELS };
}(typeof self !== 'undefined' ? self : this));
