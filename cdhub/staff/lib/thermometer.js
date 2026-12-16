/*!
 * BLDThermometer - which thermometers are needed on a day (the owner 11 Nov 2026).
 * A thermometer row has no dates (id, name, area_id). When it is needed comes from BLD-requirement rows with
 * need_type reading.temperature, target_table thermometer (BLDNeeds.coversDay): no rows = always needed.
 * After its last day it drops out of today's round and the print list, but its records stay, and a late reading
 * for a day it was needed is still entered: ask neededOn(t, readingDay, req), never today.
 * Pure functions; works in a browser (window.BLDThermometer, after needs.js) and in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./needs.js'));
  else root.BLDThermometer = factory(root.BLDNeeds);
}(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';
  var NEED = 'reading.temperature', TABLE = 'thermometer';
  function day(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  /** True when thermometer `t` is needed on `on` (YYYY-MM-DD). reqRows = BLD-requirement rows. */
  function neededOn(t, on, reqRows) { return !!t && !!day(on) && N.coversDay(reqRows, NEED, TABLE, t.id, on); }
  /** The thermometers needed on `on`, A-Z by name. */
  function neededList(rows, on, reqRows) {
    return (rows || []).filter(function (t) { return neededOn(t, on, reqRows); })
      .sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
  }
  /** Thermometers needed on `on` with no reading that day (period_start, else taken_at), or that half of it when slot is
   *  'am'/'pm'. A reading counts for t when it names t, or names none and t is its room's only one (older rows). Any row
   *  counts, a Room empty one too (the owner 11 Nov 2026). A thermometer outside its need rows is never flagged. */
  function missingOn(rows, readings, on, reqRows, slot) {
    var perRoom = {}, byId = {}, byRoom = {};
    (rows || []).forEach(function (t) { if (t) perRoom[t.area_id] = (perRoom[t.area_id] || 0) + 1; });
    (readings || []).forEach(function (r) {
      var at = r.period_start || r.taken_at;
      if (day(at) !== day(on) || slot && (String(at).slice(11, 13) < 12) !== (slot < 'b')) return;
      if (r.thermometer_id) byId[r.thermometer_id] = true; else byRoom[r.area_id] = true;
    });
    return neededList(rows, on, reqRows).filter(function (t) { return !byId[t.id] && !(byRoom[t.area_id] && perRoom[t.area_id] === 1); });
  }
  return { neededOn: neededOn, neededList: neededList, missingOn: missingOn };
}));
