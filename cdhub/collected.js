/* Collected (a young one gone to a new home), owner page, loaded only when Amend opens on a young one's card.
 * Two rows, in this order, both through the save script:
 *   1. a leaving row (occupancy_out): off_site_kind sold, classification Collected (the licence label), moved_in = the day;
 *   2. a status row (subject_status): state = her own word for Collected, from_date = the day.
 * Nothing else is written and no column is added. A later room row (the young one comes back) puts it back on the
 * lists, because the hub reads each one's latest stay. The owner's leaving row waits for approval like any other.
 * Shown only to the owner, only on a young one with no leaving row yet, and only when her status rows already use the
 * word Collected (her words: the save script refuses any other). */
(function (root) {
  'use strict';

  /* her own spelling of Collected, from her status rows; '' when none uses it */
  function word(rows) {
    for (var i = 0; i < (rows || []).length; i++) {
      var w = String((rows[i] && rows[i].state) || '').trim();
      if (/^collected$/i.test(w)) return w;
    }
    return '';
  }
  /* the owner, a young one, still here (no leaving row in force) */
  function offered(d, v) {
    if (!d || d.off || d.dod || v.acting() !== 'owner') return false;
    var st = v.statusOf(d) || {};
    return st.code === 'PU' && !!word(v.T['BLD-subject_status.csv']);
  }
  function day(s, today) { s = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && s <= today ? s : ''; }
  function ok(r) { return !!(r && r.ok && r.result && (r.result.status === 'saved' || r.result.status === 'queued')) || !!(r && r.ok === false && r.code === 'DUPLICATE'); }
  function queued(r) { return !!(r && r.ok && r.result && r.result.status === 'queued'); }
  /* a refusal in plain words: the script's own field words, never a code */
  function why(r) {
    var f = r && r.fields ? Object.keys(r.fields).map(function (k) { return r.fields[k]; }).join(' ') : '';
    if (r && r.kept) return 'Not sent yet, it will go when the connection is back. Do not select Collected again.';
    return 'Not saved' + (f ? ': ' + f : '') + '. Select Collected again to try once more.';
  }

  function html(d, v) {
    var e = v.esc, t = v.today();
    return '<div class="dcs-form dedit-form" data-collected="' + e(d.id) + '"><h4>Collected</h4>'
      + '<div class="dcs-row"><label>Day collected<input type="date" data-collected-date value="' + e(t) + '" max="' + e(t) + '"></label></div>'
      + '<div class="dcs-row"><button type="button" class="btn" data-collected-go>Collected</button></div>'
      + '<div class="dcs-row" data-collected-ask style="display:none"><span data-collected-q></span><button type="button" class="btn yes" data-collected-yes>Confirm</button>'
      + '<button type="button" class="btn" data-collected-no>Cancel</button></div>'
      + '<p class="mut" data-collected-msg role="status"></p></div>';
  }

  async function save(d, on, v, msg, box) {
    var buttons = box.querySelectorAll('button');
    function lock(x) { Array.prototype.forEach.call(buttons, function (b) { b.disabled = x; }); }
    lock(true); v.showSave(msg, v.savingMsg);
    var out = await v.post('occupancy_out', { subject_id: d.id, off_site_kind: 'sold', classification: 'Collected', moved_in: on });
    if (!ok(out)) { lock(false); v.showSave(msg, why(out)); return; }
    var st = await v.post('subject_status', { subject_id: d.id, state: word(v.T['BLD-subject_status.csv']), from_date: on });
    if (!ok(st)) { lock(false); v.showSave(msg, 'The leaving record went; the status did not. ' + why(st)); return; }
    if (queued(out)) { v.showSave(msg, 'Sent, waiting for approval. ' + v.name(d) + ' stays on the lists until it is approved.'); return; }
    var T = v.T;
    if (out.result && out.result.status === 'saved') (T['BLD-occupancy.csv'] = T['BLD-occupancy.csv'] || []).push({ id: out.result.id || '', subject_id: d.id, area_id: '', off_site_kind: 'sold', classification: 'Collected', classification_note: '', moved_in: on });
    if (st.result && st.result.status === 'saved') (T['BLD-subject_status.csv'] = T['BLD-subject_status.csv'] || []).push({ id: st.result.id || '', subject_id: d.id, state: word(T['BLD-subject_status.csv']), from_date: on });
    v.redraw(d.id, 'Saved: collected on ' + v.dmy(on));
  }

  /* put the control in `slot` (inside the Amend panel) when it is offered; clicks are handled here */
  function mount(slot, d, v) {
    if (!slot || !offered(d, v)) return false;
    slot.innerHTML = html(d, v);
    var box = slot.firstChild, q = box.querySelector('[data-collected-q]'), ask = box.querySelector('[data-collected-ask]'), msg = box.querySelector('[data-collected-msg]');
    box.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
      var on = day(box.querySelector('[data-collected-date]').value, v.today());
      if (t.closest('[data-collected-go]')) {
        if (!on) { v.showSave(msg, 'Not saved: choose today or an earlier day.'); return; }
        q.textContent = 'Record ' + v.name(d) + ' as collected on ' + v.dmy(on) + '?'; ask.style.display = ''; return;
      }
      if (t.closest('[data-collected-no]')) { ask.style.display = 'none'; return; }
      if (t.closest('[data-collected-yes]')) { ask.style.display = 'none'; if (on) save(d, on, v, msg, box); }
    });
    return true;
  }

  /* the page's own helpers (owner page globals), read when used */
  function page() {
    var w = root;
    return { get T() { return w.T; }, acting: w.actingState, statusOf: w.statusOf, esc: w.esc, today: w.todayLondon, dmy: w.dmy, showSave: w.showSave,
      savingMsg: w.SAVING_MSG, post: w.sinkPost, name: w.shownDogName,
      redraw: function (id, m) {
        w.build(); w.CD._pups = null; w.CD._cnt = null; var y = w.scrollY; w.drawDogs(); w.scrollTo(0, y);
        var c = w.document.querySelector('#rows article.dc[data-dog="' + w.CSS.escape(id) + '"] .nmrow');
        if (c) c.insertAdjacentHTML('afterend', '<p class="mut" role="status">' + w.saveHtml(m) + '</p>');
      } };
  }

  root.BLDCollected = { mount: function (slot, d, v) { return mount(slot, d, v || page()); }, offered: offered, word: word };
})(typeof window !== 'undefined' ? window : this);
