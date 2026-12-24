/* Area walk (lazy; loads the first time Areas opens, LAZY.walk in index.html).
   A person walking a cabin checks each dog against what is in front of them: name, colour, size and chip number.
   Each dog row keeps its name-and-colour button and its sex, age and litter line, and adds a second line: the size word
   and the chip number in full, in groups of three so it can be read aloud against a scanner, the last 3 digits bold;
   "No chip on file" when there is none (the owner 20 Dec 2026). The cabin's strip adds The round's own words, "Takes … · N here", so both pages say the same.
   Screen only: the printed page is unchanged. Uses the hub's globals (esc, dogMoveChip, ageDays, ageYM, litName, spG,
   sizeName, CD) at call time. */
var BLDAreaWalk = (function () {
  var styled = 0;
  /* Row layout agreed with LAYOUT 20 Dec 2026 (rule 9, no layout shift): a 2-column grid, name | Move… (fixed 6.5em, so every
     row's button lines up); then size (fixed 5.5em, kept when blank) | chip number; then sex · age · litter; then a status
     line that is always there (20px), so a move's Saving… / Not sent yet never pushes the rows below. Rows 6px apart with a
     1px line, none after the last; content capped at 40em so Move… stays near the name on a wide screen. Screen only. */
  var CSS = '@media screen{'
    + '.adogs:has(.awrow){gap:0;margin:0}'
    + '.adog.awrow{display:grid;grid-template-columns:minmax(0,1fr) 6.5em;column-gap:8px;row-gap:4px;align-items:center;max-width:40em;padding:6px 0;border-bottom:1px solid var(--line)}'
    + '.adog.awrow:last-child{border-bottom:0}'
    + '.awrow>.awid,.awrow>.awmeta,.awrow>.awst{grid-column:1/-1;margin:0}'
    + '.awrow .awname{min-width:0;display:flex}'
    + '.awrow .awname .dchip{flex:1 1 auto;min-width:0}'
    + '.awrow .awmove .btn{width:100%;margin:0}'
    + '.awrow .awst{min-height:20px;line-height:20px}'
    + '.movepick [data-move-msg]{display:block;min-height:20px}'   /* Saving… fills a line that is already there */
    + '.awid{display:grid;grid-template-columns:5.5em minmax(0,1fr);column-gap:8px;align-items:baseline}'
    + '.awid .awsz{font-weight:600}'
    /* the owner 20 Dec 2026: the full number, never cut; the last 3 digits bold and larger (the first 6-9 are usually the same).
       House font with fixed-width digits (one font, sizes 14/15/18 only); it may wrap between groups, never hides the end. */
    + '.awid .awchip{min-width:0;font-size:var(--fs-body);font-variant-numeric:tabular-nums;letter-spacing:.02em;overflow-wrap:anywhere}'
    + '.awid .awchip b{font-size:var(--fs-head);font-weight:600}'
    + '.awid .awchip .ricon{width:1em;height:1em;vertical-align:-.125em;margin-right:4px}'
    + '.astrip .awtakes{flex:1 0 100%}'
    + '.astrip .awtakes.pill{white-space:normal;height:auto;min-height:24px;padding:2px 8px;max-width:100%}'   /* the over-limit words wrap, never past the screen */
    + '.astrip .awprint{display:none}'
    + '}@media print{.adog .awid,.adog .awst,.astrip .awtakes{display:none!important}.astrip .awprint{display:inline-block!important}}';

  function style() {
    if (styled) return;
    styled = 1;
    var s = document.createElement('style');
    s.setAttribute('data-area-walk', '');
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* "900000000000107" -> "900 000 000 000 <b>107</b>": groups of 3 from the end, so the last group is always the last 3 digits.
     Anything that is not all digits is shown as typed, its last 3 characters bold. Returns HTML. */
  function chip(c) {
    var t = String(c == null ? '' : c).trim(), n = t.replace(/\s+/g, '');
    if (!t) return '';
    var g = /^\d{4,}$/.test(n) ? n.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : t, k = g.length - 3;
    return k > 0 ? esc(g.slice(0, k)) + (/\s$/.test(g.slice(0, k)) ? ' ' : '') + '<b>' + esc(g.slice(k)) + '</b>' : '<b>' + esc(g) + '</b>';   /* esc trims: the space goes outside */
  }

  /* One dog in a cabin card: the name (opens the card), sex · age · litter, Move…; then the size and chip line. */
  function dogLine(d, aid, sid, date) {
    if (!d) return '<div class="adog">' + dogMoveChip(d, aid, sid) + '</div>';
    var n = ageDays(d.dob, date), lit = d.birthLitter ? (CD.litters || []).filter(function (l) { return l.id === d.birthLitter; })[0] : null;
    var bits = [/^f/i.test(d.sex || '') ? 'female' : /^m/i.test(d.sex || '') ? 'male' : '', n !== null ? ageYM(n) : '', lit ? spG() + ' ' + litName(lit) : ''].filter(Boolean);
    var sz = d.sizeWord ? sizeName(d.sizeWord) : '', ch = chip(d.chip);
    var id = '<div class="awid" data-awid="' + esc(sid) + '"><span class="awsz" data-awsz>' + esc(sz) + '</span>'   /* blank size keeps its column */
      + (ch ? '<span class="awchip" data-awchip><svg class="ricon" aria-hidden="true"><use href="#i-chip"/></svg><span class="sr">Microchip </span>' + ch + '</span>'
        : '<span class="awchip mut" data-awchip-none>No chip on file</span>')   /* the owner 20 Dec 2026 */
      + '</div>';
    return '<div class="adog awrow" data-adog="' + esc(sid) + '"><div class="awname">' + dogMoveChip(d, aid, sid, 1) + '</div>'
      + '<div class="awmove"><button type="button" class="btn quiet" data-move-dog="' + esc(sid) + '" data-from="' + esc(aid) + '">Move\u2026</button></div>'   /* the name opens the card; Move… opens the list (20 Dec 2026) */
      + id + '<div class="awmeta mut">' + esc(bits.join(' \u00b7 ')) + '</div>'
      + '<p class="awst mut" data-awst="' + esc(sid) + '" role="status"></p></div>';
  }

  /* The round's capacity words for a cabin (index.html pageRound): only once the flap is chosen */
  /* one count (owner OK 20 Dec 2026): "<n> here · max <cap>", or the over-limit words; what it takes by size goes under Details */
  function takes(aid, chk, n, max) {
    var over = chk && chk.status === 'over', t = over ? chk.message : n + ' here' + (max != null ? ' · max ' + max : '');
    return '<span class="' + (over ? 'pill no' : 'mut') + ' awtakes" data-headcount="' + esc(aid) + '">' + esc(t) + '</span>';
  }
  function takesBy(aid, chk, cur) { return cur && chk && chk.alternatives ? '<p class="mut" data-takes="' + esc(aid) + '">Takes ' + esc(chk.alternatives) + '</p>' : ''; }

  /* Every way out of Areas comes back to the same place (MASTER 20 Dec 2026, Areas audit): a tap on a link in Areas notes, in
     this history entry, how far down the page was and which Details were open. Back to the entry draws Areas with those
     Details open (wasOpen) and returns to the same scroll, also after a whole page such as history.html (returned). */
  var NAV = (function () { try { var n = performance.getEntriesByType('navigation')[0]; return n ? n.type : ''; } catch (e) { return ''; } })(), firstDraw = 1;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#main a[href]');
    if (!a || SHOWN !== 'areas') return;
    var open = Array.prototype.map.call(document.querySelectorAll('#main details.amore[open]'), function (d) { return d.getAttribute('data-more'); });
    try { history.replaceState(Object.assign({}, history.state || {}, { y: window.scrollY, areasOpen: open }), ''); } catch (x) {}
  }, true);
  function noteOpen(d, isOpen) {   /* the note follows a Details opened or closed after Back, so a redraw keeps the person's choice */
    var s = history.state;
    if (!d || !d.classList || !d.classList.contains('amore') || SHOWN !== 'areas' || !s || !s.areasOpen) return;
    var aid = d.getAttribute('data-more'), open = s.areasOpen.filter(function (x) { return x !== aid; });
    if (isOpen) open.push(aid);
    try { history.replaceState(Object.assign({}, s, { areasOpen: open }), ''); } catch (x) {}
  }
  /* the tap on Summary notes the new state at once: toggle fires a task later, after a redraw may have replaced the element */
  document.addEventListener('click', function (e) {
    var sm = e.target.closest && e.target.closest('#main details.amore > summary');
    if (sm && !e.defaultPrevented) noteOpen(sm.parentNode, !sm.parentNode.open);
  });
  document.addEventListener('toggle', function (e) { noteOpen(e.target, e.target.open); }, true);
  function wasOpen(aid) { var s = history.state; return !!(s && s.areasOpen && s.areasOpen.indexOf(aid) >= 0); }
  function returned() {
    var s = history.state, first = firstDraw; firstDraw = 0;
    if (!s || !s.areasOpen) return;
    if (first && NAV === 'back_forward' && s.y) setTimeout(function () { if (SHOWN === 'areas') window.scrollTo(0, s.y); }, 0);   /* back from another page: the hub was loaded again; after the draw has put the page at the top */
  }   /* the note stays with this entry (Back draws Areas twice: popstate, then hashchange); the next way out writes it again */

  /* Scan: Areas' Scan button opens the camera (staff/lib/scan.js, loaded on the first tap).
     A dog code opens its card, a room code its room; a code not on BLD-qr_tag (or retired) says so and changes nothing. With
     one room open, a dog listed in another room asks first: Move to <room> (the hub's own move, with Undo), Open card or Close. */
  var BAD = 'Code not recognised. Nothing was changed.', scanStop = null;
  function hh(tag, a, kids) {   /* the element maker scan.js expects */
    var e = document.createElement(tag);
    Object.keys(a || {}).forEach(function (k) { var v = a[k]; if (k === 'text') e.textContent = v; else if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); });
    (kids || []).forEach(function (x) { e.appendChild(x); });
    return e;
  }
  function camOff() { if (scanStop) { try { scanStop(); } catch (e) { /* already off */ } scanStop = null; } }
  function scanClose() {
    camOff();
    var b = document.querySelector('#main [data-hub-scan-box]'), t = document.querySelector('#main [data-hub-scan][aria-expanded="true"]');
    if (b) b.remove();
    if (t) t.setAttribute('aria-expanded', 'false');
  }
  function scanOpen(btn, said) {
    var box = document.querySelector('#main [data-hub-scan-box]');
    if (!box) { box = document.createElement('div'); box.setAttribute('data-hub-scan-box', ''); (btn.closest('.afind,.filt') || btn).insertAdjacentElement('afterend', box); }
    btn.setAttribute('aria-expanded', 'true');
    box.onclick = null;
    box.innerHTML = said ? '<p class="msg bad" role="status" data-hub-scan-msg>' + esc(said) + '</p>' : '';
    var room = btn.closest('.filt') ? AREAFOCUS : '';
    BLDLazy.load(['staff/lib/scan.js']).then(function () {
      if (!box.isConnected) return;
      camOff();
      scanStop = BLDScan.mount(box, { h: hh, bad: BAD, bare: 1, go: function (f) { scanStop = null; found(btn, box, f.split('/')[1], room); } });
      (function gone() { if (!scanStop) return; if (!box.isConnected) camOff(); else setTimeout(gone, 1000); }());   /* a redraw took the box: the camera goes off */
    }, function () { box.innerHTML = '<p class="mut" role="status">Scan didn\u2019t load. Try again with signal.</p>'; });
  }
  function found(btn, box, tag, room) {
    if (!T['BLD-qr_tag.csv'] && LOAD.later !== 'ok') {   /* the code list is read after the first screen: wait for it, never "not recognised" */
      if (LOAD.later === 'err') { scanOpen(btn, 'Codes didn\u2019t load. Scan again.'); return; }
      box.innerHTML = '<p class="msg" role="status" data-hub-scan-msg>Checking code\u2026</p>';
      (function wait() { if (!box.isConnected) return; if (T['BLD-qr_tag.csv'] || LOAD.later === 'ok' || LOAD.later === 'err') found(btn, box, tag, room); else setTimeout(wait, 300); }());
      return;
    }
    var r = (T['BLD-qr_tag.csv'] || []).filter(function (x) { return x.tag === tag && String(x.active).toLowerCase() !== 'false'; })[0];
    var area = function (id) { return (CD.allAreas || []).filter(function (x) { return x.id === id; })[0]; };
    var k = r && r.kind, id = r && r.ref_id, d = k === 'subject' && CD._byId[id], a = k === 'area' && area(id);
    var th = k === 'thermometer' && (T['BLD-thermometer.csv'] || []).filter(function (x) { return x.id === id; })[0];
    if (!r) { scanOpen(btn, BAD); return; }
    if (a) { location.hash = '#/areas/' + a.id; return; }
    if (th && th.area_id) { ROUND_FOCUS = { area: th.area_id, what: 'temp', th: id }; location.hash = '#/round'; return; }   /* its room on The round */
    if (k === 'site') { location.hash = '#/today'; return; }
    if (k === 'litter' && (CD.litters || []).some(function (l) { return l.id === id; })) { location.hash = '#/litters/' + id; return; }
    if (!d) { scanOpen(btn, 'Open in the staff app.'); return; }   /* a known code the hub does not open */
    var from = !d.off && d.area_id, fa = from && area(from);
    if (!room || !fa || from === room) { location.hash = '#/dogs/' + d.id; return; }
    var here = (area(room) || {}).code || 'this room';
    box.innerHTML = '<div class="card" data-listed-in data-move-host="' + esc(room) + '"><b>' + esc(d.name) + '</b> is not listed in ' + esc(here) + '. <span class="mut">Listed in ' + esc(fa.code) + '.</span>'
      + '<div class="afind"><button type="button" class="btn" data-hscan="move">Move to ' + esc(here) + '</button><button type="button" class="btn quiet" data-hscan="open">Open card</button>'
      + '<button type="button" class="btn quiet" data-hscan="dismiss">Close</button></div><p class="mut" data-move-msg role="status"></p></div>';
    box.onclick = function (e) {
      var b = e.target.closest('[data-hscan]'), k = b && b.getAttribute('data-hscan'), m = box.querySelector('[data-move-msg]');
      if (k === 'dismiss') scanClose();
      else if (k === 'open') location.hash = '#/dogs/' + d.id;
      else if (k === 'move') { b.disabled = true; BLDLazy.load(MOVE_JS).then(function () { applyDogMove(d.id, room, m); }, function () { b.disabled = false; m.textContent = 'Move list didn\u2019t load. Try again with signal.'; }); }
    };
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#main [data-hub-scan]');
    if (b) { if (b.getAttribute('aria-expanded') === 'true') scanClose(); else scanOpen(b); }
  });
  addEventListener('hashchange', camOff);

  return { style: style, chip: chip, dogLine: dogLine, takes: takes, takesBy: takesBy, wasOpen: wasOpen, returned: returned };
})();
