/*!
 * BLDNeeds - when something is needed or in use, from BLD-requirement rows (the owner 11 Nov 2026, "A standard").
 * Things (room, dog, thermometer, person) never carry dates. A need row does: need_type (e.g. reading.temperature,
 * room.in_use), target_table, target_id, from_date, to_date (both inclusive, YYYY-MM-DD; a blank to_date = no end).
 * A target with NO rows of that need_type is open (always needed or in use). A target with rows is needed or in use
 * only on days a row covers. To end something, fill in to_date; rows are never deleted. Pure functions; works in a
 * browser (window.BLDNeeds) and in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDNeeds = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function day(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function rowsFor(reqRows, needType, targetTable, targetId) {
    return (reqRows || []).filter(function (r) {
      return r && r.need_type === needType && r.target_table === targetTable && String(r.target_id) === String(targetId);
    });
  }
  /**
   * True when the target is needed / in use on `on` (YYYY-MM-DD London day). opts.absentIs (default true) is the
   * answer for a target with NO rows of that need_type: true = open (rooms, thermometers); false = only what a row
   * names is covered (e.g. litter.jobs, so old litters with no row are never current).
   */
  function coversDay(reqRows, needType, targetTable, targetId, on, opts) {
    var rows = rowsFor(reqRows, needType, targetTable, targetId);
    if (!rows.length) return !(opts && opts.absentIs === false);
    var d = day(on);
    if (!d) return false;
    return rows.some(function (r) { var f = day(r.from_date), t = day(r.to_date); return (!f || f <= d) && (!t || d <= t); });
  }
  /** The last day the target is covered, or '' when it has no rows or a row with no end. For "(retired 11/11/26)". */
  function endDay(reqRows, needType, targetTable, targetId) {
    var rows = rowsFor(reqRows, needType, targetTable, targetId), last = '';
    if (!rows.length) return '';
    for (var i = 0; i < rows.length; i++) { var t = day(rows[i].to_date); if (!t) return ''; if (t > last) last = t; }
    return last;
  }
  /**
   * The row in force on `on` when the newest row decides (room.empty): of the rows that have started by then, the one with
   * the latest from_date (a tie goes to the later row in the file). A later copy of a row with its to_date filled in so
   * ends it, and the rows already saved are never changed. Returns the row or null.
   */
  function latestRow(reqRows, needType, targetTable, targetId, on) {
    var d = day(on), best = null, bestFrom = '';
    if (!d) return null;
    rowsFor(reqRows, needType, targetTable, targetId).forEach(function (r) {
      var f = day(r.from_date);
      if (f && f > d) return;
      if (best === null || f >= bestFrom) { best = r; bestFrom = f; }
    });
    return best;
  }
  /** True when the row latestRow picks covers `on` (no end, or an end on or after it). */
  function latestSays(reqRows, needType, targetTable, targetId, on) {
    var r = latestRow(reqRows, needType, targetTable, targetId, on), t = r ? day(r.to_date) : '';
    return !!r && (!t || t >= day(on));
  }
  /**
   * How room.empty rows are read on `on`: rule room.empty.reading in force that day (the newest effective_from on or before
   * it, not past its to_date) with value newest_row means the newest row decides; otherwise any row covering the day.
   */
  function newestReading(rules, on) {
    var d = day(on), best = null;
    (rules || []).forEach(function (r) {
      if (!r || String(r.rule_key || '').trim() !== 'room.empty.reading') return;
      var f = day(r.effective_from), t = day(r.to_date);
      if (!f || f > d || (t && t < d)) return;
      if (!best || f >= day(best.effective_from)) best = r;
    });
    return !!best && String(best.value || '').trim().toLowerCase() === 'newest_row';
  }
  /** Today in London as YYYY-MM-DD. */
  function today(now) { return new Date(now || Date.now()).toLocaleDateString('en-CA', { timeZone: ((typeof self !== 'undefined' && self.BLD_TZ) || 'Europe/London') }); }
  return { coversDay: coversDay, endDay: endDay, latestRow: latestRow, latestSays: latestSays, newestReading: newestReading, today: today };
}));
