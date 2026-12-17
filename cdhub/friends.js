/*!
 * BLDFriends - BFFs and frienemies on the dog card: the dog list and the saves, loaded when the section opens (17 Dec 2026).
 * The owner 17 Dec 2026: "make process clearer and cant be both". Choose BFF or frienemy first, then the dog, then one button
 * that names the action ("Add Dog A as BFF"). A pair of dogs is never both: the dog list leaves out every dog already linked
 * to this one (either kind, either direction; those show on the card with End), the page refuses a pair already linked, and
 * the save script's LINK_CONFLICT answer is shown with an End button for the old link. After a save the form starts again
 * ("Choose a dog"). Saved only when the save script said so. Uses the hub page's own helpers (T, CD, FRIEND_KINDS,
 * friendRows, sinkAct, drawDogs, showSave, notSavedMsg, saveHtml). No names in here.
 */
(function (root) {
  'use strict';
  function word(kind) { var k = FRIEND_KINDS.filter(function (x) { return x[0] === kind; })[0]; return k ? k[2].slice(4) : kind; }
  function other(r, id) { return r.subject_id === id ? r.other_subject_id : r.subject_id; }
  function linkWith(id, oid) { return friendRows(id).filter(function (r) { return other(r, id) === oid; })[0]; }
  function nameOf(id) { var o = CD._byId && CD._byId[id]; return (o && o.name) || id; }
  /** The button names what it will do, once both are chosen. */
  function label(box) {
    var b = box.querySelector('[data-friend-add]'), k = box.querySelector('[data-friend-type]'), p = box.querySelector('[data-friend-pick]');
    if (b) b.textContent = k && k.value && p && p.value ? 'Add ' + nameOf(p.value) + ' as ' + word(k.value) : 'Add';
  }
  /** The dog list, built only when the section opens: dogs on site today (the round's rule), never the dog itself, never a
   *  dog already linked to it. A friend recorded before who has left still shows on the card; they are just not offered. */
  function fill(box) {
    var sel = box && box.querySelector('[data-friend-pick]'); if (!sel) return;
    if (sel.options.length <= 1) {
      var id = sel.getAttribute('data-friend-pick'), day = todayISO(), occ = T['BLD-occupancy.csv'] || [], st = T['BLD-subject_status.csv'] || [], rules = T['BLD-breeding_rule.csv'] || [];
      (CD.dogs || []).filter(function (o) { return o.id !== id && !linkWith(id, o.id) && (typeof BLDDue === 'undefined' || !BLDDue.onSite || BLDDue.onSite(o, occ, st, day, rules)); })
        .sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); })
        .forEach(function (o) { var op = document.createElement('option'); op.value = o.id; op.textContent = o.name || o.id; sel.appendChild(op); });
    }
    if (!box.hasAttribute('data-friend-wired')) { box.setAttribute('data-friend-wired', ''); box.addEventListener('change', function () { label(box); }); }
    label(box);
  }
  function reopen(id, html) {
    FRIEND_OPEN[id] = 1; drawDogs();
    var box = document.querySelector('details.friends[data-dog="' + CSS.escape(id) + '"]'), m = box && box.querySelector('[data-friend-msg]');
    fill(box); if (m && html) m.innerHTML = html;
  }
  /* the dog's message line as the card is now (a redraw during a save replaces it) */
  function msgOf(dog, old) { var b = document.querySelector('details.friends[data-dog="' + CSS.escape(dog) + '"]'); return (b && b.querySelector('[data-friend-msg]')) || old; }
  function endBtn(linkId, dog) { return ' <button type="button" class="cb" data-friend-end="' + esc(linkId) + '" data-dog="' + esc(dog) + '">End that link</button>'; }
  async function click(fb) {
    var dog = fb.getAttribute('data-dog'), box = fb.closest('details.friends'), msg = box && box.querySelector('[data-friend-msg]'), list = T['BLD-subject_link.csv'] = T['BLD-subject_link.csv'] || [], j;
    if (fb.hasAttribute('data-friend-add')) {
      var kind = (box.querySelector('[data-friend-type]') || {}).value || '', oth = (box.querySelector('[data-friend-pick]') || {}).value || '';
      if (!kind) { msg.textContent = 'Choose BFF or frienemy first.'; return; }
      if (!oth) { msg.textContent = 'Choose one from the list first.'; return; }
      var had = linkWith(dog, oth);
      if (had) {   /* never both, and never twice */
        var hk = String(had.kind || '').toLowerCase();
        msg.innerHTML = esc(nameOf(oth) + ' is already a ' + word(hk) + '.' + (hk !== kind ? ' End that first to make them a ' + word(kind) + '.' : '')) + endBtn(had.id, dog);
        return;
      }
      fb.disabled = true; msg.textContent = 'Saving\u2026';
      j = await sinkAct('subject_link', { subject_id: dog, other_subject_id: oth, kind: kind }); msg = msgOf(dog, msg);
      if (j && j.code === 'LINK_CONFLICT') { fb.disabled = false; msg.innerHTML = esc(j.message || 'These two are already linked the opposite way. End that link first.') + (j.conflicts_with ? endBtn(j.conflicts_with, dog) : ''); return; }
      if (!(j.ok && j.result && j.result.status === 'saved')) { fb.disabled = false; showSave(msg, notSavedMsg(j || {})); return; }
      list.push({ id: j.result.id || '', subject_id: dog, other_subject_id: oth, kind: kind, from_date: todayISO(), to_date: '' });
    } else {
      var id = fb.getAttribute('data-friend-end');
      fb.disabled = true; msg.textContent = 'Saving\u2026';
      j = await sinkAct('subject_link_end', { id: id }); msg = msgOf(dog, msg);
      if (!(j.ok && j.result && j.result.status === 'saved')) { fb.disabled = false; showSave(msg, notSavedMsg(j || {})); return; }
      list.forEach(function (r) { if (r.id === id) { r.to_date = j.result.ended || todayISO(); r._ended = 1; } });   /* ends today: gone from the card at once */
    }
    reopen(dog, saveHtml('\u2713 Saved'));   /* drawn again: the form starts from "Choose a dog" */
  }
  root.BLDFriends = { fill: fill, click: click };
}(typeof self !== 'undefined' ? self : this));
