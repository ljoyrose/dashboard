/*!
 * BLDTurnSettle - a photo turn kept on this device, answered later (19 Dec 2026, Bugbot on PR 1445; owner rule: the screen
 * never shows a turn the save script did not confirm). Loaded the first time a kept turn is answered (kept at install in
 * sw.js, so it loads with no signal). Saved: its rule row joins the page's list, so it is the turn in force here. Refused:
 * every card showing that photo goes back to the turn in force, and the card the turn was saved from says why.
 * Uses the page's T, BLDPhotos, applyTurn, photoTurn and sinkMsg. No names in here.
 *   BLDTurnSettle(item, answer)   item: the kept save ({id, body: {table, fields}}); answer: the script's answer
 */
(function (root) {
  'use strict';
  root.BLDTurnSettle = function (item, j) {
    var f = (item && item.body && item.body.fields) || {};
    if (item.body.table !== 'breeding_rule') return;
    if (j && j.ok && j.result && j.result.status === 'saved') {
      (T['BLD-breeding_rule.csv'] = T['BLD-breeding_rule.csv'] || []).push({ id: j.result.id || '', rule_key: f.rule_key, value: String(f.value),
        effective_from: f.effective_from, source: f.source || '', note: '', set_at: j.result.at || new Date().toISOString() });
    }
    [].forEach.call(document.querySelectorAll('[data-turn-file]'), function (w) {
      if (BLDPhotos.rotateKey(w.getAttribute('data-turn-file')) !== f.rule_key) return;
      var card = w.closest('article.dc'), img = card && card.querySelector('img.dogphoto'), m = card && card.querySelector('[data-photo-msg]'), sv = w.querySelector('[data-turn-save]');
      if (!img) return;
      photoImgs(img.getAttribute('data-photo-id')).forEach(function (x) { applyTurn(x); }); if (sv) sv.hidden = true;   // every copy of the photo
      if (m && m.getAttribute('data-turn-rid') === item.id) {
        m.removeAttribute('data-turn-rid');
        var why = String((j && j.message) || 'refused');
        m.textContent = j && j.ok ? sinkMsg(j) : 'Not turned: ' + why + (/[.!?]$/.test(why) ? '' : '.');
      }
    });
  };
}(typeof self !== 'undefined' ? self : this));
