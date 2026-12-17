/*!
 * BLDNotNeeded - "Not needed" on a due item (the owner 17 Dec 2026: every missed or due item gets Complete and Not needed;
 * Not needed never counts as missing). Loaded on first use. Uses the hub page's own helpers (CD, sinkAct, drawDogs, vaxReopen).
 * (Vaccinations' Next dose not needed is in vax-saves.js, with the other vaccination saves.) Nothing is ever deleted.
 * The card changes only when the save script said saved; waiting for approval or kept says so and leaves the card as it was.
 * No names in here.
 */
/* Data checks: "Not applicable" per dog (microchip, date of birth, placed in an area; whole-list system checks have none,
   so a real fault is never hidden). A check_log row, check_type_id data_check, item, subject_id, outcome not_needed;
   Undo is a NEW row, outcome needed, note_for_id = the marker (never a correction, which goes to approval for staff).
   Who and when come from the row (taken_by, taken_at). */
(function (root) {
  'use strict';
  var N = root.BLDNotNeeded = {};
  function state(j) { return j && j.ok && j.result && j.result.status === 'saved' ? 'saved' : j && j.ok && j.result && j.result.status === 'queued' ? 'queued' : j && j.kept ? 'kept' : 'refused'; }
  function told(st, j) { return st === 'queued' ? 'Sent, waiting for approval' : st === 'kept' ? 'Waiting to send: the list changes once it is saved' : 'Not saved: ' + ((j && j.message) || 'try again'); }
  function dataList(el, key, item) {
    var na = counts().na[item], ids = Object.keys(na);
    Array.prototype.forEach.call(el.querySelectorAll('tbody tr[data-dog]'), function (tr) {
      var td = document.createElement('td');
      td.innerHTML = '<input class="cb" data-na-note aria-label="Note (optional)" placeholder="note (optional)"> <button type="button" class="cb" data-na-mark="' + esc(tr.getAttribute('data-dog')) + '">Not applicable</button>';
      tr.appendChild(td);
    });
    var box = document.createElement('div'); box.setAttribute('data-k', 'na-list');
    box.innerHTML = '<p class="mut" data-na-msg role="status">' + esc(N.said || '') + '</p>' + (ids.length ? '<h4>Not applicable (' + ids.length + ')</h4>' + ids.map(function (id) {
      var r = na[id], d = CD._byId[id] || { name: id };
      return '<div class="dcs-row"><b>' + esc(shownDogName(d)) + '</b> <span class="mut">Not applicable \u00b7 ' + esc([r.taken_by, r.taken_at ? dmyShort(String(r.taken_at).slice(0, 10)) : '', r.note].filter(Boolean).join(' \u00b7 ')) + '</span> <button type="button" class="cb" data-na-undo="' + esc(r.id) + '" data-dog="' + esc(id) + '">Undo</button></div>';
    }).join('') : '');
    N.said = ''; var card = el.querySelector('.card'); (card || el).appendChild(box);
    box.parentNode.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-na-mark],[data-na-undo]'); if (!b || b.disabled) return;
      var undo = b.hasAttribute('data-na-undo'), dog = undo ? b.getAttribute('data-dog') : b.getAttribute('data-na-mark');
      var note = undo ? '' : String((b.parentNode.querySelector('[data-na-note]') || {}).value || '').trim();
      var f = { check_type_id: 'data_check', subject_id: dog, item: item, outcome: undo ? 'needed' : 'not_needed', happened_at: new Date().toISOString().slice(0, 19) + '+00:00' };
      if (undo) f.note_for_id = b.getAttribute('data-na-undo'); if (note) f.note = note;
      b.disabled = true;
      sinkSend({ table: 'check_log', action: 'add', fields: f, request_id: sinkRid() }).then(function (j) {
        var st = state(j), m = box.querySelector('[data-na-msg]');
        if (st !== 'saved') { b.disabled = false; if (m) m.textContent = told(st, j); return; }
        (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push(Object.assign({ id: j.result.id || '', taken_by: j.result.who || '', taken_at: j.result.at || new Date().toISOString() }, f));
        N.said = (undo ? 'Undone ' : 'Not applicable: saved ') + hhmmNow();   /* shown once the list is drawn again */
        delete CD._cnt; go('today/' + key, false);
      });
    });
  }
  N.dataList = dataList;
  /* Breed Better (hub-view.js calendar): save one bb_check row; the page's copy gets it once saved. Returns the answer. */
  N.bb = function (f) {
    return sinkSend({ table: 'check_log', action: 'add', fields: f, request_id: sinkRid() }).then(function (j) {
      if (state(j) === 'saved') (T['BLD-check_log.csv'] = T['BLD-check_log.csv'] || []).push(Object.assign({ id: j.result.id || '', taken_by: j.result.who || '', taken_at: j.result.at || new Date().toISOString() }, f));
      return j;
    });
  };
}(typeof self !== 'undefined' ? self : this));
