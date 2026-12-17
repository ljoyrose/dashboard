/* CD Hub: records saved with no reason, to fill in or remove (the owner, 17 Dec 2026: every reason is optional, so the
   ones left blank are listed where they can be filled in later).
   LOADS ON DEMAND: index.html fetches this file the first time "No reason given (N)" is tapped on a dog's Medicines, and
   the staff app's jobs screen the first time it is tapped on a dog scan (its own tables and save line, passed as api);
   never on first open. Listed: a dose not given with no reason, and a Remove / Stop / off-file row whose reason is "No reason
   given". An Amend with no reason is not listed. A batch closed with no reason belongs to no dog: it is listed from the
   stock list (dogId '' lists med_batch only). Nothing is edited or deleted: Fill, Remove and Undo are each a NEW row that
   corrects the one before (corrects_id), as every other medicines change. "Saved" shows only when the save script says
   saved; a save waiting for approval says so; a refusal says why, loudly.
   Remove (a dose not given only; the others have already ended) ends the record with a quick reason or none. A record
   removed here leaves the list and counts as nothing missed. Undo, beside the result, sends a new row restoring it. */
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.BLDBlanks = m;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NO_WHY = 'No reason given';
  var SRC = 'App, no reason list';   // marks a Remove made here, so the ended dose does not come back as a blank
  var PICKS = ['Not needed', 'Not given', 'Entered by mistake'];
  var TABLES = ['dispense', 'med_course', 'prescription'];
  var KIND = { dispense: 'Dose removed', med_course: 'Course stopped', prescription: 'Prescription off file', med_batch: 'Batch closed' };
  var DROP = ['id', 'tenant_id', 'request_id', 'saved_by', 'set_by', 'set_at', 'change_reason', '_queued'];
  function str(v) { return v == null ? '' : String(v).trim(); }

  /** The current rows of one table for one dog: a row another row corrects is not current. */
  function current(rows, dogId) {
    var gone = {};
    rows.forEach(function (r) { if (str(r.corrects_id)) gone[str(r.corrects_id)] = 1; });
    return rows.filter(function (r) { return r && str(r.id) && !gone[str(r.id)] && str(r.subject_id) === dogId && !r._queued; });
  }
  /** Each blank as {table, row, kind: 'not_given' | 'ended', what}. T is the hub's tables by file name; dogId '' = batches. */
  function list(T, dogId) {
    var out = [];
    (dogId ? TABLES : ['med_batch']).forEach(function (t) {
      current((T && T['BLD-' + t + '.csv']) || [], dogId).forEach(function (r) {
        if (t === 'dispense' && str(r.outcome) === 'not_given' && !str(r.end_reason) && !str(r.outcome_reason)) out.push({ table: t, row: r, kind: 'not_given', what: 'Not given' });
        else if (str(r.end_reason) === NO_WHY && str(r.source) !== SRC) out.push({ table: t, row: r, kind: 'ended', what: KIND[t] + (t === 'med_batch' ? ': batch ' + str(r.batch) : '') });
      });
    });
    return out.sort(function (a, b) { return (dateOf(b.row) > dateOf(a.row)) - (dateOf(b.row) < dateOf(a.row)); });
  }
  function dateOf(r) { return str(r.planned_at) || str(r.given_on) || str(r.end_on) || str(r.issued_on) || str(r.start_on) || str(r.received_on); }
  function copy(r) { var f = {}; Object.keys(r).forEach(function (k) { if (DROP.indexOf(k) < 0 && str(r[k]) !== '') f[k] = r[k]; }); return f; }

  /** Fill: the same record, with the reason. */
  function fillFields(b, reason) {
    var f = copy(b.row); f.corrects_id = b.row.id;
    if (b.kind === 'not_given') f.outcome_reason = str(reason); else f.end_reason = str(reason);
    return f;
  }
  /** Remove a dose not given: it ends, with the quick reason or none. */
  function removeFields(b, reason) {
    var f = copy(b.row); f.corrects_id = b.row.id; f.end_reason = str(reason) || NO_WHY; f.source = SRC;
    return f;
  }
  /** Undo a Remove: a new row restoring the dose as it was. */
  function undoFields(removed, orig) {
    var f = copy(orig); f.corrects_id = removed.id; delete f.end_reason;
    return f;
  }
  /** What the save script answered, in words: saved, waiting for approval, kept on this device, or refused. */
  function answer(r, msg) {
    if (r && r.ok && r.result && r.result.id && r.result.status !== 'queued') return { ok: true, id: r.result.id, text: 'Saved' };
    if (r && r.ok && r.result && r.result.status === 'queued') return { wait: true, text: 'Sent: waiting for approval' };
    if (r && r.kept) return { wait: true, text: typeof msg === 'function' ? msg(r) : 'Not sent yet, will retry' };
    return { text: typeof msg === 'function' ? msg(r || {}) : 'Not saved: ' + (str(r && r.message) || 'try again') };
  }

  /* ---- the list on the dog card ----------------------------------------------------------------------------------- */
  /** api (optional; the hub's own helpers by default): {T, send(payload) -> Promise<answer>, msg(r) -> words, esc,
      dmy(date) -> short date, rid() -> request id, done() -> after a change}. */
  function open(btn, dogId, api) {
    var host = btn.nextElementSibling && btn.nextElementSibling.getAttribute('data-k') === 'blk-host' ? btn.nextElementSibling : null;
    if (!host) { host = btn.ownerDocument.createElement('div'); host.setAttribute('data-k', 'blk-host'); btn.insertAdjacentElement('afterend', host); }
    btn.disabled = false; btn.setAttribute('aria-expanded', 'true');
    var G = typeof window !== 'undefined' ? window : {};
    api = api || { T: G.T, esc: G.esc, dmy: G.dmyShort, rid: G.sinkRid, msg: G.sinkMsg, send: async function (p) {   // the hub's own helpers
      if (!G.SINK_RE.test(G.sinkGet(G.SINK_URL_KEY))) await G.saveUrlLoad();
      return G.SINK_RE.test(G.sinkGet(G.SINK_URL_KEY)) ? G.sinkSend(p) : { message: 'needs the save script on this device' };
    } };
    var esc = api.esc, done = {};
    function count() { btn.textContent = NO_WHY + ' (' + list(api.T, dogId).length + ')'; if (api.done) api.done(); }
    function draw() {
      var items = list(api.T, dogId);
      var h = '<div class="blk" data-k="blk-list" role="region" aria-label="No reason given">';
      if (!items.length && !Object.keys(done).length) h += '<p class="mut" data-k="blk-none">Nothing left without a reason.</p>';
      items.forEach(function (b) {
        var r = b.row, id = esc(r.id), when = dateOf(r);
        h += '<div class="blk-row" data-k="blk-row" data-id="' + id + '"><b>' + esc(str(r.product) || 'Medicine') + '</b> <span class="mut">'
          + esc(b.what + (when ? ' · ' + api.dmy(when.slice(0, 10)) + (when.length > 10 ? ' ' + when.slice(11, 16) : '') : '')) + '</span>'
          + '<form class="dcs-form" data-blk="fill"><label>Reason<input type="text" name="why" maxlength="500" placeholder="Why"></label><button type="submit">Fill</button></form>'
          + (b.kind === 'not_given' ? '<form class="dcs-form" data-blk="remove"><label>Remove: why (optional)<select name="why"><option value="">' + NO_WHY + '</option>'
            + PICKS.map(function (p) { return '<option>' + esc(p) + '</option>'; }).join('') + '</select></label><button type="submit">Remove</button></form>' : '')
          + '<p class="blk-msg" role="status" data-k="blk-msg"></p></div>';
      });
      Object.keys(done).forEach(function (id) {
        var d = done[id];
        h += '<div class="blk-row" data-k="blk-done" data-id="' + esc(id) + '"><p class="blk-msg" role="status" data-k="blk-msg">' + esc(d.text) + '</p>'
          + (d.undo ? '<button type="button" class="btn quiet" data-blk="undo">Undo</button>' : '') + '</div>';
      });
      host.innerHTML = h + '</div>';
    }
    async function save(table, fields, btn, msgEl) {
      btn.disabled = true; msgEl.textContent = 'Saving…';
      var rid = btn.getAttribute('data-rid') || api.rid(); btn.setAttribute('data-rid', rid);
      var r = await api.send({ table: table, action: 'add', fields: fields, request_id: rid });
      var a = answer(r, api.msg);
      if (a.ok) { (api.T['BLD-' + table + '.csv'] || (api.T['BLD-' + table + '.csv'] = [])).push(Object.assign({ id: a.id }, fields)); btn.removeAttribute('data-rid'); }
      else if (!a.wait) { btn.disabled = false; btn.removeAttribute('data-rid'); }   // refused: the same press can be sent again
      msgEl.textContent = a.text;
      return a;
    }
    host.onsubmit = async function (e) {
      var f = e.target, kind = f.getAttribute('data-blk'); if (!kind) return; e.preventDefault();
      var row = f.closest('[data-k="blk-row"]'), id = row.getAttribute('data-id'), msgEl = row.querySelector('[data-k="blk-msg"]');
      var b = list(api.T, dogId).filter(function (x) { return x.row.id === id; })[0]; if (!b) return;
      var fields = kind === 'fill' ? fillFields(b, f.why.value) : removeFields(b, f.why.value);
      if (kind === 'fill' && !str(f.why.value)) { msgEl.textContent = 'Not saved: type the reason to fill in'; f.why.focus(); return; }
      var a = await save(b.table, fields, f.querySelector('button'), msgEl);
      if (a.ok || a.wait) {
        done[id] = { text: kind === 'fill' ? (a.ok ? 'Reason saved' : a.text) : (a.ok ? 'Removed' : a.text), undo: a.ok && kind === 'remove' ? { table: b.table, removed: Object.assign({ id: a.id }, fields), orig: b.row } : null };
        draw(); count();
      }
    };
    host.onclick = async function (e) {
      var btn = e.target.closest && e.target.closest('[data-blk="undo"]'); if (!btn) return;
      var row = btn.closest('[data-k="blk-done"]'), id = row.getAttribute('data-id'), d = done[id]; if (!d || !d.undo) return;
      var a = await save(d.undo.table, undoFields(d.undo.removed, d.undo.orig), btn, row.querySelector('[data-k="blk-msg"]'));
      if (a.ok) { delete done[id]; draw(); count(); }
      else if (a.wait) { d.text = a.text; d.undo = null; draw(); }
    };
    draw();
  }

  return { NO_WHY: NO_WHY, PICKS: PICKS, list: list, fillFields: fillFields, removeFields: removeFields, undoFields: undoFields, answer: answer, open: open };
}));
