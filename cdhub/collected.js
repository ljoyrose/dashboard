/* Collected (a dog gone to a new home), owner page, loaded only when Amend opens on a dog still here.
 * One dog at a time. Two rows, in this order, both through the save script, and nothing else (no sale, no litter):
 *   1. a leaving row (occupancy_out): off_site_kind sold, classification Collected (the licence label), moved_in = the day;
 *   2. a status row (subject_status): state = her own word for Collected, or Collected the first time, from_date = the day.
 * The owner's leaving row is written at once. A later room row (the dog comes back) puts it back on the lists,
 * because the hub reads each dog's latest stay and the status in force that day. */
(function (root) {
  'use strict';

  /* her own spelling of Collected, from her status rows; 'Collected' when none uses it yet */
  function word(rows) {
    for (var i = 0; i < (rows || []).length; i++) {
      var w = String((rows[i] && rows[i].state) || '').trim();
      if (/^collected$/i.test(w)) return w;
    }
    return 'Collected';
  }
  function gone(d) {
    if (!d || d.dod) return true;
    var off = String(d.off || '').toLowerCase();
    if (off === 'sold' || off === 'owned_by_family' || off === 'deceased') return true;
    if (/^collected$/i.test(d.state || '') || /^collected$/i.test(d.classification || '')) return true;
    return false;
  }
  /* the owner, one dog still here (a puppy or an adult) */
  function offered(d, v) {
    if (!d || v.acting() !== 'owner' || gone(d)) return false;
    var st = v.statusOf(d) || {};
    return st.code !== 'CL' && st.code !== 'DE';
  }
  function day(s, today) { s = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && s <= today ? s : ''; }
  function ok(r) { return !!(r && r.ok && r.result && (r.result.status === 'saved' || r.result.status === 'queued')) || !!(r && r.ok === false && r.code === 'DUPLICATE'); }
  function queued(r) { return !!(r && r.ok && r.result && r.result.status === 'queued'); }
  function saved(r) { return !!(r && r.ok && r.result && r.result.status === 'saved'); }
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

  /** One dog collected on `on`: the leaving row, then the status row. opts: v (page helpers), redraw(id, words) after a
      full save, say(words) while saving. Answers {ok, queued, msg}; a refused or kept save leaves the page as it was. */
  async function save(d, on, opts) {
    opts = opts || {}; var v = opts.v || page(), say = opts.say || function () {}, redraw = opts.redraw || v.redraw;
    say(v.savingMsg);
    var out = await v.post('occupancy_out', { subject_id: d.id, off_site_kind: 'sold', classification: 'Collected', moved_in: on });
    if (!ok(out)) return { ok: false, msg: why(out) };
    var spell = word(v.T['BLD-subject_status.csv']);
    var st = await v.post('subject_status', { subject_id: d.id, state: spell, from_date: on });
    if (!ok(st)) return { ok: false, msg: 'The leaving record went; the status did not. ' + why(st) };
    if (queued(out)) {
      if (v.wait) { v.wait('occupancy_out', { subject_id: d.id, area_id: '', off_site_kind: 'sold', classification: 'Collected', moved_in: on }); v.wait('subject_status', { subject_id: d.id, state: spell, from_date: on }); }
      var mq = v.wait ? 'Sent, waiting for approval. ' + v.name(d) + ' is off the lists now.' : 'Sent, waiting for approval. ' + v.name(d) + ' stays on the lists until it is approved.';
      if (v.wait) redraw(d.id, mq);
      return { ok: true, queued: true, msg: mq };
    }
    keep(v, d.id, on, spell, saved(out) && out.result.id, saved(st) && st.result.id);
    var m = 'Saved: collected on ' + v.dmy(on); redraw(d.id, m); return { ok: true, msg: m };
  }
  /* the two saved rows in the page's copy, and any Not present mark for that dog that day not sent yet dropped */
  function keep(v, id, on, spell, outId, stId) {
    var T = v.T;
    if (outId !== false) (T['BLD-occupancy.csv'] = T['BLD-occupancy.csv'] || []).push({ id: outId || '', subject_id: id, area_id: '', off_site_kind: 'sold', classification: 'Collected', classification_note: '', moved_in: on });
    if (stId !== false) (T['BLD-subject_status.csv'] = T['BLD-subject_status.csv'] || []).push({ id: stId || '', subject_id: id, state: spell, from_date: on });
    if (v.dropNotHere) v.dropNotHere(id, on);
  }
  /* fixed per dog, day and row, so a second press is the same entry */
  function rid(id, on, kind) { return 'collected-' + kind + '-' + id + '-' + on; }
  /** Several pups collected on one day, in ONE list save: each pup's leaving row then its status row. Answers
      {ok, failed: [dogs], msg}; the pups that saved are kept in the page's copy and the page drawn again once. */
  async function saveMany(dogs, on, opts) {
    opts = opts || {}; var v = opts.v || page(), say = opts.say || function () {}, redraw = opts.redraw || v.redraw;
    var spell = word(v.T['BLD-subject_status.csv']), bodies = [];
    dogs.forEach(function (d) {
      bodies.push({ table: 'occupancy_out', request_id: rid(d.id, on, 'out'), fields: { subject_id: d.id, off_site_kind: 'sold', classification: 'Collected', moved_in: on } });
      bodies.push({ table: 'subject_status', request_id: rid(d.id, on, 'status'), fields: { subject_id: d.id, state: spell, from_date: on } });
    });
    say(v.savingMsg);
    var ans = await v.sendMany(bodies), failed = [], good = 0;
    dogs.forEach(function (d, i) {
      var o = ans[2 * i], st = ans[2 * i + 1];
      if (!ok(o) || !ok(st)) { failed.push(d); return; }
      good++;
      if (!queued(o)) keep(v, d.id, on, spell, saved(o) && o.result.id, saved(st) && st.result.id);
      else if (v.wait) { v.wait('occupancy_out', bodies[2 * i].fields); v.wait('subject_status', bodies[2 * i + 1].fields); }
    });
    var m = failed.length ? 'Not saved: ' + failed.map(function (d) { return v.name(d); }).join(', ') + '. ' + why(ans.filter(function (r) { return !ok(r); })[0] || {})
      : 'Saved: collected on ' + v.dmy(on);
    if (good) redraw(dogs[0].id, failed.length ? '' : m);
    return { ok: !failed.length, failed: failed, msg: m, redrawn: !!good };
  }

  /* On the Round: "Collected…" opens in the dog's row (one dog), "Collected (several)…" in the room card (one litter's
     pups, ticked one by one). Day collected is today or earlier; the line asks before anything is sent. */
  function many(w) {   // the young word, more than one
    if (w === 'young') return w;
    var bits = w.split(' '), last = bits.pop();
    last = /[^aeiou]y$/.test(last) ? last.slice(0, -1) + 'ies' : last + (/(s|x|z|ch|sh)$/.test(last) ? 'es' : 's');
    return bits.concat(last).join(' ');
  }
  function dayBox(e, t) { return '<label>Day collected <input type="date" data-collected-date value="' + e(t) + '" max="' + e(t) + '"></label>'; }
  function mountOne(slot, d, opts) {
    var v = opts.v || page(), e = v.esc, t = v.today();
    slot.innerHTML = '<div class="col-form" data-collected-one="' + e(d.id) + '"><div>' + dayBox(e, t) + '</div>'
      + '<div><span data-collected-q></span> <button type="button" class="btn yes" data-collected-yes>Confirm</button> <button type="button" class="btn" data-collected-no>Cancel</button> <span class="mut" data-collected-msg role="status"></span></div></div>';
    var box = slot.firstChild, q = box.querySelector('[data-collected-q]'), msg = box.querySelector('[data-collected-msg]'), dt = box.querySelector('[data-collected-date]');
    var ask = function () { var on = day(dt.value, t); q.textContent = on ? 'Record ' + v.name(d) + ' as collected on ' + v.dmy(on) + '?' : 'Not saved: choose today or an earlier day.'; return on; };
    ask(); dt.addEventListener('change', ask); dt.addEventListener('input', ask);
    box.addEventListener('click', async function (ev) {
      if (ev.target.closest('[data-collected-no]')) { slot.innerHTML = ''; return; }
      if (!ev.target.closest('[data-collected-yes]')) return;
      var on = ask(); if (!on) return;
      var bs = box.querySelectorAll('button'); Array.prototype.forEach.call(bs, function (b) { b.disabled = true; });
      var r = await save(d, on, { v: v, redraw: opts.redraw, say: function (w) { v.showSave(msg, w); } });
      if (!r.ok || r.queued) { v.showSave(msg, r.msg); if (!r.queued) Array.prototype.forEach.call(bs, function (b) { b.disabled = false; }); }
    });
    return box;
  }
  function mountMany(slot, dogs, opts) {
    var v = opts.v || page(), e = v.esc, t = v.today();
    slot.innerHTML = '<div class="col-form" data-collected-many><div>' + dogs.map(function (d) { return '<label class="col-pup"><input type="checkbox" data-collected-pup="' + e(d.id) + '"> ' + e(v.name(d)) + '</label>'; }).join(' ') + '</div>'
      + '<div>' + dayBox(e, t) + '</div><div><span data-collected-q></span> <button type="button" class="btn yes" data-collected-yes>Confirm</button> <button type="button" class="btn" data-collected-no>Cancel</button> '
      + '<span class="mut" data-collected-msg role="status"></span></div></div>';
    var box = slot.firstChild, q = box.querySelector('[data-collected-q]'), msg = box.querySelector('[data-collected-msg]'), dt = box.querySelector('[data-collected-date]'), yes = box.querySelector('[data-collected-yes]');
    var ticked = function () { return dogs.filter(function (d) { var c = box.querySelector('[data-collected-pup="' + CSS.escape(d.id) + '"]'); return c && c.checked; }); };
    var ask = function () { var on = day(dt.value, t), n = ticked().length; q.textContent = on && !n ? 'Select the ' + many(v.young()) + ' collected.' : on ? 'Record ' + n + ' ' + (n === 1 ? v.young() : many(v.young())) + ' as collected on ' + v.dmy(on) + '?' : 'Not saved: choose today or an earlier day.'; yes.disabled = !on || !n; return on; };
    (opts.ticked || []).forEach(function (id) { var c = box.querySelector('[data-collected-pup="' + CSS.escape(id) + '"]'); if (c) c.checked = true; });
    if (opts.day) dt.value = opts.day;
    ask(); if (opts.msg) v.showSave(msg, opts.msg); box.addEventListener('change', ask); dt.addEventListener('input', ask);
    box.addEventListener('click', async function (ev) {
      if (ev.target.closest('[data-collected-no]')) { slot.innerHTML = ''; return; }
      if (!ev.target.closest('[data-collected-yes]')) return;
      var on = ask(), pick = ticked(); if (!on || !pick.length) return;
      yes.disabled = true;
      var r = await saveMany(pick, on, { v: v, redraw: opts.redraw, say: function (w) { v.showSave(msg, w); } });
      if (!r.ok && r.redrawn && opts.reopen) { opts.reopen(r.failed.map(function (d) { return d.id; }), on, r.msg); return; }   // the page was drawn again: open once more with only those ticked
      if (!r.ok) {   // the ones that failed stay ticked, the rest untick
        dogs.forEach(function (d) { var c = box.querySelector('[data-collected-pup="' + CSS.escape(d.id) + '"]'); if (c) c.checked = r.failed.indexOf(d) >= 0; });
        ask(); v.showSave(msg, r.msg);
      }
    });
    return box;
  }

  async function amendSave(d, on, v, msg, box) {
    var buttons = box.querySelectorAll('button'); function lock(x) { Array.prototype.forEach.call(buttons, function (b) { b.disabled = x; }); }
    lock(true);
    var r = await save(d, on, { v: v, say: function (w) { v.showSave(msg, w); } });
    if (!r.ok) { lock(false); v.showSave(msg, r.msg); } else if (r.queued) v.showSave(msg, r.msg);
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
      if (t.closest('[data-collected-yes]')) { ask.style.display = 'none'; if (on) amendSave(d, on, v, msg, box); }
    });
    return true;
  }

  /* the page's own helpers (owner page globals), read when used */
  function page() {
    var w = root;
    return { get T() { return w.T; }, acting: w.actingState, statusOf: w.statusOf, esc: w.esc, today: w.todayLondon, dmy: w.dmy, showSave: w.showSave,
      savingMsg: w.SAVING_MSG, post: w.sinkPost, wait: w.presWait, young: function () { return String((typeof w.spW === 'function' && w.spW('young_word', 'young')) || 'young').toLowerCase(); }, sendMany: w.sinkSendMany, name: w.shownDogName, dropNotHere: w.notHereDrop,
      redraw: function (id, m) {
        w.build(); w.CD._pups = null; w.CD._cnt = null; var y = w.scrollY; w.drawDogs(); w.scrollTo(0, y);
        var note = '<p class="mut" role="status" data-collected-done>' + w.saveHtml(m) + '</p>';
        var c = w.document.querySelector('#rows article.dc[data-dog="' + w.CSS.escape(id) + '"] .nmrow');
        if (c) c.insertAdjacentHTML('afterend', note);
        else { var rows = w.document.getElementById('rows'); if (rows) rows.insertAdjacentHTML('beforebegin', note); }
      } };
  }

  root.BLDCollected = { mount: function (slot, d, v) { return mount(slot, d, v || page()); }, offered: offered, word: word, page: page, rid: rid,
    save: function (d, on, o) { return save(d, on, Object.assign({ v: page() }, o || {})); }, saveMany: function (ds, on, o) { return saveMany(ds, on, Object.assign({ v: page() }, o || {})); },
    mountOne: function (slot, d, o) { return mountOne(slot, d, Object.assign({ v: page() }, o || {})); }, mountMany: function (slot, ds, o) { return mountMany(slot, ds, Object.assign({ v: page() }, o || {})); } };
})(typeof window !== 'undefined' ? window : this);
