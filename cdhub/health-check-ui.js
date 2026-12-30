/*!
 * BLDHealthCheckUI - one dog's health check panel (3 Dec 2026; per-dog health check PR 2). Loaded on first open, never on
 * the hub's first load. The logic is BLDHealthCheck (health-check.js, loaded with it).
 *   BLDHealthCheckUI.open({dogId})   the panel for one dog: "All fine: save" in one tap; "Something's not right" shows the
 *                                    points (all ticked = normal; untick one = not normal), then a note (needed) and Take
 *                                    photo / Choose file, shown only once a point is unticked
 *   BLDHealthCheckUI.setContext(fn)  optional: () -> {T, dogs, today, send, rid, pqAdd, owner, roomName, photoWaits}; by
 *                                    default the hub's own (T, CD.dogs, todayISO, sinkSend, sinkRid, pqAdd). photoWaits false:
 *                                    the page cannot send a photo after a save that waited (the staff page), so it says so
 *   BLDHealthCheckUI.delivered(item, j)  a save that waited on this phone has gone: its photos join the saved row (for the
 *                                    page's hubDelivered to call)
 * The save is health_check_all for that dog (add_site), as the one-tap round. A photo goes through the photo outbox
 * (pqAdd: file_add, then a link from the check_log row, role evidence). Escape or the close button closes it.
 */
