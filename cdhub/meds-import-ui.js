/*!
 * BLDMedsImportUI - the medicines Import panel (2 Dec 2026; medicines import PR B, the owner's approved mockup board 3).
 * Owner only, from Compliance > Medicines register. A CSV of past doses (a vet history, a paper sheet typed up) is read on
 * this device and previewed: matched and unmatched columns (an unmatched one can be pointed at a detail), a From / To
 * filter (the file's own span to start), counts, and one line per row. A row already on file starts unticked ("Tick to add
 * it anyway"); a row that needs a look says why in plain words and can be fixed here (type the dose, pick the date, pick
 * the dog) without uploading again. "Import N doses" sends each ticked row as a NEW dispense row through the outbox (never
 * corrects_id or end_reason, so no dose on file can change), one request id each, the list lane for a big import. The
 * source file is kept once as proof and linked to every imported dose (and any vet letter or photo added here) through
 * the photo outbox. A PDF is not read yet. The logic is cdhub/meds-import.js; this file is the screen.
 * The page passes what it knows through setContext(function () -> {T, dogs, today, send, rid, bulk, pqAdd, keepProof, fileFields}).
 * Works in a browser (window.BLDMedsImportUI). No name is written in this file.
 */
(function (root) {
  'use strict';
  var GET = null, panel = null, S = null, CSS_ID = 'mip-css';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var FIELD_WORDS = { given_on: 'date', dog: 'dog', chip: 'dog microchip', product: 'medicine', dose_volume: 'dose', route: 'route', batch: 'batch', batch_use_by: 'expiry',
    prescriber: 'vet', reason: 'reason', given_by: 'given by', time: 'time', note: 'note' };
  var PDF_MSG = 'PDF reading is coming; for now attach it as proof or use a CSV.';

  function ctx() { var c = typeof GET === 'function' ? GET() : GET; return c || {}; }
  function setContext(g) { GET = g; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function str(v) { return String(v == null ? '' : v).trim(); }
  function dm(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[+m[2] - 1] : ''; }
  function lib() {
    if (root.BLDMedsImport) return Promise.resolve(root.BLDMedsImport);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'meds-import.js';
      s.onload = function () { root.BLDMedsImport ? ok(root.BLDMedsImport) : no(new Error('meds-import.js')); };
      s.onerror = function () { no(new Error('meds-import.js')); };
      document.head.appendChild(s);
    });
  }
  function css() {
    if (document.getElementById(CSS_ID)) return;
    var st = document.createElement('style'); st.id = CSS_ID;
    st.textContent = [
      '.mip{position:fixed;inset:0;z-index:950;display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:12px;background:color-mix(in srgb,var(--ink) 40%,transparent)}',
      '.mip-in{width:100%;max-width:560px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius);font-size:var(--fs-body);box-sizing:border-box}',
      '.mip-h{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}.mip-h h2{margin:0;font-size:var(--fs-head)}',
      '.mip-b{display:flex;flex-direction:column;gap:16px;padding:16px}',
      '.mip-box{border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px;display:flex;flex-direction:column;gap:6px;min-width:0}',
      '.mip-sub{font-size:var(--fs-small);color:var(--muted)}.mip-b .btn{min-height:44px;align-self:flex-start}',
      '.mip-file{min-height:44px;font-size:var(--fs-small)}',
      '.mip-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.mip-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
      '.mip-date{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small);color:var(--muted)}.mip input[type=date],.mip select,.mip input[type=text]{min-height:44px;font-size:var(--fs-input,16px);color:var(--ink);max-width:100%}',
      '.mip-tile{border:1px solid var(--line);border-radius:var(--radius);padding:8px 10px;display:flex;flex-direction:column}.mip-tile b{font-size:var(--fs-figure)}.mip-tile span{font-size:var(--fs-small);color:var(--muted)}',
      '.mip-rows{border:1px solid var(--line);border-radius:var(--radius);display:flex;flex-direction:column}',
      '.mip-row{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-bottom:1px solid var(--line);min-height:44px}.mip-row:last-child{border-bottom:0}',
      '.mip-row input[type=checkbox]{width:20px;height:20px;margin-top:2px;flex:none}.mip-row .mip-t{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.mip-row[data-status="on_file"],.mip-row[data-status="out_of_range"]{color:var(--muted)}.mip-row[data-status="problem"]{background:var(--soft,var(--hov))}',
      '.mip-warn{font-size:var(--fs-small)}.mip-map{display:flex;flex-direction:column;gap:6px}.mip-map label{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small)}',
      '.mip-go{min-height:48px;font-weight:600;justify-content:center;align-self:stretch!important}.mip-msg{font-size:var(--fs-small);margin:0;min-height:1.5em}',
      '@media print{.mip{display:none!important}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /** Open the panel (no file yet). */
  function open() {
    return lib().then(function (I) {
      css();
      S = { I: I, name: '', text: '', parsed: null, mapping: null, extraMap: {}, from: '', to: '', fix: {}, tick: {}, items: [], proof: [], msg: '', busy: false, pdf: false };
      draw();
      var c = panel && panel.querySelector('[data-mip-close]'); if (c) c.focus();
      return panel;
    });
  }
  function close() { if (panel) panel.remove(); panel = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && panel && !(S && S.busy)) { e.preventDefault(); close(); } }

  /* ---- reading and preview -------------------------------------------------------------------------------------- */
  function readText(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result)); }; r.onerror = no; r.readAsText(file); }); }
  function readB64(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = no; r.readAsDataURL(file); }); }
  function load(file) {
    S.pdf = /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
    S.name = file.name || 'file.csv'; S.file = file; S.done = false; S.fix = {}; S.tick = {}; S.extraMap = {}; S.parsed = null; S.items = [];
    if (S.pdf) { S.msg = PDF_MSG; draw(); return Promise.resolve(); }
    return readText(file).then(function (t) {
      S.text = t; S.parsed = S.I.parseCsv(t); S.mapping = S.I.mapColumns(S.parsed.headers); S.msg = '';
      var first = S.I.summary(S.I.preview(S.parsed.rows, mapping(), ctx().T || {}, { today: today() }));
      S.from = first.from; S.to = first.to;   // the file's own span to start
      refresh(); draw();
    }, function () { S.msg = 'That file could not be read.'; draw(); });
  }
  function today() { return str(ctx().today); }
  /** The mapping with the owner's own choices for unmatched columns. */
  function mapping() {
    var m = { map: Object.assign({}, S.mapping.map), unmapped: [] };
    S.parsed.headers.forEach(function (h, i) { var f = S.extraMap[i]; if (f) m.map[f] = i; });
    S.parsed.headers.forEach(function (h, i) { var used = Object.keys(m.map).some(function (k) { return m.map[k] === i; }); if (!used) m.unmapped.push({ i: i, h: h }); });
    return m;
  }
  /** Rows with the owner's fixes typed in: a picked date or a typed dose go into the row's own cells (a virtual column when
      the file has none), so the logic checks them like any other row. A picked dog is laid over the item after. */
  function fixedRows(m) {
    var extra = S.parsed.headers.length, add = {};
    ['given_on', 'dose_volume'].forEach(function (f) { if (m.map[f] == null) { add[f] = extra++; m.map[f] = add[f]; } });
    return S.parsed.rows.map(function (r) {
      var cells = r.cells.slice(), fx = S.fix[r.n] || {};
      if (fx.date) cells[m.map.given_on] = fx.date;
      if (fx.dose) cells[m.map.dose_volume] = fx.dose;
      return { n: r.n, cells: cells };
    });
  }
  var DOG_WHY = /^(No dog|More than one dog)/;
  function refresh() {
    var m = mapping(), dogs = {}, items;
    (ctx().dogs || []).forEach(function (d) { dogs[d.id] = d; });
    items = S.I.preview(fixedRows(m), m, ctx().T || {}, { from: S.from, to: S.to, today: today() });
    items.forEach(function (it) {
      var fx = S.fix[it.n] || {};
      if (fx.dog && dogs[fx.dog] && it.reasons.some(function (r) { return DOG_WHY.test(r); })) {
        it.subject_id = fx.dog; it.dog = str(dogs[fx.dog].name);
        it.reasons = it.reasons.filter(function (r) { return !DOG_WHY.test(r); });
        if (it.status === 'problem' && !it.reasons.length) { it.status = 'new'; it.ticked = true; }
        if (it.status === 'new' && ((S.from && it.fields.given_on < S.from) || (S.to && it.fields.given_on > S.to))) { it.status = 'out_of_range'; it.ticked = false; }
      }
      if (Object.prototype.hasOwnProperty.call(S.tick, it.n) && (it.status === 'new' || it.status === 'on_file')) it.ticked = !!S.tick[it.n];
    });
    S.items = items;
  }
  function needs(it, what) { return it.reasons.some(function (r) { return what.test(r); }); }

  /* ---- drawing -------------------------------------------------------------------------------------------------- */
  function draw() {
    if (!panel) {
      panel = document.createElement('div'); panel.className = 'mip noprint'; panel.setAttribute('data-k', 'meds-import');
      document.body.appendChild(panel); document.addEventListener('keydown', onKey, true);
      panel.addEventListener('click', onClick); panel.addEventListener('change', onChange);
    }
    var h = '<div class="mip-in" role="dialog" aria-modal="true" aria-labelledby="mipT"><div class="mip-h"><button type="button" class="btn" data-mip-close aria-label="Close">×</button><h2 id="mipT">Import medicines</h2></div><div class="mip-b">';
    var choose = '<label class="btn">' + (S.parsed || S.pdf ? 'Choose another file' : 'Choose a file (CSV)') + '<input type="file" class="sr" data-mip-file accept=".csv,text/csv,application/pdf,.pdf"></label>';
    if (!S.parsed) {
      h += '<div class="mip-box"><span class="mip-sub">A CSV with one dose a row: date, dog (name or microchip), medicine and dose; route, batch, expiry, vet, given by and time when you have them. Nothing is saved until you press Import.</span>' + choose
        + (S.msg ? '<p class="mip-msg" role="status" data-mip-msg>' + esc(S.msg) + '</p>' : '') + '</div>';
    } else {
      var m = mapping(), ticked = S.items.filter(function (i) { return i.ticked; }).length;
      var onFile = S.items.filter(function (i) { return i.status === 'on_file'; }).length, look = S.items.filter(function (i) { return i.status === 'problem'; }).length;
      var newTicked = S.items.filter(function (i) { return i.status === 'new' && i.ticked; }).length;
      var matched = Object.keys(m.map).filter(function (k) { return m.map[k] < S.parsed.headers.length; }).map(function (k) { return FIELD_WORDS[k] || k; });
      h += '<div class="mip-box"><b data-k="mip-name">' + esc(S.name) + '</b><span class="mip-sub" data-k="mip-cols">CSV · ' + S.parsed.rows.length + ' row' + (S.parsed.rows.length === 1 ? '' : 's') + ' read · columns matched: ' + esc(matched.join(', ') || 'none') + '</span>'
        + (m.unmapped.length ? '<div class="mip-map" data-k="mip-unmapped"><span class="mip-sub">Not matched (pick what each holds, or leave it out):</span>' + m.unmapped.map(function (u) {
          return '<label>' + esc(u.h || 'column ' + (u.i + 1)) + '<select data-mip-map="' + u.i + '"><option value="">Leave it out</option>' + Object.keys(FIELD_WORDS).filter(function (f) { return m.map[f] == null; }).map(function (f) { return '<option value="' + f + '">' + esc(FIELD_WORDS[f]) + '</option>'; }).join('') + '</select></label>';
        }).join('') + '</div>' : '')
        + choose + '</div>';
      h += '<div class="mip-box"><b>Only rows between</b><div class="mip-g2"><label class="mip-date">From<input type="date" data-mip-from value="' + esc(S.from) + '"></label><label class="mip-date">To<input type="date" data-mip-to value="' + esc(S.to) + '"></label></div></div>';
      h += '<div class="mip-g3" data-k="mip-tiles"><div class="mip-tile"><b data-k="mip-new">' + newTicked + '</b><span>new, ticked</span></div><div class="mip-tile"><b data-k="mip-onfile">' + onFile + '</b><span>already on file</span></div><div class="mip-tile"><b data-k="mip-look">' + look + '</b><span>need a look</span></div></div>';
      h += '<div class="mip-rows" data-k="mip-rows">' + S.items.map(rowHtml).join('') + '</div>';
      h += '<div class="mip-box" data-k="mip-proof"><b>Proof for these doses</b><span class="mip-sub">' + esc(S.name) + ' will be kept as proof on each imported dose. Add the vet letter or label photo too:</span>'
        + (S.proof.length ? '<span class="mip-sub" data-k="mip-proof-list">' + S.proof.map(function (p) { return esc(p.name); }).join(', ') + '</span>' : '')
        + '<label class="btn">Add file or photo<input type="file" class="sr" data-mip-proof accept="image/*,application/pdf"></label></div>';
      h += '<button type="button" class="btn mip-go" data-mip-go' + (ticked && !S.busy && !S.done ? '' : ' disabled') + '>' + (S.done ? 'Imported' : 'Import ' + ticked + ' dose' + (ticked === 1 ? '' : 's')) + '</button>'
        + '<p class="mip-msg" role="status" aria-live="polite" data-mip-msg>' + esc(S.msg) + '</p>'
        + '<span class="mip-sub">Each dose is saved as a new row marked Imported. Nothing already on file is changed. If the signal drops, the rest wait on this phone and send when it’s back.</span>';
    }
    panel.innerHTML = h + '</div></div>';
  }
  function rowHtml(it) {
    var f = it.fields, dogs = (ctx().dogs || []).slice().sort(function (a, b) { return str(a.name).localeCompare(str(b.name)); });
    var head = [it.dog || 'Row ' + it.n, f.given_on ? dm(f.given_on) : '', f.product].filter(Boolean).join(' · ');
    var detail = [[f.dose_volume, f.route].filter(Boolean).join(' '), f.batch ? 'batch ' + f.batch : '', f.batch_use_by ? 'use by ' + f.batch_use_by : ''].filter(Boolean).join(' · ');
    var warn = it.warnings.length ? '<span class="mip-warn" data-k="mip-warn">' + esc(it.warnings.join(' ')) + '</span>' : '';
    var box = '<input type="checkbox" data-mip-tick="' + it.n + '"' + (it.ticked ? ' checked' : '') + (it.status === 'new' || it.status === 'on_file' ? '' : ' disabled') + ' aria-label="Import row ' + it.n + '">';
    if (it.status === 'problem') {
      var fixes = '';
      if (needs(it, /^(No date|Date )/)) fixes += '<label class="mip-date">Date for row ' + it.n + '<input type="date" data-mip-fix="date" data-n="' + it.n + '" max="' + esc(today()) + '" value="' + esc((S.fix[it.n] || {}).date || '') + '"></label>';
      if (needs(it, /^No dose/)) fixes += '<label class="mip-date">Dose for row ' + it.n + '<input type="text" data-mip-fix="dose" data-n="' + it.n + '" value="' + esc((S.fix[it.n] || {}).dose || '') + '" placeholder="e.g. 1 tablet"></label>';
      if (needs(it, DOG_WHY)) fixes += '<label class="mip-date">Dog for row ' + it.n + '<select data-mip-fix="dog" data-n="' + it.n + '"><option value="">Pick a dog</option>' + dogs.map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.name || d.id) + '</option>'; }).join('') + '</select></label>';
      return '<div class="mip-row" data-status="problem" data-n="' + it.n + '">' + box + '<span class="mip-t"><b>Row ' + it.n + (f.product ? ' · ' + esc(f.product) : '') + '</b><span class="mip-warn" data-k="mip-why">' + esc(it.reasons.join('. ')) + '. Fix it here or leave it out.</span>' + fixes + warn + '</span></div>';
    }
    var sub = it.status === 'on_file' ? 'Already on file (same dog, day and medicine). Tick to add it anyway.' : it.status === 'out_of_range' ? it.reasons.join('. ') + '.' : detail;
    return '<label class="mip-row" data-status="' + it.status + '" data-n="' + it.n + '">' + box + '<span class="mip-t"><b>' + esc(head) + '</b><span class="mip-sub">' + esc(sub) + '</span>' + warn + '</span></label>';
  }

  /* ---- events --------------------------------------------------------------------------------------------------- */
  function onChange(e) {
    var t = e.target; if (S.busy) return;
    if (t.hasAttribute('data-mip-file')) { var file = t.files && t.files[0]; if (file) load(file); return; }
    if (t.hasAttribute('data-mip-proof')) { var pf = t.files && t.files[0]; if (pf) { S.proof.push(pf); draw(); } return; }
    if (t.hasAttribute('data-mip-map')) S.extraMap[t.getAttribute('data-mip-map')] = t.value;
    else if (t.hasAttribute('data-mip-from')) S.from = t.value;
    else if (t.hasAttribute('data-mip-to')) S.to = t.value;
    else if (t.hasAttribute('data-mip-tick')) S.tick[t.getAttribute('data-mip-tick')] = t.checked;
    else if (t.hasAttribute('data-mip-fix')) { var n = t.getAttribute('data-n'); S.fix[n] = S.fix[n] || {}; S.fix[n][t.getAttribute('data-mip-fix')] = str(t.value); }
    else return;
    // drawn again after this event: a change fired by leaving a typed field (blur) must not replace that field mid-event
    setTimeout(function () { if (panel) { refresh(); draw(); } }, 0);
  }
  function onClick(e) {
    var b = e.target.closest && e.target.closest('[data-mip-close],[data-mip-go]'); if (!b) return;
    if (b.hasAttribute('data-mip-close')) { if (!S.busy) close(); return; }
    run();
  }
  function say(t) { S.msg = t; var m = panel && panel.querySelector('[data-mip-msg]'); if (m) m.textContent = t; }

  /* ---- import --------------------------------------------------------------------------------------------------- */
  /** A file kept as proof: uploaded once (file_add through the outbox); its id is linked to every dose. Without an answer
      (no signal) each dose's link carries the file itself and the photo outbox sends it later. */
  function keepFile(file, kind) {
    var c = ctx();
    return readB64(file).then(function (b64) {
      var fields = (c.fileFields || function (f, d) { return { kind: kind, mime: f.type || 'application/octet-stream', data_base64: d, name: f.name || 'file', taken_on: today(), source: 'import: ' + S.name }; })(file, b64, kind);
      return c.send({ action: 'file_add', fields: fields, request_id: c.rid() }).then(function (r) {
        return r && r.ok && r.result && r.result.id ? { id: r.result.id, name: file.name } : { id: '', name: file.name, fields: fields, why: (r && r.message) || '' };
      });
    });
  }
  function run() {
    var c = ctx(), items = S.items.filter(function (i) { return i.ticked; });
    if (!items.length || S.busy) return;
    var out = S.I.toSaves(items, { sourceName: S.name, rid: c.rid }), saves = out.saves, big = saves.length > 6;
    S.busy = true; draw(); say('Keeping the file as proof…');
    var srcKind = /^image\//.test(S.file.type || '') ? 'photo' : 'upload';
    var proofs = [];
    keepFile(S.file, srcKind).then(function (k) { proofs.push(k); })
      .then(function () { return S.proof.reduce(function (p, f) { return p.then(function () { return keepFile(f, /^image\//.test(f.type || '') ? 'photo' : 'upload').then(function (k) { proofs.push(k); }); }); }, Promise.resolve()); })
      .catch(function () { /* proof is optional: the doses still go */ })
      .then(function () {
        var saved = 0, waiting = 0, refused = [], i = 0;
        if (big && c.bulk) saves.forEach(function (s) { c.bulk[s.request_id] = 1; });   // a big import never holds today's taps up
        return saves.reduce(function (p, s) {
          return p.then(function () {
            say('Saving ' + (++i) + ' of ' + saves.length + '…');
            return c.send(s).then(function (r) {
              if (r && r.ok && r.result && r.result.id) {
                saved++;
                proofs.forEach(function (k) { if (c.pqAdd) c.pqAdd({ fromTable: 'dispense', fromId: r.result.id, area: '', slot: '', th: '', date: s.fields.given_on, fileId: k.id || '', file: k.id ? null : k.fields }); });
              } else if (r && r.kept) {
                waiting++;
                if (c.keepProof) c.keepProof(s.request_id, { date: s.fields.given_on, files: proofs.filter(function (k) { return k.id; }).map(function (k) { return k.id; }) });
              } else refused.push('row ' + (/row (\d+)/.exec(s.fields.note) || [0, '?'])[1] + ': ' + ((r && r.message) || 'not saved'));
            }, function () { refused.push('a row could not be sent'); });
          });
        }, Promise.resolve()).then(function () {
          if (c.bulk) saves.forEach(function (s) { delete c.bulk[s.request_id]; });
          S.busy = false;
          var t = saved + ' saved, ' + waiting + ' waiting' + (waiting ? ' on this phone (they send when the signal is back)' : '') + '.';
          if (refused.length) t += ' Not saved: ' + refused.join('; ') + '.';
          var lost = proofs.filter(function (k) { return !k.id && k.why; });
          if (lost.length) t += ' Proof not kept yet: ' + lost.map(function (k) { return k.name + ' (' + k.why + ')'; }).join('; ') + '.';
          S.done = true; S.msg = t; draw();
        });
      });
  }

  root.BLDMedsImportUI = { setContext: setContext, open: open, close: close, load: function (f) { return load(f); }, _state: function () { return S; } };
}(typeof window !== 'undefined' ? window : this));
