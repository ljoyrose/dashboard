/*!
 * BLDDiet - what one dog eats (feeding PR 1, owner approved 3 Dec 2026). Reads only; the page saves.
 * A BLD-diet row says food, grams per meal, meals a day, a note and the date it starts (effective_from). A change is a new
 * row from a later date, so the history stays. Removed is a new row with end_reason. A wrong row is hidden by a new row
 * whose corrects_id names it. The diet in force on a day is the newest row on or before it that nothing hides.
 * Suggested grams come from the owner's rule rows feed.g_per_kg.<from>-<to> (kg of current weight, from inclusive, to
 * exclusive except the top band) with value "<low>-<high>" grams per kg per day. No row, no weight or no band: no hint.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDDiet = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  function str(v) { return String(v == null ? '' : v).trim(); }
  function hidden(rows) { var h = {}; (rows || []).forEach(function (r) { if (str(r.corrects_id)) h[str(r.corrects_id)] = 1; }); return h; }
  function newer(a, b) { return str(a.effective_from).localeCompare(str(b.effective_from)) || str(a.set_at).localeCompare(str(b.set_at)); }

  /** Every row for one dog that nothing hides, newest first (a removal row included). */
  function history(rows, dogId) {
    var h = hidden(rows);
    return (rows || []).filter(function (r) { return r.subject_id === dogId && !h[str(r.id)] && DAY_RE.test(str(r.effective_from)); })
      .sort(function (a, b) { return newer(b, a); });
  }

  /** The diet in force on a day, or null (none, or removed). */
  function current(rows, dogId, day) {
    var on = history(rows, dogId).filter(function (r) { return str(r.effective_from) <= day; })[0];
    return on && !str(on.end_reason) ? on : null;
  }

  /** The next change after a day, if one is already saved (a diet that starts later). */
  function upcoming(rows, dogId, day) {
    var later = history(rows, dogId).filter(function (r) { return str(r.effective_from) > day; });
    return later.length ? later[later.length - 1] : null;
  }

  /** Foods already used on any row nothing hides, A to Z, one spelling each (case ignored, the newest spelling kept). */
  function foods(rows) {
    var h = hidden(rows), seen = {};
    (rows || []).slice().sort(newer).forEach(function (r) {
      var f = str(r.food); if (!f || h[str(r.id)] || str(r.end_reason)) return;
      seen[f.toLowerCase()] = f;
    });
    return Object.keys(seen).map(function (k) { return seen[k]; }).sort(function (a, b) { return a.toLowerCase().localeCompare(b.toLowerCase()); });
  }

  /** "Food: X · 120g × 2" */
  function line(d) {
    if (!d) return '';
    var g = Number(str(d.grams)), m = Number(str(d.meals));
    return 'Food: ' + str(d.food) + ' · ' + (g > 0 && isFinite(g) && m > 0 && m % 1 === 0 ? num(d.grams) + 'g × ' + m : 'not recorded');
  }
  function num(v) { var n = Number(v); return isFinite(n) ? String(Math.round(n * 10) / 10) : str(v); }

  /** The owner's grams-per-kg bands in force on a day: [{from, to, low, high, source}], lightest first. */
  function bands(rules, day) {
    var best = {};
    (rules || []).forEach(function (r) {
      var m = /^feed\.g_per_kg\.(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(str(r.rule_key)); if (!m) return;
      var from = str(r.effective_from); if (!DAY_RE.test(from) || from > day) return;
      if (str(r.to_date) && str(r.to_date) < day) return;
      var k = m[1] + '-' + m[2];
      if (!best[k] || from > str(best[k].effective_from)) best[k] = r;
    });
    return Object.keys(best).map(function (k) {
      var r = best[k], kg = k.split('-'), v = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/.exec(str(r.value));
      if (!v) return null;
      var lo = +v[1], hi = +v[2];
      return { from: +kg[0], to: +kg[1], low: Math.min(lo, hi), high: Math.max(lo, hi), source: str(r.source) };
    }).filter(function (b) { return b && b.to > b.from && b.low > 0; }).sort(function (a, b) { return a.from - b.from; });
  }

  /**
   * A hint from the owner's bands for a weight: grams a day and grams a meal, low to high, whole grams.
   * null when no band covers the weight.
   */
  function suggest(rules, day, kg, meals) {
    kg = Number(kg); if (!(kg > 0)) return null;
    var bs = bands(rules, day), top = bs.length ? bs[bs.length - 1] : null;
    var b = bs.filter(function (x) { return kg >= x.from && (kg < x.to || (x === top && kg <= x.to)); })[0];
    if (!b) return null;
    var n = parseInt(meals, 10) > 0 ? parseInt(meals, 10) : 1;
    return { band: b, kg: kg, meals: n, dayLow: Math.round(kg * b.low), dayHigh: Math.round(kg * b.high),
      mealLow: Math.round(kg * b.low / n), mealHigh: Math.round(kg * b.high / n) };
  }

  return { history: history, current: current, upcoming: upcoming, foods: foods, line: line, bands: bands, suggest: suggest };
}));
