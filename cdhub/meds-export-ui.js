/*!
 * BLDMedsExportUI - the medicines Export panel (2 Dec 2026; medicines export PR A, the owner's approved mockup boards 1 and 2).
 * Opened from a dog's Medicines (an Export button in its bar, preset to that dog) and from Compliance > Medicines register
 * (preset to all dogs). Choices: dogs, dates (quick ranges with their real dates), what to include, photos (none, thumbnails,
 * full size) and attachments. Outputs, all made on this device from the records already read (nothing is written):
 *   PDF report  the report page, printed with the browser (Save as PDF) through meds-print.html
 *   CSV         BLDMedsExport.toCsv
 *   Inspector pack (ZIP)  medicines-report.html, medicines.csv, about.txt, photos/ and attachments/ (fetched from Drive with
 *               this sign-in); a file that cannot be fetched is named in about.txt and the pack still finishes.
 * The logic is cdhub/meds-export.js (loaded on the first open). The page passes what it knows through setContext(getContext):
 *   {T, dogs, byId, kennel, who, today, saveBlob, driveBlob(driveId) -> Promise<Blob>}
 * Works in a browser (window.BLDMedsExportUI). No name is written in this file.
 */
(function (root) {
  'use strict';
  function hn(t, o) { return typeof BLDShowNote !== 'undefined' ? BLDShowNote.human(t, o) : String(t == null ? '' : t); }   // what a person typed (staff/lib/show-note.js)
  var GET = null, CSS_ID = 'mxp-css', panel = null, S = null, busy = false;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function ctx() { var c = typeof GET === 'function' ? GET() : GET; return c || {}; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function str(v) { return String(v == null ? '' : v).trim(); }
  /* species words from the hub page (spW, spMany in index.html); a neutral word when they are missing */
  function sp() { var o = (typeof root.spW === 'function' ? root.spW('common_name', 'animal') : 'animal').toLowerCase();
    return { one: o, a: (/^[aeiou]/.test(o) ? 'an ' : 'a ') + o, One: o.charAt(0).toUpperCase() + o.slice(1), many: (typeof root.spMany === 'function' ? root.spMany() : 'Animals').toLowerCase() }; }
  function dm(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[+m[2] - 1] : ''; }
  function dmy(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? Number(m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : ''; }
  function lib() {
    if (root.BLDMedsExport) return Promise.resolve(root.BLDMedsExport);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src('meds-export.js') : 'meds-export.js');
      s.onload = function () { root.BLDMedsExport ? ok(root.BLDMedsExport) : no(new Error('meds-export.js')); };
      s.onerror = function () { no(new Error('meds-export.js')); };
      document.head.appendChild(s);
    });
  }

  /** The page's records and helpers: setContext(function () -> {T, dogs, byId, kennel, who, today, saveBlob, driveBlob}). The page
      itself adds the Export buttons and loads this file on the first press, so the hub's first load is no heavier. */
  function setContext(getContext) { GET = getContext; }

  /* ---- the panel ------------------------------------------------------------------------------------------------ */
  function css() {
    if (document.getElementById(CSS_ID)) return;
    var st = document.createElement('style'); st.id = CSS_ID;
    st.textContent = [
      '.mxp{position:fixed;inset:0;z-index:950;display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:12px;background:color-mix(in srgb,var(--ink) 40%,transparent)}',
      '.mxp-in{width:100%;max-width:520px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius);font-size:var(--fs-body);box-sizing:border-box}',
      '.mxp-h{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}.mxp-h h2{margin:0;font-size:var(--fs-head)}',
      '.mxp-b{display:flex;flex-direction:column;gap:20px;padding:16px}',
      '.mxp fieldset{border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;min-width:0}.mxp legend{font-weight:600;margin-bottom:8px;padding:0}',
      '.mxp-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.mxp-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
      '.mxp-opt{position:relative;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border:1px solid var(--line);border-radius:var(--radius);font-size:var(--fs-small);cursor:pointer;min-width:0}',
      '.mxp-opt:has(input:checked){background:var(--sel-fill);outline:1px solid var(--sel-bd);outline-offset:-1px}',
      '.mxp-opt:has(input:checked)::after{content:"";position:absolute;left:0;top:0;bottom:0;width:var(--sel-side-w,3px);background:var(--hc-bar);border-radius:var(--radius) 0 0 var(--radius);pointer-events:none}',
      '.mxp-chips{display:flex;flex-wrap:wrap;gap:8px}.mxp-chip[aria-pressed="true"]{border-color:var(--sel-bd,var(--ink));background:var(--sel-fill,var(--hov));font-weight:600}',
      '.mxp-chips .btn,.mxp-out .btn,.mxp-h .btn{min-height:44px}',
      '.mxp-date{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small);color:var(--muted)}.mxp-date input,.mxp select{min-height:44px;font-size:var(--fs-input,16px);color:var(--ink)}',
      '.mxp-chk{display:flex;align-items:center;gap:10px;min-height:44px;font-size:var(--fs-small)}.mxp-chk input{width:20px;height:20px}',
      '.mxp-sub{font-size:var(--fs-small);color:var(--muted)}',
      '.mxp-sum{border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px;display:flex;flex-direction:column;gap:4px}.mxp-sum b{font-weight:600}',
      '.mxp-out{display:flex;flex-direction:column;gap:8px}.mxp-out .btn{justify-content:center;font-weight:600}',
      '.mxp-holds{display:flex;flex-direction:column;gap:4px;font-size:var(--fs-small);color:var(--muted)}.mxp-holds b{color:var(--ink)}',
      '.mxp-msg{font-size:var(--fs-small);min-height:1.5em;margin:0}',
      '@media print{.mxp{display:none!important}}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function dogName(id) { var d = (ctx().byId || {})[id]; return d ? str(d.name) : ''; }
  function chipOf(id, fallback) { var d = (ctx().byId || {})[id]; return (d && str(d.chip)) || str(fallback); }

  /** Open the panel. preset.dog: a dog id (from its card) or '' (all dogs, from the register). */
  function open(preset) {
    preset = preset || {};
    return lib().then(function (E) {
      css();
      var today = str(ctx().today) || E.londonDay(new Date()), r = E.quickRange('last_3_months', today);
      S = { E: E, fixedDog: str(preset.dog), scope: preset.dog ? 'dog' : 'all', dog: str(preset.dog), range: 'last_3_months', from: r.from, to: r.to,
        rx: true, batch: true, changes: true, photos: 'thumb', att: 'links', today: today };
      draw();
      var first = panel && panel.querySelector('[data-mxp-close]'); if (first) first.focus();
      return panel;
    }, function () { root.alert && root.alert('The export could not load. Try again.'); });
  }
  function close() { if (panel) panel.remove(); panel = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && panel && !busy) { e.preventDefault(); close(); } }

  function rangeLabel(name) {
    var r = S.E.quickRange(name, S.today);
    if (name === 'last_3_months') return dm(r.from) + ' – today';
    return { this_month: 'This month', this_year: 'This year', all: 'All' }[name];
  }
  function opts() {
    return { dogs: S.scope === 'dog' && S.dog ? [S.dog] : 'all', from: S.from, to: S.to, includeRemoved: S.changes, includeAmended: S.changes, includePrescriptions: S.rx };
  }
  function selection() { return S.E.select(ctx().T || {}, opts()); }
  function isPhoto(f) { return f.kind === 'photo' || /^image\//.test(f.mime || ''); }
  /** The files of a selection: photos (dose proof pictures) and attachments (other dose proof, prescription proof). */
  function filesOf(sel) {
    var photos = [], atts = [], seen = {};
    sel.doses.forEach(function (d) { d.proof.forEach(function (f) { var k = 'd' + d.id + f.file_id; if (seen[k]) return; seen[k] = 1; (isPhoto(f) ? photos : atts).push({ f: f, date: d.date, dog: d.dog, product: d.product, for: 'dose', id: d.id }); }); });
    sel.prescriptions.forEach(function (p) { (p.proof || []).forEach(function (f) { atts.push({ f: f, date: p.from_date, dog: p.dog, product: p.product, for: 'prescription', id: p.id }); }); });
    return { photos: photos, atts: atts };
  }
  function scopeWords() { var w = sp(); return S.scope === 'dog' && S.dog ? (dogName(S.dog) || 'One ' + w.one) : 'All ' + w.many; }
  function spanWords() { return (S.from ? dmy(S.from) : 'the first record') + ' to ' + (S.to ? dmy(S.to) : 'the last record'); }
  function estimate(fl) {
    var b = 20000;
    fl.photos.forEach(function (x) { b += S.photos === 'none' ? 0 : S.photos === 'thumb' ? 60000 : (x.f.size_bytes || 1500000); });
    fl.atts.forEach(function (x) { b += x.f.size_bytes || 300000; });
    return b < 1e6 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (Math.round(b / 1e5) / 10) + ' MB';
  }

  function draw() {
    if (!panel) {
      panel = document.createElement('div'); panel.className = 'mxp noprint'; panel.setAttribute('data-k', 'meds-export');
      document.body.appendChild(panel); document.addEventListener('keydown', onKey, true);
      panel.addEventListener('click', onClick); panel.addEventListener('change', onChange);
    }
    var w = sp(), sel = selection(), fl = filesOf(sel), c = sel.counts, nDoses = sel.doses.length, dogs = (ctx().dogs || []).slice().sort(function (a, b) { return str(a.name).localeCompare(str(b.name)); });
    var chip = function (name) { return '<button type="button" class="btn mxp-chip" data-mxp-range="' + name + '" aria-pressed="' + (S.range === name) + '">' + esc(rangeLabel(name)) + '</button>'; };
    var opt = function (name, val, on, text) { return '<label class="mxp-opt"><input type="radio" name="' + name + '" value="' + val + '"' + (on ? ' checked' : '') + '>' + text + '</label>'; };
    var counts = [nDoses + ' dose' + (nDoses === 1 ? '' : 's')];
    if (c.removed) counts.push(c.removed + ' removed'); if (c.amended) counts.push(c.amended + ' amended'); if (c.not_given) counts.push(c.not_given + ' not given');
    if (S.rx) counts.push(sel.prescriptions.length + ' prescription' + (sel.prescriptions.length === 1 ? '' : 's'));
    counts.push(fl.photos.length + ' photo' + (fl.photos.length === 1 ? '' : 's'), fl.atts.length + ' attachment' + (fl.atts.length === 1 ? '' : 's'));
    panel.innerHTML = '<div class="mxp-in" role="dialog" aria-modal="true" aria-labelledby="mxpT">'
      + '<div class="mxp-h"><button type="button" class="btn" data-mxp-close aria-label="Close">×</button><h2 id="mxpT">Export medicines</h2></div>'
      + '<div class="mxp-b">'
      + '<fieldset><legend>' + esc(w.many.charAt(0).toUpperCase() + w.many.slice(1)) + '</legend><div class="mxp-g2">'
      + (S.fixedDog ? opt('mxp-who', 'dog', S.scope === 'dog', 'This ' + w.one + ' (' + esc(dogName(S.fixedDog) || 'this ' + w.one) + ')') : opt('mxp-who', 'dog', S.scope === 'dog', 'One ' + w.one))
      + opt('mxp-who', 'all', S.scope === 'all', 'All ' + w.many) + '</div>'
      + (!S.fixedDog && S.scope === 'dog' ? '<label class="mxp-date">' + w.One + '<select data-mxp-dog><option value="">Choose ' + w.a + '</option>' + dogs.map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === S.dog ? ' selected' : '') + '>' + esc(d.name || d.id) + '</option>'; }).join('') + '</select></label>' : '')
      + '</fieldset>'
      + '<fieldset><legend>Dates</legend><div class="mxp-chips">' + ['this_month', 'last_3_months', 'this_year', 'all'].map(chip).join('') + '</div>'
      + '<div class="mxp-g2"><label class="mxp-date">From<input type="date" data-mxp-from value="' + esc(S.from) + '" max="' + esc(S.today) + '"></label>'
      + '<label class="mxp-date">To<input type="date" data-mxp-to value="' + esc(S.to) + '" max="' + esc(S.today) + '"></label></div></fieldset>'
      + '<fieldset><legend>Include</legend>'
      + '<label class="mxp-chk"><input type="checkbox" data-mxp-opt="rx"' + (S.rx ? ' checked' : '') + '>Prescriptions</label>'
      + '<label class="mxp-chk"><input type="checkbox" data-mxp-opt="batch"' + (S.batch ? ' checked' : '') + '>Batch and expiry</label>'
      + '<label class="mxp-chk"><input type="checkbox" data-mxp-opt="changes"' + (S.changes ? ' checked' : '') + '>Removed and amended doses, with reasons</label>'
      + '<span class="mxp-sub">Photos</span><div class="mxp-g3">' + opt('mxp-ph', 'none', S.photos === 'none', 'None') + opt('mxp-ph', 'thumb', S.photos === 'thumb', 'Thumbnails') + opt('mxp-ph', 'full', S.photos === 'full', 'Full size') + '</div>'
      + '<span class="mxp-sub">Attachments (vet letters, labels)</span><div class="mxp-g2">' + opt('mxp-att', 'links', S.att === 'links', 'Listed with links') + opt('mxp-att', 'files', S.att === 'files', 'Included as files') + '</div>'
      + '</fieldset>'
      + '<div class="mxp-sum" data-k="mxp-sum"><b>' + esc(scopeWords()) + ', ' + esc(spanWords()) + '</b><span class="mxp-sub">' + esc(counts.join(', ')) + '</span></div>'
      + '<fieldset><legend>Download as</legend><div class="mxp-out">'
      + '<button type="button" class="btn" data-mxp-do="pdf">PDF report</button>'
      + '<button type="button" class="btn" data-mxp-do="csv">CSV spreadsheet</button>'
      + '<button type="button" class="btn" data-mxp-do="zip">Inspector pack (ZIP)</button></div></fieldset>'
      + '<p class="mxp-msg" data-mxp-msg role="status" aria-live="polite"></p>'
      + '<div class="mxp-holds"><b>The inspector pack holds</b><span>medicines-report.html (open it and print to PDF)</span><span>medicines.csv</span>'
      + '<span>photos/ and attachments/, each file named date-name-medicine</span><span>about.txt: who made it, when, and the filters used</span>'
      + '<span data-k="mxp-size">Estimated size: ' + esc(estimate(fl)) + '</span></div>'
      + '</div></div>';
  }
  function say(t) { var m = panel && panel.querySelector('[data-mxp-msg]'); if (m) m.textContent = t || ''; }
  function onChange(e) {
    var t = e.target;
    if (t.name === 'mxp-who') { S.scope = t.value; if (S.scope === 'dog' && S.fixedDog) S.dog = S.fixedDog; }
    else if (t.name === 'mxp-ph') S.photos = t.value;
    else if (t.name === 'mxp-att') S.att = t.value;
    else if (t.hasAttribute('data-mxp-dog')) S.dog = t.value;
    else if (t.hasAttribute('data-mxp-from')) { S.from = t.value; S.range = ''; }
    else if (t.hasAttribute('data-mxp-to')) { S.to = t.value; S.range = ''; }
    else if (t.hasAttribute('data-mxp-opt')) S[t.getAttribute('data-mxp-opt')] = t.checked;
    else return;
    draw();
  }
  function onClick(e) {
    var b = e.target.closest && e.target.closest('[data-mxp-close],[data-mxp-range],[data-mxp-do]'); if (!b || busy) return;
    if (b.hasAttribute('data-mxp-close')) { close(); return; }
    if (b.hasAttribute('data-mxp-range')) { var r = S.E.quickRange(b.getAttribute('data-mxp-range'), S.today); S.range = b.getAttribute('data-mxp-range'); S.from = r.from; S.to = r.to; draw(); return; }
    if (S.scope === 'dog' && !S.dog) { say('Choose ' + sp().a + ' first.'); return; }
    var what = b.getAttribute('data-mxp-do');
    if (what === 'csv') csv(); else if (what === 'pdf') pdf(); else if (what === 'zip') zip();
  }

  /* ---- names ---------------------------------------------------------------------------------------------------- */
  function base() {
    var dog = S.scope === 'dog' && S.dog ? S.E.fileName('', dogName(S.dog), '', 'x').replace(/\.x$/, '') : 'all';
    if (!dog || dog === 'file') dog = 'dog';
    return 'medicines_' + dog + '_' + (S.from || 'start') + '_' + (S.to || S.today);
  }
  function extOf(f) {
    var m = /\.([A-Za-z0-9]{1,5})$/.exec(f.name || '');
    if (m) return m[1].toLowerCase();
    return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' }[f.mime] || 'bin';
  }
  /** ZIP entry names for every file, unique: photos/<date>_<dog>_<medicine>.<ext>, attachments/... (-2, -3 when the same). */
  function names(fl) {
    var used = {}, out = { photos: [], atts: [] };
    function one(dir, x, ext) { var n = S.E.fileName(x.date, x.dog, x.product, ext), stem = n.replace(/\.[^.]+$/, ''), k = 2; while (used[dir + n]) n = stem + '-' + (k++) + '.' + ext; used[dir + n] = 1; return dir + n; }
    fl.photos.forEach(function (x) { out.photos.push(one('photos/', x, S.photos === 'thumb' ? 'jpg' : extOf(x.f))); });
    fl.atts.forEach(function (x) { out.atts.push(one('attachments/', x, extOf(x.f))); });
    return out;
  }

  /* ---- outputs -------------------------------------------------------------------------------------------------- */
  function csvText(sel, fl, nm) {
    var map = {};
    fl.photos.forEach(function (x, i) { map[x.id + '|' + x.f.file_id] = S.photos === 'none' ? x.f.name : nm.photos[i]; });
    fl.atts.forEach(function (x, i) { if (x.for === 'dose') map[x.id + '|' + x.f.file_id] = nm.atts[i]; });
    return S.E.toCsv(sel, { proofName: function (d, f) { return map[d.id + '|' + f.file_id] || f.name || f.file_id; } });
  }
  function csv() {
    var sel = selection(), fl = filesOf(sel), nm = names(fl);
    (ctx().saveBlob || saveBlob)(new Blob([csvText(sel, fl, nm)], { type: 'text/csv;charset=utf-8' }), base() + '.csv');
    say('Downloaded ' + sel.doses.length + ' dose' + (sel.doses.length === 1 ? '' : 's') + ' as CSV.');
  }
  function saveBlob(b, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  function blobBytes(b) { return b.arrayBuffer ? b.arrayBuffer().then(function (ab) { return new Uint8Array(ab); }) : new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(new Uint8Array(r.result)); }; r.readAsArrayBuffer(b); }); }
  /** A small JPEG of a picture (longest side px), or null when the browser cannot draw it. */
  function shrink(blob, px) {
    if (!root.createImageBitmap) return Promise.resolve(null);
    return createImageBitmap(blob).then(function (im) {
      var k = Math.min(1, px / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      var g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/jpeg', 0.8); });
    }).catch(function () { return null; });
  }
  function dataUrl(blob) { return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result)); }; r.onerror = function () { ok(''); }; r.readAsDataURL(blob); }); }
  function fetchFile(x) {
    var id = str(x.f.drive_file_id), get = ctx().driveBlob;
    if (!id) return Promise.reject(new Error(x.f.url ? 'a web link, not a stored file' : 'no stored file'));
    if (typeof get !== 'function') return Promise.reject(new Error('not signed in'));
    return get(id);
  }

  /** The report page (board 2). imgs: dose id + file id -> image src (a data URL for printing, a photos/ path in the pack).
      forPack: no print-on-open script, and the attachments name their place in the ZIP. */
  function reportHtml(sel, fl, nm, imgs, forPack, now) {
    var c = ctx(), oneDog = S.scope === 'dog' && S.dog, dogN = oneDog ? dogName(S.dog) : '', chip = oneDog ? chipOf(S.dog, sel.doses[0] && sel.doses[0].chip) : '';
    var n = sel.counts, given = (n.given || 0) + (n.imported || 0), made = now || new Date();
    var madeAt = S.E.londonDay(made) ? dmy(S.E.londonDay(made)) + ' ' + new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true }).format(made) : '';
    var attRef = {}; fl.atts.forEach(function (x, i) { (attRef[x.for + x.id] = attRef[x.for + x.id] || []).push('A' + (i + 1)); });
    var drive = function (f) { return f.drive_file_id ? 'https://drive.google.com/file/d/' + encodeURIComponent(f.drive_file_id) + '/view' : (/^https:\/\//.test(f.url) ? f.url : ''); };
    var tile = function (num, word) { return '<div class="tile"><b>' + num + '</b><span>' + esc(word) + '</span></div>'; };
    var tiles = tile(given, 'doses given') + tile(n.removed || 0, 'removed') + tile(n.amended || 0, 'amended') + (S.rx ? tile(sel.prescriptions.length, 'prescriptions') : '')
      + (n.not_given ? tile(n.not_given, 'not given') : '') + (n.late ? tile(n.late, 'given late') : '');
    var rx = S.rx ? '<h2>Prescriptions</h2>' + (sel.prescriptions.length ? '<table><thead><tr><th>Issued</th>' + (oneDog ? '' : '<th>Dog</th>') + '<th>Vet</th><th>Medicine</th><th>Dose</th><th>Days</th><th>Proof</th></tr></thead><tbody>'
      + sel.prescriptions.map(function (p) { return '<tr><td>' + esc(p.from_date) + '</td>' + (oneDog ? '' : '<td>' + esc(p.dog) + '</td>') + '<td>' + esc(p.prescriber) + '</td><td>' + esc(p.product) + '</td><td>' + esc(p.dose || p.instructions) + '</td><td>' + esc(p.days) + '</td><td>' + esc((attRef['prescription' + p.id] || []).join(', ')) + '</td></tr>'; }).join('')
      + '</tbody></table>' : '<p class="none">No prescriptions in this range.</p>') : '';
    var head = '<tr><th>Date</th><th>Time</th>' + (oneDog ? '' : '<th>Dog</th>') + '<th>Medicine</th><th>Dose</th><th>Route</th>' + (S.batch ? '<th>Batch / expiry</th>' : '') + '<th>Given by</th>' + (S.photos !== 'none' ? '<th>Photo</th>' : '') + '</tr>';
    var rows = sel.doses.map(function (d) {
      var struck = d.status === 'removed' || d.status === 'amended', note = '';
      if (d.status === 'removed') note = '<b class="st">REMOVED</b> ' + esc(dm(d.changed_on)) + (d.changed_by ? ' by ' + esc(d.changed_by) : '') + ': ' + esc(d.reason || 'no reason given');
      else if (d.status === 'amended') note = '<b class="st">AMENDED</b> ' + esc(dm(d.changed_on)) + (d.changed_by ? ' by ' + esc(d.changed_by) : '') + ': ' + esc(d.reason || 'no reason given') + ' (replaced by the corrected record)';
      else if (d.status === 'not_given') note = '<b class="st">NOT GIVEN</b>: ' + esc(d.reason);
      else {
        if (d.corrects_id && d.amends) {
          var ch = [];
          if (d.amends.dose !== d.dose) ch.push('dose ' + esc(d.amends.dose || '-') + ' to ' + esc(d.dose || '-'));
          if (d.amends.product !== d.product) ch.push('medicine ' + esc(d.amends.product || '-') + ' to ' + esc(d.product || '-'));
          if (d.amends.date !== d.date) ch.push('date ' + esc(d.amends.date) + ' to ' + esc(d.date));
          note = '<b class="st">AMENDED</b> ' + (ch.join(', ') || 'details') + (hn(d.change_reason) ? ': ' + esc(hn(d.change_reason)) : '');
        }
        if (d.late) note += (note ? '<br>' : '') + '<b class="st">LATE</b>' + (d.reason ? ': ' + esc(d.reason) : '');
        if (d.status === 'imported') note += (note ? '<br>' : '') + '<span class="mut">Imported' + (d.source ? ' (' + esc(d.source.replace(/^import:\s*/i, '')) + ')' : '') + '</span>';
      }
      var s = function (v) { return struck ? '<s>' + esc(v) + '</s>' : esc(v); };
      var photo = '';
      if (S.photos !== 'none') photo = '<td>' + d.proof.filter(isPhoto).map(function (f) { var src = imgs[d.id + '|' + f.file_id]; return src ? '<img class="ph" src="' + esc(src) + '" alt="">' : ''; }).join('') + '</td>';
      var time = /T(\d{2}:\d{2})/.exec(d.planned_at || '');
      return '<tr data-status="' + esc(d.status) + '" data-id="' + esc(d.id) + '"' + (struck ? ' class="struck"' : '') + '><td>' + s(d.date) + '</td><td>' + s(time ? time[1] : '') + '</td>'
        + (oneDog ? '' : '<td>' + s(d.dog) + '</td>') + '<td>' + s(d.product) + (note ? '<br>' + note : '') + '</td><td>' + s(d.dose) + '</td><td>' + s(d.route) + '</td>'
        + (S.batch ? '<td>' + s([d.batch, d.use_by].filter(Boolean).join(' / ')) + '</td>' : '') + '<td>' + esc(d.given_by) + '</td>' + photo + '</tr>';
    }).join('');
    var atts = fl.atts.length ? '<h2>Attachments</h2><ul class="att">' + fl.atts.map(function (x, i) {
      var link = drive(x.f);
      return '<li>A' + (i + 1) + ' ' + esc((typeof BLDFileName !== 'undefined' ? BLDFileName.shown(x.f.name) : x.f.name) || 'file') + (x.date ? ', ' + esc(x.date) : '') + (x.f.mime ? ', ' + esc(x.f.mime === 'application/pdf' ? 'PDF' : x.f.mime) : '')
        + (link ? ': <a href="' + esc(link) + '">open in Drive</a>' : '') + (forPack || S.att === 'files' ? ' · in the ZIP as ' + esc(nm.atts[i]) : '') + '</li>';
    }).join('') + '</ul>' : '';
    var filters = [oneDog ? dogN : 'All dogs', (S.from || 'start') + ' to ' + (S.to || S.today), S.changes ? 'removed and amended shown' : 'removed and amended left out',
      'photos ' + ({ none: 'none', thumb: 'thumbnails', full: 'full size' })[S.photos]].join(' · ');
    var CSS = '@page{size:A4;margin:14mm 12mm 16mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10pt system-ui,sans-serif;color:#615A53}}'
      + 'body{font:12pt/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:#2C2C2A;background:#FFFFFF;margin:16px}'
      + '.top{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #2C2C2A;padding-bottom:10px;margin-bottom:12px}h1{margin:0 0 4px;font-size:18pt}'
      + '.right{text-align:right;color:#615A53}.right span,.left span{display:block}h2{font-size:14pt;margin:16px 0 6px}'
      + '.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.tile{border:1px solid #C7C0B4;border-radius:6px;padding:6px 8px}.tile b{display:block;font-size:16pt}.tile span{color:#615A53}'
      + 'table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:4px;border-bottom:1px solid #C7C0B4}th{border-bottom:1px solid #2C2C2A}thead{display:table-header-group}tr{break-inside:avoid}'
      + 'tr.struck td{color:#615A53}.st{font-weight:700;color:#894C01}.mut{color:#615A53}.ph{width:48px;height:48px;object-fit:cover;border-radius:4px;margin:0 4px 4px 0}'
      + '.att{padding-left:18px}.foot{margin-top:18px;border-top:1px solid #C7C0B4;padding-top:6px;color:#615A53;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.none{color:#615A53}'
      + '@media print{body{margin:0}.noprint{display:none}}';
    return '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Medicines record ' + esc(oneDog ? dogN : 'all dogs') + ' ' + esc(S.from) + ' to ' + esc(S.to || S.today) + '</title><style>' + CSS + '</style></head><body>'
      + '<div class="top"><div class="left"><h1>Medicines record</h1><span>' + esc([oneDog ? dogN : 'All dogs', chip ? 'microchip ' + chip : '', spanWords()].filter(Boolean).join(' · ')) + '</span></div>'
      + '<div class="right">' + (str(c.kennel) ? '<span>' + esc(c.kennel) + '</span>' : '') + '<span>Made ' + esc(madeAt) + (str(c.who) ? ' by ' + esc(c.who) : '') + '</span></div></div>'
      + '<div class="tiles">' + tiles + '</div>' + rx
      + '<h2>Doses</h2>' + (rows ? '<table><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>' : '<p class="none">No doses in this range.</p>')
      + atts
      + '<div class="foot"><span>Filters: ' + esc(filters) + '</span><span>Nothing on this record has been deleted; changes are new dated rows.</span></div>'
      + (forPack ? '' : '<script>window.addEventListener("load",function(){setTimeout(function(){window.print();},400);});<\/script>')
      + '</body></html>';
  }

  function pdf() {
    var sel = selection(), fl = filesOf(sel), nm = names(fl), want = S.photos !== 'none' && fl.photos.length;
    root.__medsPrint = '';
    var w = root.open('meds-print.html', '_blank');
    var finish = function (imgs) {
      var html = reportHtml(sel, fl, nm, imgs, false);
      if (w && !w.closed) { root.__medsPrint = html; try { w.location.reload(); } catch (x) { /* it reads the report as it opens */ } say('Opened the report to print. In the print window choose Save as PDF.'); }
      else { (ctx().saveBlob || saveBlob)(new Blob([html], { type: 'text/html' }), base() + '.html'); say('Pop-ups are blocked, so the report was downloaded: open it and print to PDF.'); }
    };
    if (!want) { finish({}); return; }
    busy = true; var imgs = {}, done = 0;
    say('Fetching ' + fl.photos.length + ' photo' + (fl.photos.length === 1 ? '' : 's') + '… 0/' + fl.photos.length);
    fl.photos.reduce(function (p, x) {
      return p.then(function () {
        return fetchFile(x).then(function (b) { return shrink(b, 240).then(function (s) { return dataUrl(s || b); }); })
          .then(function (u) { if (u) imgs[x.id + '|' + x.f.file_id] = u; }, function () {})
          .then(function () { done++; say('Fetching ' + fl.photos.length + ' photos… ' + done + '/' + fl.photos.length); });
      });
    }, Promise.resolve()).then(function () { busy = false; finish(imgs); });
  }

  function zip() {
    var sel = selection(), fl = filesOf(sel), nm = names(fl), c = ctx(), now = new Date(), files = [], missing = [], imgs = {};
    var photos = S.photos === 'none' ? [] : fl.photos, total = photos.length + fl.atts.length, done = 0;
    busy = true;
    var step = function () { done++; say('Fetching ' + total + ' file' + (total === 1 ? '' : 's') + '… ' + done + '/' + total); };
    if (total) say('Fetching ' + total + ' file' + (total === 1 ? '' : 's') + '… 0/' + total);
    var jobs = photos.map(function (x, i) { return { x: x, name: nm.photos[i], photo: true }; }).concat(fl.atts.map(function (x, i) { return { x: x, name: nm.atts[i], photo: false }; }));
    return jobs.reduce(function (p, j) {
      return p.then(function () {
        return fetchFile(j.x).then(function (b) {
          if (!(j.photo && S.photos === 'thumb')) return b;
          // a picture this browser cannot draw (e.g. HEIC) goes in as it is, under its own file ending
          return shrink(b, 800).then(function (s) { if (!s) j.name = j.name.replace(/\.jpg$/, '.' + extOf(j.x.f)); return s || b; });
        })
          .then(blobBytes)
          .then(function (bytes) { files.push({ name: j.name, bytes: bytes, date: now }); if (j.photo) imgs[j.x.id + '|' + j.x.f.file_id] = j.name; },
            function (err) { missing.push('not included: ' + (j.x.f.name || j.name) + ' (' + ((err && err.message) || 'could not be fetched') + ')'); })
          .then(step);
      });
    }, Promise.resolve()).then(function () {
      var about = S.E.about(sel, c.who, now).replace(/\r\n$/, '')
        + '\r\n\r\nThere is no PDF in this pack: open medicines-report.html in a browser and print it to PDF.'
        + '\r\nPhotos: ' + ({ none: 'none', thumb: 'thumbnails', full: 'full size' })[S.photos] + '. Attachments: always included as files.'
        + (missing.length ? '\r\n\r\n' + missing.join('\r\n') : '') + '\r\n';
      var head = [
        { name: 'medicines-report.html', bytes: reportHtml(sel, fl, nm, imgs, true, now), date: now },
        { name: 'medicines.csv', bytes: csvText(sel, fl, nm), date: now },
        { name: 'about.txt', bytes: about, date: now }];
      var out = S.E.zipStore(head.concat(files));
      (c.saveBlob || saveBlob)(new Blob([out], { type: 'application/zip' }), base() + '.zip');
      busy = false;
      say('Downloaded the inspector pack: ' + sel.doses.length + ' dose' + (sel.doses.length === 1 ? '' : 's') + ', ' + files.length + ' file' + (files.length === 1 ? '' : 's') + (missing.length ? ', ' + missing.length + ' not included (named in about.txt)' : '') + '.');
      return out;
    }, function (e) { busy = false; say('The pack was not made: ' + ((e && e.message) || 'try again') + '.'); });
  }

  root.BLDMedsExportUI = { setContext: setContext, open: open, close: close, _state: function () { return S; }, _report: function () { var sel = selection(), fl = filesOf(sel); return reportHtml(sel, fl, names(fl), {}, false); } };
}(typeof window !== 'undefined' ? window : this));
