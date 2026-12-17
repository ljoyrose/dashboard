/*!
 * BLDTempPair - one check for a lowest and a highest temperature.
 * The same rule and words as tempPairError_ in cdhub-write/apps-script/Specs.gs:
 * when both numbers are filled in, the lowest cannot be higher than the highest.
 * odd(v, others) (3 Dec 2026): a reading worth a second look, never a refusal: outside CHECK_LOW-CHECK_HIGH °C, or CHECK_JUMP °C
 * or more from another reading of the same room that day. checkWords(v) is the question to ask.
 * Works in a browser (window.BLDTempPair) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDTempPair = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MSG = 'The lowest reading cannot be higher than the highest reading.';
  function text(v) { return v === undefined || v === null ? '' : String(v).trim(); }
  function swapped(min, max) {
    var a = text(min), b = text(max), lo = parseFloat(a), hi = parseFloat(b);
    return a !== '' && b !== '' && !isNaN(lo) && !isNaN(hi) && lo > hi;
  }
  function error(min, max) { return swapped(min, max) ? MSG : ''; }
  var CHECK_LOW = 5, CHECK_HIGH = 35, CHECK_JUMP = 8;   // the second-look limits, in one place
  function odd(v, others) {
    var n = parseFloat(text(v)); if (text(v) === '' || isNaN(n)) return false;
    if (n < CHECK_LOW || n > CHECK_HIGH) return true;
    return (others || []).some(function (o) { var m = parseFloat(text(o)); return text(o) !== '' && !isNaN(m) && Math.abs(n - m) >= CHECK_JUMP; });
  }
  function checkWords(v) { return 'Check this reading: ' + text(v) + ' \u00b0C?'; }
  return { message: MSG, swapped: swapped, error: error, odd: odd, checkWords: checkWords, CHECK_LOW: CHECK_LOW, CHECK_HIGH: CHECK_HIGH, CHECK_JUMP: CHECK_JUMP };
}));
