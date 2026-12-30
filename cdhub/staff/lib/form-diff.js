(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDFormDiff = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function text(v) { return String(v == null ? '' : v).trim(); }
  function judge(shown, now, record) {
    shown = text(shown); now = text(now); record = text(record);
    if (now === shown || now === record) return 'nothing';
    return record === shown ? 'send' : 'clash';
  }
  function boxes(shown, now, record) {
    var out = { send: {}, clash: [], any: false };
    Object.keys(now).forEach(function (k) {
      var j = judge(shown[k], now[k], record[k]);
      if (j === 'send') { out.send[k] = now[k]; out.any = true; }
      if (j === 'clash') out.clash.push({ key: k, theirs: text(record[k]), mine: text(now[k]) });
    });
    return out;
  }
  function ticks(shown, now, record) {
    var has = function (l, x) { return l.indexOf(x) >= 0; };
    return {
      add: now.filter(function (x) { return !has(shown, x) && !has(record, x); }),
      end: shown.filter(function (x) { return !has(now, x) && has(record, x); })
    };
  }
  return { judge: judge, boxes: boxes, ticks: ticks };
}));
