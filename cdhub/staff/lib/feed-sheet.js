/*!
 * BLDFeedSheet - the feeding sheets, by room and by food. Reads only.
 * build({rooms, dogs, dietOf}):
 *   rooms  [{id, code}] in round order
 *   dogs   [{id, name, room}] live dogs; room is a room id or ''
 *   dietOf function(dogId) -> the diet row in force ({food, grams, meals}) or null
 * Returns {rooms, unplaced, foods, noDiet}:
 *   rooms    [{id, code, dogs:[line], day}] rooms with at least one live dog, round order; day = grams a day
 *   unplaced [line] live dogs with no room
 *   foods    [{food, dogs:[line], day, weekKg}] A to Z, one spelling each (case ignored)
 *   noDiet   number of live dogs with no diet
 * line = {id, name, room, roomCode, food, grams, meals, day}; food '' and day 0 when the dog has no diet.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDFeedSheet = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function str(v) { return String(v == null ? '' : v).trim(); }
  function grams(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function meals(v) { var n = parseInt(v, 10); return n > 0 ? n : 1; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function byName(a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || (a.id < b.id ? -1 : 1); }

  function build(o) {
    o = o || {};
    var rooms = o.rooms || [], code = {}, inRoom = {}, unplaced = [], foods = {}, noDiet = 0;
    rooms.forEach(function (r) { code[r.id] = str(r.code) || r.id; inRoom[r.id] = []; });
    (o.dogs || []).forEach(function (d) {
      var x = o.dietOf ? o.dietOf(d.id) : null, f = x ? str(x.food) : '';
      var g = f ? grams(x.grams) : 0, m = f ? meals(x.meals) : 0;
      var line = { id: d.id, name: str(d.name) || d.id, room: inRoom[d.room] ? d.room : '', roomCode: inRoom[d.room] ? code[d.room] : '',
        food: f, grams: g, meals: m, day: g * m };
      if (!f) noDiet++;
      (line.room ? inRoom[line.room] : unplaced).push(line);
      if (f) { var k = f.toLowerCase(); (foods[k] = foods[k] || { food: f, dogs: [] }).dogs.push(line); }
    });
    function total(ls) { return r1(ls.reduce(function (s, l) { return s + l.day; }, 0)); }
    return {
      rooms: rooms.filter(function (r) { return inRoom[r.id].length; }).map(function (r) {
        var ls = inRoom[r.id].sort(byName); return { id: r.id, code: code[r.id], dogs: ls, day: total(ls) }; }),
      unplaced: unplaced.sort(byName),
      foods: Object.keys(foods).sort().map(function (k) {
        var x = foods[k], day = total(x.dogs);
        return { food: x.food, dogs: x.dogs.sort(byName), day: day, weekKg: r1(day * 7 / 1000) }; }),
      noDiet: noDiet
    };
  }

  return { build: build };
}));
