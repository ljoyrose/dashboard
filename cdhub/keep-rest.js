/*!
 * BLDKeepRest - THE REST KEPT TOO (17 Dec 2026, save audit H6), loaded the first time a part of a save of several is kept.
 * Once a part is kept for no signal, the parts after it are kept in the outbox as well (each its own request id), never
 * left behind. A refused part still stops the rest. A part whose table is switched off is kept and held (goes on Send now);
 * the count of those is said on the line. Uses the page's sinkRid, sinkOffAnswer, hubKeep and hubRetry. No names in here.
 *   BLDKeepRest.plans(plans, i, mem, r, kept) -> words added to the line (check_log parts; kept gets their request ids)
 *   BLDKeepRest.sop(plan, i, mem, typeId) -> words added to the line (SOP Checked parts)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDKeepRest = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function keep(bodies) {
    var h = 0;
    bodies.forEach(function (b) { b.v = 1; b.request_id = b.request_id || sinkRid(); if (sinkOffAnswer(b)) h++; else hubKeep(b); });
    hubRetry(60000);
    return h;
  }
  function rid(mem, j) { return mem.rids[j] = mem.rids[j] || sinkRid(); }
  function plans(ps, i, mem, r, kept) {
    var h = (r.off ? 1 : 0) + keep(ps.slice(i + 1).map(function (p, k) {
      return { table: 'check_log', action: p.action, fields: p.fields, request_id: rid(mem, i + 1 + k) };
    }));
    kept.push.apply(kept, mem.rids.slice(i, ps.length));
    return ' (' + (ps.length - i) + ' of ' + ps.length + ' parts kept here, ' + (h ? h + ' held until switched on' : 'each sent when it can') + ')';
  }
  function sop(plan, i, mem, typeId) {
    var rest = plan.steps.slice(i + 1);
    if (rest.some(function (x) { return x.needsType && !typeId; }))
      return '. Part ' + (i + 2) + ' of ' + plan.steps.length + ' is not kept yet: press Checked again once this has sent.';
    var h = keep(rest.map(function (x, k) {
      return { table: x.table, action: x.action, fields: Object.assign({}, x.fields, x.needsType ? { check_type_id: typeId } : {}), request_id: rid(mem, i + 1 + k) };
    }));
    return h ? ' (' + h + ' more held until switched on)' : '';
  }
  return { plans: plans, sop: sop };
}));
