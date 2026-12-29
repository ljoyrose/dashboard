(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BLDFeedSheet = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function str(v) { return String(v == null ? '' : v).trim(); }
  function grams(v) { var n = Number(str(v)); return isFinite(n) && n > 0 ? n : null; }
  function meals(v) { var n = Number(str(v)); return n > 0 && n % 1 === 0 ? n : null; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function byName(a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || (a.id < b.id ? -1 : 1); }

  function build(o) {
    o = o || {};
    var rooms = o.rooms || [], code = {}, inRoom = {}, unplaced = [], foods = {}, noDiet = 0;
    rooms.forEach(function (r) { code[r.id] = str(r.code) || r.id; inRoom[r.id] = []; });
    (o.dogs || []).forEach(function (d) {
      var x = o.dietOf ? o.dietOf(d.id) : null, f = x ? str(x.food) : '';
      var g = f ? grams(x.grams) : null, m = f ? meals(x.meals) : null;
      var line = { id: d.id, name: str(d.name) || d.id, room: inRoom[d.room] ? d.room : '', roomCode: inRoom[d.room] ? code[d.room] : '',
        food: f, grams: g, meals: m, day: g && m ? g * m : null };
      if (!f) noDiet++;
      (line.room ? inRoom[line.room] : unplaced).push(line);
      if (f) { var k = f.toLowerCase(); (foods[k] = foods[k] || { food: f, dogs: [] }).dogs.push(line); }
    });
    function sum(ls) {
      var fed = ls.filter(function (l) { return l.day !== null; });
      return { day: fed.length ? r1(fed.reduce(function (s, l) { return s + l.day; }, 0)) : null,
        noDiet: ls.filter(function (l) { return !l.food; }).length,
        unset: ls.filter(function (l) { return l.food && l.day === null; }).length };
    }
    return {
      rooms: rooms.filter(function (r) { return inRoom[r.id].length; }).map(function (r) {
        var ls = inRoom[r.id].sort(byName); return Object.assign({ id: r.id, code: code[r.id], dogs: ls }, sum(ls)); }),
      unplaced: unplaced.sort(byName),
      foods: Object.keys(foods).sort().map(function (k) {
        var x = foods[k], t = sum(x.dogs);
        return { food: x.food, dogs: x.dogs.sort(byName), day: t.day, unset: t.unset, weekKg: t.day === null ? null : r1(t.day * 7 / 1000) }; }),
      noDiet: noDiet
    };
  }

  return { build: build };
}));
