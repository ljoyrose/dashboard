/*!
 * BLDNotNeeded - "Not needed" on a due item (the owner 17 Dec 2026: every missed or due item gets Complete and Not needed;
 * Not needed never counts as missing). Loaded on first use. Uses the hub page's own helpers (CD, sinkAct, drawDogs, vaxReopen).
 * Vaccinations: the next dose due is marked by a vaccination row, event_kind next_dose_not_needed, next_due_on_card = the due
 * date it covers; Undo voids that marker row (vaccination_void, no confirm; the row stays). Nothing is ever deleted.
 * The card changes only when the save script said saved; waiting for approval or kept says so and leaves the card as it was.
 * No names in here.
 */
(function (root) {
  'use strict';
  function state(j) { return j && j.ok && j.result && j.result.status === 'saved' ? 'saved' : j && j.ok && j.result && j.result.status === 'queued' ? 'queued' : j && j.kept ? 'kept' : 'refused'; }
  function say(b, dog, t) { var c = document.querySelector('#rows article.dc[data-dog="' + dog + '"] [data-vax-msg]'); if (c) c.textContent = t; else if (b) b.textContent = t; }
  function told(st, j) { return st === 'queued' ? 'Sent, waiting for approval' : st === 'kept' ? 'Waiting to send: the card changes once it is saved' : 'Not saved: ' + ((j && j.message) || 'try again'); }
  /** The vaccinations "Next dose not needed" button, or its Undo. */
  async function vax(b) {
    var undo = b.hasAttribute('data-vax-nn-undo'), dog = undo ? b.getAttribute('data-dog') : b.getAttribute('data-vax-nn'), d = CD._byId[dog]; if (!d) return;
    b.disabled = true;
    var due = b.getAttribute('data-nn-due'), id = b.getAttribute('data-vax-nn-undo'), day = todayLondon();
    var j = undo ? await sinkAct('vaccination_void', { subject_id: dog, id: id })
      : await sinkAct('vaccination', { subject_id: dog, event_kind: 'next_dose_not_needed', given_on: day, next_due_on_card: due });
    var st = state(j);
    if (st !== 'saved') { b.disabled = false; say(b, dog, told(st, j)); return; }
    var nn = d.vaxNN = d.vaxNN || [];
    if (undo) d.vaxNN = nn.filter(function (m) { return m.id !== id; });
    else nn.push({ id: j.result.id || '', due: due, on: day, by: j.result.who || '' });
    drawDogs(); vaxReopen(dog, (undo ? 'Undone ' : 'Not needed: saved ') + hhmmNow());
  }
  root.BLDNotNeeded = { vax: vax };
}(typeof self !== 'undefined' ? self : this));
/* Data checks: "Not applicable" per dog (microchip, date of birth, placed in an area; whole-list system checks have none,
   so a real fault is never hidden). A check_log row, check_type_id data_check, item, subject_id, outcome not_needed;
   Undo is a NEW row, outcome needed, corrects_id = the marker. Who and when come from the row (taken_by, taken_at). */
(function (root) {
  'use strict';
  var N = root.BLDNotNeeded;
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
      var f = { check_type_id: 'data_check', subject_id: dog, item: item, outcome: undo ? 'needed' : 'not_needed', happened_at: new Date().toISOString() };
      if (undo) f.corrects_id = b.getAttribute('data-na-undo'); if (note) f.note = note;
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
}(typeof self !== 'undefined' ? self : this));