(function (root) {
  'use strict';
  var GET = null, panel = null, S = null, CSS_ID = 'hck-css', PROOF_KEY = 'cdhub.health.proof';
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var NEED_NOTE = 'Say what is not normal and what was done.';
  var PDF_MAX_B64 = 1800000;
  /* this file's own folder, so health-check.js loads from the hub and from the staff page (cdhub/staff/) alike */
  var BASE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^\/]*$/, '') : '';

  function str(v) { return String(v == null ? '' : v).trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function longDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return ''; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return DAYS[d.getUTCDay()] + ' ' + (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1]; }
  function hhmm(iso) { try { return new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true }).format(iso ? new Date(iso) : new Date()); } catch (e) { return ''; } }

  /* the hub's own context, when no other is set */
  function hubCtx() {
    var w = root, owner = false;
    try { owner = !!w.TOKEN && !w.SINK_GOOGLE_NO && typeof w.hubGoogleOk === 'function' && !!w.hubGoogleOk(); } catch (e) { owner = false; }
    return { T: w.T || {}, dogs: (w.CD && w.CD.dogs) || [], today: typeof w.todayISO === 'function' ? w.todayISO() : new Date().toISOString().slice(0, 10),
      send: w.sinkSend, rid: w.sinkRid, pqAdd: w.pqAdd, owner: owner,
      roomName: function (r) { return w.BLDOccupancy && w.BLDOccupancy.roomName ? w.BLDOccupancy.roomName(r) : str(r && r.code); } };
  }
  function ctx() { var c = typeof GET === 'function' ? GET() : GET; return c || hubCtx(); }
  function setContext(g) { GET = g; }
  function lib() {
    if (root.BLDHealthCheck) return Promise.resolve(root.BLDHealthCheck);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = (typeof BLDVer === 'object' && BLDVer ? BLDVer.src(BASE + 'health-check.js') : BASE + 'health-check.js');
      s.onload = function () { root.BLDHealthCheck ? ok(root.BLDHealthCheck) : no(new Error('health-check.js')); };
      s.onerror = function () { no(new Error('health-check.js')); };
      document.head.appendChild(s);
    });
  }
  /** The owner's rule row in force today (BLD-breeding_rule: rule_key, value, effective_from), or ''. */
  function rule(T, key, day) {
    var best = null;
    (T['BLD-breeding_rule.csv'] || []).forEach(function (r) {
      if (str(r.rule_key) !== key) return;
      var f = str(r.effective_from).slice(0, 10);
      if (f && f > day) return;
      if (!best || f >= str(best.effective_from).slice(0, 10)) best = r;
    });
    return best ? str(best.value) : '';
  }
  function healthType(T, day) {
    var types = T['BLD-check_type.csv'] || [], R = root.BLDCheckRules;
    if (R && R.typeInForce) return R.typeInForce(types, 'health_check_all', day);
    var best = null;   /* no rules helper on this page (the staff page): the row in force, as BLDCheckRules.typeInForce */
    types.forEach(function (t) { var f = str(t.effective_from); if (str(t.type_key) === 'health_check_all' && f && f <= day && (!best || f >= str(best.effective_from))) best = t; });
    return best && str(best.active).toLowerCase() === 'false' ? null : best;
  }

  function css() {
    if (document.getElementById(CSS_ID)) return;
    var st = document.createElement('style'); st.id = CSS_ID;
    st.textContent = [
      '.hck{position:fixed;inset:0;z-index:950;display:flex;justify-content:center;align-items:flex-start;overflow-y:auto;padding:12px;background:color-mix(in srgb,var(--ink) 40%,transparent)}',
      '.hck-in{width:100%;max-width:560px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius);font-size:var(--fs-body);box-sizing:border-box}',
      '.hck-h{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}.hck-h h2{margin:0;font-size:var(--fs-head);min-width:0;overflow-wrap:anywhere}',
      '.hck-h .btn{min-height:44px;min-width:44px;flex:none}',
      '.hck-b{display:flex;flex-direction:column;gap:14px;padding:16px}',
      '.hck-sub{font-size:var(--fs-small);color:var(--muted)}.hck-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline}',
      '.hck .btn{min-height:44px}.hck-fine{min-height:56px;font-weight:600;justify-content:center;width:100%}',
      '.hck details{border:1px solid var(--line);border-radius:var(--radius);padding:0 12px}.hck summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:600}',
      '.hck details p{margin:0 0 10px;font-size:var(--fs-small);white-space:pre-line}.hck details a{display:inline-flex;align-items:center;min-height:44px;margin-bottom:6px}',
      '.hck-pts{display:grid;grid-template-columns:1fr;gap:6px}@media(min-width:520px){.hck-pts{grid-template-columns:1fr 1fr}}',
      '.hck-pt{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;align-items:start;border:1px solid var(--line);border-radius:var(--radius);padding:10px 12px;min-height:44px;cursor:pointer}',
      '.hck-pt input{width:22px;height:22px;margin:1px 0 0;grid-row:span 2}.hck-pt span{grid-column:2;font-size:var(--fs-small);color:var(--muted)}',
      '.hck-pt.off{border-color:var(--ljr-3);background:var(--ljr-3-tint)}',
      '.hck textarea{width:100%;min-height:88px;box-sizing:border-box;font:inherit;font-size:var(--fs-input);color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:10px}',
      '.hck-files{display:flex;flex-direction:column;gap:6px}.hck-file{display:flex;align-items:center;gap:8px;font-size:var(--fs-small);min-width:0}.hck-file span{flex:1;min-width:0;overflow-wrap:anywhere}',
      '.hck-acts{display:flex;flex-wrap:wrap;gap:8px}.hck-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
      '.hck-msg{margin:0;min-height:1.5em;font-size:var(--fs-small)}',
      '@media print{.hck{display:none!important}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /** Open the panel for one dog. Resolves the panel element. */
  function open(o) {
    o = o || {};
    retryProofs();   // photos kept from an earlier visit, waiting for an approved row
    return lib().then(function (H) {
      css();
      var c = ctx(), T = c.T || {}, today = str(c.today), dog = (c.dogs || []).filter(function (d) { return d && d.id === o.dogId; })[0] || { id: str(o.dogId), name: '' };
      var area = dog.area_id ? (T['BLD-area.csv'] || []).filter(function (a) { return a.id === dog.area_id; })[0] : null;
      var pts = H.points(T['BLD-check_field.csv'] || [], today);
      S = { H: H, dog: dog, room: area && c.roomName ? str(c.roomName(area)) : '', today: today, points: pts, normal: {}, open: false, files: [], note: '', msg: '', busy: false, done: false,
        sop: rule(T, 'health.sop_text', today), video: rule(T, 'health.video_url', today), owner: !!c.owner };
      pts.forEach(function (p) { S.normal[p.key] = true; });
      draw();
      document.addEventListener('keydown', onKey, true);
      var b = panel && panel.querySelector('[data-hck-close]'); if (b) b.focus();
      return panel;
    });
  }
  function close() { if (panel) panel.remove(); panel = null; S = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && panel && !(S && S.busy)) { e.preventDefault(); close(); } }
  function notNormal() { return S.points.filter(function (p) { return !S.normal[p.key]; }).map(function (p) { return p.key; }); }

  function draw() {
    if (!panel) {
      panel = document.createElement('div'); panel.className = 'hck noprint'; panel.setAttribute('data-k', 'health-check');
      panel.addEventListener('click', onClick); panel.addEventListener('change', onChange); panel.addEventListener('input', onInput);
      document.body.appendChild(panel);
    }
    var off = notNormal(), n = S.points.length, safeVideo = /^https:\/\//i.test(S.video) ? S.video : '';
    var h = '<div class="hck-in" role="dialog" aria-modal="true" aria-labelledby="hckT"><div class="hck-h"><button type="button" class="btn" data-hck-close aria-label="Close">×</button>'
      + '<h2 id="hckT">' + esc(S.dog.name || 'Dog') + ': health check</h2></div><div class="hck-b">'
      + (S.room ? '<div class="hck-row"><span class="hck-sub" data-k="hck-room">Room: ' + esc(S.room) + '</span></div>' : '')
      + '<div class="hck-row"><b data-k="hck-day">Check for ' + esc(longDay(S.today)) + '</b><span class="hck-sub" data-k="hck-who">Done by ' + (S.owner ? 'Owner' : 'Staff') + '</span></div>';
    if (S.sop || safeVideo) h += '<details data-k="hck-about"><summary>About this check</summary>' + (S.sop ? '<p>' + esc(S.sop) + '</p>' : '')
      + (safeVideo ? '<a href="' + esc(safeVideo) + '" target="_blank" rel="noopener">Watch the video</a>' : '') + '</details>';
    if (!S.open) {
      h += '<button type="button" class="btn hck-fine" data-hck-fine' + (S.busy || S.done ? ' disabled' : '') + '>All fine: save</button>'
        + '<button type="button" class="btn" data-hck-flag aria-expanded="false"' + (S.busy || S.done ? ' disabled' : '') + '>Something\'s not right</button>';
    } else {
      h += '<p class="hck-sub" data-k="hck-count">' + (n - off.length) + ' of ' + n + ' normal. Untick any point that is not normal.</p><div class="hck-pts" data-k="hck-points">'
        + S.points.map(function (p) {
          return '<label class="hck-pt' + (S.normal[p.key] ? '' : ' off') + '"><input type="checkbox" data-hck-pt="' + esc(p.key) + '"' + (S.normal[p.key] ? ' checked' : '') + (S.done ? ' disabled' : '') + '><b>' + esc(p.label) + '</b>'
            + (p.hint ? '<span>' + esc(p.hint) + '</span>' : '') + '</label>'; }).join('') + '</div>';
      if (off.length) {
        h += '<label class="hck-sub" for="hckNote">Notes (needed): what is not normal, what you did, who you told</label>'
          + '<textarea id="hckNote" data-hck-note' + (S.done ? ' disabled' : '') + '>' + esc(S.note) + '</textarea>'
          + '<div class="hck-acts" data-k="hck-photo"><label class="btn">Take photo<input type="file" class="hck-sr" data-hck-file accept="image/*" capture="environment"></label>'
          + '<label class="btn">Choose file<input type="file" class="hck-sr" data-hck-file accept="image/*,application/pdf"></label></div>';
      }
      h += (S.files.length ? '<div class="hck-files" data-k="hck-files">' + S.files.map(function (f, i) {
            return '<div class="hck-file"><span>' + esc(f.name) + '</span><button type="button" class="btn" data-hck-rm="' + i + '" aria-label="Remove ' + esc(f.name) + '">Remove</button></div>'; }).join('') + '</div>' : '')   /* the photos stay in view, and are sent, even once every point is ticked back */
        + '<div class="hck-acts"><button type="button" class="btn" data-hck-back' + (S.busy || S.done ? ' disabled' : '') + '>Back</button>'
        + '<button type="button" class="btn" data-hck-save' + (S.busy || S.done ? ' disabled' : '') + '>' + (off.length ? 'Save check' : 'All fine: save') + '</button></div>';
    }
    h += '<p class="hck-msg" role="status" data-hck-msg>' + esc(S.msg) + '</p></div></div>';
    panel.innerHTML = h;
  }
  function say(t) { S.msg = t; var m = panel && panel.querySelector('[data-hck-msg]'); if (m) m.textContent = t; }

  /* ---- files: a photo shrunk to a JPEG (at most 1600 px), a PDF as it is ---------------------------------------------- */
  function readB64(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { var u = String(r.result || ''); ok(u.slice(u.indexOf(',') + 1)); }; r.onerror = no; r.readAsDataURL(file); }); }
  function photoB64(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var P = root.BLDEvidencePhoto, w = img.naturalWidth, h = img.naturalHeight, b64;
          if (P && P.toJpeg) b64 = P.toJpeg(img, w, h);
          else { var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0); var u = c.toDataURL('image/jpeg', 0.75); b64 = u.slice(u.indexOf(',') + 1); }
          URL.revokeObjectURL(url); ok(b64);
        } catch (e) { URL.revokeObjectURL(url); no(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('unreadable')); };
      img.src = url;
    });
  }
  function addFile(file) {
    var pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    say('Reading ' + (file.name || 'the file') + '…');
    return (pdf ? readB64(file) : photoB64(file)).then(function (b64) {
      if (pdf && b64.length > PDF_MAX_B64) { say('That PDF is too big to keep (about 1.3 MB at most).'); return; }
      var name = pdf ? (file.name || 'health-check.pdf') : String(file.name || 'health-check').replace(/\.[^.]+$/, '') + '.jpg';
      S.files.push({ name: name, fields: { kind: pdf ? 'upload' : 'photo', mime: pdf ? 'application/pdf' : 'image/jpeg', data_base64: b64, name: name, taken_on: S.today, source: 'Health check' } });
      S.msg = ''; draw();
    }, function () { say('That file could not be read here. Take a photo instead, or choose a JPEG, PNG or PDF.'); });
  }

  /* ---- saving ------------------------------------------------------------------------------------------------------ */
  function keepProof(rid, files) {
    try { var all = JSON.parse(localStorage.getItem(PROOF_KEY) || '{}'); all[rid] = { date: S.today, files: files }; localStorage.setItem(PROOF_KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }
  function jobId(rid, i) { return rid ? 'pq' + String(rid).toLowerCase().replace(/[^a-z0-9]/g, '') + 'h' + i : undefined; }   // the same photo of the same save always has the same outbox id
  function linkFiles(c, id, date, files, rid) {
    if (!c.pqAdd) return;
    files.forEach(function (f, i) { c.pqAdd({ id: jobId(rid, i), fromTable: 'check_log', fromId: id, area: '', slot: '', th: '', date: date, file: f }); });
  }
  /* A row waiting for the owner's approval is not in the records yet, so a link to it is refused. Its photos wait for it in
     the page's photo outbox (awaits) and join it once approved: never dropped (the owner 17 Dec 2026). true only once every
     photo is in the device's store (a job held in memory only, j.mem, or no job back, is not kept: Bugbot, PR 1444). */
  var WAITS = ' Photo waiting to send (kept on this device).', NOT_KEPT = ' The photo could not be kept on this device: add it to the record once it is approved.';
  function waitFiles(c, id, date, files, rid) {
    if (!c.pqAdd || !id || !files.length) return Promise.resolve(false);
    return Promise.all(files.map(function (f, i) { return c.pqAdd({ id: jobId(rid, i), fromTable: 'check_log', awaits: [id], area: '', slot: '', th: '', date: date, file: f }); }))
      .then(function (js) { return js.every(function (j) { return j && typeof j === 'object' && !j.mem; }); }, function () { return false; });
  }
  function save(fine) {
    var c = ctx(), T = c.T || {}, type = healthType(T, S.today);
    var off = fine ? [] : notNormal();
    var built = S.H.buildSave({ dogId: S.dog.id, checkTypeId: type && type.id, notNormal: off, note: S.note, points: S.points, today: S.today });
    if (built.error) { say(built.error); var t = panel && panel.querySelector('[data-hck-note]'); if (t && off.length) t.focus(); return Promise.resolve(); }
    if (typeof c.send !== 'function' || typeof c.rid !== 'function') { say('Saving is not set up on this page.'); return Promise.resolve(); }
    /* the photos go with any save, concern or all fine (17 Dec 2026: ticking back to normal dropped them silently) */
    var files = S.files.map(function (f) { return f.fields; }), rid = c.rid(), mine = S;   // a late photo line is written only to this check (Bugbot, PR 1444)
    S.busy = true; draw(); say('Saving… (can take up to a minute)');
    return Promise.resolve(c.send({ table: 'check_log', action: built.action, fields: built.fields, request_id: rid })).then(function (r) {
      S.busy = false;
      if (r && r.ok && r.result) {
        var res = r.result, at = res.at || new Date().toISOString();
        S.done = true;
        if (res.id) (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push({ id: res.id, check_type_id: built.fields.check_type_id, subject_id: '', covered_ids: res.covered_ids != null ? res.covered_ids : (built.fields.exceptions ? '' : S.dog.id),
          exceptions: res.exceptions != null ? res.exceptions : (built.fields.exceptions || ''), outcome: built.fields.outcome, how_recorded: built.fields.how_recorded, taken_at: at, taken_by: res.who || '', _queued: res.status === 'queued' });
        var queued = res.status === 'queued';
        if (res.id && files.length && !queued) linkFiles(c, res.id, S.today, files, rid);
        draw();
        if (queued && files.length) {   // the line says kept only once the photo is in the device's store
          say('Sent, waiting for approval. Keeping the photo\u2026');
          return waitFiles(c, res.id, S.today, files, rid).then(function (ok) { if (S === mine) say('Sent, waiting for approval.' + (ok ? WAITS : NOT_KEPT)); });
        }
        say(queued ? 'Sent, waiting for approval.' : 'Saved ' + hhmm(at) + (off.length ? ' · concern: ' + built.labels.join(', ') : ' · all fine') + (files.length && res.id ? '. The photo is on its way.' : '.'));
        return;
      }
      if (r && r.ok === false && r.code === 'DUPLICATE') {   /* the photos join the record the script named, never a guessed one, nor one waiting for approval */
        var dup = r.duplicate_of && (T['BLD-check_log.csv'] || []).filter(function (x) { return x.id === r.duplicate_of; })[0], waits = !!(dup && dup._queued);
        S.done = true; if (r.duplicate_of && files.length && !waits) linkFiles(c, r.duplicate_of, S.today, files, rid); draw();
        if (waits && files.length) {
          say('Already in the records. That record is waiting for approval. Keeping the photo\u2026');
          return waitFiles(c, r.duplicate_of, S.today, files, rid).then(function (ok) { if (S === mine) say('Already in the records. That record is waiting for approval.' + (ok ? WAITS : NOT_KEPT)); });
        }
        say('Already in the records.' + (files.length ? (waits ? '' : r.duplicate_of ? ' The photo is on its way to that record.' : ' The photo was not added: add it from that record.') : ''));
        return;
      }
      if (r && r.kept) {
        S.done = true;
        var kept = !files.length || (c.photoWaits !== false && keepProof(r.requestId || rid, files));
        draw();
        say('Waiting on this device. Sends when there\u2019s signal.' + (files.length ? (kept ? ' The photo goes with it.' : (c.photoWaits === false ? ' The photo is not sent with a save that waits: take it again once this is saved.' : ' The photo could not be kept on this device; add it again once it is saved.')) : ''));
        return;
      }
      draw();
      var f = r && r.fields ? Object.keys(r.fields).map(function (k) { return r.fields[k]; }).join(' ') : '';
      say('Not saved: ' + (f || (r && r.message) || 'try again.'));
    }, function () { S.busy = false; draw(); say('Not saved: try again.'); });
  }
  /** A save that waited on this phone has been sent: the photos kept for it join the saved row. */
  function delivered(item, j) {
    var rid = item && item.body && item.body.request_id, all;
    if (!rid || !(j && j.ok && j.result && j.result.id)) return;
    try { all = JSON.parse(localStorage.getItem(PROOF_KEY) || '{}'); } catch (e) { return; }
    var p = all[rid]; if (!p) return;
    if (j.result.status !== 'queued') { linkFiles(ctx(), j.result.id, p.date, p.files || [], rid); proofDone(rid); return; }
    p.waitFor = j.result.id;   // queued: the photos wait for that row; noted on the kept copy, so a later open can try again
    try { localStorage.setItem(PROOF_KEY, JSON.stringify(all)); } catch (e) { /* the copy stays as it was */ }
    keepWaiting(rid, p);
  }
  function proofDone(rid) {   // the kept copy goes only once the photos are stored elsewhere
    try { var all = JSON.parse(localStorage.getItem(PROOF_KEY) || '{}'); delete all[rid]; localStorage.setItem(PROOF_KEY, JSON.stringify(all)); } catch (e) { /* kept for the next try */ }
  }
  /* A kept copy whose photos could only be held in memory (the device store failed) is tried again each time the panel opens
     in a new page visit: handed[] stops a second copy in the same visit, where the memory copy may still send (Bugbot, PR 1444) */
  var handed = {};
  function keepWaiting(rid, p) {
    if (handed[rid]) return; handed[rid] = 1;
    waitFiles(ctx(), p.waitFor, p.date, p.files || [], rid).then(function (ok) { if (ok) proofDone(rid); });
  }
  function retryProofs() {
    var all; try { all = JSON.parse(localStorage.getItem(PROOF_KEY) || '{}'); } catch (e) { return; }
    Object.keys(all).forEach(function (rid) { if (all[rid] && all[rid].waitFor) keepWaiting(rid, all[rid]); });
  }

  /* ---- events ------------------------------------------------------------------------------------------------------ */
  function onClick(e) {
    if (e.target === panel && !S.busy) { close(); return; }
    var b = e.target.closest && e.target.closest('[data-hck-close],[data-hck-fine],[data-hck-flag],[data-hck-back],[data-hck-save],[data-hck-rm]');
    if (!b || b.disabled) return;
    if (b.hasAttribute('data-hck-close')) { if (!S.busy) close(); return; }
    if (b.hasAttribute('data-hck-fine')) { save(true); return; }
    if (b.hasAttribute('data-hck-flag')) { S.open = true; S.msg = ''; draw(); var f = panel.querySelector('[data-hck-pt]'); if (f) f.focus(); return; }
    if (b.hasAttribute('data-hck-back')) { S.open = false; S.msg = ''; S.points.forEach(function (p) { S.normal[p.key] = true; }); S.files = []; draw(); return; }
    if (b.hasAttribute('data-hck-save')) { save(false); return; }
    if (b.hasAttribute('data-hck-rm')) { S.files.splice(+b.getAttribute('data-hck-rm'), 1); draw(); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.hasAttribute('data-hck-pt')) { S.normal[t.getAttribute('data-hck-pt')] = t.checked; setTimeout(function () { if (panel) { draw(); var x = panel.querySelector('[data-hck-pt="' + t.getAttribute('data-hck-pt') + '"]'); if (x) x.focus(); } }, 0); return; }
    if (t.hasAttribute('data-hck-file')) { var fs = Array.prototype.slice.call(t.files || []); t.value = ''; fs.reduce(function (p, f) { return p.then(function () { return addFile(f); }); }, Promise.resolve()); }
  }
  function onInput(e) { if (e.target.hasAttribute('data-hck-note')) S.note = e.target.value; }

  root.BLDHealthCheckUI = { open: open, close: close, setContext: setContext, delivered: delivered, _state: function () { return S; } };
}(typeof self !== 'undefined' ? self : this));
