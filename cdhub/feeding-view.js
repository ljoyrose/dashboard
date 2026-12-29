var CDFeeding = (function () {
  'use strict';
  function n(v) { return Number(v).toLocaleString('en-GB', { maximumFractionDigits: 1 }); }
  function dogA(l) { return '<a data-dog-link href="#/dogs/' + esc(l.id) + '">' + esc(l.name) + '</a>'; }
  var UNSET = '<span class="pill no">not recorded</span>';
  function eats(l) {
    if (!l.food) return '<span class="pill no">No diet</span>';
    return esc(l.food) + ' \u00b7 ' + (l.day === null ? UNSET : n(l.grams) + 'g \u00d7 ' + l.meals + ' = ' + n(l.day) + 'g a day');
  }
  function sums(first, x) {
    return [x.day === null ? '' : first, x.noDiet ? x.noDiet + ' with no diet' : '', x.unset ? x.unset + ' not recorded' : ''].filter(Boolean).join(' \u00b7 ');
  }
  function row(a, b) { return '<div class="fd-row"><span class="fd-a">' + a + '</span><span class="fd-b">' + b + '</span></div>'; }
  function css() {
    return '<style>.fd-blk{margin:0 0 12px}.fd-blk h4{margin:0 0 4px}.fd-row{display:flex;flex-wrap:wrap;gap:2px 12px;padding:6px 0;border-top:1px solid var(--line)}'
      + '.fd-a{flex:0 1 12em;min-width:0;overflow-wrap:anywhere}.fd-b{flex:1 1 14em;min-width:0;overflow-wrap:anywhere}</style>';
  }
  function sheet() {
    var day = todayLondon(), keep = CD._roundDate, rooms, here = {};
    CD._roundDate = todayISO();
    try { rooms = walkList().map(function (c) { return { id: c.area.id, code: c.cabin }; }); } finally { CD._roundDate = keep; }
    rooms.forEach(function (r) { inCabin(r.id, todayISO()).forEach(function (id) { here[id] = here[id] || r.id; }); });
    function away(d) { return presenceOn(d.id, todayISO()).state === 'away'; }
    function item(d) { return { id: d.id, name: shownDogName(d) || d.id, room: here[d.id] || '' }; }
    var dogs = CD.dogs.filter(function (d) { return onPrem(d) && !away(d); }).map(item);
    var s = BLDFeedSheet.build({ rooms: rooms, dogs: dogs, dietOf: function (id) { return BLDDiet.current(DIET.rows || [], id, day); } });
    s.away = CD.dogs.filter(away).map(item).sort(function (a, b) { return a.name.localeCompare(b.name); });
    return s;
  }
  function page() {
    var h = '<h2>Feeding</h2>';
    var files = window._driveFiles || [];
    if (files.length && !files.some(function (f) { return f.name === 'BLD-diet.csv'; })) {
      return h + '<p class="mut" data-fd-missing>Food could not load. <button type="button" class="btn" style="min-height:44px" data-reload="1">Try again</button></p>';
    }
    dietNeed();
    if (!dietOn() || DIET.good !== window._driveFiles) {
      return h + '<p class="mut" data-fd-wait>' + (DIET.st === 'err' || (DIET.st === 'ok' && DIET.list === window._driveFiles) ? 'Food could not load. <button type="button" class="btn" style="min-height:44px" data-diet-retry>Try again</button>' : 'Food: loading\u2026') + '</p>';
    }
    var s = sheet(), any = s.rooms.length || s.unplaced.length || s.away.length;
    h += css() + '<p class="sub help">Live ' + esc(dogWord(2)) + ' today.' + (s.noDiet ? ' ' + s.noDiet + ' with no diet.' : '') + '</p>';
    h += '<section class="card" data-fd="room"><h3 class="hx4">By area</h3>'
      + (any ? '' : '<p class="mut">No live ' + esc(dogWord(2)) + '.</p>')
      + s.rooms.map(function (r) {
        return '<div class="fd-blk" data-fd-room="' + esc(r.id) + '"><h4>' + roomLink(r.id, r.code) + ' <span class="mut" style="font-weight:400" data-fd-total>' + sums('Area total ' + n(r.day) + 'g a day', r) + '</span></h4>'
          + r.dogs.map(function (l) { return row(dogA(l), eats(l)); }).join('') + '</div>';
      }).join('')
      + (s.unplaced.length ? '<div class="fd-blk" data-fd-room=""><h4>No area</h4>' + s.unplaced.map(function (l) { return row(dogA(l), eats(l)); }).join('') + '</div>' : '')
      + (s.away.length ? '<div class="fd-blk" data-fd-away><h4>Away today</h4>' + s.away.map(function (l) { return row(dogA(l), ''); }).join('') + '</div>' : '')
      + '</section>';
    h += '<section class="card" data-fd="food"><h3 class="hx4">By food</h3>'
      + (s.foods.length ? '' : '<p class="mut">No diets set.</p>')
      + s.foods.map(function (f) {
        return '<div class="fd-blk" data-fd-food="' + esc(f.food) + '"><h4>' + esc(f.food) + ' <span class="mut" style="font-weight:400" data-fd-total>' + sums(n(f.day) + 'g a day \u00b7 ' + n(f.weekKg) + ' kg a week', f) + '</span></h4>'
          + f.dogs.map(function (l) { return row(dogA(l), (l.roomCode ? esc(l.roomCode) : 'No area') + ' \u00b7 ' + (l.day === null ? UNSET : n(l.day) + 'g a day')); }).join('') + '</div>';
      }).join('')
      + '</section>';
    return h;
  }
  return { page: page };
}());
