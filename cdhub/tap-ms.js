/*!
 * BLDTapMs - TAP TO ANSWER ON THIS DEVICE (19 Dec 2026, overseer): how long a save took from going out to the save
 * script's answer, as this device saw it. The last 10, whole ms only, kept on this device (cdhub.tapms) and shown on the
 * save card. Numbers only: no names, no codes, nothing sent anywhere. Loaded after an answered save and with the save card.
 *   BLDTapMs.go(ms) -> keeps ms (when a number) and fills every [data-tap-ms] line on the page
 *   BLDTapMs.line(list) -> the words for a list of ms, newest first ('' when empty)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDTapMs = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'cdhub.tapms', MAX = 10;
  function read() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function (n) { return typeof n === 'number'; }) : []; } catch (e) { return []; } }
  function line(a) { return a.length ? 'Last saves, sent to answered: ' + a.slice().reverse().map(function (m) { return (m / 1000).toFixed(1) + ' s'; }).join(' \u00b7 ') : ''; }
  function go(ms) {
    var a = read();
    if (typeof ms === 'number' && isFinite(ms) && ms >= 0) {
      a = a.concat([Math.round(ms)]).slice(-MAX);
      try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* storage full: shown, not kept */ }
    }
    if (typeof document === 'undefined') return a;
    // a save card drawn without the line: it is made here, just above the device line (which stays last)
    var card = document.getElementById('sinkcard');
    if (a.length && card && !card.querySelector('[data-tap-ms]')) {
      var p = document.createElement('p'); p.className = 'mut'; p.setAttribute('data-tap-ms', ''); p.setAttribute('data-meta', '');
      var dev = card.querySelector('[data-device-line]');
      if (dev) card.insertBefore(p, dev); else card.appendChild(p);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-tap-ms]'), function (p) { p.textContent = line(a) || '\u00a0'; p.title = line(a); });
    return a;
  }
  return { go: go, line: line };
}));
