/*!
 * CDImports - More > Import and export (owner only). Loads the first time the page opens (LAZY.imp in index.html), with
 * import-engine.js; the rules (import-specs.json) are fetched only when a template is asked for. Nothing here is on the
 * page's first load.
 *   page(v)        the Import missing records card (moved from Compliance), the template downloads, and Export: records on
 *                  file in their template's layout, and the items' test history (CDItems.history)
 *   bind(root, v)  the download buttons, and Import a file: choose, every row checked and shown, one press saves the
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
  var RUN = { plan: null, busy: false, stop: false, msg: '' };   // the checked file: kept while the page is open, never stored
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
      + '<ol data-imp-how><li>Download a template.</li><li>Fill in one row per record; save it as CSV.</li>'
      + '<li>Import it: check the counts, then press Import.</li><li>Export gives your records back in the same layout.</li></ol>'
      + gapsCard(v)
      + '<section class="card" id="impTpl"><h3>Download a template</h3>'
      + '<p class="mut help">Line 1 of each file says what is needed. Fill in one row per record and save it as CSV.</p>'
      + '<p><label for="impKind">Record type</label> <select id="impKind" data-imp-kind>'
      + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k)) + '</option>'; }).join('')
      + '</select> <button type="button" class="btn" data-imp-dl>Download</button></p>'
      + (js.length ? '<p><label for="impJob">One job</label> <select id="impJob" data-imp-job>'
        + js.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label || r.type_key) + '</option>'; }).join('')
        + '</select> <button type="button" class="btn" data-imp-job-dl>Download</button></p>' : '')
      + '<p class="msg" data-imp-msg role="status"></p></section>'
      + '<section class="card" id="impRun"><h3>Import a file</h3>'
      + '<p class="mut help">Pick its record type above, then choose the file. Every row is checked; nothing saves until you press Import.</p>'
      + '<p><label class="btn">Choose a CSV file<input type="file" accept=".csv,text/csv" data-imp-file hidden></label></p>'
      + '<div data-imp-preview>' + previewHtml(v) + '</div><p class="msg" data-imp-run-msg role="status">' + RUN.msg + '</p></section>'
      + '<section class="card" id="impExp"><h3>Export</h3>'
      + '<p class="mut help">Records on file, in the same layout as their template. The file goes to your downloads only.</p>'
      + '<p><label for="expKind">Record type</label> <select id="expKind" data-exp-kind>'
      + kinds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(label(k).replace(/ \(.*\)$/, '')) + '</option>'; }).join('')
      + '</select> <button type="button" class="btn" data-exp-dl>Export</button></p>'
      + '<p><button type="button" class="btn" data-exp-items>Items: test history</button></p>'
      + '<p class="msg" data-exp-msg role="status"></p></section>';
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
    return fetch('import-specs.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { SPEC = j; return j; });
  }

  function bind(main, v) {
    if (main.dataset.impBound) return;
    main.dataset.impBound = '1';
    main.addEventListener('change', function (ev) {
      var inp = ev.target.closest && ev.target.closest('[data-imp-file]');
      if (inp && inp.files && inp.files[0] && !RUN.busy) choose(main, v, inp.files[0]);
    });
    main.addEventListener('click', function (ev) {
      var g = ev.target.closest && ev.target.closest('[data-imp-go]'), c = ev.target.closest && ev.target.closest('[data-imp-cancel]');
      if (g && !g.disabled) { g.disabled = true; return save(main, v); }
      if (c) {
        if (RUN.busy) { RUN.stop = true; c.disabled = true; c.textContent = 'Stopping…'; return; }
        RUN.plan = null; RUN.msg = 'Cancelled. Nothing was saved. Choose another file.'; draw(main, v);
        var mm = main.querySelector('[data-imp-run-msg]'); if (mm) mm.textContent = RUN.msg;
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
  function keyOf(text, chosen) { return /\[fixed: check_type_id=/.test(String(text).split(/\r?\n/).slice(0, 3).join('\n')) ? 'check_log' : chosen; }

  function previewHtml(v) {
    var p = RUN.plan, esc = v.esc; if (!p) return '';
    var E = root.BLDImportEngine, n = E.counts(p), bad = p.rows.filter(function (x) { return x.state === 'bad' || x.state === 'blank'; });
    var stop = p.error || p.off, go = !stop && n.ready && !p.done;
    var old = p.rows.filter(function (x) { return x.state === 'ready' && x.fields && x.fields.confirm_unusual === 'yes'; }).length;
    return '<p data-imp-counts><b>' + esc(label(p.key).replace(/ \(.*\)$/, '')) + '</b>: <span data-n="ready"><b>' + n.ready + '</b> ready</span> · <span data-n="have"><b>' + n.have + '</b> already on file</span> · <span data-n="bad"><b>' + (n.bad + n.blank) + '</b> with a problem</span>'
      + (n.held ? ' · <span data-n="held"><b>' + n.held + '</b> held</span>' : '') + '</p>'
      + (stop ? '<p class="pill w" data-imp-stop>' + esc(stop) + '</p>' : '')
      + (p.note && !stop ? '<p data-imp-note>' + esc(p.note) + '</p>' : '')
      + (p.unmatched ? '<p class="pill w" data-imp-unmatched>Not imported: ' + (p.unmatched.length === 1 ? 'column ' : p.unmatched.length + ' columns ') + p.unmatched.slice(0, 12).map(esc).join(', ') + (p.unmatched.length > 12 ? ' and ' + (p.unmatched.length - 12) + ' more' : '') + '. The template does not have ' + (p.unmatched.length === 1 ? 'it' : 'them') + '; what is in ' + (p.unmatched.length === 1 ? 'it' : 'them') + ' is not saved.</p>' : '')
      + (p.same && !stop ? '<p class="pill w" data-imp-same>' + p.same + (p.same === 1 ? ' row is' : ' rows are') + ' the same as an earlier row in this file (' + p.rows.filter(function (x) { return x.same; }).slice(0, 10).map(function (x) { return 'row ' + x.line + ' = row ' + x.same; }).join(', ') + '). Each is saved as its own record: remove a copy before importing.</p>' : '')
      + (old && !stop ? '<p data-imp-old>' + (old === 1 ? '1 row is' : old + ' rows are') + ' dated more than 7 days ago; saving confirms ' + (old === 1 ? 'it' : 'them') + '</p>' : '')
      + (bad.length ? '<ul data-imp-bad>' + bad.slice(0, 50).map(function (x) { return '<li>Row ' + x.line + ': ' + esc(x.why) + '</li>'; }).join('') + (bad.length > 50 ? '<li>and ' + (bad.length - 50) + ' more</li>' : '') + '</ul>' : '')
      + '<p>' + (go ? '<button type="button" class="btn primary" data-imp-go>Import ' + n.ready + ' row' + (n.ready === 1 ? '' : 's') + '</button> ' : '')
      + '<button type="button" class="btn" data-imp-cancel>' + (RUN.busy ? 'Stop' : 'Cancel') + '</button></p>';
  }
  function draw(main, v) { var o = main.querySelector('[data-imp-preview]'); if (o) o.innerHTML = previewHtml(v); }

  function choose(main, v, file) {
    var E = root.BLDImportEngine, m = main.querySelector('[data-imp-run-msg]'), say = function (t) { RUN.msg = t; if (m) m.textContent = t; };
    RUN.plan = null; draw(main, v);
    if (!E) return say('Not loaded. Try again.');
    if (file.size > 5 * 1024 * 1024) return say('That file is too big (5 MB at most).');
    say('Reading the file…');
    Promise.all([specs(), file.text(), v.status()]).then(function (a) {   // a table this page does not load is read now (H1: never save unchecked)
      // the table and each table it looks names up in; no folder list yet (or a failed read) is "could not read", never "no records"
      var t0 = a[0].tables[keyOf(a[1], (main.querySelector('[data-imp-kind]') || {}).value)], L = t0 && t0.lookups || {};
      var need = t0 ? [t0.file].concat(Object.keys(L).map(function (n) { return L[n].file; })).filter(function (f, i, all) { return f && !v.T[f] && all.indexOf(f) === i; }) : [];
      if (!need.length) return a;
      if (!v.read || !(root._driveFiles || []).length) { a.unread = 1; return a; }
      return Promise.all(need.map(function (f) { return v.read(f); })).then(function (got) { need.forEach(function (f, i) { v.T[f] = got[i] || []; }); return a; }, function () { a.unread = 1; return a; });
    }).then(function (a) {
      var S = a[0], text = a[1], st = a[2] || {}, key = keyOf(text, (main.querySelector('[data-imp-kind]') || {}).value), t = S.tables[key];
      var on = {}; (st.tables || []).forEach(function (x) { on[x.key] = !!x.on; });
      var ctx = { today: v.today, find: t ? finders(t, v.T) : {}, existing: t ? onFile(v.T, t, key) || [] : [],
        isOn: function (k) { return st.tables ? !!on[k] : false; } };   // no answer from the save script: nothing is saved
      RUN.plan = E.check(S, key, text, ctx);
      if ((a.unread || t && !v.T[t.file]) && !RUN.plan.error) RUN.plan.off = 'The records on file for these could not be read, so the file cannot be checked against them: nothing will be saved. Check the connection and try again.';   // H1: never save unchecked
      else if (!st.tables && !RUN.plan.error) RUN.plan.off = 'The save script did not answer: nothing will be saved. Check the connection and try again.';
      else if (NEEDS[key] && !RUN.plan.error && !RUN.plan.off && older(st.version, NEEDS[key])) RUN.plan.off = 'The save script needs updating (to ' + NEEDS[key] + ') before these can be saved with their own dates: nothing will be saved.';
      say(''); draw(main, v);
    }).catch(function () { say('The file could not be checked. Check the connection and try again.'); });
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

  root.CDImports = { page: page, bind: bind, jobs: jobs, jobOpts: jobOpts, finders: finders, LABELS: LABELS, outcome: outcome, summary: summary };
}(typeof self !== 'undefined' ? self : this));
