/*!
 * HouseToast - the one passing message for every page: Saved, Not saved, Undo.
 * Fixed above the bottom tab bar, over the page, so nothing on the page moves when it shows or goes.
 * One at a time: a new message takes the place of the last. aria-live polite (assertive for a refusal).
 *   HouseToast.show('Saved 6:42 PM')                                  // good, gone after 4 s
 *   HouseToast.show('Not saved: no signal', { kind: 'bad' })           // stays 8 s
 *   HouseToast.show('Removed Clean.', { undo: fn })                    // Undo for 10 s
 * Browser: window.HouseToast. Node (tests): module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.HouseToast = factory(root);
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  var CSS = '#house-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--house-tabs-h,0px) + env(safe-area-inset-bottom,0px) + 12px);'
    + 'z-index:40;box-sizing:border-box;width:min(480px,calc(100vw - 24px));min-height:48px;display:flex;align-items:center;gap:8px;padding:4px 4px 4px 14px;'
    + 'background:var(--house-card,#FFFEFB);color:var(--house-ink,#262624);border-radius:var(--house-radius,12px);box-shadow:inset 0 0 0 1px var(--house-ink,#262624),0 4px 16px rgba(38,38,36,.16);'
    + 'font:inherit;font-size:var(--fs-body,15px)}#house-toast[hidden]{display:none}#house-toast .ht-t{flex:1;min-width:0;overflow-wrap:anywhere}'
    + '#house-toast.bad{box-shadow:inset 0 0 0 1px var(--house-late,#AF2420),0 4px 16px rgba(38,38,36,.16)}#house-toast.bad .ht-t{color:var(--house-late,#AF2420)}'
    + '#house-toast .ht-u{all:unset;box-sizing:border-box;min-height:44px;padding:0 12px;border-radius:10px;font-weight:600;cursor:pointer}'
    + '#house-toast .ht-u:hover,#house-toast .ht-u:focus-visible{box-shadow:inset 0 0 0 1px var(--house-press,#8A7F70)}'
    + '@media print{#house-toast{display:none!important}}';
  var el = null, timer = 0;
  function make() {
    if (el || !root.document || !root.document.body) return el;
    var d = root.document, st = d.createElement('style'); st.setAttribute('data-house-toast', ''); st.textContent = CSS; d.head.appendChild(st);
    el = d.createElement('div'); el.id = 'house-toast'; el.hidden = true;
    el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="ht-t"></span>';
    d.body.appendChild(el);
    return el;
  }
  function hide() { if (timer) { clearTimeout(timer); timer = 0; } if (el) el.hidden = true; }
  /** o: { kind: 'good'|'bad'|'wait', undo: function, undoLabel: 'Undo', ms } */
  function show(text, o) {
    o = o || {}; text = String(text || '').trim();
    if (!make()) return; if (!text) { hide(); return; }
    if (timer) clearTimeout(timer);
    el.className = o.kind === 'bad' ? 'bad' : '';
    el.setAttribute('aria-live', o.kind === 'bad' ? 'assertive' : 'polite');
    el.querySelector('.ht-t').textContent = text;
    var u = el.querySelector('.ht-u'); if (u) u.remove();
    if (typeof o.undo === 'function') {
      u = root.document.createElement('button'); u.type = 'button'; u.className = 'ht-u'; u.textContent = o.undoLabel || 'Undo';
      u.addEventListener('click', function () { hide(); o.undo(); });
      el.appendChild(u);
    }
    el.hidden = false;
    var ms = o.ms || (o.undo ? 10000 : o.kind === 'bad' ? 8000 : 4000);
    timer = setTimeout(hide, ms);
  }
  return { show: show, hide: hide };
}));
