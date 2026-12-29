/* CD Hub: Feeding, the feeding sheets on screen. By area: the round's areas in round order, each area's live dogs with
   food and grams x meals, and the area's grams a day. By food: each food's dogs and their areas, grams a day and kg a week.
   Live dogs only: hereNow, less dogs off site or whose latest occupancy row has ended. Diet rows and BLDDiet come from the dog card's diet loader (dietNeed in index.html).
   Print: A4 from the browser, one area or one food per block, By food from a new page.
   Uses the hub's helpers: esc, dmy, hereNow, walkList, inCabin, todayLondon, todayISO, shownDogName, roomLink, dietOn, dietNeed. */
var CDFeeding = (function () {
  'use strict';
  function n(v) { return Number(v).toLocaleString('en-GB', { maximumFractionDigits: 1 }); }
  function dogA(l) { return '<a data-dog-link href="#/dogs/' + esc(l.id) + '">' + esc(l.name) + '</a>'; }
  function eats(l) { return l.food ? esc(l.food) + ' \u00b7 ' + n(l.grams) + 'g \u00d7 ' + l.meals + ' = ' + n(l.day) + 'g a day' : '<span class="pill no">No diet</span>'; }
  function row(a, b) { return '<div class="fd-row"><span class="fd-a">' + a + '</span><span class="fd-b">' + b + '</span></div>'; }
  function css() {
    return '<style>.fd-blk{margin:0 0 12px}.fd-blk h4{margin:0 0 4px}.fd-row{display:flex;flex-wrap:wrap;gap:2px 12px;padding:6px 0;border-top:1px solid var(--line)}'
      + '.fd-a{flex:0 1 12em;min-width:0;overflow-wrap:anywhere}.fd-b{flex:1 1 14em;min-width:0;overflow-wrap:anywhere}.fd-pdate{display:none}'
      + '@media print{#main[data-view="feeding"]{font-size:10pt;line-height:1.3}#main[data-view="feeding"] .help,#main[data-view="feeding"] .fd-top{display:none!important}'
      + '#main[data-view="feeding"] .card{border:0;padding:0;margin:0}#main[data-view="feeding"] .fd-pdate{display:inline}'
      + '.fd-blk{break-inside:avoid;page-break-inside:avoid;margin:0 0 4mm}.fd-row{padding:1mm 0}[data-fd="food"]{break-before:page;page-break-before:always}}</style>';
  }
  function sheet() {
    var day = todayLondon(), keep = CD._roundDate, rooms, here = {};
    CD._roundDate = todayISO();
    try { rooms = walkList().map(function (c) { return { id: c.area.id, code: c.cabin }; }); } finally { CD._roundDate = keep; }
    var occ = T['BLD-occupancy.csv'] || [], t = todayISO();
    var dogs = hereNow().filter(function (d) {
      var r = BLDOccupancy.latestRow(occ, d.id), mo = r ? String(r.moved_out || '').slice(0, 10) : '';
      return !d.off && !(mo && mo < t);
    }).map(function (d) { return { id: d.id, name: shownDogName(d) || d.id, room: '' }; });
    dogs.forEach(function (d) { here[d.id] = d; });
    rooms.forEach(function (r) { inCabin(r.id, todayISO()).forEach(function (id) { if (here[id] && !here[id].room) here[id].room = r.id; }); });
    return BLDFeedSheet.build({ rooms: rooms, dogs: dogs, dietOf: function (id) { return BLDDiet.current(DIET.rows || [], id, day); } });
  }
  function page() {
    var h = '<h2>Feeding</h2>';
    if (!dietOn()) {
      dietNeed();
      return h + '<p class="mut" data-fd-wait>' + (DIET.st === 'err' ? 'Food could not load. <button type="button" class="btn" style="min-height:44px" data-diet-retry>Try again</button>' : 'Food: loading\u2026') + '</p>';
    }
    var s = sheet(), day = todayLondon(), any = s.rooms.length || s.unplaced.length;
    h = '<h2>Feeding<span class="fd-pdate"> \u00b7 ' + esc(dmy(day)) + '</span></h2>';
    h += css() + '<p class="sub help">Live ' + esc(dogWord(2)) + ' today.</p><p class="fd-top">' + (s.noDiet ? '<span data-fd-nodiet>' + s.noDiet + ' with no diet.</span> ' : '') + '<button type="button" class="btn" data-fd-print>Print</button></p>';
    h += '<section class="card" data-fd="room"><h3 class="hx4">By area</h3>'
      + (any ? '' : '<p class="mut">No live ' + esc(dogWord(2)) + '.</p>')
      + s.rooms.map(function (r) {
        return '<div class="fd-blk" data-fd-room="' + esc(r.id) + '"><h4>' + roomLink(r.id, r.code) + ' <span class="mut" style="font-weight:400" data-fd-total>Area total ' + n(r.day) + 'g a day</span></h4>'
          + r.dogs.map(function (l) { return row(dogA(l), eats(l)); }).join('') + '</div>';
      }).join('')
      + (s.unplaced.length ? '<div class="fd-blk" data-fd-room=""><h4>No area</h4>' + s.unplaced.map(function (l) { return row(dogA(l), eats(l)); }).join('') + '</div>' : '')
      + '</section>';
    h += '<section class="card" data-fd="food"><h3 class="hx4">By food</h3>'
      + (s.foods.length ? '' : '<p class="mut">No diets set.</p>')
      + s.foods.map(function (f) {
        return '<div class="fd-blk" data-fd-food="' + esc(f.food) + '"><h4>' + esc(f.food) + ' <span class="mut" style="font-weight:400" data-fd-total>' + n(f.day) + 'g a day \u00b7 ' + n(f.weekKg) + ' kg a week</span></h4>'
          + f.dogs.map(function (l) { return row(dogA(l), (l.roomCode ? esc(l.roomCode) : 'No area') + ' \u00b7 ' + n(l.day) + 'g a day'); }).join('') + '</div>';
      }).join('')
      + '</section>';
    return h;
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-fd-print]')) window.print(); });
  return { page: page };
}());
